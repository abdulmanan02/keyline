import { Prisma, RequestCategory, RequestStatus, type Priority, type Role } from "@prisma/client";
import { z } from "zod";

import { DomainError } from "@/lib/errors";
import { formatDateTime, label } from "@/lib/labels";
import type { Tool, ToolCall, ToolResult } from "@/lib/llm/types";
import { logger } from "@/lib/logger";
import { canTransition } from "@/lib/request-status";
import { ALL_ROLES, type Actor } from "@/lib/roles";
import type { RunAsUser } from "@/server/inbound-messages";
import {
  createRequest,
  findRequest,
  listUnitsForNewRequest,
  newRequestInput,
} from "@/server/requests";
import { bookingInput, bookVisit, findFreeSlot, listFreeSlots } from "@/server/visits";

type Tx = Prisma.TransactionClient;

type Definition<Input> = {
  description: string;
  input: z.ZodType<Input>;
  roles: readonly Role[];
  run(tx: Tx, actor: Actor, input: Input): Promise<unknown>;
  /**
   * Present on tools that change data. Says in plain words what will happen, for the user to confirm,
   * and throws a DomainError if it could not happen.
   */
  confirm?(tx: Tx, actor: Actor, input: Input): Promise<string>;
};

const define = <Input>(definition: Definition<Input>) => definition;

const CAN_ACT: readonly Role[] = ["OWNER", "MANAGER", "TENANT"];
const id = z.string().min(1).max(100);

const unitName = (unit: { label: string; property: { name: string } }) =>
  `${unit.property.name}, ${unit.label}`;

/** The unit a new request is for, when the model did not have to choose between several. */
async function resolveUnit(tx: Tx, actor: Actor, unitId: string | undefined) {
  const units = await listUnitsForNewRequest(tx, actor);
  const unit = unitId ? units.find((u) => u.id === unitId) : units.length === 1 ? units[0] : null;
  if (unit) return unit;
  if (units.length === 0) throw new DomainError("There is no unit you can raise a request for");
  const choices = units.map((u) => `${u.id} (${unitName(u)})`).join("; ");
  throw new DomainError(`Ask which unit this is for, then pass its unitId: ${choices}`);
}

const newRequest = z.object({
  title: newRequestInput.shape.title,
  description: newRequestInput.shape.description,
  category: z.enum(RequestCategory),
  priority: newRequestInput.shape.priority,
  unitId: id.optional().describe("Only needed if the user has more than one unit"),
});

export const TOOLS = {
  getMyRequests: define({
    description:
      "List the maintenance requests this user can see, newest first, with their ids and status.",
    input: z.object({ status: z.enum(RequestStatus).optional() }),
    roles: ALL_ROLES,
    async run(tx, actor, { status }) {
      const requests = await tx.maintenanceRequest.findMany({
        where: { organizationId: actor.organizationId, status },
        include: { unit: { include: { property: true } } },
        orderBy: { createdAt: "desc" },
        take: 20,
      });
      return requests.map((request) => ({
        requestId: request.id,
        title: request.title,
        status: request.status,
        priority: request.priority as Priority,
        unit: unitName(request.unit),
        raised: formatDateTime(request.createdAt),
      }));
    },
  }),

  getRequestStatus: define({
    description: "Get one request's status, visit time and recent history by its id.",
    input: z.object({ requestId: id }),
    roles: ALL_ROLES,
    async run(tx, actor, { requestId }) {
      const request = await findRequest(tx, actor, requestId);
      const events = await tx.requestEvent.findMany({
        where: { requestId, type: { in: ["STATUS_CHANGE", "COMMENT"] } },
        orderBy: { createdAt: "desc" },
        take: 8,
      });
      const visit = await tx.visitSlot.findUnique({ where: { requestId } });
      return {
        requestId,
        title: request.title,
        description: request.description,
        status: request.status,
        priority: request.priority,
        due: request.slaDueAt && formatDateTime(request.slaDueAt),
        visit: visit && formatDateTime(visit.startsAt),
        recentHistory: events.map((event) => ({
          at: formatDateTime(event.createdAt),
          ...(event.type === "COMMENT" ? { comment: event.body } : { movedTo: event.toStatus }),
        })),
      };
    },
  }),

  listAvailableSlots: define({
    description:
      "List the free visit times for a request. Only an approved request with a partner has any.",
    input: z.object({ requestId: id }),
    roles: ALL_ROLES,
    async run(tx, actor, { requestId }) {
      const slots = await listFreeSlots(tx, actor, requestId);
      return slots.map((slot) => ({
        slotId: slot.id,
        start: formatDateTime(slot.startsAt),
        end: formatDateTime(slot.endsAt),
      }));
    },
  }),

  bookVisit: define({
    description:
      "Book a visit time for an approved request. Get the slotId from listAvailableSlots first.",
    input: bookingInput,
    roles: CAN_ACT,
    async confirm(tx, actor, { requestId, slotId }) {
      const request = await findRequest(tx, actor, requestId);
      // Looked up by id: the listing is capped, and whatever can be booked must be describable.
      const slot = request.partnerId && (await findFreeSlot(tx, actor, request.partnerId, slotId));
      if (!canTransition(actor.role, request.status, "SCHEDULED", "booking") || !slot) {
        throw new DomainError("That time cannot be booked for this request");
      }
      return `Book a visit for "${request.title}" on ${formatDateTime(slot.startsAt)}`;
    },
    async run(tx, actor, input) {
      const slot = await bookVisit(tx, actor, input);
      return { booked: true, start: formatDateTime(slot.startsAt) };
    },
  }),

  createRequest: define({
    description:
      "Raise a new maintenance request. Use the user's own account of the problem in the description.",
    input: newRequest,
    roles: CAN_ACT,
    async confirm(tx, actor, input) {
      const unit = await resolveUnit(tx, actor, input.unitId);
      const what = `Raise a ${input.priority.toLowerCase()} priority request for ${unitName(unit)}`;
      // The model wrote all of this, so show everything that will be saved.
      const details = input.description === input.title ? "" : ` Details: ${input.description}`;
      return `${what}: "${input.title}" (${label(input.category)}).${details}`;
    },
    async run(tx, actor, { unitId, ...input }) {
      const unit = await resolveUnit(tx, actor, unitId);
      const request = await createRequest(tx, actor, { ...input, unitId: unit.id }, []);
      return { created: true, requestId: request.id };
    },
  }),
};

export type ToolName = keyof typeof TOOLS;

/** The definition as a model sees it, for the tools this role may use. */
export function toolsFor(role: Role): Tool[] {
  return Object.entries(TOOLS)
    .filter(([, tool]) => tool.roles.includes(role))
    .map(([name, tool]) => ({
      name,
      description: tool.description,
      inputSchema: z.toJSONSchema(tool.input, { io: "input" }) as Record<string, unknown>,
    }));
}

const isToolName = (name: string): name is ToolName => Object.hasOwn(TOOLS, name);

export const changesData = (name: string) => isToolName(name) && "confirm" in TOOLS[name];

/** Words for the model when a tool fails. Unexpected errors are logged and not passed on. */
function explain(error: unknown) {
  if (error instanceof DomainError) return error.message;
  if (error instanceof z.ZodError) return `Invalid arguments: ${z.prettifyError(error)}`;
  logger.error({ err: error }, "assistant tool failed");
  return "That did not work because of an internal error";
}

/** Look up, check the role and the arguments, then hand them to `use` inside the user's own rules. */
async function withTool<T>(
  call: ToolCall,
  actor: Actor,
  asUser: RunAsUser,
  use: (tx: Tx, tool: Definition<unknown>, input: unknown) => Promise<T>,
) {
  if (!isToolName(call.name)) throw new DomainError(`There is no tool called ${call.name}`);
  const tool = TOOLS[call.name] as unknown as Definition<unknown>;
  if (!tool.roles.includes(actor.role)) throw new DomainError("Your role cannot do that");
  const input = tool.input.parse(call.input);
  return asUser(actor, (tx) => use(tx, tool, input));
}

export async function runTool(
  call: ToolCall,
  actor: Actor,
  asUser: RunAsUser,
): Promise<ToolResult> {
  try {
    const value = await withTool(call, actor, asUser, (tx, tool, input) =>
      tool.run(tx, actor, input),
    );
    return { toolCallId: call.id, content: JSON.stringify(value) };
  } catch (error) {
    return { toolCallId: call.id, content: explain(error), isError: true };
  }
}

/** What to ask the user before a change, or the error to give the model if it cannot be made. */
export async function describeChange(call: ToolCall, actor: Actor, asUser: RunAsUser) {
  try {
    const summary = await withTool(call, actor, asUser, async (tx, tool, input) => {
      if (!tool.confirm) throw new DomainError(`${call.name} does not change anything`);
      return tool.confirm(tx, actor, input);
    });
    return { summary };
  } catch (error) {
    return { result: { toolCallId: call.id, content: explain(error), isError: true } };
  }
}

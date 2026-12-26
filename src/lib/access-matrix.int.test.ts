import { PrismaClient, type Prisma } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rlsExtension } from "./rls";
import { testDatabaseUrls } from "../../test/database-urls";
import { loadFixtures } from "../../test/fixtures";

const { appUrl, ownerUrl } = testDatabaseUrls();
const owner = new PrismaClient({ datasourceUrl: ownerUrl });
const db = new PrismaClient({ datasourceUrl: appUrl }).$extends(rlsExtension);

beforeAll(() => loadFixtures(owner));
afterAll(async () => {
  await owner.$disconnect();
  await db.$disconnect();
});

const actors = {
  OWNER: "owner_a",
  MANAGER: "manager_a",
  TENANT: "tenant_1",
  PARTNER: "partner_1",
} as const;
type ActorRole = keyof typeof actors;
const roles = Object.keys(actors) as ActorRole[];

type Tx = Prisma.TransactionClient;

function as<T>(userId: string, run: (tx: Tx) => Promise<T>, organizationId = "org_a") {
  return db.$withRls({ userId, organizationId }, run);
}

// Every read has no `where`, as if the application forgot to filter.
const reads = {
  organization: async (tx: Tx) => (await tx.organization.findMany()).map((r) => r.id),
  membership: async (tx: Tx) => (await tx.membership.findMany()).map((r) => r.userId),
  property: async (tx: Tx) => (await tx.property.findMany()).map((r) => r.id),
  unit: async (tx: Tx) => (await tx.unit.findMany()).map((r) => r.id),
  lease: async (tx: Tx) => (await tx.lease.findMany()).map((r) => r.id),
  request: async (tx: Tx) => (await tx.maintenanceRequest.findMany()).map((r) => r.id),
  event: async (tx: Tx) => (await tx.requestEvent.findMany()).map((r) => r.id),
  quote: async (tx: Tx) => (await tx.quote.findMany()).map((r) => r.id),
  audit: async (tx: Tx) => (await tx.auditLog.findMany()).map((r) => r.id),
  invoice: async (tx: Tx) => (await tx.invoice.findMany()).map((r) => r.id),
  payment: async (tx: Tx) => (await tx.payment.findMany()).map((r) => r.id),
  visit: async (tx: Tx) => (await tx.visitSlot.findMany()).map((r) => r.id),
};

const everyMember = [
  "owner_a",
  "manager_a",
  "tenant_1",
  "tenant_2",
  "former_tenant",
  "partner_1",
  "partner_2",
  "dual",
];

function staffAndOthers(staff: string[], tenant: string[], partner: string[]) {
  return { OWNER: staff, MANAGER: staff, TENANT: tenant, PARTNER: partner };
}

const readable: Record<keyof typeof reads, Record<ActorRole, string[]>> = {
  organization: staffAndOthers(["org_a"], ["org_a"], ["org_a"]),
  membership: staffAndOthers(everyMember, ["tenant_1"], ["partner_1"]),
  property: staffAndOthers(["property_1", "property_2"], ["property_1"], ["property_1"]),
  unit: staffAndOthers(["unit_1", "unit_2"], ["unit_1"], ["unit_1"]),
  lease: staffAndOthers(["lease_1", "lease_2", "lease_former"], ["lease_1"], []),
  request: staffAndOthers(["request_1", "request_2"], ["request_1"], ["request_1"]),
  event: staffAndOthers(["event_1", "event_2"], ["event_1"], ["event_1"]),
  quote: staffAndOthers(["quote_1", "quote_2"], [], ["quote_1"]),
  audit: staffAndOthers(["audit_a"], [], []),
  invoice: staffAndOthers(["invoice_1", "invoice_2"], [], ["invoice_1"]),
  payment: staffAndOthers(["payment_1"], [], []),
  // No request of tenant_1's is waiting for a visit yet, so no free times show.
  visit: staffAndOthers(["slot_free", "slot_booked"], [], ["slot_free"]),
};

describe("read matrix", () => {
  const cases = (Object.keys(reads) as (keyof typeof reads)[]).flatMap((entity) =>
    roles.map((role) => ({ entity, role })),
  );

  it.each(cases)("$role reads $entity", async ({ entity, role }) => {
    const ids = await as(actors[role], reads[entity]);
    expect(ids.sort()).toEqual([...readable[entity][role]].sort());
  });
});

class Rollback extends Error {}

/** Runs a write, always rolls it back, and reports whether the database let it change anything. */
async function attempt(userId: string, write: (tx: Tx) => Promise<number>) {
  let changed = 0;
  try {
    await as(userId, async (tx) => {
      changed = await write(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (error instanceof Rollback) return changed > 0;
    // Anything else (a bad fixture, a typo) must fail the test rather than pass as "denied".
    if (error instanceof Error && /row-level security|permission denied/.test(error.message)) {
      return false;
    }
    throw error;
  }
  return false;
}

const one = async (query: Promise<unknown>) => {
  await query;
  return 1;
};
const many = async (query: Promise<{ count: number }>) => (await query).count;

const org = { organizationId: "org_a" };
const request = { ...org, title: "New", description: "New", category: "OTHER" as const };
const address = { addressLine: "2 High Street", city: "Leeds", postcode: "LS1 4AP" };
const comment = (requestId: string, actorId: string) => ({
  ...org,
  requestId,
  actorId,
  type: "COMMENT" as const,
  body: "Hello",
});

const staff: ActorRole[] = ["OWNER", "MANAGER"];
const entry = { ...org, action: "test", entityType: "request", entityId: "request_1" };

const writes: [
  name: string,
  allowed: ActorRole[],
  write: (tx: Tx, me: string) => Promise<number>,
][] = [
  [
    "rename the organization",
    ["OWNER"],
    (tx) => many(tx.organization.updateMany({ where: { id: "org_a" }, data: { name: "New" } })),
  ],
  [
    "add a member",
    ["OWNER"],
    (tx) => one(tx.membership.create({ data: { ...org, userId: "outsider", role: "TENANT" } })),
  ],
  [
    "change a member's role",
    ["OWNER"],
    (tx) =>
      many(tx.membership.updateMany({ where: { userId: "tenant_2" }, data: { role: "OWNER" } })),
  ],
  [
    "remove a member",
    ["OWNER"],
    (tx) => many(tx.membership.deleteMany({ where: { userId: "tenant_2" } })),
  ],
  [
    "create a property",
    staff,
    (tx) => one(tx.property.create({ data: { ...org, name: "Three", ...address } })),
  ],
  [
    "update a property",
    staff,
    (tx) => many(tx.property.updateMany({ where: { id: "property_1" }, data: { name: "New" } })),
  ],
  [
    "delete a property",
    staff,
    (tx) => many(tx.property.deleteMany({ where: { id: "property_1" } })),
  ],
  [
    "create a unit",
    staff,
    (tx) => one(tx.unit.create({ data: { ...org, propertyId: "property_1", label: "9" } })),
  ],
  [
    "update a unit",
    staff,
    (tx) => many(tx.unit.updateMany({ where: { id: "unit_1" }, data: { label: "New" } })),
  ],
  ["delete a unit", staff, (tx) => many(tx.unit.deleteMany({ where: { id: "unit_1" } }))],
  [
    "create a lease",
    staff,
    (tx) =>
      one(
        tx.lease.create({
          data: { ...org, unitId: "unit_2", tenantId: "tenant_1", startDate: new Date() },
        }),
      ),
  ],
  [
    "update a lease",
    staff,
    (tx) => many(tx.lease.updateMany({ where: { id: "lease_1" }, data: { endDate: new Date() } })),
  ],
  ["delete a lease", staff, (tx) => many(tx.lease.deleteMany({ where: { id: "lease_1" } }))],
  [
    "raise a request for unit 1",
    ["OWNER", "MANAGER", "TENANT"],
    (tx, me) =>
      one(
        tx.maintenanceRequest.create({
          data: { ...request, unitId: "unit_1", createdById: me },
        }),
      ),
  ],
  [
    "update a request",
    staff,
    (tx) =>
      many(
        tx.maintenanceRequest.updateMany({
          where: { id: "request_1" },
          data: { status: "TRIAGED" },
        }),
      ),
  ],
  [
    "delete a request",
    [],
    (tx) => many(tx.maintenanceRequest.deleteMany({ where: { id: "request_1" } })),
  ],
  [
    "comment on request 1",
    ["OWNER", "MANAGER", "TENANT", "PARTNER"],
    (tx, me) => one(tx.requestEvent.create({ data: comment("request_1", me) })),
  ],
  [
    "edit history",
    [],
    (tx) => many(tx.requestEvent.updateMany({ where: { id: "event_1" }, data: { body: "x" } })),
  ],
  ["delete history", [], (tx) => many(tx.requestEvent.deleteMany({ where: { id: "event_1" } }))],
  [
    "approve a quote",
    staff,
    (tx, me) =>
      many(
        tx.quote.updateMany({
          where: { id: "quote_1" },
          data: { status: "APPROVED", decidedById: me, decidedAt: new Date() },
        }),
      ),
  ],
  [
    "change a quote's amount",
    [],
    (tx) => many(tx.quote.updateMany({ where: { id: "quote_1" }, data: { amount: 1 } })),
  ],
  ["delete a quote", [], (tx) => many(tx.quote.deleteMany({ where: { id: "quote_1" } }))],
  [
    "mark an invoice paid",
    [],
    (tx) => many(tx.invoice.updateMany({ where: { id: "invoice_1" }, data: { status: "PAID" } })),
  ],
  [
    "void an open invoice",
    ["OWNER", "MANAGER"],
    (tx) => many(tx.invoice.updateMany({ where: { id: "invoice_1" }, data: { status: "VOID" } })),
  ],
  [
    "mark a payment succeeded",
    [],
    (tx) =>
      many(tx.payment.updateMany({ where: { id: "payment_1" }, data: { status: "SUCCEEDED" } })),
  ],
  [
    "offer a visit time",
    ["PARTNER"],
    (tx, me) =>
      one(
        tx.visitSlot.create({
          data: {
            ...org,
            partnerId: me,
            startsAt: new Date("2031-02-01T09:00:00Z"),
            endsAt: new Date("2031-02-01T10:00:00Z"),
          },
        }),
      ),
  ],
  [
    "withdraw an unbooked time",
    ["PARTNER"],
    (tx) => many(tx.visitSlot.deleteMany({ where: { id: "slot_free" } })),
  ],
  [
    "move a visit time",
    [],
    (tx) =>
      many(tx.visitSlot.updateMany({ where: { id: "slot_free" }, data: { startsAt: new Date() } })),
  ],
  [
    "add to the audit log",
    ["OWNER", "MANAGER", "TENANT", "PARTNER"],
    (tx, me) => many(tx.auditLog.createMany({ data: [{ ...entry, actorId: me }] })),
  ],
  [
    "add to the audit log in another's name",
    [],
    (tx) => many(tx.auditLog.createMany({ data: [{ ...entry, actorId: "nobody" }] })),
  ],
  [
    "edit the audit log",
    [],
    (tx) => many(tx.auditLog.updateMany({ where: { id: "audit_a" }, data: { action: "x" } })),
  ],
  [
    "delete from the audit log",
    [],
    (tx) => many(tx.auditLog.deleteMany({ where: { id: "audit_a" } })),
  ],
];

describe("write matrix", () => {
  const cases = writes.flatMap(([name, allowed, write]) =>
    roles.map((role) => ({ name, role, write, expected: allowed.includes(role) })),
  );

  it.each(cases)("$role may $name: $expected", async ({ role, write, expected }) => {
    const me = actors[role];
    await expect(attempt(me, (tx) => write(tx, me))).resolves.toBe(expected);
  });
});

describe("boundaries", () => {
  const raise = (userId: string, data: Partial<Prisma.MaintenanceRequestUncheckedCreateInput>) =>
    attempt(userId, (tx) =>
      one(
        tx.maintenanceRequest.create({
          data: { ...request, unitId: "unit_1", createdById: userId, ...data },
        }),
      ),
    );

  it("limits what a tenant can put on a new request", async () => {
    await expect(raise("tenant_1", { unitId: "unit_2" })).resolves.toBe(false);
    await expect(raise("tenant_1", { createdById: "tenant_2" })).resolves.toBe(false);
    await expect(raise("tenant_1", { partnerId: "partner_1" })).resolves.toBe(false);
    await expect(raise("tenant_1", { status: "APPROVED" })).resolves.toBe(false);
  });

  it("stops a former tenant raising requests", async () => {
    await expect(raise("former_tenant", { unitId: "unit_2" })).resolves.toBe(false);
  });

  it.each(["tenant_1", "partner_1"])("stops %s commenting on an unrelated request", async (me) => {
    const write = (tx: Tx) => one(tx.requestEvent.create({ data: comment("request_2", me) }));
    await expect(attempt(me, write)).resolves.toBe(false);
  });

  it("stops anyone commenting in another person's name", async () => {
    const write = (tx: Tx) =>
      one(tx.requestEvent.create({ data: comment("request_1", "tenant_1") }));
    await expect(attempt("owner_a", write)).resolves.toBe(false);
  });

  it.each(["tenant_1", "partner_1"])("stops %s recording a status change", async (me) => {
    const write = (tx: Tx) =>
      one(
        tx.requestEvent.create({
          data: { ...comment("request_1", me), type: "STATUS_CHANGE", toStatus: "DONE" },
        }),
      );
    await expect(attempt(me, write)).resolves.toBe(false);
  });

  it("stops staff writing into another organization", async () => {
    const create = (tx: Tx) =>
      one(tx.property.create({ data: { organizationId: "org_b", name: "X", ...address } }));
    const update = (tx: Tx) =>
      many(
        tx.maintenanceRequest.updateMany({
          where: { id: "request_b" },
          data: { status: "DONE" },
        }),
      );
    await expect(attempt("owner_a", create)).resolves.toBe(false);
    await expect(attempt("owner_a", update)).resolves.toBe(false);
  });

  it("shows nothing to a user who names an organization they do not belong to", async () => {
    await expect(as("owner_a", reads.request, "org_b")).resolves.toEqual([]);
    await expect(as("owner_a", reads.property, "org_b")).resolves.toEqual([]);
  });

  it("takes the role from the organization in context", async () => {
    await expect(as("dual", reads.request, "org_a")).resolves.toEqual([]);
    await expect(as("dual", reads.request, "org_b")).resolves.toEqual(["request_b"]);
  });

  it("shows no tenant rows without context, including after a transaction", async () => {
    await as("owner_a", reads.request);
    await expect(db.organization.findMany()).resolves.toEqual([]);
    await expect(db.maintenanceRequest.findMany()).resolves.toEqual([]);
  });
});

describe("database setup", () => {
  // Tables without row level security. Adding to this list needs a reason in docs/rls.md.
  const exempt = ["_prisma_migrations", "Account", "Session", "User", "VerificationToken"];

  it("has row level security on every other table", async () => {
    const unprotected = await owner.$queryRaw<{ name: string }[]>`
      SELECT c.relname AS name FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
        AND NOT c.relrowsecurity`;
    expect(unprotected.map((t) => t.name).filter((name) => !exempt.includes(name))).toEqual([]);
  });

  it("lets no temporary table stand in for a real one in a privileged function", async () => {
    // Without pg_temp named last, PostgreSQL looks there first, and anyone may create one.
    const open = await owner.$queryRaw<{ name: string }[]>`
      SELECT proname AS name FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace AND prosecdef
        AND NOT EXISTS (SELECT FROM unnest(proconfig) c WHERE c LIKE 'search_path=%, pg_temp')`;
    expect(open.map((f) => f.name)).toEqual([]);
  });

  it("connects the app as a role that cannot bypass it", async () => {
    const [role] = await db.$queryRaw<{ name: string; super: boolean; bypass: boolean }[]>`
      SELECT rolname AS name, rolsuper AS super, rolbypassrls AS bypass
      FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ name: "keyline_app", super: false, bypass: false });
  });
});

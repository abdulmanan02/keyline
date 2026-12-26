import { PrismaClient, type Prisma, type RequestStatus } from "@prisma/client";

// Extra Acme data for a demo: a request at each stage of the work. Run after the seed, with
// `pnpm db:seed:demo`. Safe to run again; only the free visit times move.
const datasourceUrl = process.env.DIRECT_DATABASE_URL;
if (!datasourceUrl) throw new Error("DIRECT_DATABASE_URL is required to seed");
const db = new PrismaClient({ datasourceUrl });

const organizationId = "org_acme";
const unitId = "unit_acme_1";
const tenantId = "user_acme_tenant";
const managerId = "user_acme_manager";
const partnerId = "user_acme_partner";

/** `days` from today at `hour` UTC. */
function at(days: number, hour: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
}

type Demo = {
  key: string;
  title: string;
  description: string;
  category: Prisma.MaintenanceRequestUncheckedCreateInput["category"];
  status: RequestStatus;
  pence?: number;
  paid?: boolean;
};

const demos: Demo[] = [
  {
    key: "lock",
    title: "Front door lock sticks",
    description: "The key turns only after several tries.",
    category: "OTHER",
    status: "NEW",
  },
  {
    key: "radiator",
    title: "Bedroom radiator stays cold",
    description: "Other radiators are warm. Bled it, no change.",
    category: "HEATING",
    status: "QUOTED",
    pence: 18500,
  },
  {
    key: "oven",
    title: "Oven does not heat",
    description: "Lights come on but it never gets warm.",
    category: "APPLIANCE",
    status: "APPROVED",
    pence: 9400,
  },
  {
    key: "socket",
    title: "Scorch mark on kitchen socket",
    description: "Black mark around the socket by the kettle.",
    category: "ELECTRICAL",
    status: "SCHEDULED",
    pence: 12000,
    paid: true,
  },
  {
    key: "gutter",
    title: "Gutter overflowing above the door",
    description: "Water pours over the front step when it rains.",
    category: "STRUCTURAL",
    status: "DONE",
    pence: 15250,
    paid: true,
  },
];

async function seedRequest({ key, pence, paid, status, ...fields }: Demo) {
  const id = `request_demo_${key}`;
  if (await db.maintenanceRequest.findUnique({ where: { id } })) return;

  await db.maintenanceRequest.create({
    data: {
      ...fields,
      id,
      organizationId,
      unitId,
      createdById: tenantId,
      partnerId: status === "NEW" ? null : partnerId,
      status,
      slaDueAt: status === "DONE" ? null : at(5, 17),
      events: {
        create: [
          { actorId: tenantId, type: "STATUS_CHANGE", toStatus: "NEW" },
          ...(status === "NEW"
            ? []
            : [
                {
                  actorId: managerId,
                  type: "STATUS_CHANGE" as const,
                  fromStatus: "NEW" as const,
                  toStatus: status,
                },
              ]),
        ],
      },
    },
  });
  if (!pence) return;

  const approved = status !== "QUOTED";
  const quote = await db.quote.create({
    data: {
      organizationId,
      requestId: id,
      partnerId,
      amount: pence,
      status: approved ? "APPROVED" : "PENDING",
      decidedAt: approved ? new Date() : null,
      decidedById: approved ? managerId : null,
    },
  });
  if (!approved) return;

  const invoice = await db.invoice.create({
    data: {
      organizationId,
      requestId: id,
      quoteId: quote.id,
      amount: pence,
      currency: "GBP",
      status: paid ? "PAID" : "OPEN",
      paidAt: paid ? new Date() : null,
    },
  });
  if (paid) {
    await db.payment.create({
      data: {
        organizationId,
        invoiceId: invoice.id,
        stripePaymentIntentId: `pi_demo_${key}`,
        status: "SUCCEEDED",
      },
    });
  }
}

async function seedVisits() {
  await db.visitSlot.deleteMany({ where: { id: { startsWith: "slot_demo_free_" } } });
  const slot = (id: string, days: number, hour: number) => ({
    id,
    organizationId,
    partnerId,
    startsAt: at(days, hour),
    endsAt: at(days, hour + 1),
  });
  await db.visitSlot.createMany({
    data: [1, 2, 3].map((days) => slot(`slot_demo_free_${days}`, days, 9)),
    // Also skips a time the partner has since filled.
    skipDuplicates: true,
  });
  await db.visitSlot.createMany({
    data: [{ ...slot("slot_demo_socket", 2, 14), requestId: "request_demo_socket" }],
    skipDuplicates: true,
  });
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed a production database");
  }
  for (const demo of demos) await seedRequest(demo);
  await seedVisits();
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

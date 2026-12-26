import type { PrismaClient, Role } from "@prisma/client";

// Two organizations. In A: two tenants, two partners, a former tenant, and "dual", who is a partner
// in A and the owner of nothing there, but owns B. "outsider" belongs to nothing.
const memberships: [userId: string, organizationId: string, role: Role][] = [
  ["owner_a", "org_a", "OWNER"],
  ["manager_a", "org_a", "MANAGER"],
  ["tenant_1", "org_a", "TENANT"],
  ["tenant_2", "org_a", "TENANT"],
  ["former_tenant", "org_a", "TENANT"],
  ["partner_1", "org_a", "PARTNER"],
  ["partner_2", "org_a", "PARTNER"],
  ["dual", "org_a", "PARTNER"],
  ["dual", "org_b", "OWNER"],
  ["tenant_b", "org_b", "TENANT"],
];

export async function loadFixtures(owner: PrismaClient) {
  await owner.$executeRaw`TRUNCATE "Organization", "User", "WebhookEvent", "Job", "RateLimit" CASCADE`;

  await owner.organization.createMany({
    data: [
      { id: "org_a", name: "A", slug: "a" },
      { id: "org_b", name: "B", slug: "b" },
    ],
  });
  const userIds = [...new Set(memberships.map(([userId]) => userId)), "outsider"];
  await owner.user.createMany({ data: userIds.map((id) => ({ id, email: `${id}@fixture.test` })) });
  await owner.membership.createMany({
    data: memberships.map(([userId, organizationId, role]) => ({ userId, organizationId, role })),
  });

  const address = { addressLine: "1 High Street", city: "Leeds", postcode: "LS1 4AP" };
  await owner.property.createMany({
    data: [
      { id: "property_1", organizationId: "org_a", name: "One", ...address },
      { id: "property_2", organizationId: "org_a", name: "Two", ...address },
      { id: "property_b", organizationId: "org_b", name: "B", ...address },
    ],
  });
  await owner.unit.createMany({
    data: [
      { id: "unit_1", organizationId: "org_a", propertyId: "property_1", label: "1" },
      { id: "unit_2", organizationId: "org_a", propertyId: "property_2", label: "2" },
      { id: "unit_b", organizationId: "org_b", propertyId: "property_b", label: "1" },
    ],
  });

  const startDate = new Date("2020-01-01");
  await owner.lease.createMany({
    data: [
      { id: "lease_1", organizationId: "org_a", unitId: "unit_1", tenantId: "tenant_1", startDate },
      { id: "lease_2", organizationId: "org_a", unitId: "unit_2", tenantId: "tenant_2", startDate },
      {
        id: "lease_former",
        organizationId: "org_a",
        unitId: "unit_2",
        tenantId: "former_tenant",
        startDate,
        endDate: new Date("2020-12-31"),
      },
      { id: "lease_b", organizationId: "org_b", unitId: "unit_b", tenantId: "tenant_b", startDate },
    ],
  });

  const text = { title: "Leak", description: "Leaking", category: "PLUMBING" as const };
  await owner.maintenanceRequest.createMany({
    data: [
      {
        id: "request_1",
        organizationId: "org_a",
        unitId: "unit_1",
        createdById: "tenant_1",
        partnerId: "partner_1",
        ...text,
      },
      {
        id: "request_2",
        organizationId: "org_a",
        unitId: "unit_2",
        createdById: "tenant_2",
        partnerId: "partner_2",
        ...text,
      },
      {
        id: "request_b",
        organizationId: "org_b",
        unitId: "unit_b",
        createdById: "tenant_b",
        ...text,
      },
    ],
  });
  await owner.quote.createMany({
    data: [
      { id: "quote_1", organizationId: "org_a", requestId: "request_1", partnerId: "partner_1" },
      { id: "quote_2", organizationId: "org_a", requestId: "request_2", partnerId: "partner_2" },
      { id: "quote_b", organizationId: "org_b", requestId: "request_b", partnerId: "dual" },
    ].map((quote) => ({ ...quote, amount: 10_000 })),
  });
  await owner.invoice.createMany({
    data: [
      { id: "invoice_1", organizationId: "org_a", requestId: "request_1", quoteId: "quote_1" },
      { id: "invoice_2", organizationId: "org_a", requestId: "request_2", quoteId: "quote_2" },
    ].map((invoice) => ({ ...invoice, amount: 10_000, currency: "GBP" })),
  });
  await owner.payment.create({
    data: {
      id: "payment_1",
      organizationId: "org_a",
      invoiceId: "invoice_1",
      stripePaymentIntentId: "pi_fixture_1",
    },
  });
  const slot = (id: string, partnerId: string, day: number, requestId?: string) => ({
    id,
    organizationId: id === "slot_b" ? "org_b" : "org_a",
    partnerId,
    requestId,
    startsAt: new Date(Date.UTC(2031, 0, day, 9)),
    endsAt: new Date(Date.UTC(2031, 0, day, 10)),
  });
  await owner.visitSlot.createMany({
    data: [
      slot("slot_free", "partner_1", 1),
      slot("slot_booked", "partner_2", 2, "request_2"),
      slot("slot_b", "dual", 3),
    ],
  });
  await owner.auditLog.createMany({
    data: ["a", "b"].map((key) => ({
      id: `audit_${key}`,
      organizationId: `org_${key}`,
      action: "request.created",
      entityType: "request",
      entityId: "x",
    })),
  });
  await owner.requestEvent.createMany({
    data: [
      { id: "event_1", organizationId: "org_a", requestId: "request_1", type: "COMMENT" },
      { id: "event_2", organizationId: "org_a", requestId: "request_2", type: "COMMENT" },
      { id: "event_b", organizationId: "org_b", requestId: "request_b", type: "COMMENT" },
    ],
  });
}

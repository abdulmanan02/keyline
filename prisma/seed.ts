import { PrismaClient, type Role } from "@prisma/client";

// Fixed ids and dates so demos and tests can rely on the data. Safe to run twice.
// Runs as the table owner, which row level security does not restrict.
const datasourceUrl = process.env.DIRECT_DATABASE_URL;
if (!datasourceUrl) throw new Error("DIRECT_DATABASE_URL is required to seed");
const db = new PrismaClient({ datasourceUrl });

const organizations = [
  { key: "acme", name: "Acme Property Management", city: "Leeds", postcode: "LS1 4AP" },
  { key: "birch", name: "Birch Lettings", city: "Bristol", postcode: "BS1 5TR" },
];

// Numbers Ofcom reserves for fiction. Only tenants send messages, so only they have one.
const tenantPhones: Record<string, string> = {
  acme: "+447700900001",
  birch: "+447700900002",
};

const roles: Role[] = ["OWNER", "MANAGER", "TENANT", "PARTNER"];

async function seedOrganization({ key, name, city, postcode }: (typeof organizations)[number]) {
  const organizationId = `org_${key}`;
  await db.organization.upsert({
    where: { id: organizationId },
    update: {},
    create: { id: organizationId, name, slug: key },
  });

  for (const role of roles) {
    const label = role.toLowerCase();
    const userId = `user_${key}_${label}`;
    const phone = role === "TENANT" ? tenantPhones[key] : null;
    await db.user.upsert({
      where: { id: userId },
      update: { phone },
      create: { id: userId, email: `${label}@${key}.test`, name: `${name} ${label}`, phone },
    });
    await db.membership.upsert({
      where: { userId_organizationId: { userId, organizationId } },
      update: {},
      create: { userId, organizationId, role },
    });
  }

  const propertyId = `property_${key}`;
  await db.property.upsert({
    where: { id: propertyId },
    update: {},
    create: {
      id: propertyId,
      organizationId,
      name: `${city} Court`,
      addressLine: "1 High Street",
      city,
      postcode,
    },
  });

  const unitId = `unit_${key}_1`;
  await db.unit.upsert({
    where: { id: unitId },
    update: {},
    create: { id: unitId, organizationId, propertyId, label: "Flat 1" },
  });

  const tenantId = `user_${key}_tenant`;
  await db.lease.upsert({
    where: { id: `lease_${key}_1` },
    update: {},
    create: {
      id: `lease_${key}_1`,
      organizationId,
      unitId,
      tenantId,
      startDate: new Date("2026-01-01"),
    },
  });

  const requestId = `request_${key}_1`;
  await db.maintenanceRequest.upsert({
    where: { id: requestId },
    update: {},
    create: {
      id: requestId,
      organizationId,
      unitId,
      createdById: tenantId,
      title: "Kitchen tap is leaking",
      description: "Steady drip from the base of the tap, worse when hot water runs.",
      category: "PLUMBING",
      events: {
        create: { actorId: tenantId, type: "STATUS_CHANGE", toStatus: "NEW" },
      },
    },
  });
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed a production database");
  }
  for (const organization of organizations) await seedOrganization(organization);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

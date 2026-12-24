import { PrismaClient } from "@prisma/client";

// Gives the application role the password from DATABASE_URL, so no password lives in a migration.
const APP_ROLE = "keyline_app";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function main() {
  const appUrl = new URL(required("DATABASE_URL"));
  const password = decodeURIComponent(appUrl.password);
  if (appUrl.username !== APP_ROLE || !password) {
    throw new Error(`DATABASE_URL must use the ${APP_ROLE} role with a password`);
  }

  const owner = new PrismaClient({ datasourceUrl: required("DIRECT_DATABASE_URL") });
  try {
    // ALTER ROLE takes no bind parameters, so let PostgreSQL quote the literal.
    const [row] = await owner.$queryRaw<{ statement: string }[]>`
      SELECT format('ALTER ROLE keyline_app LOGIN PASSWORD %L', ${password}::text) AS statement`;
    await owner.$executeRawUnsafe(row.statement);
  } finally {
    await owner.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

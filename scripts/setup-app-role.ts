import { PrismaClient } from "@prisma/client";

// Gives the application roles the passwords from their URLs, so no password lives in a migration.
const ROLES = [
  ["DATABASE_URL", "keyline_app"],
  ["WORKER_DATABASE_URL", "keyline_worker"],
] as const;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function main() {
  const owner = new PrismaClient({ datasourceUrl: required("DIRECT_DATABASE_URL") });
  try {
    for (const [variable, role] of ROLES) {
      const url = new URL(required(variable));
      const password = decodeURIComponent(url.password);
      // Supabase's pooler adds the project to the name: "keyline_app.<project>".
      if (url.username.split(".")[0] !== role || !password) {
        throw new Error(`${variable} must use the ${role} role with a password`);
      }
      // ALTER ROLE takes no bind parameters, so let PostgreSQL quote the values.
      const [row] = await owner.$queryRaw<{ statement: string }[]>`
        SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', ${role}::text, ${password}::text)
          AS statement`;
      await owner.$executeRawUnsafe(row.statement);
    }
  } finally {
    await owner.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

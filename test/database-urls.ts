import { existsSync } from "node:fs";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

function toTestUrl(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required to run integration tests`);
  const url = new URL(value);
  // The tests wipe the database, so they only ever touch a local one with a _test suffix.
  if (!LOCAL_HOSTS.includes(url.hostname)) throw new Error(`${name} must point at a local server`);
  if (!url.pathname.endsWith("_test")) url.pathname = `${url.pathname}_test`;
  return url.toString();
}

export function testDatabaseUrls() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  return {
    appUrl: toTestUrl("DATABASE_URL"),
    workerUrl: toTestUrl("WORKER_DATABASE_URL"),
    ownerUrl: toTestUrl("DIRECT_DATABASE_URL"),
  };
}

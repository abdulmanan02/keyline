import { existsSync } from "node:fs";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

function toTestUrl(name: string, suffix: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required to run the tests`);
  const url = new URL(value);
  // The tests wipe the database, so they only ever touch a local one with their own suffix.
  if (!LOCAL_HOSTS.includes(url.hostname)) throw new Error(`${name} must point at a local server`);
  if (!url.pathname.endsWith(suffix)) url.pathname = `${url.pathname}${suffix}`;
  return url.toString();
}

export function testDatabaseUrls(suffix = "_test") {
  if (existsSync(".env")) process.loadEnvFile(".env");
  return {
    appUrl: toTestUrl("DATABASE_URL", suffix),
    workerUrl: toTestUrl("WORKER_DATABASE_URL", suffix),
    ownerUrl: toTestUrl("DIRECT_DATABASE_URL", suffix),
  };
}

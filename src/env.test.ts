import { readFileSync } from "node:fs";
import { parseEnv as readEnvFile } from "node:util";

import { describe, expect, it } from "vitest";

import { parseEnv, parseStorageEnv } from "./env";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  APP_URL: "http://localhost:3000",
  WORKER_DATABASE_URL: "postgresql://worker:pass@localhost:5432/db",
  STRIPE_WEBHOOK_SECRET: "whsec_local_development_only",
  CRON_SECRET: "a-long-cron-secret",
  INBOUND_WEBHOOK_SECRET: "a-long-inbound-secret",
  AUTH_SECRET: "x".repeat(32),
  EMAIL_SERVER_HOST: "localhost",
  EMAIL_SERVER_PORT: "1025",
  EMAIL_FROM: "no-reply@keyline.test",
  S3_ENDPOINT: "http://localhost:8333",
  S3_REGION: "us-east-1",
  S3_BUCKET: "keyline",
  S3_ACCESS_KEY_ID: "key",
  S3_SECRET_ACCESS_KEY: "secret",
};

describe("parseEnv", () => {
  it("accepts a complete config and coerces the port", () => {
    expect(parseEnv(valid).EMAIL_SERVER_PORT).toBe(1025);
  });

  it("names the variable that is wrong", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: "nope" })).toThrow(/DATABASE_URL/);
  });

  it("treats empty GitHub credentials as unset", () => {
    expect(parseEnv({ ...valid, AUTH_GITHUB_ID: "", AUTH_GITHUB_SECRET: "" })).toMatchObject({
      AUTH_GITHUB_ID: undefined,
    });
  });

  it("takes a preview deployment's own address when APP_URL is unset", () => {
    const preview = { ...valid, APP_URL: "", VERCEL_URL: "keyline-abc.vercel.app" };
    const secrets = { STRIPE_WEBHOOK_SECRET: "whsec_a_real_looking_secret" };
    expect(parseEnv({ ...preview, ...secrets, VERCEL_ENV: "preview" }).APP_URL).toBe(
      "https://keyline-abc.vercel.app",
    );
    expect(() => parseEnv({ ...preview, ...secrets, VERCEL_ENV: "production" })).toThrow(/APP_URL/);
  });

  it("accepts .env.example on localhost, and none of its secrets anywhere else", () => {
    const example = readEnvFile(readFileSync(".env.example", "utf8"));
    expect(() => parseEnv(example)).not.toThrow();

    const secrets = Object.keys(example).filter(
      (name) => ["AUTH_SECRET", "CRON_SECRET"].includes(name) || name.endsWith("_WEBHOOK_SECRET"),
    );
    expect(secrets).toHaveLength(4);
    for (const name of secrets) {
      const deployed = { ...valid, APP_URL: "https://keyline.example" };
      const real = Object.fromEntries(secrets.map((s) => [s, `${"r".repeat(40)}`]));
      expect(() => parseEnv({ ...deployed, ...real })).not.toThrow();
      expect(() => parseEnv({ ...deployed, ...real, [name]: example[name] })).toThrow(name);
    }
  });

  it("needs only the storage settings to set storage up", () => {
    const { APP_URL, S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } =
      valid;
    const storage = {
      APP_URL,
      S3_ENDPOINT,
      S3_REGION,
      S3_BUCKET,
      S3_ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY,
    };
    expect(parseStorageEnv(storage)).toEqual(storage);
    expect(() => parseStorageEnv({ ...storage, S3_BUCKET: "" })).toThrow(/S3_BUCKET/);
  });

  it("leaves demo sign-in off unless asked", () => {
    expect(parseEnv(valid).DEMO_LOGINS).toBe(false);
    expect(parseEnv({ ...valid, DEMO_LOGINS: "true" }).DEMO_LOGINS).toBe(true);
    expect(() => parseEnv({ ...valid, DEMO_LOGINS: "yes" })).toThrow(/DEMO_LOGINS/);
  });

  it("refuses live Stripe keys", () => {
    expect(() =>
      parseEnv({
        ...valid,
        STRIPE_SECRET_KEY: "sk_live_x",
        NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_x",
      }),
    ).toThrow(/test keys/);
  });

  it("rejects half-configured GitHub sign-in", () => {
    expect(() => parseEnv({ ...valid, AUTH_GITHUB_ID: "id" })).toThrow(/AUTH_GITHUB/);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

import { createMailer, createResendMailer } from "./mailer";
import type { Env } from "../../env";

const email = {
  to: "someone@example.test",
  subject: "Hello",
  html: "<p>Hi</p>",
  text: "Hi",
  attachments: [{ filename: "visit.ics", contentType: "text/calendar", content: "BEGIN" }],
};

function stubResend(status: number, body: unknown) {
  const fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("createResendMailer", () => {
  it("sends attachments as base64, with an idempotency key", async () => {
    const fetch = stubResend(200, { id: "email_1" });
    await createResendMailer("re_test", "Keyline <no-reply@example.test>").send(email, "key-1");

    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe("https://api.resend.com/emails");
    expect(new Headers(init.headers).get("Idempotency-Key")).toBe("key-1");
    const [attachment] = JSON.parse(init.body).attachments;
    expect(attachment.content).toBe(Buffer.from("BEGIN").toString("base64"));
    expect(attachment.filename).toBe("visit.ics");
  });

  it("throws when Resend refuses, so the job is retried", async () => {
    stubResend(422, { name: "validation_error", message: "Invalid from address" });
    await expect(createResendMailer("re_test", "nope").send(email, "key-2")).rejects.toThrow(
      "Invalid from address",
    );
  });
});

describe("createMailer", () => {
  const env = { RESEND_API_KEY: "re_test", EMAIL_FROM: "Keyline <no-reply@keyline.example>" };
  const send = (APP_URL: string, to: string) =>
    createMailer({ ...env, APP_URL } as Env).send({ ...email, to }, "key");

  it("sends nothing to the demo accounts once deployed, as nobody could receive it", async () => {
    const fetch = stubResend(200, { id: "email_1" });
    await send("https://keyline.example.com", "owner@acme.test");
    expect(fetch).not.toHaveBeenCalled();

    await send("https://keyline.example.com", "someone@gmail.com");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sends to any address on a developer's machine", async () => {
    const fetch = stubResend(200, { id: "email_1" });
    await send("http://localhost:3000", "owner@acme.test");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

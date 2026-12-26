import { describe, expect, it } from "vitest";

import { smtpOptions } from "./smtp";
import type { Env } from "../../env";

const env = (extra: Partial<Env>) => ({ EMAIL_SERVER_HOST: "mail", ...extra }) as Env;

describe("smtpOptions", () => {
  it("sends no credentials to a local mail catcher", () => {
    expect(smtpOptions(env({ EMAIL_SERVER_PORT: 1025 }))).toEqual({
      host: "mail",
      port: 1025,
      secure: false,
    });
  });

  it("signs in, over TLS on port 465", () => {
    const options = smtpOptions(
      env({ EMAIL_SERVER_PORT: 465, EMAIL_SERVER_USER: "resend", EMAIL_SERVER_PASSWORD: "key" }),
    );
    expect(options).toMatchObject({ secure: true, auth: { user: "resend", pass: "key" } });
  });
});

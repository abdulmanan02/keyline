import { expect, type Browser, type Page } from "@playwright/test";

import { APP_URL, MAIL_URL } from "./env";

type Found = { messages: { ID: string; Created: string }[] };

/** Sign in as a seeded user the way they would: by the link in the email. */
export async function signIn(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/signin");
  const since = Date.now();
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /sign-in link/ }).click();
  await page.waitForURL(/verify-request/);

  let link: string | undefined;
  await expect
    .poll(async () => {
      const found = await fetch(`${MAIL_URL}/api/v1/search?query=to:${email}`);
      const { messages } = (await found.json()) as Found;
      // Allow for the mail server's clock being a little behind.
      const fresh = messages.find((m) => Date.parse(m.Created) >= since - 2000);
      if (!fresh) return undefined;
      const message = await fetch(`${MAIL_URL}/api/v1/message/${fresh.ID}`);
      const { Text } = (await message.json()) as { Text: string };
      link = Text.split(/\s+/).find((word) => word.startsWith(`${APP_URL}/api/auth/`));
      return link;
    })
    .toBeTruthy();

  await page.goto(link!);
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  return page;
}

/** The quick way in, for tests about something else. The seeded Acme accounts only. */
export async function demoSignIn(browser: Browser, role: "manager" | "tenant" | "partner") {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/signin");
  await page.getByRole("button", { name: `Sign in as ${role}` }).click();
  await expect(page.getByText(`Signed in as ${role}@acme.test`)).toBeVisible();
  return page;
}

export const see = (page: Page, text: string | RegExp) =>
  expect(page.getByText(text).first()).toBeVisible();

export async function raiseRequest(page: Page, title: string, photo?: Buffer) {
  await page.goto("/requests/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("What is wrong?").fill("Boiler shows error F28.");
  await page.getByLabel("Category").selectOption("HEATING");
  if (photo) {
    await page
      .getByLabel(/Photos/)
      .setInputFiles({ name: "fault.png", mimeType: "image/png", buffer: photo });
  }
  await page.getByRole("button", { name: "Send request" }).click();
  await page.waitForURL(/\/requests\/(?!new)\w+$/);
  return page.url();
}

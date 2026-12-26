import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { ensurePaymentIntent, type InTransaction } from "./payments";
import { decideQuote } from "./quotes";
import { transitionRequest } from "./requests";
import { asActor, disconnect, fixtureActors, owner } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";
import { simulatedGateway } from "../lib/payments/gateway";

const { manager, tenant } = fixtureActors;
const inTransaction: InTransaction = (run) => asActor(manager, run);

beforeAll(async () => {
  await loadFixtures(owner);
  await owner.invoice.deleteMany();
  await owner.maintenanceRequest.update({
    where: { id: "request_1" },
    data: { status: "QUOTED" },
  });
});
afterAll(disconnect);

describe("invoices", () => {
  it("are raised when a quote is approved", async () => {
    await asActor(manager, (tx) =>
      decideQuote(tx, manager, { quoteId: "quote_1", decision: "approve" }),
    );
    const invoice = await owner.invoice.findUniqueOrThrow({ where: { quoteId: "quote_1" } });
    expect(invoice).toMatchObject({ amount: 10_000, currency: "GBP", status: "OPEN" });
  });

  it("get exactly one PaymentIntent however often it is asked for", async () => {
    const { id } = await owner.invoice.findUniqueOrThrow({ where: { quoteId: "quote_1" } });
    const create = vi.spyOn(simulatedGateway, "createPaymentIntent");

    const first = await ensurePaymentIntent(inTransaction, manager, simulatedGateway, id);
    const second = await ensurePaymentIntent(inTransaction, manager, simulatedGateway, id);

    expect(second).toBe(first);
    expect(create).toHaveBeenCalledTimes(1);
    expect(await owner.payment.count({ where: { invoiceId: id } })).toBe(1);
  });

  it("are voided when the work is cancelled, and can no longer be paid", async () => {
    await asActor(manager, (tx) => transitionRequest(tx, manager, "request_1", "CANCELLED"));

    const invoice = await owner.invoice.findUniqueOrThrow({ where: { quoteId: "quote_1" } });
    expect(invoice.status).toBe("VOID");
    await expect(
      ensurePaymentIntent(inTransaction, manager, simulatedGateway, invoice.id),
    ).rejects.toThrow("not open");
    await expect(
      owner.auditLog.findFirst({ where: { action: "invoice.voided", entityId: invoice.id } }),
    ).resolves.not.toBeNull();
  });

  it("are hidden from tenants", async () => {
    await expect(asActor(tenant, (tx) => tx.invoice.findMany())).resolves.toEqual([]);
    await expect(asActor(tenant, (tx) => tx.payment.findMany())).resolves.toEqual([]);
  });
});

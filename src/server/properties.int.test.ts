import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createProperty, createUnit, deleteUnit, updateProperty } from "./properties";
import { asActor, disconnect, fixtureActors, owner } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";

const { manager, tenant } = fixtureActors;
const input = { name: "Three", addressLine: "3 High Street", city: "Leeds", postcode: "LS1" };

beforeAll(() => loadFixtures(owner));
afterAll(disconnect);

describe("properties", () => {
  it("lets a manager add a property and a unit", async () => {
    const property = await asActor(manager, (tx) => createProperty(tx, manager, input));
    const unit = await asActor(manager, (tx) =>
      createUnit(tx, manager, property.id, { label: "1" }),
    );
    expect(unit.organizationId).toBe("org_a");
  });

  it("is refused by the database for a tenant", async () => {
    await expect(asActor(tenant, (tx) => createProperty(tx, tenant, input))).rejects.toThrow(
      /row-level security/,
    );
  });

  it("explains a duplicate unit label", async () => {
    const add = asActor(manager, (tx) => createUnit(tx, manager, "property_1", { label: "1" }));
    await expect(add).rejects.toThrow("already has a unit");
  });

  it("does not reach another organization's property", async () => {
    const update = asActor(manager, (tx) => updateProperty(tx, manager, "property_b", input));
    await expect(update).rejects.toThrow("Property not found");
  });

  it("keeps a unit that has history", async () => {
    const remove = asActor(manager, (tx) => deleteUnit(tx, manager, "unit_1"));
    await expect(remove).rejects.toThrow("cannot be removed");
  });
});

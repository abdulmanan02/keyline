import { beforeEach, describe, expect, it, vi } from "vitest";

import { auth } from "@/auth";

import { ForbiddenError, guardErrorResponse, requireRole, UnauthorizedError } from "./guards";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
const { findUnique, withRls } = vi.hoisted(() => ({ findUnique: vi.fn(), withRls: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $withRls: withRls } }));

const authMock = vi.mocked(auth as unknown as () => Promise<unknown>);

describe("requireRole", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    authMock.mockResolvedValue({ user: { id: "u1" } });
    findUnique.mockResolvedValue({ role: "MANAGER" });
    withRls.mockImplementation((_context: unknown, run: (tx: unknown) => unknown) =>
      run({ membership: { findUnique } }),
    );
  });

  it("returns the context when the role is allowed", async () => {
    await expect(requireRole("org", ["OWNER", "MANAGER"])).resolves.toEqual({
      userId: "u1",
      organizationId: "org",
      role: "MANAGER",
    });
    expect(withRls).toHaveBeenCalledWith(
      { userId: "u1", organizationId: "org" },
      expect.any(Function),
    );
    expect(findUnique).toHaveBeenCalledWith({
      where: { userId_organizationId: { userId: "u1", organizationId: "org" } },
    });
  });

  it("rejects a signed-out caller", async () => {
    authMock.mockResolvedValue(null);
    await expect(requireRole("org", ["OWNER"])).rejects.toThrow(UnauthorizedError);
  });

  it("rejects a role that is not listed", async () => {
    await expect(requireRole("org", ["OWNER"])).rejects.toThrow(ForbiddenError);
  });

  it("rejects a user from another organization", async () => {
    findUnique.mockResolvedValue(null);
    await expect(requireRole("other", ["MANAGER"])).rejects.toThrow(ForbiddenError);
  });

  it("rejects an empty organization id without querying", async () => {
    await expect(requireRole("", ["MANAGER"])).rejects.toThrow(ForbiddenError);
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe("guardErrorResponse", () => {
  it("maps guard errors to their status", () => {
    expect(guardErrorResponse(new ForbiddenError("no")).status).toBe(403);
    expect(guardErrorResponse(new UnauthorizedError("no")).status).toBe(401);
  });

  it("rethrows unrelated errors", () => {
    expect(() => guardErrorResponse(new Error("boom"))).toThrow("boom");
  });
});

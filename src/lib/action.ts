import { z } from "zod";

import { DomainError } from "@/lib/errors";
import { ForbiddenError, UnauthorizedError } from "@/lib/guards";

export type ActionState = { error?: string };

/**
 * Turns expected failures into a message for the form. Anything else, including Next's redirect
 * signal, is rethrown.
 */
export async function runAction(run: () => Promise<void>): Promise<ActionState> {
  try {
    await run();
    return {};
  } catch (error) {
    if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? "Invalid input" };
    if (
      error instanceof DomainError ||
      error instanceof ForbiddenError ||
      error instanceof UnauthorizedError
    ) {
      return { error: error.message };
    }
    throw error;
  }
}

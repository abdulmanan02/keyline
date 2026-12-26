import { z } from "zod";

import { idSchema } from "./ids";

// A keyset cursor: the sort key of the last row on the previous page.
const cursorSchema = z.tuple([z.iso.datetime(), idSchema]);

export type Cursor = { createdAt: Date; id: string };

export function encodeCursor({ createdAt, id }: Cursor) {
  return Buffer.from(JSON.stringify([createdAt.toISOString(), id])).toString("base64url");
}

/** Returns null for a missing or damaged cursor, which callers treat as the first page. */
export function decodeCursor(value: string | undefined): Cursor | null {
  if (!value) return null;
  try {
    const parsed = cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString()));
    return { createdAt: new Date(parsed[0]), id: parsed[1] };
  } catch {
    return null;
  }
}

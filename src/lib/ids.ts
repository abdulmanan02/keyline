import { z } from "zod";

/**
 * The shape of every id in the database. Check ids that arrive in a URL: some characters, such as
 * a null byte, are an error to PostgreSQL rather than simply an id that does not exist.
 */
export const idSchema = z.string().regex(/^[\w-]{1,64}$/);

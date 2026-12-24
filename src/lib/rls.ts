import { Prisma } from "@prisma/client";
import { z } from "zod";

const contextSchema = z.object({
  userId: z.string().min(1),
  organizationId: z.string().min(1).optional(),
});

export type RlsContext = z.infer<typeof contextSchema>;

/**
 * Adds `$withRls`, which runs queries in a transaction carrying the settings that the row level
 * security policies read. Use only the `tx` passed in: queries made on the client itself have no
 * context, so they see no tenant rows.
 */
export const rlsExtension = Prisma.defineExtension((client) =>
  client.$extends({
    name: "rls",
    client: {
      $withRls<T>(
        context: RlsContext,
        run: (tx: Prisma.TransactionClient) => Promise<T>,
      ): Promise<T> {
        const { userId, organizationId = "" } = contextSchema.parse(context);
        return client.$transaction(async (tx) => {
          // set_config(..., true) is SET LOCAL with bind parameters: it ends with the transaction,
          // so nothing leaks to the next user of a pooled connection.
          await tx.$executeRaw`SELECT
            set_config('app.current_user_id', ${userId}, true),
            set_config('app.current_org_id', ${organizationId}, true)`;
          // The extended client's transaction type does not line up with the generated one, although
          // it is the same object with the same model methods.
          return run(tx as unknown as Prisma.TransactionClient);
        });
      },
    },
  }),
);

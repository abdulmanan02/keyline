export const REQUEST_ID_HEADER = "x-request-id";

/** Accept a caller's id only if it is plainly an id, so it cannot put junk into the logs. */
export function requestIdFrom(incoming: string | null) {
  return incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
}

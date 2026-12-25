/** A rule was broken in a way the user can be told about. */
export class DomainError extends Error {
  override name = "DomainError";
}

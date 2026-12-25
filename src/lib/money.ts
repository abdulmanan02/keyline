/** "125" or "125.50" to pence, or null if it is not a positive amount. */
export function parseAmount(input: string) {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const pence = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return pence > 0 ? pence : null;
}

export function formatMoney(minorUnits: number, currency: string) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(minorUnits / 100);
}

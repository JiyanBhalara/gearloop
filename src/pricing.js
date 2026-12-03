// The money rules for an order, with no Express or database code so they are easy to test.
// All amounts are whole cents.

export const DAMAGE_PROTECTION_CENTS = 500; // per rented item (policy: $5 per rental)
export const CREDIT_WINDOW_DAYS = 14; // policy: buy within 14 days of returning the rental

const DAY_MS = 24 * 60 * 60 * 1000;

// Rent-to-own: the rental fee comes off the price of buying the same item.
// It never goes below zero: the credit is capped at the price of what is being bought.
export const creditFor = (rentLine, buyLine) =>
  Math.min(rentLine.unitPriceCents * rentLine.quantity, buyLine.unitPriceCents * buyLine.quantity);

export const creditExpiresAt = (returnedAt) => new Date(new Date(returnedAt).getTime() + CREDIT_WINDOW_DAYS * DAY_MS);

// A rental only earns credit once staff mark it returned, and only for CREDIT_WINDOW_DAYS after that.
export const isCreditActive = (returnedAt, now = new Date()) =>
  returnedAt != null && now.getTime() < creditExpiresAt(returnedAt).getTime();

// lines: [{ kind: 'rent' | 'buy', unitPriceCents, quantity, creditCents }]
export function priceOrder(lines, wantsProtection) {
  const itemsCents = lines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0);
  const creditCents = lines.reduce((sum, l) => sum + l.creditCents, 0);
  const rentedUnits = lines.filter((l) => l.kind === 'rent').reduce((n, l) => n + l.quantity, 0);
  const protectionCents = wantsProtection ? DAMAGE_PROTECTION_CENTS * rentedUnits : 0;
  return { itemsCents, creditCents, protectionCents, totalCents: itemsCents - creditCents + protectionCents };
}

// Error with an HTTP status, so the error handler in index.js can send 400/404 instead of 500.
export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const CONDITION_TEXT = { like_new: 'like new', good: 'good', fair: 'fair' };

// Human-readable name for a product option. Used in API responses and saved on order items.
export function optionLabel({ kind, rentalDays, condition }) {
  if (kind === 'rent') return `Rent ${rentalDays} days`;
  if (condition === 'new') return 'Buy new';
  return `Buy used (${CONDITION_TEXT[condition]})`;
}

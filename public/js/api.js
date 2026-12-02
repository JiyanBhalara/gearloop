// All calls use relative /api/... URLs, so they work on localhost and on Vercel without changes.
async function request(path, options) {
  const res = await fetch(`/api${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Drops empty values so the query string only has filters that are actually set.
export function compact(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v != null));
}

export const getProducts = (filters = {}) => request(`/products?${new URLSearchParams(compact(filters))}`);
export const getProduct = (slug) => request(`/products/${encodeURIComponent(slug)}`);

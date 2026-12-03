// All calls use relative /api/... URLs, so they work on localhost and on Vercel without changes.
async function request(path, options) {
  const res = await fetch(`/api${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

// Drops empty values so the query string only has filters that are actually set.
export function compact(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v != null));
}

const postJson = (path, body) =>
  request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const getConfig = () => request('/config');
export const getPickupSlots = () => request('/pickup-slots');
// Only ids and quantities go up. The server looks up the prices and computes the total itself.
// With a login token, the order is linked to the customer's account ("My orders"). Without one it's a guest order.
export const createCheckout = (order, token) =>
  request('/checkout/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(order),
  });
export const captureCheckout = (paypalOrderId) => postJson('/checkout/capture', { paypalOrderId });

export const getOrderByToken = (token) => request(`/orders/by-token/${encodeURIComponent(token)}`);
export const getMyOrders = (token) => request('/me/orders', { headers: { Authorization: `Bearer ${token}` } });
export const getAdminOrders = (adminKey) => request('/admin/orders', { headers: { 'x-admin-key': adminKey } });
export const markReturned = (adminKey, orderNumber) =>
  request(`/admin/orders/${encodeURIComponent(orderNumber)}/returned`, { method: 'POST', headers: { 'x-admin-key': adminKey } });

export const getProducts =(filters = {}) => request(`/products?${new URLSearchParams(compact(filters))}`);
export const getProduct = (slug) => request(`/products/${encodeURIComponent(slug)}`);

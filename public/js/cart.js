import { getProducts } from './api.js';

// Same localStorage key and item shape as the midterm cart.
const STORAGE_KEY = 'gearloop-cart';
export const MAX_QTY = 5; // same limit the server enforces

// Each item keeps a display copy of name/label/price. At checkout only optionId + quantity
// are sent; the server looks up the real prices itself.
function isValidItem(i) {
  return Boolean(i)
    && Number.isInteger(i.optionId)
    && Number.isInteger(i.quantity) && i.quantity >= 1 && i.quantity <= MAX_QTY
    && Number.isInteger(i.priceCents) && i.priceCents > 0
    && (i.kind === 'rent' || i.kind === 'buy')
    && typeof i.slug === 'string' && typeof i.productName === 'string' && typeof i.label === 'string';
}

// localStorage can be missing, corrupted or edited by hand, so keep only well-formed items (one per option).
function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(saved)) return [];
    return [...new Map(saved.filter(isValidItem).map((i) => [i.optionId, i])).values()];
  } catch {
    return []; // unreadable data: start with an empty cart
  }
}

// `items` is never edited in place: every change builds a new array and passes it to commit().
let items = loadSaved();

export const getItems = () => items;

function commit(next) {
  items = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    // Storage full or blocked (private mode): the cart still works until the page is closed.
    console.warn('Could not save the cart:', err.message);
  }
  window.dispatchEvent(new Event('cart:change')); // header count and cart page listen for this
}

// Another tab changed the cart: reload it and tell this page.
window.addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY && e.key !== null) return;
  items = loadSaved();
  window.dispatchEvent(new Event('cart:change'));
});

// Returns false if the cart already holds the maximum of this option.
export function addToCart(product, option) {
  const existing = items.find((i) => i.optionId === option.id);
  if (existing) {
    if (existing.quantity >= MAX_QTY) return false;
    commit(items.map((i) => (i === existing ? { ...i, quantity: i.quantity + 1 } : i)));
    return true;
  }
  commit([...items, {
    optionId: option.id,
    slug: product.slug,
    productName: product.name,
    label: option.label,
    kind: option.kind,
    priceCents: option.priceCents,
    quantity: 1,
  }]);
  return true;
}

export function setQuantity(optionId, quantity) {
  const clamped = Math.min(Math.max(1, quantity), MAX_QTY);
  commit(items.map((i) => (i.optionId === optionId ? { ...i, quantity: clamped } : i)));
}

export const removeFromCart = (optionId) => commit(items.filter((i) => i.optionId !== optionId));

export const clearCart = () => commit([]);

export const itemCount = () => items.reduce((n, i) => n + i.quantity, 0);

// Rentals and purchases are shown as separate subtotals; the total is their sum.
export function totals() {
  const sum = (kind) => items.filter((i) => i.kind === kind).reduce((s, i) => s + i.priceCents * i.quantity, 0);
  const rentCents = sum('rent');
  const buyCents = sum('buy');
  return { rentCents, buyCents, totalCents: rentCents + buyCents };
}

// The saved cart may be days old (or edited by hand in DevTools), so the cart and checkout pages
// call this to reload current prices. Returns a message for the user, or '' if nothing changed.
export async function syncPrices() {
  if (items.length === 0) return '';
  try {
    const { next, priceChanged, removed } = refreshFromCatalog(await getProducts());
    if (priceChanged || removed || JSON.stringify(next) !== JSON.stringify(items)) commit(next);
    if (removed) return `${removed} item(s) are no longer available and were removed.`;
    if (priceChanged) return 'Some prices changed since you added them. The cart shows current prices.';
  } catch {
    // API unreachable: keep showing the saved copy. The server checks prices at checkout anyway.
  }
  return '';
}

// Builds a new cart from current catalog data, dropping options that no longer exist.
function refreshFromCatalog(products) {
  const current = new Map();
  for (const p of products) for (const o of p.options) current.set(o.id, { p, o });

  const kept = items.filter((i) => current.has(i.optionId));
  const next = kept.map((i) => {
    const { p, o } = current.get(i.optionId);
    return { ...i, productName: p.name, slug: p.slug, label: o.label, kind: o.kind, priceCents: o.priceCents };
  });
  const priceChanged = kept.some((i) => i.priceCents !== current.get(i.optionId).o.priceCents);
  return { next, priceChanged, removed: items.length - kept.length };
}

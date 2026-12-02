import { getProduct } from './api.js';
import { money, esc } from './format.js';
import { addToCart, MAX_QTY } from './cart.js';

const statusEl = document.getElementById('status');
const errorEl = document.getElementById('error');
const container = document.getElementById('product');

// "Back" returns to the catalog with its filters (step 2 keeps them in the URL),
// but only if we really came from the catalog, not from the cart or another site.
const referrer = document.referrer ? new URL(document.referrer) : null;
if (referrer && referrer.origin === location.origin && ['/', '/index.html'].includes(referrer.pathname)) {
  document.getElementById('back').href = referrer.pathname + referrer.search;
}

// The group heading already says Rent/Buy, so options only need "3 days", "New", "Used (like new)".
function shortLabel(o) {
  const rest = o.label.replace(/^(Rent|Buy) /, '');
  return rest[0].toUpperCase() + rest.slice(1);
}

// Short line under each option.
function detail(o) {
  if (o.kind === 'rent') return `${money(o.priceCents / o.rentalDays)} per day`;
  if (o.condition === 'new') return 'Brand new, never rented';
  return 'Came back from rentals, then cleaned and inspected';
}

// Rent-to-own: the rental fee is credited if you buy the same item later.
// This only shows the numbers; the demo charges item prices at checkout.
function keepPrices(selected, purchases) {
  if (selected.kind !== 'rent') return [];
  return purchases.map((b) => ({ label: b.label.replace('Buy ', ''), cents: b.priceCents - selected.priceCents }));
}

function optionGroup(name, list, selectedId) {
  if (list.length === 0) return ''; // only groups that exist for this item are shown
  const items = list.map((o) => `
    <label class="option${o.id === selectedId ? ' chosen' : ''}">
      <input type="radio" name="option" value="${o.id}"${o.id === selectedId ? ' checked' : ''}>
      <span class="option-text"><strong>${esc(shortLabel(o))}</strong><small>${esc(detail(o))}</small></span>
      <span class="option-price">${money(o.priceCents)}</span>
    </label>`).join('');
  return `<fieldset><legend>${name}</legend>${items}</fieldset>`;
}

function renderNote(selected, purchases) {
  const keeps = keepPrices(selected, purchases);
  if (keeps.length) {
    const list = keeps.map((k) => `${esc(k.label)} for <strong>${money(k.cents)}</strong>`).join(', ');
    return `<p class="rent-to-own"><strong>Like it? Keep it.</strong>
      Your ${money(selected.priceCents)} rental fee comes off the price: ${list}.</p>`;
  }
  return selected.kind === 'rent' ? '<p class="rent-to-own">This item is rental only.</p>' : '';
}

// Re-draws only the option list (not the button) when the chosen option changes.
function renderOptions(box, product, selectedId) {
  const rentals = product.options.filter((o) => o.kind === 'rent');
  const purchases = product.options.filter((o) => o.kind === 'buy');
  const selected = product.options.find((o) => o.id === selectedId);
  box.innerHTML = `
    ${optionGroup('Rent', rentals, selectedId)}
    ${optionGroup('Buy', purchases, selectedId)}
    ${renderNote(selected, purchases)}
    <p class="selected-total"><span>${esc(selected.label)}</span><strong>${money(selected.priceCents)}</strong></p>`;
}

function renderProduct(product) {
  const hasUsed = product.options.some((o) => o.kind === 'buy' && o.condition !== 'new');
  const hasRental = product.options.some((o) => o.kind === 'rent');
  container.innerHTML = `
    <section>
      <span class="activity">${esc(product.activity)}</span>
      <h1>${esc(product.name)}</h1>
      <p class="description">${esc(product.description)}</p>
      <dl class="facts">
        <dt>Pickup</dt>
        <dd>GearLoop desk, NJIT Campus Center, at the time you choose at checkout</dd>
        ${hasRental ? '<dt>Rentals</dt><dd>Return to the same place by the end of your last rental day</dd>' : ''}
        ${hasUsed ? '<dt>Certified used</dt><dd>Every returned item is cleaned, checked against a parts list and tested before resale</dd>' : ''}
      </dl>
    </section>
    <form class="options" id="options">
      <div id="option-list"></div>
      <button type="submit" class="button">Add to cart</button>
      <p id="added" class="added" aria-live="polite"></p>
    </form>`;

  const form = document.getElementById('options');
  const list = document.getElementById('option-list');
  const added = document.getElementById('added');
  let selectedId = product.options[0].id; // pre-select the first option (cheapest rental if there is one)
  renderOptions(list, product, selectedId);

  form.addEventListener('change', (e) => {
    selectedId = Number(e.target.value);
    renderOptions(list, product, selectedId);
    added.textContent = ''; // the old "Added: ..." message is about a different option now
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const selected = product.options.find((o) => o.id === selectedId);
    added.innerHTML = addToCart(product, selected)
      ? `Added: ${esc(selected.label)}. <a href="/cart.html">View cart →</a>`
      : `You already have the maximum of ${MAX_QTY} of this in your cart. <a href="/cart.html">View cart →</a>`;
  });
}

async function load() {
  const slug = new URLSearchParams(location.search).get('slug');
  try {
    if (!slug) throw new Error('Product not found');
    const product = await getProduct(slug);
    document.title = `${product.name} · GearLoop`;
    renderProduct(product);
    statusEl.hidden = true;
    container.hidden = false;
  } catch (e) {
    statusEl.hidden = true;
    errorEl.hidden = false;
    errorEl.textContent = e.message === 'Product not found'
      ? "We couldn't find that item."
      : `Couldn't load this item: ${e.message}`;
  }
}

load();

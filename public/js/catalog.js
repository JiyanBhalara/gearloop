import { getProducts, compact } from './api.js';
import { money, conditionName, esc } from './format.js';
import { getSession } from './session.js';

const form = document.getElementById('filters');
const rows = document.getElementById('rows');
const status = document.getElementById('status');
const errorBox = document.getElementById('error');
const emptyBox = document.getElementById('empty');

const FIELDS = ['q', 'activity', 'mode', 'condition', 'minPrice', 'maxPrice'];
const ALLOWED = {
  activity: ['', 'camping', 'hiking'],
  mode: ['', 'rent', 'buy'],
  condition: ['', 'new', 'like_new', 'good', 'fair'],
};
const DEBOUNCE_MS = 300;

// ---------- filters <-> form <-> URL ----------

function readForm() {
  const data = new FormData(form);
  return Object.fromEntries(FIELDS.map((key) => [key, String(data.get(key) ?? '').trim()]));
}

// The URL can be edited by hand, so only accept values the form could produce.
function filtersFromUrl() {
  const params = new URLSearchParams(location.search);
  const filters = Object.fromEntries(FIELDS.map((key) => [key, (params.get(key) ?? '').trim()]));
  for (const [key, allowed] of Object.entries(ALLOWED)) {
    if (!allowed.includes(filters[key])) filters[key] = '';
  }
  for (const key of ['minPrice', 'maxPrice']) {
    if (!(Number(filters[key]) >= 0)) filters[key] = ''; // also drops NaN
  }
  return filters;
}

function writeForm(filters) {
  for (const key of FIELDS) form.elements[key].value = filters[key];
}

// Copies the filters into the address bar without adding a history entry, so a refresh
// (or the product page's "Back" link) brings the same filtered list back.
function writeUrl(filters) {
  const query = new URLSearchParams(compact(filters)).toString();
  history.replaceState(null, '', query ? `?${query}` : location.pathname);
}

// ---------- rendering ----------

// Finds the option for each price column, or undefined if the item isn't offered that way.
function priceColumns(product) {
  const find = (test) => product.options.find(test);
  return {
    rent3: find((o) => o.kind === 'rent' && o.rentalDays === 3),
    rent7: find((o) => o.kind === 'rent' && o.rentalDays === 7),
    buyNew: find((o) => o.kind === 'buy' && o.condition === 'new'),
    buyUsed: find((o) => o.kind === 'buy' && o.condition !== 'new'),
  };
}

function priceCell(key, option) {
  if (!option) return '<td class="num"><span class="none" aria-label="not offered">–</span></td>';
  const grade = key === 'buyUsed' ? `<small>${esc(conditionName[option.condition].toLowerCase())}</small>` : '';
  return `<td class="num">${money(option.priceCents)}${grade}</td>`;
}

function renderRow(product) {
  const cells = Object.entries(priceColumns(product)).map(([key, option]) => priceCell(key, option));
  return `
    <tr>
      <th scope="row">
        <a class="gear-name" href="/product.html?slug=${encodeURIComponent(product.slug)}">${esc(product.name)}</a>
        <span class="activity">${esc(product.activity)}</span>
      </th>
      ${cells.join('')}
      <td class="add-cell">
        <a class="button small" href="/product.html?slug=${encodeURIComponent(product.slug)}"
           aria-label="Add ${esc(product.name)} to cart: choose rent or buy on its page">Add to cart</a>
      </td>
    </tr>`;
}

// ---------- loading ----------

let latestRequest = 0;
async function load(filters) {
  const id = ++latestRequest;
  status.hidden = false;
  status.textContent = 'Loading…';
  errorBox.hidden = true;
  rows.classList.add('stale');
  try {
    const products = await getProducts(filters);
    // If the user changed filters while this was loading, a newer request owns the screen.
    if (id !== latestRequest) return;
    rows.innerHTML = products.map(renderRow).join('');
    status.textContent = `${products.length} ${products.length === 1 ? 'item' : 'items'}`;
    emptyBox.hidden = products.length > 0;
  } catch (e) {
    if (id !== latestRequest) return;
    status.hidden = true;
    emptyBox.hidden = true;
    errorBox.hidden = false;
    errorBox.textContent = `Couldn't load the gear list: ${e.message}`;
  } finally {
    if (id === latestRequest) rows.classList.remove('stale');
  }
}

function apply() {
  const filters = readForm();
  writeUrl(filters);
  load(filters);
}

// Any filter change: wait 300ms (so typing doesn't fire a request per key), then update the URL and list.
let timer;
form.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(apply, DEBOUNCE_MS);
});
// Pressing Enter in the search box shouldn't reload the page.
form.addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(timer);
  apply();
});

for (const button of document.querySelectorAll('.js-clear')) {
  button.addEventListener('click', () => {
    clearTimeout(timer);
    form.reset(); // back to the defaults written in the HTML (All / Either / empty)
    apply();
  });
}

// Start from the URL so filters survive a refresh and the back button.
const initial = filtersFromUrl();
writeForm(initial);
load(initial);

// The "log in or sign up" banner is for visitors who aren't logged in; it follows a login or logout (also in another tab).
const banner = document.getElementById('account-banner');
const showBanner = () => { banner.hidden = Boolean(getSession()); };
showBanner();
window.addEventListener('session:change', showBanner);

import { getAdminOrders, markReturned } from './api.js';
import { money, esc, campusDay, campusTime, dateTime } from './format.js';

const $ = (id) => document.getElementById(id);
const KEY_STORAGE = 'gearloop-admin-key'; // sessionStorage: gone when the tab closes
const keyForm = $('key-form');

function setView({ asking = false, showing = false, message = '', isError = false }) {
  keyForm.hidden = !asking;
  $('orders').hidden = !showing;
  $('refresh').hidden = !showing;
  $('sign-out').hidden = !showing;
  $('error').hidden = !(message && isError);
  $('error').textContent = isError ? message : '';
  $('status').hidden = !(message && !isError);
  $('status').textContent = isError ? '' : message;
}

function renderStats(orders) {
  // Money and item counts only cover paid orders; a pending order hasn't been paid for.
  const paid = orders.filter((o) => o.status === 'paid');
  const count = (kind) => paid.flatMap((o) => o.items).filter((i) => i.kind === kind).reduce((n, i) => n + i.quantity, 0);
  return `
    <dl class="stats">
      <div><dt>Paid orders</dt><dd>${paid.length}</dd></div>
      <div><dt>Paid value</dt><dd>${money(paid.reduce((sum, o) => sum + o.totalCents, 0))}</dd></div>
      <div><dt>Rentals</dt><dd>${count('rent')}</dd></div>
      <div><dt>Purchases</dt><dd>${count('buy')}</dd></div>
    </dl>`;
}

function renderRow(o) {
  const items = o.items.map((item) => `
    <li>${item.quantity} × ${esc(item.productName)} <span class="kind-tag inline ${esc(item.kind)}">${esc(item.optionLabel)}</span>
      ${item.creditCents > 0 ? `<small>rental credit −${money(item.creditCents)}</small>` : ''}</li>`).join('');
  const hasRentals = o.items.some((i) => i.kind === 'rent');
  // Only a paid order with a rental can be marked returned, and only once. Returning starts the 14-day credit window.
  const returned = !hasRentals ? '' : o.returnedAt
    ? `<small>returned ${esc(dateTime(o.returnedAt))}</small>`
    : o.status === 'paid'
      ? `<button type="button" class="link-button" data-return="${esc(o.orderNumber)}">Mark returned</button>`
      : '';
  const protection = o.damageProtectionCents > 0 ? `<small>incl. protection ${money(o.damageProtectionCents)}</small>` : '';
  // A pending order with a PayPal id may be a buyer who paid but whose confirmation was lost: look it up in PayPal.
  const paypal = o.paypalCaptureId
    ? `<code>${esc(o.paypalCaptureId)}</code><small>capture</small>`
    : o.paypalOrderId ? `<code>${esc(o.paypalOrderId)}</code><small>order, not captured</small>` : '<small>none</small>';
  return `
    <tr>
      <th scope="row">
        <span class="gear-name">${esc(o.orderNumber)}</span>
        <small>placed ${esc(dateTime(o.createdAt))}</small>
      </th>
      <td><span class="status ${esc(o.status)}">${esc(o.status)}</span></td>
      <td>${esc(o.customerName)}<small>${esc(o.email)}</small></td>
      <td class="nowrap">${esc(campusDay(o.pickupAt))}, ${esc(campusTime(o.pickupAt))}</td>
      <td><ul class="item-list">${items}</ul>${returned}</td>
      <td class="num">${money(o.totalCents)}${protection}</td>
      <td>${paypal}</td>
    </tr>`;
}

const ORDER_LIMIT = 200; // the API returns at most this many, newest first

function renderOrders(orders) {
  const limitNote = orders.length >= ORDER_LIMIT ? `<p class="notice">Showing the newest ${ORDER_LIMIT} orders. The totals below cover only these.</p>` : '';
  $('orders').innerHTML = orders.length === 0 ? '<p class="empty">No orders yet.</p>' : `
    ${limitNote}
    ${renderStats(orders)}
    <div class="table-scroll">
      <table class="rate-sheet admin-table">
        <thead>
          <tr>
            <th scope="col">Order</th><th scope="col">Status</th><th scope="col">Customer</th><th scope="col">Pickup (Eastern)</th>
            <th scope="col">Items</th><th scope="col" class="num">Total</th><th scope="col">PayPal</th>
          </tr>
        </thead>
        <tbody>${orders.map(renderRow).join('')}</tbody>
      </table>
    </div>`;
}

async function load() {
  const key = sessionStorage.getItem(KEY_STORAGE);
  if (!key) return setView({ asking: true });
  setView({ showing: false, message: 'Loading…' });
  try {
    renderOrders(await getAdminOrders(key));
    setView({ showing: true });
  } catch (e) {
    // A wrong key (or no ADMIN_KEY on the server) means the saved key is useless: forget it and ask again.
    if (e.message === 'Wrong admin key') sessionStorage.removeItem(KEY_STORAGE);
    setView({ asking: e.message === 'Wrong admin key', message: e.message, isError: true });
  }
}

keyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sessionStorage.setItem(KEY_STORAGE, new FormData(keyForm).get('key'));
  keyForm.reset();
  load();
});
$('refresh').addEventListener('click', load);
$('orders').addEventListener('click', async (e) => {
  const orderNumber = e.target.dataset?.return;
  if (!orderNumber) return;
  e.target.disabled = true;
  try {
    await markReturned(sessionStorage.getItem(KEY_STORAGE), orderNumber);
    await load();
  } catch (err) {
    e.target.disabled = false;
    setView({ showing: true, message: err.message, isError: true });
  }
});
$('sign-out').addEventListener('click', () => {
  sessionStorage.removeItem(KEY_STORAGE);
  load();
});

load();

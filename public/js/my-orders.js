import { getMyOrders } from './api.js';
import { getAccessToken, getSession, signOut } from './session.js';
import { itemsTable } from './order-view.js';
import { money, esc, campusDay, campusTime, dateTime } from './format.js';

const $ = (id) => document.getElementById(id);
const LOGIN_URL = '/login.html?next=/my-orders.html';

// One redirect at a time: ending the login fires 'session:change', which must not fight the redirect we chose.
let leaving = false;
function go(url) {
  leaving = true;
  location.replace(url);
}

function renderOrder(order) {
  const hasRentals = order.items.some((i) => i.kind === 'rent');
  const returned = order.returnedAt
    ? `<span class="status paid">Rental returned ${esc(campusDay(order.returnedAt))}</span>`
    : hasRentals ? '<span class="status pending">Rental out</span>' : '';
  const link = `/order.html?t=${encodeURIComponent(order.publicToken)}`;
  return `
    <article class="order-card" aria-labelledby="o-${esc(order.orderNumber)}">
      <header>
        <h2 id="o-${esc(order.orderNumber)}">${esc(order.orderNumber)}</h2>
        <span class="status paid">Paid</span> ${returned}
        <p class="order-meta">
          Paid ${esc(dateTime(order.paidAt))} · Pickup <strong>${esc(campusDay(order.pickupAt))}, ${esc(campusTime(order.pickupAt))}</strong> (Eastern)
          · Total <strong>${money(order.totalCents)}</strong>
        </p>
      </header>
      ${itemsTable(order)}
      <p><a href="${esc(link)}">Open pickup pass${order.returnedAt ? ' and rent-to-own options' : ''}</a></p>
    </article>`;
}

async function start() {
  try {
    const token = await getAccessToken(); // renews an old login first; null means logged out
    if (!token) return go(LOGIN_URL);
    const { orders } = await getMyOrders(token);
    $('empty').hidden = orders.length > 0;
    $('orders').innerHTML = orders.map(renderOrder).join('');
    $('status').textContent = orders.length ? `${orders.length} ${orders.length === 1 ? 'order' : 'orders'}` : '';
  } catch (e) {
    if (e.status === 401) { // the server refused the login token
      await signOut();
      return go(LOGIN_URL);
    }
    $('status').hidden = true;
    $('error').textContent = `Couldn't load your orders: ${e.message}`;
    $('error').hidden = false;
  }
}

start();
// Logged out here (the header's Log out) or in another tab: leave this page.
window.addEventListener('session:change', () => { if (!leaving && !getSession()) go('/index.html'); });

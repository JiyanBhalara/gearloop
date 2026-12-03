import { getOrderByToken } from './api.js';
import { money, esc, campusDay, campusTime } from './format.js';

const $ = (id) => document.getElementById(id);
const DAY_MS = 24 * 60 * 60 * 1000;

// Rentals are due back at the end of the last rental day, counted from pickup.
// Shown in campus time. Pickups are mid-day, so adding whole days can't land on the wrong date across a clock change.
const returnBy = (pickupAt, rentalDays) => campusDay(new Date(new Date(pickupAt).getTime() + rentalDays * DAY_MS));

function render(order) {
  document.title = `Order ${order.orderNumber} · GearLoop`;
  const rows = order.items.map((item) => `
    <tr>
      <th scope="row">
        <span class="gear-name">${esc(item.productName)}</span>
        <span class="kind-tag ${esc(item.kind)}">${esc(item.optionLabel)}</span>
        ${item.kind === 'rent' ? `<small class="due">Return by end of day ${esc(returnBy(order.pickupAt, item.rentalDays))}</small>` : ''}
      </th>
      <td class="num">${item.quantity}</td>
      <td class="num">${money(item.unitPriceCents * item.quantity)}</td>
    </tr>`).join('');

  $('order').innerHTML = `
    <p class="eyebrow">Paid</p>
    <h1>${esc(order.orderNumber)}</h1>
    <p class="lead">
      Thanks, ${esc(order.customerName)}. Your gear will be ready at the GearLoop desk, NJIT Campus Center, on
      <strong>${esc(campusDay(order.pickupAt))}, ${esc(campusTime(order.pickupAt))}</strong> (Eastern). Bring this order number.
    </p>
    <div class="table-scroll">
      <table class="rate-sheet">
        <thead>
          <tr><th scope="col">Item</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Line total</th></tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr><th scope="row" colspan="2">Total paid</th><td class="num total-cell">${money(order.totalCents)}</td></tr>
        </tfoot>
      </table>
    </div>
    <p class="fine-print">
      Confirmation for ${esc(order.email)}. PayPal transaction: <code>${esc(order.paypalCaptureId ?? '')}</code>.
      Class project: this was a PayPal sandbox payment, so no real money moved and no email was sent.
      Keep this page's link to see your order again.
    </p>
    <p><a href="/index.html">Back to the gear list</a></p>`;
}

async function start() {
  const token = new URLSearchParams(location.search).get('t');
  try {
    if (!token) throw new Error('Order not found');
    render(await getOrderByToken(token));
    $('order').hidden = false;
  } catch (e) {
    $('error').textContent = e.message === 'Order not found'
      ? "We couldn't find that order. Check that you used the full link from your confirmation page."
      : `Couldn't load the order: ${e.message}`;
    $('error').hidden = false;
  } finally {
    $('status').hidden = true;
  }
}

start();

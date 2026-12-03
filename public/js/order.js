import { getOrderByToken } from './api.js';
import { addToCart } from './cart.js';
import { money, esc, campusDay, campusTime } from './format.js';

const $ = (id) => document.getElementById(id);
const DAY_MS = 24 * 60 * 60 * 1000;

// Rentals are due back at the end of the last rental day, counted from pickup.
// Shown in campus time. Pickups are mid-day, so adding whole days can't land on the wrong date across a clock change.
const returnBy = (pickupAt, rentalDays) => campusDay(new Date(new Date(pickupAt).getTime() + rentalDays * DAY_MS));

// "Loved it?" box: each returned rental whose fee can still count toward buying the same item.
function renderCredits(credits) {
  if (credits.length === 0) return '';
  const blocks = credits.map((c) => `
    <div class="credit-offer">
      <p>
        <strong>${esc(c.productName)}</strong>: your ${money(c.creditCents)} rental fee comes off the price if you buy it.
        <small>Use it by ${esc(campusDay(c.expiresAt))}. One use only.</small>
      </p>
      <div class="credit-buttons">
        ${c.buyOptions.map((o) => `
          <button type="button" class="button small" data-credit="${c.itemId}" data-option="${o.id}">
            ${esc(o.label)}: ${money(o.priceCents)}
          </button>`).join('')}
      </div>
    </div>`).join('');
  return `
    <section class="credit-box" aria-labelledby="credit-title">
      <h2 id="credit-title">Loved it? Your rental fee counts toward buying it.</h2>
      ${blocks}
    </section>`;
}

// Puts the purchase in the cart with the credit attached, then goes to the cart.
function useCredit(order, token, creditItemId, optionId) {
  const credit = order.credits.find((c) => c.itemId === creditItemId);
  const option = credit?.buyOptions.find((o) => o.id === optionId);
  if (!option) return;
  addToCart(
    { slug: credit.slug, name: credit.productName },
    { id: option.id, label: option.label, kind: 'buy', priceCents: option.priceCents },
    { token, itemId: credit.itemId, cents: credit.creditCents }
  );
  location.href = '/cart.html';
}

function render(order, token) {
  document.title = `Order ${order.orderNumber} · GearLoop`;
  const rows = order.items.map((item) => `
    <tr>
      <th scope="row">
        <span class="gear-name">${esc(item.productName)}</span>
        <span class="kind-tag ${esc(item.kind)}">${esc(item.optionLabel)}</span>
        ${item.kind === 'rent' ? `<small class="due">Return by end of day ${esc(returnBy(order.pickupAt, item.rentalDays))}</small>` : ''}
      </th>
      <td class="num">${item.quantity}</td>
      <td class="num">${money(item.unitPriceCents * item.quantity)}${item.creditCents > 0
        ? `<small class="credit-note">Rental credit: −${money(item.creditCents)}</small>` : ''}</td>
    </tr>`).join('');
  const protectionRow = order.damageProtectionCents > 0
    ? `<tr><th scope="row" colspan="2">Damage protection</th><td class="num">${money(order.damageProtectionCents)}</td></tr>` : '';

  $('order').innerHTML = `
    <p class="eyebrow">${order.returnedAt ? `Paid · Rental returned ${esc(campusDay(order.returnedAt))}` : 'Paid'}</p>
    <h1>${esc(order.orderNumber)}</h1>
    <p class="lead">
      Thanks, ${esc(order.customerName)}. Your gear will be ready at the GearLoop desk, NJIT Campus Center, on
      <strong>${esc(campusDay(order.pickupAt))}, ${esc(campusTime(order.pickupAt))}</strong> (Eastern).
      Show the pickup pass below or give your order number.
    </p>
    <figure class="pass">
      <img src="/api/orders/by-token/${encodeURIComponent(token)}/qr.svg" width="168" height="168"
           alt="QR pickup pass for order ${esc(order.orderNumber)}. Staff scan it to open this order.">
      <figcaption>Pickup pass · ${esc(order.orderNumber)}</figcaption>
    </figure>
    <div class="table-scroll">
      <table class="rate-sheet">
        <thead>
          <tr><th scope="col">Item</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Line total</th></tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          ${protectionRow}
          <tr><th scope="row" colspan="2">Total paid</th><td class="num total-cell">${money(order.totalCents)}</td></tr>
        </tfoot>
      </table>
    </div>
    <p class="fine-print">
      Confirmation for ${esc(order.email)}. PayPal transaction: <code>${esc(order.paypalCaptureId ?? '')}</code>.
      Class project: this was a PayPal sandbox payment, so no real money moved and no email was sent.
      Keep this page's link to see your order again.
    </p>
    ${renderCredits(order.credits ?? [])}
    <p><a href="/index.html">Back to the gear list</a></p>`;
  // One listener on the container: the buttons are rebuilt each time the order is drawn.
  $('order').onclick = (e) => {
    const btn = e.target.closest('[data-credit]');
    if (btn) useCredit(order, token, Number(btn.dataset.credit), Number(btn.dataset.option));
  };
}

async function start() {
  const token = new URLSearchParams(location.search).get('t');
  try {
    if (!token) throw new Error('Order not found');
    render(await getOrderByToken(token), token);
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

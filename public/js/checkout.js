import { getConfig, getPickupSlots, createCheckout, captureCheckout } from './api.js';
import { getItems, syncPrices, totals, clearCart, lineCreditCents } from './cart.js';
import { getSession, getAccessToken, signOut } from './session.js';
import { money, esc, campusDay, campusTime } from './format.js';

const $ = (id) => document.getElementById(id);
const form = $('checkout-form');
const errorBox = $('error');
const payStatus = $('pay-status');
const button = $('paypal-button');

const SUPPORT_EMAIL = 'gearloop.support@gmail.com';
// PayPal v6 uses a different script for the sandbox and for real money.
const SDK_URLS = {
  sandbox: 'https://www.sandbox.paypal.com/web-sdk/v6/core',
  live: 'https://www.paypal.com/web-sdk/v6/core',
};

let paid = false; // after payment the cart is cleared, but the page must not switch to "cart is empty"
let busy = false; // blocks a second click while a payment is in progress
let lastServerError = ''; // our API's own message, which is clearer than PayPal's generic one
let protectionUnitCents = 500; // per rented item; the server's value replaces this once /api/config loads
const configPromise = getConfig();

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

// ---------- order summary ----------

function renderSummary() {
  if (paid) return;
  const items = getItems();
  $('empty').hidden = items.length > 0;
  $('checkout').hidden = items.length === 0;
  $('summary-items').innerHTML = items.map((i) => `
    <li>
      <span>${i.quantity} × ${esc(i.productName)}<small>${esc(i.label)}</small>
        ${i.credit ? `<small class="credit-note">Rental credit: −${money(lineCreditCents(i))}</small>` : ''}</span>
      <span>${money(i.priceCents * i.quantity)}</span>
    </li>`).join('');
  const { rentCents, buyCents, creditCents, totalCents } = totals();
  const rentedUnits = items.filter((i) => i.kind === 'rent').reduce((n, i) => n + i.quantity, 0);
  const protectionCents = wantsProtection() ? protectionUnitCents * rentedUnits : 0;
  $('rent-total').textContent = money(rentCents);
  $('buy-total').textContent = money(buyCents);
  $('credit-row').hidden = creditCents === 0;
  $('credit-total').textContent = `−${money(creditCents)}`;
  $('protection-box').hidden = rentedUnits === 0; // protection only makes sense for rentals
  $('protection-price').textContent = `${money(protectionUnitCents)} per rented item`;
  $('protection-row').hidden = protectionCents === 0;
  $('protection-total').textContent = money(protectionCents);
  $('grand-total').textContent = money(totalCents + protectionCents);
  $('free-warning').hidden = totalCents + protectionCents > 0 || items.length === 0;
}

// Ticked only counts while the cart has a rental in it.
const wantsProtection = () =>
  form.elements.damageProtection.checked && getItems().some((i) => i.kind === 'rent');

// ---------- login ----------

// Logged in: name and email are filled in (still editable) and the order will appear in "My orders".
// Not logged in: checkout works as a guest, with a link to log in first.
function showWho() {
  const session = getSession();
  const who = $('who');
  if (session) {
    who.innerHTML = `Logged in as <strong>${esc(session.email)}</strong>. This order will appear in <a href="/my-orders.html">My orders</a>.`;
    if (!form.elements.name.value) form.elements.name.value = session.name;
    if (!form.elements.email.value) form.elements.email.value = session.email;
  } else {
    who.innerHTML = 'Checking out as a guest. <a href="/login.html?next=/checkout.html">Log in</a> or <a href="/signup.html?next=/checkout.html">create an account</a> to see this order in My orders later.';
  }
}

// ---------- pickup times ----------

// The server decides which times are open (store hours, closed Sundays); this only lists them, grouped by day.
async function loadPickupTimes() {
  const select = form.elements.pickupAt;
  try {
    const slots = await getPickupSlots();
    const days = Map.groupBy(slots, campusDay);
    select.innerHTML = '<option value="" disabled selected>Choose a time</option>' + [...days].map(([day, list]) => `
      <optgroup label="${esc(day)}">
        ${list.map((iso) => `<option value="${esc(iso)}">${esc(day)}, ${esc(campusTime(iso))}</option>`).join('')}
      </optgroup>`).join('');
  } catch (e) {
    select.innerHTML = '<option value="" disabled selected>Could not load times</option>';
    showError(`Couldn't load pickup times: ${e.message}`);
  }
}

// ---------- PayPal ----------

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load PayPal'));
    document.head.appendChild(script);
  });
}

// Called by PayPal after it asks for an order. v6 wants { orderId }.
async function createOrder() {
  lastServerError = '';
  const data = new FormData(form);
  try {
    const wasLoggedIn = Boolean(getSession());
    const token = await getAccessToken(); // null for guests; throws if the login service can't be reached
    if (wasLoggedIn && !token) {
      // The login was refused (it ran out). Don't turn this into a guest order without the customer knowing.
      throw new Error('Your login ran out. Please log in again (your cart is kept), or press Pay again to check out as a guest.');
    }
    const { paypalOrderId } = await createCheckout({
      name: String(data.get('name')).trim(),
      email: String(data.get('email')).trim(),
      pickupAt: data.get('pickupAt'),
      // Credit goes up as proof only (token + line id); the server works out the amount itself.
      items: getItems().map((i) => ({
        optionId: i.optionId,
        quantity: i.quantity,
        ...(i.credit ? { credit: { token: i.credit.token, itemId: i.credit.itemId } } : {}),
      })),
      damageProtection: wantsProtection(),
    }, token);
    return { orderId: paypalOrderId };
  } catch (e) {
    // The server didn't accept the login token: end the login, so the next try is a plain guest checkout.
    if (e.status === 401) {
      await signOut();
      e.message = 'Your login ran out. Please log in again (your cart is kept), or press Pay again to check out as a guest.';
    }
    lastServerError = e.message; // e.g. "Choose an available pickup time", sent by our API
    throw e;
  }
}

// The confirmation page lives at its own private link, so a refresh or a saved link still works.
function showPaid({ orderNumber, publicToken }) {
  paid = true; // set first: clearing the cart would otherwise flip this page to "cart is empty"
  clearCart();
  $('checkout').hidden = true;
  const link = `/order.html?t=${encodeURIComponent(publicToken)}`;
  const done = $('done');
  done.hidden = false;
  done.innerHTML = `
    <p class="eyebrow">Payment received</p>
    <h2>Order ${esc(orderNumber)} is paid.</h2>
    <p><a href="${esc(link)}">View your order</a></p>`;
  location.replace(link); // replace, so Back doesn't return to a checkout form with an emptied cart
}

async function onApprove({ orderId }) {
  try {
    showPaid(await captureCheckout(orderId)); // the server verifies the amount before marking it paid
  } catch (e) {
    showError(`We couldn't confirm your payment (${e.message}). If PayPal charged you, email ${SUPPORT_EMAIL} with PayPal order ${orderId}.`);
    // The server handles a repeated capture safely (it never charges twice), so offer a retry for network hiccups.
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'link-button';
    retry.textContent = 'Check payment again';
    retry.addEventListener('click', () => {
      errorBox.hidden = true;
      onApprove({ orderId });
    });
    errorBox.append(' ', retry);
  }
}

async function setUpPayPal() {
  const config = await configPromise;
  if (!config.paypalClientId) {
    payStatus.textContent = 'Payments are not set up yet.';
    return;
  }
  await loadScript(SDK_URLS[config.paypalEnvironment] ?? SDK_URLS.sandbox);
  if (window.isBrowserSupportedByPayPal && !window.isBrowserSupportedByPayPal()) {
    payStatus.textContent = 'This browser is not supported by PayPal. Please try a newer one.';
    return;
  }
  // The client ID is public (the secret stays on the server).
  const sdk = await window.paypal.createInstance({ clientId: config.paypalClientId, components: ['paypal-payments'], pageType: 'checkout' });
  // The eligibility check only hides the button when PayPal says "not available". If the check itself
  // fails, show the button anyway: the payment flow reports its own errors, and checkout stays usable.
  let eligible = true;
  try {
    eligible = (await sdk.findEligibleMethods({ currencyCode: 'USD' })).isEligible('paypal');
  } catch (e) {
    console.warn('PayPal eligibility check failed, showing the button anyway:', e.message);
  }
  if (!eligible) {
    payStatus.textContent = 'PayPal is not available for this order.';
    return;
  }

  const session = sdk.createPayPalOneTimePaymentSession({
    onApprove,
    onCancel: () => showError('Payment cancelled. Your cart is unchanged, so you can try again.'),
    onError: () => showError(lastServerError || 'Something went wrong with PayPal. Please try again.'),
  });

  payStatus.hidden = true;
  button.hidden = false;
  button.addEventListener('click', async () => {
    if (busy || paid) return;
    if (!$('free-warning').hidden) return; // the server refuses a $0 order too; say so here instead
    if (!form.reportValidity()) return; // shows the browser's "please fill in..." bubble
    errorBox.hidden = true;
    busy = true;
    try {
      // start() must run straight from the click so popup blockers allow the PayPal window.
      await session.start({ presentationMode: 'auto' }, createOrder());
    } catch {
      if (errorBox.hidden) showError(lastServerError || 'Could not start the payment. Please try again.');
    } finally {
      busy = false;
    }
  });
}

// ---------- start ----------

// Pressing Enter in a field shouldn't submit the form; paying happens through the PayPal button.
form.addEventListener('submit', (e) => e.preventDefault());
form.elements.damageProtection.addEventListener('change', renderSummary);
configPromise.then((c) => {
  if (Number.isInteger(c.damageProtectionCents)) protectionUnitCents = c.damageProtectionCents;
  renderSummary();
}, () => {}); // setUpPayPal reports a config failure
window.addEventListener('cart:change', renderSummary);

showWho();
window.addEventListener('session:change', showWho);
renderSummary();
if (getItems().length > 0) {
  // The saved cart may be old, so refresh prices (the server recomputes the real total anyway).
  syncPrices().then((message) => {
    $('notice').textContent = message;
    $('notice').hidden = !message;
  });
  loadPickupTimes();
  setUpPayPal().catch((e) => {
    payStatus.textContent = `PayPal could not start (${e.message}). Please reload the page.`;
  });
}

// Shared header and footer, so the six pages don't each carry a copy.
// Each page has <header id="site-header"></header> and <footer id="site-footer"></footer>.
import { itemCount } from './cart.js';
import { getSession, signOut } from './session.js';
import { esc } from './format.js';

// Added here so every page gets the icon without repeating the tag (a missing favicon logs a 404).
document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/favicon.svg" type="image/svg+xml">');

// "/" and "/index.html" are the same page.
const path = location.pathname === '/' ? '/index.html' : location.pathname;
const current = (href) => (path === href ? ' aria-current="page"' : '');

// Logged out: Log in / Sign up. Logged in: My orders, the person's name and Log out.
function accountLinks() {
  const session = getSession();
  if (!session) {
    return `<a href="/login.html"${current('/login.html')}>Log in</a><a href="/signup.html"${current('/signup.html')}>Sign up</a>`;
  }
  const who = session.name || session.email;
  return `<a href="/my-orders.html"${current('/my-orders.html')}>My orders</a>
      <span class="who" title="${esc(session.email)}">${esc(who)}</span>
      <button type="button" class="link-button" id="log-out">Log out</button>`;
}

document.getElementById('site-header').className = 'site-header';
document.getElementById('site-header').innerHTML = `
  <div class="wrap">
    <a href="/index.html" class="logo">GearLoop</a>
    <span class="tagline">try it, then buy it</span>
    <nav>
      <a href="/index.html"${current('/index.html')}>Gear</a>
      <a href="/cart.html"${current('/cart.html')}>Cart (<span id="cart-count">${itemCount()}</span>)</a>
      <span id="account-links" class="account-links">${accountLinks()}</span>
    </nav>
  </div>`;

// Redraw the account links after a login or logout (also one made in another tab).
const accountBox = document.getElementById('account-links');
window.addEventListener('session:change', () => { accountBox.innerHTML = accountLinks(); });
accountBox.addEventListener('click', async (e) => {
  if (e.target.id !== 'log-out') return;
  await signOut();
  // Pages that only make sense logged in go home; the others just refresh their header.
  if (path === '/my-orders.html') location.replace('/index.html');
});

document.getElementById('site-footer').className = 'site-footer wrap';
document.getElementById('site-footer').innerHTML = `
  Pickup &amp; returns: GearLoop desk, NJIT Campus Center ·
  <a href="/policies.html">Policies</a> ·
  Support: <a href="mailto:gearloop.support@gmail.com">gearloop.support@gmail.com</a> ·
  IT310 class project: payments use the PayPal sandbox, so no real money moves`;

// cart.js fires this after every cart change (including changes made in another tab).
window.addEventListener('cart:change', () => {
  document.getElementById('cart-count').textContent = itemCount();
});

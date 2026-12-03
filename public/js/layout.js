// Shared header and footer, so the six pages don't each carry a copy.
// Each page has <header id="site-header"></header> and <footer id="site-footer"></footer>.
import { itemCount } from './cart.js';

// Added here so every page gets the icon without repeating the tag (a missing favicon logs a 404).
document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/favicon.svg" type="image/svg+xml">');

// "/" and "/index.html" are the same page.
const path = location.pathname === '/' ? '/index.html' : location.pathname;
const current = (href) => (path === href ? ' aria-current="page"' : '');

document.getElementById('site-header').className = 'site-header';
document.getElementById('site-header').innerHTML = `
  <div class="wrap">
    <a href="/index.html" class="logo">GearLoop</a>
    <span class="tagline">try it, then buy it</span>
    <nav>
      <a href="/index.html"${current('/index.html')}>Gear</a>
      <a href="/cart.html"${current('/cart.html')}>Cart (<span id="cart-count">${itemCount()}</span>)</a>
    </nav>
  </div>`;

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

import { getItems, MAX_QTY, setQuantity, removeFromCart, syncPrices, totals, lineCreditCents } from './cart.js';
import { money, esc } from './format.js';

const rows = document.getElementById('rows');
const notice = document.getElementById('notice');

function quantityOptions(selected) {
  return Array.from({ length: MAX_QTY }, (_, i) => i + 1)
    .map((n) => `<option value="${n}"${n === selected ? ' selected' : ''}>${n}</option>`)
    .join('');
}

function renderRow(item) {
  return `
    <tr>
      <th scope="row">
        <a class="gear-name" href="/product.html?slug=${encodeURIComponent(item.slug)}">${esc(item.productName)}</a>
        <span class="kind-tag ${item.kind}">${esc(item.label)}</span>
        ${item.credit ? `<small class="credit-note">Rental credit: −${money(lineCreditCents(item))}</small>` : ''}
      </th>
      <td class="num hide-sm">${money(item.priceCents)}</td>
      <td class="num">
        <select data-qty="${item.optionId}" aria-label="Quantity for ${esc(item.productName)}">${quantityOptions(item.quantity)}</select>
      </td>
      <td class="num">${money(item.priceCents * item.quantity)}</td>
      <td class="num"><button type="button" class="link-button" data-remove="${item.optionId}">Remove</button></td>
    </tr>`;
}

// Re-draws the whole page from the cart. Called on load and after every cart change.
function render() {
  const items = getItems();
  document.getElementById('empty').hidden = items.length > 0;
  document.getElementById('cart').hidden = items.length === 0;
  rows.innerHTML = items.map(renderRow).join('');

  const { rentCents, buyCents, creditCents, totalCents } = totals();
  document.getElementById('rent-total').textContent = money(rentCents);
  document.getElementById('buy-total').textContent = money(buyCents);
  document.getElementById('credit-row').hidden = creditCents === 0;
  document.getElementById('credit-total').textContent = `−${money(creditCents)}`;
  document.getElementById('grand-total').textContent = money(totalCents);
}

// Redrawing replaces the <select> the user just used, so put keyboard focus back on it.
rows.addEventListener('change', (e) => {
  const id = e.target.dataset.qty;
  if (!id) return;
  setQuantity(Number(id), Number(e.target.value)); // triggers render() through cart:change
  rows.querySelector(`[data-qty="${id}"]`)?.focus();
});

rows.addEventListener('click', (e) => {
  const id = e.target.dataset.remove;
  if (id) removeFromCart(Number(id));
});

window.addEventListener('cart:change', render);

render();
syncPrices().then((message) => {
  notice.textContent = message;
  notice.hidden = !message;
});

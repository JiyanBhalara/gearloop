import { getProducts } from './api.js';
import { money, conditionName, esc } from './format.js';

const rows = document.getElementById('rows');
const status = document.getElementById('status');
const errorBox = document.getElementById('error');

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
    </tr>`;
}

async function load() {
  try {
    const products = await getProducts();
    rows.innerHTML = products.map(renderRow).join('');
    status.textContent = `${products.length} ${products.length === 1 ? 'item' : 'items'}`;
  } catch (e) {
    status.hidden = true;
    errorBox.hidden = false;
    errorBox.textContent = `Couldn't load the gear list: ${e.message}`;
  }
}

load();

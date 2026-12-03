import { returnDueDate } from './due.js';
import { money, esc, campusDay } from './format.js';

// The item table of a paid order. Shared by the order page and "My orders", so both always show the same details.

// Shown in campus time. A due date on a Sunday (desk closed) moves to Monday.
function returnBy(pickupAt, rentalDays) {
  const { date, movedFromSunday } = returnDueDate(pickupAt, rentalDays);
  return movedFromSunday ? `${campusDay(date)} (the desk is closed Sunday)` : campusDay(date);
}

export function itemsTable(order) {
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
  return `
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
    </div>`;
}

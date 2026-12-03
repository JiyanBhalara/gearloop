import { test } from 'node:test';
import assert from 'node:assert/strict';
import { returnDueDate } from '../public/js/due.js';

// Pickups are at 10:00 AM Eastern (15:00 UTC in winter).
const pickup = (iso) => `${iso}T15:00:00Z`;
const dayOf = (date) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' }).format(date);

test('a 3-day rental picked up Thursday is due Monday, because the desk is closed Sunday', () => {
  const due = returnDueDate(pickup('2026-12-03'), 3); // Thu Dec 3 + 3 days = Sun Dec 6
  assert.equal(dayOf(due.date), 'Mon, Dec 7');
  assert.equal(due.movedFromSunday, true);
});

test('a due date on an open day is unchanged', () => {
  const sevenDays = returnDueDate(pickup('2026-12-03'), 7); // Thu -> Thu
  assert.equal(dayOf(sevenDays.date), 'Thu, Dec 10');
  assert.equal(sevenDays.movedFromSunday, false);
  assert.equal(dayOf(returnDueDate(pickup('2026-12-04'), 3).date), 'Mon, Dec 7'); // Fri + 3 is already Monday
  assert.equal(returnDueDate(pickup('2026-12-04'), 3).movedFromSunday, false);
});

test('a Saturday 7-day rental is due the next Saturday', () => {
  assert.equal(dayOf(returnDueDate(pickup('2026-12-05'), 7).date), 'Sat, Dec 12');
});

test('works across the clock change in March (due date stays on the right calendar day)', () => {
  // Thu Mar 5 2026 + 3 = Sun Mar 8, the day clocks go forward -> Monday Mar 9
  assert.equal(dayOf(returnDueDate('2026-03-05T15:00:00Z', 3).date), 'Mon, Mar 9');
});

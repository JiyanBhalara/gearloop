const DAY_MS = 24 * 60 * 60 * 1000;
const weekdayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' });

// A rental is due back at the end of its last rental day, counted from pickup. The desk is closed on Sundays,
// so a due date that lands on a Sunday moves to Monday. Pickups are mid-day, so adding whole days can't land on
// the wrong calendar day across a clock change.
export function returnDueDate(pickupAt, rentalDays) {
  const date = new Date(new Date(pickupAt).getTime() + rentalDays * DAY_MS);
  if (weekdayFmt.format(date) !== 'Sun') return { date, movedFromSunday: false };
  return { date: new Date(date.getTime() + DAY_MS), movedFromSunday: true };
}

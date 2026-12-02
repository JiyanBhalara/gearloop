// Pickup slots follow the store hours in the policy, in campus time.
// Vercel runs in UTC, so every calendar calculation here is done in America/New_York explicitly.
export const CAMPUS_TIMEZONE = 'America/New_York';

const SLOT_MINUTES = 30;
const LAST_PICKUP_BEFORE_CLOSE_MINUTES = 30; // policy: last pickup is 30 minutes before closing
export const BOOKING_DAYS_AHEAD = 14; // how far ahead a pickup can be booked (a demo choice, not in the policy)

// Opening and closing hour by weekday (0 = Sunday). Sunday is closed, so it has no entry.
const HOURS = { 1: [10, 18], 2: [10, 18], 3: [10, 18], 4: [10, 18], 5: [10, 18], 6: [10, 14] };

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: CAMPUS_TIMEZONE, hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short',
});

// Campus wall-clock fields for an instant.
function campusParts(date) {
  const p = Object.fromEntries(partsFormat.formatToParts(date).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second, weekday: WEEKDAYS[p.weekday] };
}

// The instant when campus clocks show y-m-d h:min. The offset is measured at the guess and re-checked once,
// which is enough because the store is closed when clocks change (2 AM on a Sunday).
function campusTimeToDate(year, month, day, hour, minute) {
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (ms) => {
    const p = campusParts(new Date(ms));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  };
  let result = asIfUtc - offsetAt(asIfUtc);
  const corrected = asIfUtc - offsetAt(result);
  if (corrected !== result) result = corrected;
  return new Date(result);
}

// All bookable pickup instants from `now` on, oldest first.
export function getPickupSlots(now = new Date()) {
  const today = campusParts(now);
  const slots = [];
  for (let offset = 0; offset <= BOOKING_DAYS_AHEAD; offset++) {
    // Plain calendar arithmetic on the campus date (a UTC date is used only as a calendar).
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    const hours = HOURS[day.getUTCDay()];
    if (!hours) continue; // Sunday
    const [open, close] = hours;
    const lastMinute = close * 60 - LAST_PICKUP_BEFORE_CLOSE_MINUTES;
    for (let minute = open * 60; minute <= lastMinute; minute += SLOT_MINUTES) {
      const slot = campusTimeToDate(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), Math.floor(minute / 60), minute % 60);
      if (slot > now) slots.push(slot);
    }
  }
  return slots;
}

// A pickup time is valid only if it is exactly one of the slots above (right day, hours and half-hour).
export function isValidPickupSlot(date, now = new Date()) {
  return getPickupSlots(now).some((slot) => slot.getTime() === date.getTime());
}

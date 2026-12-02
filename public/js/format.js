const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

// The API sends prices in cents (2400), so convert to dollars only for display ("$24.00").
export const money = (cents) => usd.format(cents / 100);

export const conditionName = { new: 'New', like_new: 'Like new', good: 'Good', fair: 'Fair' };

// Dates come from the API as ISO strings in UTC; these show them in the browser's local time zone.
const dateTimeFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
export const dateTime = (value) => dateTimeFmt.format(new Date(value));
export const dateOnly = (value) => dateFmt.format(new Date(value));

// Pickup slots are in campus time (the server uses the same zone), whatever the browser's time zone is.
const campusDayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' });
const campusTimeFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
export const campusDay = (value) => campusDayFmt.format(new Date(value));
export const campusTime = (value) => campusTimeFmt.format(new Date(value));

// Plain JS has no template escaping (Vue did it for us), so text that goes into innerHTML passes through here.
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);

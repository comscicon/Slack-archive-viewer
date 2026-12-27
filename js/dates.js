const toDate = (ts) => new Date(Number(ts) * 1000);
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const medium = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'always' });

const ordinal = (n) => {
  const tail = n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
  return `${n}${tail}`;
};

export const clock = (ts) => time.format(toDate(ts));
export const shortClock = (ts) => clock(ts).replace(/\s?[AP]M$/i, '');
export const longDate = (ts) => medium.format(toDate(ts));

export function dayKey(ts) {
  const d = toDate(ts);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/** "Today", "Yesterday", "Tuesday, March 3rd", or with the year when it is not this one. */
export function dayLabel(ts, { weekday = true } = {}) {
  const d = toDate(ts);
  const now = new Date();
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const month = d.toLocaleDateString('en', { month: weekday ? 'long' : 'short' });
  const date = `${month} ${ordinal(d.getDate())}`;
  if (d.getFullYear() !== now.getFullYear()) return `${date}, ${d.getFullYear()}`;
  return weekday ? `${d.toLocaleDateString('en', { weekday: 'long' })}, ${date}` : date;
}

/** Whether a time is more than this many calendar months ago. */
export function olderThanMonths(ts, months, now = new Date()) {
  const limit = new Date(now);
  limit.setMonth(limit.getMonth() - months);
  return toDate(ts) < limit;
}

/** "today at 3:22 PM", "yesterday at 9:05 AM", or "5 days ago", as Slack words a thread's last reply. */
export function lastReply(ts) {
  const label = dayLabel(ts);
  return label === 'Today' || label === 'Yesterday' ? `${label.toLowerCase()} at ${clock(ts)}` : ago(ts);
}

/** "Dec 21st at 3:22 PM" */
export const dayAndTime = (ts) => `${dayLabel(ts, { weekday: false })} at ${clock(ts)}`;
/** Replies can be days apart, so times in threads carry the date unless it is today. */
export const threadTime = (ts) => (dayLabel(ts) === 'Today' ? clock(ts) : dayAndTime(ts));
/** The same with seconds, for the tooltip on a message's time. */
export const exactTime = (ts) => `${dayLabel(ts, { weekday: false })} at ${toDate(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })}`;

export function ago(ts) {
  const s = Math.max(0, Date.now() / 1000 - Number(ts));
  for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (s >= size) return relative.format(-Math.floor(s / size), unit);
  }
  return 'just now';
}

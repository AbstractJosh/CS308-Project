const DAY_MS = 24 * 60 * 60 * 1000;

const isoFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Europe/Istanbul',
});

export function todayInIstanbul() {
  return isoFormatter.format(new Date());
}

export function addDays(date, count) {
  return new Date(Date.parse(date) + count * DAY_MS).toISOString().slice(0, 10);
}

export function countDays(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

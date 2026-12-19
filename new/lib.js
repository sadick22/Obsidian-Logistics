// Small helpers with no screen or database code, so they are easy to test.

export const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => isoDay(new Date());

// "40,000.50" -> 40000.5, anything that is not a plain number -> null
export function toNumber(text) {
  const s = String(text ?? '').replace(/[\s,]/g, '');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export function cedis(n) {
  const whole = Number.isInteger(round2(n));
  return (n < 0 ? '-' : '') + 'GHS ' + Math.abs(round2(n)).toLocaleString('en-GB', {
    minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2,
  });
}

export function niceDate(day) {
  return new Date(day + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

// Where a load is in its journey, counting the loading day as day 1
export function progress(load, now = today()) {
  const day = daysBetween(load.loadedOn, now) + 1;
  if (day < 1) return { text: 'Leaves ' + niceDate(load.loadedOn), late: false };
  const over = day - load.daysExpected;
  if (over > 0) return { text: over + (over === 1 ? ' day late' : ' days late'), late: true };
  return { text: 'Day ' + day + ' of ' + load.daysExpected, late: false };
}

export const refNumber = (n) => 'OBS-' + String(n).padStart(3, '0');

export const blankLoad = () => ({
  from: '', to: '', goods: '', weight: '', currency: 'GHS', amount: '', rate: '',
  loadedOn: today(), daysExpected: '', driver: '', truck: 'TGA MAN',
});

// Turns what was typed into a clean record, or says what is wrong with each field
export function checkLoad(f) {
  const errors = {};
  const text = (k, label) => {
    const v = f[k].trim().replace(/\s+/g, ' ');
    if (!v) errors[k] = label;
    return v;
  };
  const amountOf = (k, label) => {
    const n = toNumber(f[k]);
    if (!n) errors[k] = label;
    return n;
  };
  const load = {
    from: text('from', 'Where is it loading?'),
    to: text('to', 'Where is it going?'),
    goods: text('goods', 'What is the truck carrying?'),
    weight: amountOf('weight', 'Enter the weight in tonnes.'),
    currency: f.currency,
    amount: amountOf('amount', 'Enter the amount paid for this load.'),
    rate: null,
    loadedOn: f.loadedOn,
    daysExpected: amountOf('daysExpected', 'Enter the number of days.'),
    driver: text('driver', 'Who is driving this load?'),
    truck: text('truck', 'Which truck?'),
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.loadedOn)) errors.loadedOn = 'Choose the loading date.';
  if (load.daysExpected && !Number.isInteger(load.daysExpected)) errors.daysExpected = 'Use whole days, like 5.';
  if (f.currency === 'CFA') load.rate = amountOf('rate', 'Enter how many cedis you get for 1,000 CFA.');
  load.revenue = f.currency === 'CFA' ? round2((load.amount || 0) * (load.rate || 0) / 1000) : round2(load.amount || 0);
  return { load, errors, ok: !Object.keys(errors).length };
}

export const toForm = (l) => ({
  from: l.from, to: l.to, goods: l.goods, weight: String(l.weight), currency: l.currency,
  amount: String(l.amount), rate: l.rate == null ? '' : String(l.rate), loadedOn: l.loadedOn,
  daysExpected: String(l.daysExpected), driver: l.driver, truck: l.truck,
});

// Names already used, most recent first, without repeats
export function usedBefore(loads, key) {
  const seen = new Map();
  [...loads].sort((a, b) => (a.ref < b.ref ? 1 : -1)).forEach((l) => {
    const k = (l[key] || '').toLowerCase();
    if (k && !seen.has(k)) seen.set(k, l[key]);
  });
  return [...seen.values()];
}

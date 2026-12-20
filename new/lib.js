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
  loadedOn: today(), daysExpected: '', distance: '', driver: '', truck: 'TGA MAN',
});

// Optional: blank is fine, a wrong number is not
export function checkDistance(text) {
  if (!String(text ?? '').trim()) return { distance: null };
  const distance = toNumber(text);
  return distance && distance <= 10000 ? { distance } : { distance: null, error: 'Enter the kilometres as a number, or leave it blank.' };
}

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
  else if (f.loadedOn < '2020-01-01' || daysBetween(today(), f.loadedOn) > 90) errors.loadedOn = 'Check the year.';
  if (load.daysExpected && !Number.isInteger(load.daysExpected)) errors.daysExpected = 'Use whole days, like 5.';
  else if (load.daysExpected > 90) errors.daysExpected = 'That is over 90 days. Check the number.';
  const far = checkDistance(f.distance);
  load.distance = far.distance;
  if (far.error) errors.distance = far.error;
  if (load.weight > 100) errors.weight = 'That is over 100 tonnes. Enter tonnes, not kilograms.';
  if (load.from && load.from.toLowerCase() === load.to.toLowerCase()) errors.to = 'This is the same place it is loading from.';
  if (f.currency === 'CFA') load.rate = amountOf('rate', 'Enter how many cedis you get for 1,000 CFA.');
  load.revenue = f.currency === 'CFA' ? round2((load.amount || 0) * (load.rate || 0) / 1000) : round2(load.amount || 0);
  return { load, errors, ok: !Object.keys(errors).length };
}

export const toForm = (l) => ({
  from: l.from, to: l.to, goods: l.goods, weight: String(l.weight), currency: l.currency,
  amount: String(l.amount), rate: l.rate == null ? '' : String(l.rate), loadedOn: l.loadedOn,
  daysExpected: String(l.daysExpected), distance: l.distance ? String(l.distance) : '', driver: l.driver, truck: l.truck,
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

// ---------- Expenses

export const GENERAL = 'general';
export const CATEGORIES = ['Fuel', 'Driver pay', 'Road expenses', 'Tolls', 'Agent fee', 'Repairs', 'Tyres', 'Insurance', 'Other'];

export const blankExpense = () => ({
  category: 'Fuel', currency: 'GHS', paid: '', rate: '', litres: '', spentOn: today(), note: '', fromFund: false,
});

export function checkExpense(f, fundLeft = 0) {
  const errors = {};
  const paid = toNumber(f.paid);
  if (!paid) errors.paid = 'Enter the amount.';
  const cfa = f.currency === 'CFA';
  const rate = cfa ? toNumber(f.rate) : null;
  if (cfa && !rate) errors.rate = 'Enter how many cedis you get for 1,000 CFA.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.spentOn)) errors.spentOn = 'Choose the date.';
  else if (f.spentOn > today()) errors.spentOn = 'That day has not come yet.';
  else if (f.spentOn < '2020-01-01') errors.spentOn = 'Check the year.';
  const note = f.note.trim().replace(/\s+/g, ' ');
  if (f.category === 'Other' && !note) errors.note = 'Say what this was for.';
  const amount = round2((paid || 0) * (cfa ? (rate || 0) / 1000 : 1));
  let litres = null;
  if (f.category === 'Fuel' && String(f.litres ?? '').trim()) {
    litres = toNumber(f.litres);
    const each = litres ? amount / litres : 0;
    if (!litres || litres > 3000) errors.litres = 'Enter the litres as a number, or leave it blank.';
    else if (amount && (each < 2 || each > 100)) errors.litres = 'That works out at ' + cedis(round2(each)) + ' a litre. Check the amount and the litres.';
  }
  if (f.fromFund && amount > fundLeft) errors.fromFund = 'The emergency fund only has ' + cedis(fundLeft) + '.';
  return {
    expense: { category: f.category, currency: f.currency, paid, rate, amount, litres, spentOn: f.spentOn, note, fromFund: !!f.fromFund },
    errors, ok: !Object.keys(errors).length,
  };
}

export const toExpenseForm = (x) => ({
  category: x.category, currency: x.currency, paid: String(x.paid), rate: x.rate == null ? '' : String(x.rate),
  litres: x.litres ? String(x.litres) : '', spentOn: x.spentOn, note: x.note || '', fromFund: !!x.fromFund,
});

export const expensesFor = (expenses, id) => expenses.filter((x) => x.load === id);
export const total = (expenses) => round2(expenses.reduce((t, x) => t + x.amount, 0));
// What came out of the trips' own money. Anything the emergency fund paid only lowers the fund:
// that money already left the profit when it was set aside, so it must never be taken off twice.
export const costOf = (expenses) => total(expenses.filter((x) => !x.fromFund));
export const profitOf = (load, expenses) => round2(load.revenue - costOf(expensesFor(expenses, load.ref)));

// ---------- Emergency fund
// Worked out from the trips every time, never stored, so it cannot drift from them.
export const FUND_TARGET = 15000;

export function fund(loads, expenses) {
  const known = new Set(loads.map((l) => l.ref));
  const events = [
    ...loads.filter((l) => l.status === 'done').map((l) => ({ day: l.finishedOn, order: 0, ref: l.ref, profit: profitOf(l, expenses) })),
    ...expenses.filter((x) => x.fromFund && (x.load === GENERAL || known.has(x.load))).map((x) => ({ day: x.spentOn, order: 1, ref: x.load, spend: x })),
  ].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.order - b.order || (a.ref < b.ref ? -1 : 1)));
  let balance = 0;
  const log = events.map((e) => {
    if (e.spend) {
      balance = round2(balance - e.spend.amount);
      return { day: e.day, ref: e.ref, change: -e.spend.amount, spend: e.spend, balance };
    }
    const share = balance < FUND_TARGET ? 30 : 15;
    const change = round2(Math.max(0, e.profit) * share / 100);
    balance = round2(balance + change);
    return { day: e.day, ref: e.ref, change, share, profit: e.profit, balance };
  });
  return { balance, log };
}

// ---------- Trips

export const tripText = (l) => {
  if (l.status !== 'done') { const p = progress(l); return { text: p.text, late: p.late }; }
  const over = daysBetween(l.loadedOn, l.finishedOn) + 1 - l.daysExpected;
  return over > 0 ? { text: 'Finished ' + over + (over === 1 ? ' day late' : ' days late'), late: true } : { text: 'Finished on time', late: false };
};

export function checkTrip(form) {
  const r = checkLoad(form);
  if (form.finishedOn === undefined) return r;
  const day = form.finishedOn;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) r.errors.finishedOn = 'Choose the day the trip finished.';
  else if (day < form.loadedOn) r.errors.finishedOn = 'It cannot finish before it was loaded.';
  else if (day > today()) r.errors.finishedOn = 'That day has not come yet.';
  return { load: { ...r.load, finishedOn: day }, errors: r.errors, ok: !Object.keys(r.errors).length };
}

// Every word typed must appear somewhere in the trip
export function findTrips(loads, { q, status }) {
  const words = q.toLowerCase().split(/[\s,]+/).filter(Boolean);
  return loads.filter((l) => (status === 'all' || l.status === status)
    && words.every((w) => [l.ref, l.from, l.to, l.goods, l.driver, l.truck, niceDate(l.loadedOn)].join(' ').toLowerCase().includes(w)));
}

// ---------- Money owed

export const repaid = (d) => total(d.payments);
export const stillOwed = (d) => round2(d.owed - repaid(d));

export function checkDebt(f, paid = 0) {
  const errors = {};
  const name = f.name.trim().replace(/\s+/g, ' ');
  if (!name) errors.name = 'Enter who you owe.';
  const owed = toNumber(f.owed);
  if (!owed) errors.owed = 'Enter the amount.';
  else if (owed < paid) errors.owed = 'You have already paid back ' + cedis(paid) + ', so it cannot be less than that.';
  return { values: { name, owed: owed && round2(owed) }, errors, ok: !Object.keys(errors).length };
}

export function checkRepayment(f, left) {
  const errors = {};
  const amount = toNumber(f.amount);
  if (!amount) errors.amount = 'Enter the amount.';
  else if (round2(amount) > left) errors.amount = 'Only ' + cedis(left) + ' is still owed.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.paidOn)) errors.paidOn = 'Choose the date.';
  else if (f.paidOn > today()) errors.paidOn = 'That day has not come yet.';
  return { values: { amount: amount && round2(amount), paidOn: f.paidOn }, errors, ok: !Object.keys(errors).length };
}

// ---------- Totals, shared by Dashboard and Reports so they always agree
// A finished trip counts on the day it finished, a general truck cost on the day it was paid.

// With picks (a list of references) only those trips count, open ones included, and general costs stay out.
export const tripDay = (l) => (l.status === 'done' ? l.finishedOn : l.loadedOn);

export function totals(loads, expenses, from = '', to = '', picks = []) {
  const inside = (day) => (!from || day >= from) && (!to || day <= to);
  const trips = loads.filter((l) => (picks.length ? picks.includes(l.ref) : l.status === 'done') && inside(tripDay(l)))
    .map((l) => { const spent = costOf(expensesFor(expenses, l.ref)); return { ...l, spent, profit: round2(l.revenue - spent), late: tripText(l).late }; })
    .sort((a, b) => (tripDay(a) < tripDay(b) ? 1 : tripDay(a) > tripDay(b) ? -1 : a.ref < b.ref ? 1 : -1));
  const general = picks.length ? [] : expenses.filter((x) => x.load === GENERAL && !x.fromFund && inside(x.spentOn));
  const sum = (list, k) => round2(list.reduce((t, x) => t + x[k], 0));
  const revenue = sum(trips, 'revenue');
  const generalCost = total(general);
  const spent = round2(sum(trips, 'spent') + generalCost);
  const profit = round2(revenue - spent);
  const refs = new Set(trips.map((l) => l.ref));
  const putIn = round2(fund(loads, expenses).log.reduce((t, e) => t + (!e.spend && refs.has(e.ref) ? e.change : 0), 0));
  return { trips, general, generalCost, revenue, spent, profit, putIn, after: round2(profit - putIn), margin: revenue ? (revenue - spent) / revenue * 100 : null, done: trips.filter((l) => l.status === 'done').length, late: trips.filter((l) => l.status === 'done' && l.late).length };
}

// Every month from the first to the last with money in it, quiet months included, newest 12 at most
export function monthly({ trips, general }) {
  const m = {};
  const at = (day) => (m[day.slice(0, 7)] = m[day.slice(0, 7)] || { revenue: 0, spent: 0 });
  trips.forEach((l) => { const k = at(tripDay(l)); k.revenue += l.revenue; k.spent += l.spent; });
  general.forEach((x) => { at(x.spentOn).spent += x.amount; });
  const keys = Object.keys(m).sort();
  if (!keys.length) return { months: [], cut: false };
  const months = [];
  let [y, n] = keys[0].split('-').map(Number);
  for (let k = keys[0]; k <= keys[keys.length - 1];) {
    const v = m[k] || { revenue: 0, spent: 0 };
    months.push({ month: k, revenue: round2(v.revenue), spent: round2(v.spent), profit: round2(v.revenue - v.spent) });
    n += 1; if (n > 12) { n = 1; y += 1; }
    k = y + '-' + String(n).padStart(2, '0');
  }
  return { months: months.slice(-12), cut: months.length > 12 };
}

export const TRUCK_BUDGETS = [600000, 700000, 800000];

// What is left for a second truck once the emergency fund and repayments are taken out of all profit
export function secondTruck(loads, expenses, debts, budget) {
  const t = totals(loads, expenses);
  const saved = round2(t.after - debts.reduce((n, d) => n + repaid(d), 0));
  const owed = round2(debts.reduce((n, d) => n + stillOwed(d), 0));
  const each = t.trips.length ? t.after / t.trips.length : 0;
  const left = Math.max(0, round2(budget - saved));
  return { saved, left, owed, count: t.trips.length, part: saved / budget, trips: left === 0 ? 0 : each > 0 ? Math.ceil((left + owed) / each) : null };
}

// ---------- Reports

// Where the money went, largest first. Adds up to the total expenses exactly.
export function byCategory(t, expenses) {
  const refs = new Set(t.trips.map((l) => l.ref));
  const sums = {};
  [...expenses.filter((x) => !x.fromFund && refs.has(x.load)), ...t.general].forEach((x) => { sums[x.category] = round2((sums[x.category] || 0) + x.amount); });
  return Object.entries(sums).map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
}

export function byDirection(trips) {
  const tema = (l) => /\btema\b/i.test(l.from);
  return [['Loads from Tema', trips.filter(tema)], ['Other loads', trips.filter((l) => !tema(l))]].map(([name, list]) => {
    const profit = round2(list.reduce((n, l) => n + l.profit, 0));
    const revenue = list.reduce((n, l) => n + l.revenue, 0);
    return { name, count: list.length, profit, average: list.length ? round2(profit / list.length) : null, margin: revenue ? profit / revenue * 100 : null };
  });
}

// The same cost on the same day for the same load is usually a double entry
export const sameExpense = (expenses, load, x) => expenses.some((e) => e.load === load && e.category === x.category && e.amount === x.amount && e.spentOn === x.spentOn && (e.note || '') === x.note);

// ---------- Copies to keep

const cell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // a spreadsheet must not run typed text as a formula
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const csv = (rows) => '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n');

export const tripsCsv = (loads, expenses) => csv([
  ['Reference', 'From', 'To', 'Goods', 'Tonnes', 'Driver', 'Truck', 'Loaded', 'Days expected', 'Finished', 'Distance km', 'Fuel litres', 'Status', 'Revenue GHS', 'Expenses GHS', 'Profit GHS', 'Paid in', 'Amount paid', 'Cedis for 1,000 CFA'],
  ...[...loads].sort((a, b) => a.ref.length - b.ref.length || (a.ref < b.ref ? -1 : 1)).map((l) => [l.ref, l.from, l.to, l.goods, l.weight, l.driver, l.truck, l.loadedOn, l.daysExpected, l.finishedOn, l.distance, fuelOf(l, expenses).litres || null, tripText(l).text,
    l.revenue, costOf(expensesFor(expenses, l.ref)), profitOf(l, expenses), l.currency, l.amount, l.rate]),
]);

export const expensesCsv = (expenses) => csv([
  ['Date', 'Load', 'Type', 'Note', 'Litres', 'Amount GHS', 'Paid by emergency fund', 'Paid in', 'Amount paid', 'Cedis for 1,000 CFA', 'Receipt'],
  ...[...expenses].sort((a, b) => (a.spentOn < b.spentOn ? -1 : a.spentOn > b.spentOn ? 1 : 0)).map((x) => [x.spentOn, x.load === GENERAL ? 'General truck cost' : x.load, x.category, x.note, x.litres, x.amount, x.fromFund ? 'Yes' : 'No', x.currency, x.paid, x.rate, x.receipt ? x.receipt.name : '']),
]);

// ---------- Fuel use
// Litres bought for a trip against the kilometres driven. Only worked out when every fuel cost
// on the trip has its litres, otherwise the truck would look better than it is.

export function fuelOf(load, expenses) {
  const bought = expensesFor(expenses, load.ref).filter((x) => x.category === 'Fuel');
  const litres = round2(bought.reduce((n, x) => n + (x.litres || 0), 0));
  const cost = total(bought);
  const complete = bought.length > 0 && bought.every((x) => x.litres > 0);
  const km = load.distance || null;
  return { count: bought.length, litres, cost, complete, km, per100: complete && km ? litres / km * 100 : null, costPerKm: bought.length && km ? cost / km : null };
}

export function fuelReport(trips, expenses) {
  const all = trips.map((l) => ({ ...l, fuel: fuelOf(l, expenses) }));
  const known = all.filter((l) => l.fuel.per100 !== null);
  const litres = known.reduce((n, l) => n + l.fuel.litres, 0);
  const km = known.reduce((n, l) => n + l.fuel.km, 0);
  const cost = known.reduce((n, l) => n + l.fuel.cost, 0);
  return { known, missing: all.length - known.length, litres: round2(litres), km, per100: km ? litres / km * 100 : null, price: litres ? cost / litres : null, costPerKm: km ? cost / km : null };
}

// The distance last used between two places, in either direction
export function knownDistance(loads, from, to) {
  const key = (a, b) => [a, b].map((s) => s.trim().toLowerCase()).sort().join('|');
  if (!from.trim() || !to.trim()) return null;
  const same = loads.filter((l) => l.distance && key(l.from, l.to) === key(from, to)).sort((a, b) => (a.loadedOn < b.loadedOn ? 1 : -1));
  return same.length ? same[0].distance : null;
}

// ---------- Renewals

export const LICENCE = "Driver's licence";
export const RENEWALS = ['Insurance', 'Roadworthiness', LICENCE, 'Vehicle registration', 'Brown Card (insurance outside Ghana)', 'Permit', 'Other'];
export const blankRenewal = () => ({ kind: 'Insurance', name: '', who: 'TGA MAN', expiresOn: '', remind: '30', note: '' });
export const renewalName = (r) => (r.kind === 'Other' ? r.name : r.kind);
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDay(d); };

export function checkExpiry(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 'Choose the expiry date.';
  return day < '2020-01-01' || day > addDays(today(), 365 * 15) ? 'Check the year.' : '';
}

export function checkRenewal(f, others = []) {
  const errors = {};
  const tidy = (s) => s.trim().replace(/\s+/g, ' ');
  const values = { kind: f.kind, name: f.kind === 'Other' ? tidy(f.name) : '', who: tidy(f.who), expiresOn: f.expiresOn, remind: Number(f.remind), note: tidy(f.note) };
  if (f.kind === 'Other' && !values.name) errors.name = 'What needs renewing?';
  if (!values.who) errors.who = f.kind === LICENCE ? "Enter the driver's name." : 'Which truck or person is it for?';
  else if (others.some((o) => renewalName(o).toLowerCase() === renewalName(values).toLowerCase() && o.who.toLowerCase() === values.who.toLowerCase())) errors.who = 'This is already on the list. Press Mark as renewed on it to change the date.';
  const bad = checkExpiry(f.expiresOn);
  if (bad) errors.expiresOn = bad;
  return { values, errors, ok: !Object.keys(errors).length };
}

// The expiry date itself still counts as valid
export function renewalState(r, now = today()) {
  const days = daysBetween(now, r.expiresOn);
  const n = Math.abs(days) + (Math.abs(days) === 1 ? ' day' : ' days');
  return { days, state: days < 0 ? 'expired' : days <= r.remind ? 'soon' : 'fine', text: days < 0 ? 'Expired ' + n + ' ago' : days === 0 ? 'Expires today' : 'Expires in ' + n };
}

export const dueRenewals = (list, now) => list.filter((r) => renewalState(r, now).state !== 'fine').sort((a, b) => (a.expiresOn < b.expiresOn ? -1 : 1));

// Anything for this truck or driver that runs out before the trip is expected to end
export function expiringOnTrip(list, f) {
  const days = toNumber(f.daysExpected);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.loadedOn)) return [];
  const end = addDays(f.loadedOn, (days && days <= 90 ? days : 1) - 1);
  const names = [f.truck, f.driver].map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.filter((r) => names.includes(r.who.toLowerCase()) && r.expiresOn < end);
}

// Opens Google Calendar with the reminder filled in. Nothing is saved until the person presses Save there.
export function calendarLink(r) {
  const start = [addDays(r.expiresOn, -r.remind), today()].sort()[1];
  const plain = (d) => d.replace(/-/g, '');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('Renew ' + renewalName(r) + ', ' + r.who)
    + '&dates=' + plain(start) + '/' + plain(addDays(start, 1)) + '&details=' + encodeURIComponent('Expires ' + niceDate(r.expiresOn) + '.');
}

// ---------- Mobile money

// MTN's transaction numbers go up with time, so they settle the order within a day
export const newestMomo = (a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.id.length - a.id.length || (a.id < b.id ? 1 : -1));
export const momoCost = (m) => round2(m.amount + m.fees + m.tax);

// What a transaction has been matched to. A match to something since deleted no longer counts.
export function momoMatch(m, loads, expenses) {
  if (m.own) return { own: true };
  const l = m.link || {};
  if (l.skip) return { skip: true };
  if (l.expense) { const x = expenses.find((e) => e.id === l.expense); return x ? { expense: x } : null; }
  if (l.load) { const x = loads.find((e) => e.ref === l.load); return x ? { load: x } : null; }
  return null;
}
export const momoToSort = (list, loads, expenses) => list.filter((m) => !momoMatch(m, loads, expenses));

// Expenses already entered that could be this payment: same amount, not matched to another, nearest day first
export function likelyExpenses(m, list, expenses) {
  const taken = new Set(list.filter((x) => x.key !== m.key && x.link && x.link.expense).map((x) => x.link.expense));
  const far = (x) => Math.abs(daysBetween(m.day, x.spentOn));
  return expenses.filter((x) => !taken.has(x.id) && (Math.abs(x.amount - m.amount) < 0.011 || Math.abs(x.amount - momoCost(m)) < 0.011) && far(x) <= 14).sort((a, b) => far(a) - far(b));
}

export function momoSums(list) {
  const add = (f) => round2(list.filter(f).reduce((n, m) => n + m.amount, 0));
  return { in: add((m) => !m.own && m.way === 'in'), out: add((m) => !m.own && m.way === 'out'), moved: add((m) => m.own && m.way === 'out' && m.kind === 'pay'), charges: round2(list.reduce((n, m) => n + m.fees + m.tax, 0)) };
}

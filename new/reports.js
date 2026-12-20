import { html, useState } from './preact.js';
import { Field, Bar, newestFirst } from './ui.js';
import { Gauge, MonthlyChart } from './charts.js';
import { TripPicker } from './trippicker.js';
import { Stats } from './dashboard.js';
import { Backup } from './backup.js';
import { PdfButton } from './pdfbutton.js';
import { reportPdf, fileName } from './pdf.js';
import { GENERAL, TRUCK_BUDGETS, totals, monthly, secondTruck, byCategory, byDirection, fuelReport, findTrips, tripDay, total, round2, cedis, niceDate, today } from './lib.js';

export const blankReport = () => ({ q: '', from: '', to: '', picks: [] });
const trips = (n) => n + (n === 1 ? ' trip' : ' trips');

function Truck({ truck, budget, setBudget }) {
  const row = (k, v) => html`<div class="ends"><span>${k}</span><strong>${v}</strong></div>`;
  return html`<section class="card"><h2>How close is a second truck?</h2>
    <div class="choices" role="group" aria-label="Truck budget in cedis">${TRUCK_BUDGETS.map((b) => html`<button type="button" key=${b} aria-pressed=${b === budget} onClick=${() => setBudget(b)}>${b.toLocaleString('en-GB')}</button>`)}</div>
    <${Gauge} part=${truck.part} color="#6b6bef" label="Second truck savings" />
    ${row('Saved', cedis(truck.saved))}${row('Still to save', cedis(truck.left))}${truck.owed > 0 && row('Debts to clear first', cedis(truck.owed))}${row('Trips to go at this pace', truck.trips === null ? 'Not yet known' : truck.trips ? 'About ' + truck.trips : 'None, you are there')}
    <p class="muted small">Saved is your profit after the emergency fund and debt repayments. ${truck.count ? 'The pace is your average from ' + trips(truck.count) + '.' : 'The pace shows once a trip is finished.'} The filters above do not change this box.</p></section>`;
}

function Breakdown({ list, spent, byFund }) {
  const top = list.length ? list[0].amount : 1;
  return html`<section class="card"><h2>Expenses breakdown</h2>
    ${!list.length ? html`<p class="muted">No expenses to show.</p>` : html`<ul class="meters">${list.map((c) => html`<li key=${c.name}><div class="ends"><span>${c.name}</span><strong>${cedis(c.amount)}<span class="muted small"> ${Math.round(c.amount / spent * 100)}%</span></strong></div><div class="bar red" aria-hidden="true"><div style=${{ width: c.amount / top * 100 + '%' }}></div></div></li>`)}</ul>
      <div class="ends sumrow"><strong>Total</strong><strong>${cedis(spent)}</strong></div>`}
    ${byFund > 0 && html`<p class="muted small">The emergency fund also paid for ${cedis(byFund)}. That is not counted here.</p>`}</section>`;
}

function ByTrip({ list }) {
  const [all, setAll] = useState(false);
  const sorted = [...list].sort((a, b) => b.profit - a.profit);
  const top = Math.max(1, ...sorted.map((l) => Math.abs(l.profit)));
  const average = list.length ? round2(list.reduce((n, l) => n + l.profit, 0) / list.length) : 0;
  return html`<section class="card"><h2>Profit by trip</h2>
    ${!sorted.length ? html`<p class="muted">No finished trips to show.</p>` : html`<ul class="meters">${(all ? sorted : sorted.slice(0, 8)).map((l) => html`<li key=${l.ref}><div class="ends"><a class="link" href=${'#/history/' + l.ref}>${l.ref}, ${l.from} to ${l.to}</a><strong class=${l.profit < 0 ? 'late' : ''}>${cedis(l.profit)}${l.status !== 'done' ? html`<span class="muted small"> so far</span>` : ''}</strong></div>
        <div class=${'bar ' + (l.profit < 0 ? 'red' : 'green')} aria-hidden="true"><div style=${{ width: Math.abs(l.profit) / top * 100 + '%' }}></div></div></li>`)}</ul>
      ${sorted.length > 8 && html`<div><button type="button" class="link" onClick=${() => setAll(!all)}>${all ? 'Show less' : 'Show all ' + sorted.length}</button></div>`}
      <div class="ends sumrow"><strong>Average per trip</strong><strong>${cedis(Math.round(average))}</strong></div>
      <p class="muted small">Highest profit first, before general truck costs and the emergency fund.</p>`}</section>`;
}

function Delivery({ done, late }) {
  const ok = done - late;
  const pct = done ? Math.round(ok / done * 100) : 0;
  return html`<section class="card"><h2>Delivery status</h2>${!done ? html`<p class="muted">No finished trips to show.</p>` : html`<div class="delivery">
    <div class="donut" role="img" aria-label=${pct + '% of trips on time'} style=${{ background: late === 0 ? '#55b484' : ok === 0 ? '#e0655d' : `conic-gradient(#55b484 0 ${ok / done * 100 - 0.6}%, #19191f 0 ${ok / done * 100}%, #e0655d 0 99.4%, #19191f 0)` }}><div><strong>${pct}%</strong><span class="small muted">on time</span></div></div>
    <div class="keys"><div class="ends"><span><i class="k-ok"></i>On time</span><strong>${ok}</strong></div><div class="ends"><span><i class="exp"></i>Late</span><strong>${late}</strong></div><div class="ends"><span><i></i>Finished</span><strong>${done}</strong></div></div></div>`}</section>`;
}

const Direction = ({ list }) => html`<section class="card"><h2>Profit by direction</h2><div class="list">${list.map((d) => html`<div key=${d.name} class="person"><div class="ends"><strong>${d.name}</strong><span class="muted">${trips(d.count)}</span></div>
    ${d.count ? html`<div><div class=${'fig' + (d.average < 0 ? ' late' : '')}>${cedis(Math.round(d.average))}</div><div class="muted small">average profit per trip, ${d.margin === null ? '0' : d.margin.toFixed(1)}% margin</div></div><div class="ends small"><span class="muted">Total profit</span><strong>${cedis(d.profit)}</strong></div>` : html`<p class="muted small">None yet.</p>`}</div>`)}</div></section>`;

function Fuel({ f, average }) {
  const [all, setAll] = useState(false);
  const top = Math.max(1, ...f.known.map((l) => l.fuel.per100));
  const gap = average && f.known.length > 1 ? (f.known[0].fuel.per100 - average) / average * 100 : null;
  return html`<section class="card"><h2>Fuel use</h2>${!f.known.length ? html`<p class="muted">Add the litres to each fuel expense and the distance to the trip. Then you can see how much fuel the truck uses, and whether the pump work has helped.</p>`
    : html`<div><div class="fig">${f.per100.toFixed(1)} litres</div><div class="muted">per 100 km, average of ${trips(f.known.length)}</div></div>
      <div class="ends"><span>Fuel cost per km</span><strong>${cedis(round2(f.costPerKm))}</strong></div><div class="ends"><span>Average price per litre</span><strong>${cedis(round2(f.price))}</strong></div>
      ${gap !== null && html`<p class=${Math.abs(gap) < 1 ? 'muted' : gap < 0 ? 'ok' : 'late'}>Latest trip, ${f.known[0].ref}, used ${Math.abs(gap) < 1 ? 'about the same as' : Math.abs(gap).toFixed(0) + '% ' + (gap < 0 ? 'less' : 'more') + ' fuel per km than'} the trips before it.</p>`}
      <ul class="meters">${(all ? f.known : f.known.slice(0, 5)).map((l) => html`<li key=${l.ref}><div class="ends"><a class="link" href=${'#/history/' + l.ref}>${l.ref}, ${l.from} to ${l.to}</a><strong>${l.fuel.per100.toFixed(1)}</strong></div><div class="bar" aria-hidden="true"><div style=${{ width: l.fuel.per100 / top * 100 + '%' }}></div></div></li>`)}</ul>
      ${f.known.length > 5 && html`<div><button type="button" class="link" onClick=${() => setAll(!all)}>${all ? 'Show less' : 'Show all ' + f.known.length}</button></div>`}
      <p class="muted small">Newest first. Lower is better. This uses the fuel you bought, so fill the tank to the same level at the start and end of a trip for a fair figure.</p>`}
    ${f.known.length > 0 && f.missing > 0 && html`<p class="muted small">${trips(f.missing)} left out because litres or distance are missing.</p>`}</section>`;
}

export function Reports({ momo, renewals, loads, costs, debts, view, setView, budget, setBudget }) {
  if (!loads || !costs || !debts) return html`<div class="head"><h1>Reports</h1></div><p class="muted">Loading your reports</p>`;
  const { q, from, to } = view;
  const wrong = from && to && from > to;
  const choices = findTrips(loads, { q, status: 'all' }).filter((l) => (!from || tripDay(l) >= from) && (!to || tripDay(l) <= to)).sort(newestFirst);
  const picks = view.picks.filter((r) => choices.some((l) => l.ref === r));
  const found = choices.filter((l) => l.status === 'done').map((l) => l.ref);
  // A search covers the finished trips it finds. Nothing found must mean nothing, not everything.
  const only = picks.length ? picks : q.trim() ? (found.length ? found : ['none']) : [];
  const t = totals(loads, costs, from, to, only);
  const refs = new Set(t.trips.map((l) => l.ref));
  const inside = (d) => (!from || d >= from) && (!to || d <= to);
  const byFund = total(costs.filter((x) => x.fromFund && (refs.has(x.load) || (!only.length && x.load === GENERAL && inside(x.spentOn)))));
  const done = t.trips.filter((l) => l.status === 'done');
  const going = t.trips.filter((l) => l.status !== 'done').map((l) => l.ref);
  const fuel = fuelReport(done, costs);
  const earlier = fuelReport(fuel.known.slice(1), costs).per100;
  const filtered = q.trim() || from || to || picks.length;
  const period = [from && to ? niceDate(from) + ' to ' + niceDate(to) : from ? 'From ' + niceDate(from) : to ? 'Up to ' + niceDate(to) : 'All time', q.trim() && 'search: ' + q.trim(), picks.length > 0 && (picks.length > 4 ? picks.length + ' chosen trips' : picks.join(', '))].filter(Boolean).join(', ');
  const pdf = async () => ({ name: fileName('report ' + period + ' made ' + today()), blob: await reportPdf(t, costs, loads, period, byFund) });
  const set = (k) => (e) => setView({ ...view, [k]: e.target.value });
  return html`<div class="head"><h1>Reports</h1>${!wrong && html`<${PdfButton} label="Download PDF" make=${pdf} stamp=${JSON.stringify([t, period])} />`}</div>
    <section class="rfilters" aria-label="Filters"><${Field} id="r-q" label="Reference, place or goods"><input id="r-q" type="search" value=${q} onInput=${set('q')} placeholder="OBS-001 or Kulungugu" autocomplete="off" /><//>
      <div class="field"><span>Trips</span><${TripPicker} trips=${choices} picks=${picks} setPicks=${(next) => setView({ ...view, picks: next })} /></div>
      <${Field} id="r-from" label="From"><input id="r-from" type="date" value=${from} onInput=${set('from')} /><//>
      <${Field} id="r-to" label="To" error=${wrong ? 'This is before the From date.' : ''}><input id="r-to" type="date" value=${to} onInput=${set('to')} aria-invalid=${wrong ? 'true' : 'false'} /><//></section>
    <div class="note"><p class="muted small" role="status">${filtered ? html`Showing ${trips(t.trips.length)}${only.length ? ', without general truck costs' : ''}. <button type="button" class="link" onClick=${() => setView(blankReport())}>Clear filters</button>` : trips(done.length) + ' finished so far. A load on the road is added when you close it.'}
      ${t.generalCost > 0 && ' Includes ' + cedis(t.generalCost) + ' in general truck costs.'}${t.putIn > 0 && ' ' + cedis(t.putIn) + ' of the net profit went into the emergency fund.'}${!picks.length && q.trim() && !found.length && choices.length > 0 && ' ' + choices.map((l) => l.ref).join(' and ') + (choices.length === 1 ? ' matches but is' : ' match but are') + ' still on the road. Tick ' + (choices.length === 1 ? 'it' : 'them') + ' under Trips to see the numbers so far.'}${going.length > 0 && ' ' + going.join(' and ') + (going.length === 1 ? ' is' : ' are') + ' still on the road, so these numbers will change.'}</p></div>
    <${Stats} t=${t} />
    <div class="thirds"><${Truck} truck=${secondTruck(loads, costs, debts, budget)} budget=${budget} setBudget=${setBudget} /><${Breakdown} list=${byCategory(t, costs)} spent=${t.spent} byFund=${byFund} /><${ByTrip} list=${t.trips} /></div>
    <div class="thirds"><${Fuel} f=${fuel} average=${earlier} /><${Delivery} done=${t.done} late=${t.late} /><${Direction} list=${byDirection(done)} /></div>
    <section class="card"><h2>Monthly revenue and expenses</h2><${MonthlyChart} key=${JSON.stringify(view)} data=${monthly(t)} /></section>
    <${Backup} momo=${momo} renewals=${renewals} loads=${loads} costs=${costs} debts=${debts} />`;
}

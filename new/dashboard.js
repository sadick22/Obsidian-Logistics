import { html } from './preact.js';
import * as data from './data.js';
import { newestFirst } from './ui.js';
import { Gauge, MonthlyChart } from './charts.js';
import { TripPicker } from './trippicker.js';
import { FUND_TARGET, TRUCK_BUDGETS, fund, totals, monthly, secondTruck, expensesFor, total, profitOf, tripText, tripDay, cedis, today } from './lib.js';

const ICONS = {
  up: 'M3 17l6-6 4 4 8-8M15 7h6v6', down: 'M3 7l6 6 4-4 8 8M15 17h6v-6', cedi: 'M16 8a5 5 0 1 0 0 8M12 4v16',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  pct: 'M19 5L5 19M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3',
};
const plain = (v) => cedis(v).replace('GHS ', '');

export const Stat = ({ label, value, icon, tone }) => html`<div class="stat"><div><div class="muted">${label}</div><div class="fig">${value}</div></div>
  <div class=${'ico ' + tone}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONS[icon]} /></svg></div></div>`;
const Box = ({ value, label, tone = '' }) => html`<div class=${'box ' + tone}><strong>${value}</strong><div>${label}</div></div>`;
const Head = ({ title, to, link }) => html`<div class="head"><h2>${title}</h2><a class="link" href=${to}>${link}</a></div>`;

function Road({ loads, costs, onPay }) {
  const road = loads.filter((l) => l.status === 'road').sort(newestFirst);
  const l = road[0];
  if (!l) return html`<section class="card"><${Head} title="On the road" to="#/shipments" link="Shipments" /><p class="muted">No truck on the road.${data.canEdit() ? ' Add a shipment when you get the next load.' : ''}</p></section>`;
  const t = tripText(l);
  return html`<section class="card"><div class="head"><h2>On the road</h2><button type="button" class="link" onClick=${() => onPay(l.ref)}>Open payments</button></div>
    <div><a class="link route" href=${'#/history/' + l.ref}>${l.from} to ${l.to}</a><div class="muted">${l.ref}, ${l.goods}, ${l.weight} tonnes</div><div class=${t.late ? 'late' : 'ok'}>${t.text}</div></div>
    <div class="strip good"><span>Revenue</span><span>${cedis(l.revenue)}</span></div><div class="strip bad"><span>Spent so far</span><span>${cedis(total(expensesFor(costs, l.ref)))}</span></div><div class="strip blue"><span>Left</span><span>${cedis(profitOf(l, costs))}</span></div>
    ${road.length > 1 && html`<div><div class="muted small">Also on the road</div>${road.slice(1).map((o) => html`<div key=${o.ref} class="ends"><a class="link" href=${'#/history/' + o.ref}>${o.ref}, ${o.from} to ${o.to}</a><span class=${'small ' + (tripText(o).late ? 'late' : 'ok')}>${tripText(o).text}</span></div>`)}</div>`}</section>`;
}

export function Dashboard({ loads, costs, debts, view, setView, onPay }) {
  const { period } = view;
  const from = period === 'year' ? today().slice(0, 4) + '-01-01' : period === 'month' ? today().slice(0, 7) + '-01' : '';
  const choices = (loads || []).filter((l) => !from || tripDay(l) >= from).sort(newestFirst);
  const picks = view.picks.filter((r) => choices.some((l) => l.ref === r));
  const head = html`<div class="head"><h1>Dashboard</h1><div class="filters"><${TripPicker} trips=${choices} picks=${picks} setPicks=${(next) => setView({ ...view, picks: next })} /><div class="field"><select aria-label="Period for the totals, trip summary and chart" value=${period} onChange=${(e) => setView({ period: e.target.value, picks: [] })}><option value="all">All time</option><option value="year">This year</option><option value="month">This month</option></select></div></div></div>`;
  if (!loads || !costs || !debts) return html`${head}<p class="muted">Loading your dashboard</p>`;
  const t = totals(loads, costs, from, '', picks);
  const going = t.trips.filter((l) => l.status !== 'done').map((l) => l.ref);
  const f = fund(loads, costs);
  const full = f.balance >= FUND_TARGET;
  const budget = TRUCK_BUDGETS[0];
  const truck = secondTruck(loads, costs, debts, budget);
  const fundNote = [t.putIn > 0 && cedis(t.putIn) + ' of the profit went into the emergency fund.', t.paidByFund > 0 && 'The fund paid ' + cedis(t.paidByFund) + ' of the expenses.'].filter(Boolean).join(' ');
  return html`${head}
    <div class="stats"><${Stat} label="Total revenue" value=${cedis(t.revenue)} icon="up" tone="good" /><${Stat} label="Total expenses" value=${cedis(t.spent)} icon="down" tone="bad" />
      <${Stat} label="Net profit" value=${cedis(t.profit)} icon="cedi" tone=${t.profit < 0 ? 'bad' : 'good'} /><${Stat} label="Profit margin" value=${t.margin === null ? '0%' : t.margin.toFixed(1) + '%'} icon="pct" tone="amber" />
      <${Stat} label="Profit after emergency fund" value=${cedis(t.after)} icon="shield" tone=${t.after < 0 ? 'bad' : 'blue'} /></div>
    <p class="muted small">${picks.length ? html`Totals, trip summary and chart show ${picks.length === 1 ? picks[0] : picks.length + ' trips'} only.${going.length ? ' ' + going.join(' and ') + (going.length === 1 ? ' is' : ' are') + ' still on the road, so these numbers will change.' : ''} <button type="button" class="link" onClick=${() => setView({ ...view, picks: [] })}>Show all trips</button>` : html`${t.trips.length ? 'Finished trips only' : 'No finished trips ' + (period === 'all' ? 'yet' : period === 'year' ? 'this year' : 'this month')}${t.generalCost ? ', after ' + cedis(t.generalCost) + ' in general truck costs' : ''}. A load on the road is added when you close it.`}${fundNote && html`<br />${fundNote}`}</p>
    <div class="thirds"><${Road} loads=${loads} costs=${costs} onPay=${onPay} />
      <section class="card"><${Head} title="Emergency fund" to="#/savings" link="View fund" /><${Gauge} part=${f.balance / FUND_TARGET} color="#55b484" label="Emergency fund" />
        <div class="boxes"><${Box} value=${plain(f.balance)} label="In the fund" tone=${f.balance < 0 ? 'bad' : 'good'} /><${Box} value=${plain(FUND_TARGET)} label="Target" /></div>
        <p class="muted small">${full ? 'Target reached. Now saving 15% of each trip\'s profit.' : 'Saving 30% of each trip\'s profit until it reaches ' + cedis(FUND_TARGET) + '. Then 15%.'}</p></section>
      <section class="card"><${Head} title="Second truck" to="#/reports" link="View report" /><${Gauge} part=${truck.part} color="#6b6bef" label="Second truck savings" />
        <div class="boxes"><${Box} value=${plain(truck.saved)} label="Saved" tone=${truck.saved < 0 ? 'bad' : 'blue'} /><${Box} value=${truck.trips === null ? '-' : truck.trips} label="Trips to go" /></div>
        <p class="muted small">Towards ${cedis(budget)}, after the emergency fund and repayments.${truck.trips ? ' Based on your average from ' + truck.count + ' finished ' + (truck.count === 1 ? 'trip' : 'trips') + (truck.owed ? ', and clearing the ' + cedis(truck.owed) + ' still owed.' : '.') : ''}</p></section></div>
    <div class="wide"><section class="card"><${Head} title="Trip summary" to="#/history" link="View history" />
        <div class="boxes"><${Box} value=${t.done} label="Finished" /><${Box} value=${t.done - t.late} label="On time" tone="good" /><${Box} value=${t.late} label="Late" tone="bad" /></div>
        ${!t.trips.length ? html`<p class="muted">Finished trips show here.</p>` : html`<div class="list">${t.trips.slice(0, 4).map((l) => html`<a key=${l.ref} class="recent" href=${'#/history/' + l.ref}><div><strong>${l.from} to ${l.to}</strong><div class="muted small">${l.ref}, ${l.goods}</div></div><div class="n"><strong class=${l.profit < 0 ? 'late' : ''}>${cedis(l.profit)}</strong><div class=${'small ' + (l.late ? 'late' : 'ok')}>${l.status !== 'done' ? 'So far' : l.late ? 'Late' : 'On time'}</div></div></a>`)}</div>`}</section>
      <section class="card"><h2>Monthly revenue and expenses</h2><${MonthlyChart} key=${period + picks.join()} data=${monthly(t)} /></section></div>`;
}

import { html, useState, useRef } from './preact.js';
import * as data from './data.js';
import { Field, newestFirst } from './ui.js';
import { LoadForm } from './loadform.js';
import { Cost, Receipt } from './payments.js';
import { PdfButton } from './pdfbutton.js';
import { tripPdf, fileName } from './pdf.js';
import { toForm, checkTrip, tripText, findTrips, expensesFor, costOf, profitOf, fuelOf, round2, cedis, niceDate } from './lib.js';

const amount = (v) => cedis(v).replace('GHS ', '');

function Trips({ loads, costs, find, setFind }) {
  const found = findTrips(loads, find).sort(newestFirst);
  const filtered = find.q.trim() || find.status !== 'all';
  return html`<div class="head"><h1>Trip history</h1></div>
    <div class="finder"><${Field} id="h-q" label="Find a trip"><input id="h-q" type="search" value=${find.q} onInput=${(e) => setFind({ ...find, q: e.target.value })} placeholder="OBS-001, Tema, rice or a driver" autocomplete="off" /><//>
      <${Field} id="h-status" label="Show"><select id="h-status" value=${find.status} onChange=${(e) => setFind({ ...find, status: e.target.value })}><option value="all">All trips</option><option value="road">On the road</option><option value="done">Finished</option></select><//></div>
    <section class="card">
      <p class="muted" role="status">${found.length} ${found.length === 1 ? 'trip' : 'trips'}${filtered ? ' of ' + loads.length : ''}</p>
      ${!loads.length ? html`<p class="muted">No trips yet. They show here as soon as a load is saved on the Shipments page.</p>`
        : !found.length ? html`<div><p>Nothing matches that.</p><button type="button" class="link" onClick=${() => setFind({ q: '', status: 'all' })}>Show all trips</button></div>`
        : html`<table class="trips"><thead><tr><th scope="col">Reference</th><th scope="col">Route</th><th scope="col">Load</th><th scope="col">Loaded</th><th scope="col" class="n">Revenue</th><th scope="col" class="n">Expenses</th><th scope="col" class="n">Profit</th></tr></thead>
          <tbody>${found.map((l) => {
            const t = tripText(l);
            const profit = profitOf(l, costs);
            return html`<tr key=${l.ref} onClick=${(e) => { if (!e.target.closest('a') && !String(getSelection())) location.hash = '#/history/' + l.ref; }}>
              <th scope="row"><a class="link" href=${'#/history/' + l.ref}>${l.ref}</a></th>
              <td class="route"><strong>${l.from} to ${l.to}</strong><div class=${'small ' + (t.late ? 'late' : l.status === 'done' ? 'muted' : 'ok')}>${t.text}</div></td>
              <td class="goods">${l.goods}, ${l.weight} t<div class="muted small">${l.driver}</div></td>
              <td class="day" data-label="Loaded">${niceDate(l.loadedOn)}</td>
              <td class="n" data-label="Revenue">${amount(l.revenue)}</td>
              <td class="n" data-label="Expenses">${amount(costOf(expensesFor(costs, l.ref)))}</td>
              <td class=${'n profit' + (profit < 0 ? ' late' : '')} data-label=${l.status === 'done' ? 'Profit' : 'Left so far'}><strong>${amount(profit)}</strong>${l.status !== 'done' && html`<div class="muted small sofar">so far</div>`}</td></tr>`;
          })}</tbody></table>
          <p class="muted small">All amounts in cedis. Profit on an open trip changes until you close it.</p>`}
    </section>`;
}

function Trip({ load, loads, costs, onPay }) {
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [withReceipts, setWithReceipts] = useState(false);
  const top = useRef(null);
  const done = load.status === 'done';
  const its = expensesFor(costs, load.ref).sort((a, b) => (a.spentOn < b.spentOn ? 1 : a.spentOn > b.spentOn ? -1 : 0));
  const profit = profitOf(load, costs);
  const t = tripText(load);
  const save = async () => {
    if (busy) return;
    const { load: next, errors: bad, ok } = checkTrip(form);
    setErrors(bad);
    if (!ok) { setNote(null); const first = document.getElementById('f-' + Object.keys(bad)[0]); if (first) first.focus(); return; }
    setBusy(true);
    try { await data.saveShipment(load.ref, next); setForm(null); setNote({ ok: true, text: load.ref + ' updated.' }); } catch (e) { setNote({ ok: false, text: data.problem(e) }); }
    setBusy(false);
    if (top.current) top.current.scrollIntoView({ block: 'start' });
  };
  const fuel = fuelOf(load, costs);
  const photos = its.filter((x) => x.receipt && x.receipt.type === 'image/jpeg').reverse();
  const papers = its.filter((x) => x.receipt && x.receipt.type !== 'image/jpeg').length;
  const pdf = async (say) => {
    const got = [];
    if (withReceipts) {
      for (const [i, x] of photos.entries()) {
        say('Adding receipt ' + (i + 1) + ' of ' + photos.length);
        got.push({ expense: x, ...(await data.getReceipt(x.receipt.id)) });
      }
    }
    say('Making the PDF');
    return { name: fileName(load.ref + ' ' + load.from + ' to ' + load.to), blob: await tripPdf(load, loads, costs, got), note: withReceipts && papers ? 'Receipts saved as PDFs are not inside it.' : '' };
  };
  const facts = [
    ['Goods', load.goods + ', ' + load.weight + ' tonnes'], ['Driver', load.driver], ['Truck', load.truck],
    ['Loaded', niceDate(load.loadedOn)], ['Days expected', load.daysExpected], done && ['Finished', niceDate(load.finishedOn)],
    load.distance && ['Distance', load.distance.toLocaleString('en-GB') + ' km'],
    fuel.litres > 0 && ['Fuel', fuel.litres.toLocaleString('en-GB') + ' litres' + (fuel.complete ? '' : ', some missing')],
    fuel.per100 !== null && ['Fuel use', fuel.per100.toFixed(1) + ' litres per 100 km'],
    fuel.costPerKm !== null && ['Fuel cost', cedis(round2(fuel.costPerKm)) + ' per km'],
    load.currency === 'CFA' && ['Paid in CFA', load.amount.toLocaleString('en-GB') + ' at ' + load.rate],
  ].filter(Boolean);
  return html`<div ref=${top}><a class="link back" href="#/history">Back to all trips</a></div>
    <div class="head"><div><h1>${load.ref}, ${load.from} to ${load.to}</h1><div class=${t.late ? 'late' : 'ok'}>${t.text}</div></div></div>
    <div class="pdfrow"><${PdfButton} label="Download PDF" make=${pdf} stamp=${JSON.stringify([load, its, withReceipts])} />
      ${photos.length > 0 && html`<label class="tick"><input type="checkbox" checked=${withReceipts} onChange=${(e) => setWithReceipts(e.target.checked)} />Include ${photos.length === 1 ? 'the receipt photo' : 'the ' + photos.length + ' receipt photos'}</label>`}</div>
    <div role="status">${note && html`<p class=${note.ok ? 'done' : 'alert'}>${note.text}</p>`}</div>
    <section class="card balance"><div class=${'big' + (profit < 0 ? ' minus' : '')}><div class="muted">${done ? 'Profit' : 'Left so far'}</div><div>${cedis(profit)}</div></div>
      <div><div class="muted">Revenue</div><div class="num">${cedis(load.revenue)}</div></div><div><div class="muted">Expenses</div><div class="num">${cedis(costOf(its))}</div></div>
      ${load.revenue > 0 && html`<div><div class="muted">Margin</div><div class="num">${Math.round(profit / load.revenue * 100)}%</div></div>`}</section>
    ${form ? html`<${LoadForm} form=${form} setForm=${(f) => { setNote(null); setForm(f); }} errors=${errors} loads=${loads} busy=${busy} editing=${load.ref} onSave=${save} onCancel=${() => { setForm(null); setErrors({}); setNote(null); }} />`
      : html`<section class="card"><div class="head"><h2>Trip details</h2>${data.canEdit() && html`<button type="button" class="btn line" onClick=${() => { setNote(null); setErrors({}); setForm({ ...toForm(load), ...(done ? { finishedOn: load.finishedOn } : {}) }); }}>Edit details</button>`}</div>
        <dl class="facts">${facts.map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl></section>`}
    <section class="card"><div class="head"><h2>Expenses</h2>${data.canEdit() && html`<button type="button" class="btn line" onClick=${() => onPay(load.ref)}>${done ? 'Correct expenses' : 'Add or change expenses'}</button>`}</div>
      ${its.length ? html`<div class="list">${its.map((x) => html`<${Cost} key=${x.id} x=${x} locked=${true} onReceipt=${() => setReceipt(x.receipt)} />`)}</div>` : html`<p class="muted">No expenses ${done ? 'were added to this trip.' : 'yet.'}</p>`}
      ${done && data.canEdit() && html`<p class="muted small">This trip is closed. To change its expenses, reopen it in Payments, then close it again.</p>`}</section>
    ${receipt && html`<${Receipt} key=${receipt.id} receipt=${receipt} onClose=${() => setReceipt(null)} />`}`;
}

export function History({ item, loads, costs, find, setFind, onPay }) {
  if (!loads || !costs) return html`<div class="head"><h1>Trip history</h1></div><p class="muted">Loading your trips</p>`;
  if (!item) return html`<${Trips} loads=${loads} costs=${costs} find=${find} setFind=${setFind} />`;
  const load = loads.find((l) => l.ref === item);
  if (!load) return html`<div class="head"><h1>Trip history</h1></div><section class="card"><p>There is no trip with that number. It may have been deleted.</p><a class="link" href="#/history">Back to all trips</a></section>`;
  return html`<${Trip} load=${load} loads=${loads} costs=${costs} onPay=${onPay} />`;
}

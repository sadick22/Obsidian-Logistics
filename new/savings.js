import { html, useState, useRef } from './preact.js';
import * as data from './data.js';
import { Field } from './ui.js';
import { GENERAL, FUND_TARGET, fund, checkDebt, checkRepayment, repaid, stillOwed, cedis, niceDate, today } from './lib.js';

const Bar = ({ part, label }) => html`<div class="bar" role="img" aria-label=${label}><div style=${{ width: Math.max(0, Math.min(100, part * 100)) + '%' }}></div></div>`;
const signed = (v) => (v > 0 ? '+' : '') + cedis(v);

function Fund({ loads, costs }) {
  const [all, setAll] = useState(false);
  const { balance, log } = fund(loads, costs);
  const full = balance >= FUND_TARGET;
  const lines = [...log].reverse();
  const shown = all ? lines : lines.slice(0, 8);
  const name = (ref) => (ref === GENERAL ? 'general truck costs' : ref);
  return html`<section class="card"><h2>Emergency fund</h2>
    <div class=${'sum' + (balance < 0 ? ' late' : '')}>${cedis(balance)}</div>
    <${Bar} part=${balance / FUND_TARGET} label=${cedis(balance) + ' of ' + cedis(FUND_TARGET)} />
    <p class="muted">${balance < 0 ? 'More has been spent than finished trips have put in. Check for a trip that was reopened or changed.'
      : full ? 'Above ' + cedis(FUND_TARGET) + ', so 15% of the next trip\'s profit goes in.'
      : cedis(FUND_TARGET - balance) + ' to go until ' + cedis(FUND_TARGET) + '. Until then, 30% of each finished trip\'s profit goes in. After that, 15%.'}</p>
    ${!lines.length ? html`<p class="muted">Nothing yet. The fund starts filling when a trip is closed with a profit.</p>`
      : html`<ul class="log">${shown.map((e, i) => html`<li key=${lines.length - i}><div>
          <strong>${e.spend ? e.spend.category : html`<a class="link" href=${'#/history/' + e.ref}>${e.ref}</a>`}</strong>
          <div class="muted small">${niceDate(e.day)}, ${e.spend ? ['paid for ' + name(e.ref), e.spend.note].filter(Boolean).join(', ') : e.profit > 0 ? e.share + '% of ' + cedis(e.profit) + ' profit' : 'no profit, nothing added'}</div></div>
          <div class="n"><strong class=${e.change < 0 ? 'late' : e.change > 0 ? 'ok' : 'muted'}>${signed(e.change)}</strong><div class="muted small">${cedis(e.balance)} in fund</div></div></li>`)}</ul>
        ${lines.length > 8 && html`<div><button type="button" class="link" onClick=${() => setAll(!all)}>${all ? 'Show less' : 'Show all ' + lines.length}</button></div>`}`}
  </section>`;
}

function Person({ d, run }) {
  const left = stillOwed(d);
  const paid = repaid(d);
  const blank = () => ({ amount: '', paidOn: today() });
  const [mode, setMode] = useState(''); // '', 'pay', 'edit', 'delete', or the id of a repayment to delete
  const [pay, setPay] = useState(blank);
  const [form, setForm] = useState({ name: '', owed: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const go = (m) => { setMode(m); setErrors({}); };
  const act = async (work, text) => { if (busy) return; setBusy(true); const ok = await run(work, text); setBusy(false); if (ok) go(''); return ok; };
  const send = async (e) => {
    e.preventDefault();
    const r = mode === 'pay' ? checkRepayment(pay, left) : checkDebt(form, paid);
    setErrors(r.errors);
    if (!r.ok) { const el = document.getElementById(Object.keys(r.errors)[0] + '-' + d.id); if (el) el.focus(); return; }
    if (mode === 'edit') await act(() => data.saveDebt(d.id, r.values), r.values.name + ' updated.');
    else if (await act(() => data.addRepayment(d.id, r.values), cedis(r.values.amount) + ' paid back to ' + d.name + '.')) setPay(blank());
  };
  const input = (obj, put, k, props) => html`<input id=${k + '-' + d.id} value=${obj[k]} onInput=${(e) => put({ ...obj, [k]: e.target.value })} autocomplete="off" aria-invalid=${errors[k] ? 'true' : 'false'} aria-describedby=${errors[k] ? k + '-' + d.id + '-err' : undefined} ...${props} />`;
  const money = { inputmode: 'decimal' };
  const list = [...d.payments].sort((a, b) => (a.paidOn < b.paidOn ? 1 : a.paidOn > b.paidOn ? -1 : 0));
  return html`<div class="person" role="group" aria-label=${d.name}>
    <div class="ends"><strong>${d.name}</strong><strong class=${'n' + (left <= 0 ? ' ok' : '')}>${left > 0 ? cedis(left) + ' left' : 'Paid off'}</strong></div>
    <${Bar} part=${paid / d.owed} label=${cedis(paid) + ' paid back of ' + cedis(d.owed)} />
    <div class="muted small">${cedis(paid)} paid back of ${cedis(d.owed)}</div>
    ${list.length > 0 && html`<ul class="log">${list.map((p) => html`<li key=${p.id}><span>${niceDate(p.paidOn)}</span><div class="ends"><strong>${cedis(p.amount)}</strong>
      ${data.canEdit() && (mode === p.id
        ? html`<button type="button" class="btn danger" disabled=${busy} onClick=${() => act(() => data.removeRepayment(d.id, p.id), 'Repayment of ' + cedis(p.amount) + ' to ' + d.name + ' deleted.')}>Delete</button><button type="button" class="btn line" disabled=${busy} onClick=${() => go('')}>Keep</button>`
        : html`<button type="button" class="link" onClick=${() => go(p.id)} aria-label=${'Delete repayment of ' + cedis(p.amount) + ' to ' + d.name}>Delete</button>`)}</div></li>`)}</ul>`}
    ${!data.canEdit() ? null : mode === 'pay' || mode === 'edit' ? html`<form onSubmit=${send} novalidate><div class="pair">
        ${mode === 'pay' ? html`<${Field} id=${'amount-' + d.id} label="Amount paid back (GHS)" error=${errors.amount}>${input(pay, setPay, 'amount', money)}<//><${Field} id=${'paidOn-' + d.id} label="Date" error=${errors.paidOn}>${input(pay, setPay, 'paidOn', { type: 'date' })}<//>`
          : html`<${Field} id=${'name-' + d.id} label="Name" error=${errors.name}>${input(form, setForm, 'name')}<//><${Field} id=${'owed-' + d.id} label="Total owed at the start (GHS)" error=${errors.owed}>${input(form, setForm, 'owed', money)}<//>`}
      </div><div class="row-btns"><button class="btn" disabled=${busy}>${busy ? 'Saving' : mode === 'pay' ? 'Save repayment' : 'Save changes'}</button><button type="button" class="btn line" disabled=${busy} onClick=${() => go('')}>Cancel</button></div></form>`
      : mode === 'delete' ? html`<div class="row-btns"><span>Delete ${d.name}${list.length ? ' and ' + list.length + (list.length === 1 ? ' repayment' : ' repayments') : ''} for good?</span><button type="button" class="btn danger" disabled=${busy} onClick=${() => act(() => data.removeDebt(d.id), d.name + ' deleted.')}>Delete</button><button type="button" class="btn line" disabled=${busy} onClick=${() => go('')}>Keep</button></div>`
      : html`<div class="row-btns">${left > 0 && html`<button type="button" class="btn line" onClick=${() => go('pay')} aria-label=${'Record repayment to ' + d.name}>Record repayment</button>`}
          <button type="button" class="link" onClick=${() => { setForm({ name: d.name, owed: String(d.owed) }); go('edit'); }} aria-label=${'Edit ' + d.name}>Edit</button><button type="button" class="link" onClick=${() => go('delete')} aria-label=${'Delete ' + d.name}>Delete</button></div>`}
  </div>`;
}

function Owed({ debts, run }) {
  const [form, setForm] = useState({ name: '', owed: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const left = debts.reduce((t, d) => t + stillOwed(d), 0);
  const list = [...debts].sort((a, b) => stillOwed(b) - stillOwed(a) || a.name.localeCompare(b.name));
  const add = async (e) => {
    e.preventDefault();
    if (busy) return;
    const r = checkDebt(form);
    setErrors(r.errors);
    if (!r.ok) { document.getElementById('d-' + Object.keys(r.errors)[0]).focus(); return; }
    setBusy(true);
    if (await run(() => data.addDebt(r.values), r.values.name + ' added, ' + cedis(r.values.owed) + ' owed.')) setForm({ name: '', owed: '' });
    setBusy(false);
  };
  const input = (k, props) => html`<input id=${'d-' + k} value=${form[k]} onInput=${(e) => setForm({ ...form, [k]: e.target.value })} autocomplete="off" aria-invalid=${errors[k] ? 'true' : 'false'} aria-describedby=${errors[k] ? 'd-' + k + '-err' : undefined} ...${props} />`;
  return html`<section class="card"><h2>Money owed</h2><div class="sum">${cedis(left)}</div>
    ${!list.length ? html`<p class="muted">Nobody on the list yet.${data.canEdit() ? ' Add each person and what you still owe them.' : ''}</p>` : html`<div class="list">${list.map((d) => html`<${Person} key=${d.id} d=${d} run=${run} />`)}</div>`}
    ${data.canEdit() && html`<form class="add" onSubmit=${add} novalidate><div class="pair"><${Field} id="d-name" label="Who do you owe?" error=${errors.name}>${input('name')}<//><${Field} id="d-owed" label="Amount owed (GHS)" error=${errors.owed}>${input('owed', { inputmode: 'decimal' })}<//></div>
      <div><button class="btn" disabled=${busy}>${busy ? 'Saving' : 'Add person'}</button></div></form>`}
  </section>`;
}

export function Savings({ loads, costs, debts }) {
  const [note, setNote] = useState(null);
  const top = useRef(null);
  if (!loads || !costs || !debts) return html`<div class="head"><h1>Savings and debts</h1></div><p class="muted">Loading your savings</p>`;
  const run = async (work, text) => {
    let ok = true;
    try { await work(); setNote({ ok, text }); } catch (e) { ok = false; setNote({ ok, text: data.problem(e) }); }
    if (top.current) top.current.scrollIntoView({ block: 'start' });
    return ok;
  };
  return html`<div class="head" ref=${top}><h1>Savings and debts</h1></div>
    <div role="status">${note && html`<p class=${note.ok ? 'done' : 'alert'}>${note.text}</p>`}</div>
    <div class="halves"><${Fund} loads=${loads} costs=${costs} /><${Owed} debts=${debts} run=${run} /></div>`;
}

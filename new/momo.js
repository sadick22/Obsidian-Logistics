import { html, useState, useRef } from './preact.js';
import * as data from './data.js';
import { Field, newestFirst } from './ui.js';
import { readStatement } from './momo-read.js';
import { GENERAL, CATEGORIES, checkExpense, blankExpense, fund, newestMomo, momoCost, momoMatch, momoToSort, likelyExpenses, momoSums, total, round2, cedis, niceDate } from './lib.js';

const ACCOUNT = { pay: 'MoMo Pay', wallet: 'Main wallet' };
const lines = (n) => n + (n === 1 ? ' transaction' : ' transactions');
const typeName = (m) => (m.own ? (m.kind === 'pay' ? 'Moved to the main wallet' : 'Between your own accounts') : m.type.charAt(0).toUpperCase() + m.type.slice(1).toLowerCase());

function Preview({ found, list, busy, onSave, onCancel, setWay }) {
  const have = new Set(list.map((m) => m.key));
  const fresh = found.lines.filter((m) => !have.has(m.kind + '-' + m.id));
  const s = momoSums(found.lines);
  const odd = found.lines.filter((m) => !m.fits).length;
  const unsure = fresh.filter((m) => !m.way);
  const last = found.lines[found.lines.length - 1];
  return html`<section class="card editing"><h2>Check before saving</h2>
    <p>${found.account}, ${lines(found.lines.length)} from ${niceDate(found.lines[0].day)} to ${niceDate(last.day)}. ${fresh.length === found.lines.length ? '' : fresh.length ? found.lines.length - fresh.length + ' already saved, ' + fresh.length + ' new.' : 'All of them are already saved.'}</p>
    <dl class="facts"><div><dt>Money in</dt><dd>${cedis(s.in)}</dd></div><div><dt>Money out</dt><dd>${cedis(s.out)}</dd></div>${s.moved > 0 && html`<div><dt>Moved to the main wallet</dt><dd>${cedis(s.moved)}</dd></div>`}<div><dt>Balance at the end</dt><dd>${cedis(last.balance)}</dd></div></dl>
    ${odd > 0 && html`<p class="warn">The balances do not add up on ${odd === 1 ? 'one line' : odd + ' lines'}, so something may be missing from the statement. Check those lines after saving.</p>`}
    ${unsure.map((m) => html`<${Field} key=${m.id} id=${'w-' + m.id} label=${niceDate(m.day) + ', ' + cedis(m.amount) + ', ' + (m.name || m.type) + '. Did this come in or go out?'}><select id=${'w-' + m.id} value="" onChange=${(e) => setWay(m.id, e.target.value)}><option value="">Choose</option><option value="in">Money in</option><option value="out">Money out</option></select><//>`)}
    <div class="row-btns">${fresh.length > 0 && html`<button type="button" class="btn" disabled=${busy || unsure.length > 0} onClick=${() => onSave(fresh)}>${busy ? 'Saving' : 'Save ' + lines(fresh.length)}</button>`}<button type="button" class="btn line" disabled=${busy} onClick=${onCancel}>${fresh.length ? 'Cancel' : 'Close'}</button></div></section>`;
}

function AddExpense({ m, road, fundLeft, run, onDone }) {
  const [form, setForm] = useState({ ...blankExpense(), paid: String(momoCost(m)), spentOn: m.day, note: '' });
  const [load, setLoad] = useState(road[0] ? road[0].ref : GENERAL);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const put = (patch) => { setErrors({}); setForm({ ...form, ...patch }); };
  const id = (k) => 'm-' + k + '-' + m.key;
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const { expense, errors: bad, ok } = checkExpense(form, fundLeft);
    setErrors(bad);
    if (!ok) { const el = document.getElementById(id(Object.keys(bad)[0])); if (el) el.focus(); return; }
    setBusy(true);
    const good = await run(() => data.expenseFromMomo(m.key, load, expense), expense.category + ' ' + cedis(expense.amount) + ' added to ' + (load === GENERAL ? 'general truck costs' : load) + '.');
    setBusy(false);
    if (good) onDone();
  };
  return html`<form onSubmit=${save} novalidate><div class="pair"><${Field} id=${id('load')} label="Which load?"><select id=${id('load')} value=${load} onChange=${(e) => setLoad(e.target.value)}>${road.map((l) => html`<option key=${l.ref} value=${l.ref}>${l.ref}, ${l.from} to ${l.to}</option>`)}<option value=${GENERAL}>General truck costs, no load</option></select><//>
      <${Field} id=${id('category')} label="What was it for?"><select id=${id('category')} value=${form.category} onChange=${(e) => put({ category: e.target.value })}>${CATEGORIES.map((c) => html`<option key=${c} value=${c}>${c}</option>`)}</select><//>
      ${form.category === 'Fuel' && html`<${Field} id=${id('litres')} label="Litres (optional)" error=${errors.litres}><input id=${id('litres')} inputmode="decimal" autocomplete="off" value=${form.litres} onInput=${(e) => put({ litres: e.target.value })} /><//>`}
      <${Field} id=${id('note')} label=${form.category === 'Other' ? 'What was it?' : 'Note (optional)'} error=${errors.note}><input id=${id('note')} autocomplete="off" value=${form.note} onInput=${(e) => put({ note: e.target.value })} /><//></div>
    ${fundLeft > 0 && html`<div><label class="tick"><input id=${id('fromFund')} type="checkbox" checked=${form.fromFund} onChange=${(e) => put({ fromFund: e.target.checked })} />Paid from the emergency fund</label>${errors.fromFund && html`<span class="err">${errors.fromFund}</span>`}</div>`}
    ${errors.spentOn && html`<span class="err">${errors.spentOn}</span>`}
    <p class="muted small">${cedis(momoCost(m))} on ${niceDate(m.day)}${momoCost(m) > m.amount ? ', including ' + cedis(round2(momoCost(m) - m.amount)) + ' in MoMo charges' : ''}. Trips that are closed are not in the list.</p>
    <div class="row-btns"><button class="btn" disabled=${busy}>${busy ? 'Saving' : 'Add expense'}</button><button type="button" class="btn line" disabled=${busy} onClick=${onDone}>Cancel</button></div></form>`;
}

function Item({ m, list, loads, costs, road, fundLeft, run }) {
  const [mode, setMode] = useState(''); // '', 'add', 'load' or 'delete'
  const [busy, setBusy] = useState(false);
  const match = momoMatch(m, loads, costs);
  const maybe = !match && m.way === 'out' ? likelyExpenses(m, list, costs)[0] : null;
  const act = async (work, text) => { setBusy(true); await run(work, text); setBusy(false); setMode(''); };
  const link = (value, text) => act(() => data.linkMomo(m.key, value), text);
  const where = (x) => x.category + ' ' + cedis(x.amount) + ', ' + niceDate(x.spentOn) + ', ' + (x.load === GENERAL ? 'general truck costs' : x.load);
  const who = m.own ? typeName(m) : m.name || m.party || typeName(m);
  const got = match && match.load ? total(list.filter((x) => x.link && x.link.load === match.load.ref)) : 0;
  const about = who + ', ' + cedis(m.amount) + ', ' + niceDate(m.day);
  return html`<div class="person momo" role="group" aria-label=${about}>
    <div class="ends"><strong>${who}</strong><strong class=${m.own ? 'muted' : m.way === 'in' ? 'ok' : ''}>${m.own ? '' : m.way === 'in' ? '+' : '-'}${cedis(m.amount)}</strong></div>
    <div class="muted small">${[niceDate(m.day), m.own ? '' : typeName(m), m.own ? '' : m.party, m.fees + m.tax > 0 ? cedis(round2(m.fees + m.tax)) + ' charges' : '', m.note ? 'reference "' + m.note + '"' : '', ACCOUNT[m.kind] + ' balance ' + cedis(m.balance)].filter(Boolean).join(', ')}</div>
    ${!m.fits && html`<div class="small late">The balance does not add up here.</div>`}
    ${match && match.expense && html`<div class="small ok">Expense: ${where(match.expense)}</div>`}
    ${match && match.load && html`<div class="small ok">Payment for ${match.load.ref}, ${match.load.from} to ${match.load.to}. ${cedis(got)} of ${cedis(match.load.revenue)} received by MoMo.</div>`}
    ${match && match.skip && html`<div class="small muted">Left out</div>`}
    ${!data.canEdit() || m.own ? null
      : mode === 'add' ? html`<${AddExpense} m=${m} road=${road} fundLeft=${fundLeft} run=${run} onDone=${() => setMode('')} />`
      : mode === 'load' ? html`<${Field} id=${'l-' + m.key} label="Which load did this pay for?"><select id=${'l-' + m.key} disabled=${busy} value="" onChange=${(e) => e.target.value && link({ load: e.target.value }, cedis(m.amount) + ' matched to ' + e.target.value + '.')}><option value="">Choose the load</option>${[...loads].sort(newestFirst).map((l) => html`<option key=${l.ref} value=${l.ref}>${l.ref}, ${l.from} to ${l.to}, ${cedis(l.revenue)}</option>`)}</select><//><div><button type="button" class="link" onClick=${() => setMode('')}>Cancel</button></div>`
      : mode === 'delete' ? html`<div class="row-btns"><span>Remove this line from the list?</span><button type="button" class="btn danger" disabled=${busy} onClick=${() => act(() => data.removeMomo(m.key), 'Line removed. Uploading the statement again brings it back.')}>Remove</button><button type="button" class="btn line" disabled=${busy} onClick=${() => setMode('')}>Keep</button></div>`
      : match ? html`<div><button type="button" class="link" disabled=${busy} onClick=${() => link(null, 'Back in the list to sort.' + (match.expense ? ' The expense itself is still in Payments.' : ''))} aria-label=${'Undo for ' + about}>Undo</button></div>`
      : html`${maybe && html`<div class="maybe"><span>Already entered? ${where(maybe)}</span><button type="button" class="btn line" disabled=${busy} onClick=${() => link({ expense: maybe.id }, 'Matched to ' + where(maybe) + '.')}>Yes, match it</button></div>`}
        <div class="row-btns">${m.way === 'out' ? html`<button type="button" class="btn line" onClick=${() => setMode('add')} aria-label=${'Add as expense: ' + about}>Add as expense</button>` : html`<button type="button" class="btn line" onClick=${() => setMode('load')} aria-label=${'Match to a load: ' + about}>Match to a load</button>`}
          <button type="button" class="link" disabled=${busy} onClick=${() => link({ skip: true }, 'Left out.')} aria-label=${'Leave out ' + about}>Leave out</button><button type="button" class="link" onClick=${() => setMode('delete')} aria-label=${'Remove ' + about}>Remove</button></div>`}
  </div>`;
}

export function Momo({ list, loads, costs }) {
  const [found, setFound] = useState(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [show, setShow] = useState('');
  const [many, setMany] = useState(30);
  const top = useRef(null);
  if (!list || !loads || !costs) return html`<div class="head"><h1>Mobile money</h1></div><p class="muted">Loading mobile money</p>`;
  const toTop = () => top.current && top.current.scrollIntoView({ block: 'start' });
  const run = async (work, text) => {
    try { await work(); setNote({ ok: true, text }); return true; } catch (e) { setNote({ ok: false, text: data.problem(e) }); toTop(); return false; }
  };
  const choose = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setReading(true); setNote(null); setFound(null);
    try { setFound(await readStatement(f)); } catch (x) { if (!x.friendly) console.error(x); setNote({ ok: false, text: x.friendly || 'That statement could not be read. Check your connection and try again.' }); }
    setReading(false);
  };
  const keep = async (fresh) => {
    setBusy(true);
    if (await run(() => data.saveMomo(fresh), lines(fresh.length) + ' saved.')) { setFound(null); setShow(''); }
    setBusy(false);
    toTop();
  };
  const all = [...list].sort(newestMomo);
  const sort = momoToSort(all, loads, costs);
  const now = show || (sort.length ? 'sort' : 'all');
  const shown = now === 'sort' ? sort : now === 'in' ? all.filter((m) => !m.own && m.way === 'in') : now === 'out' ? all.filter((m) => !m.own && m.way === 'out') : all;
  const s = momoSums(all);
  const road = loads.filter((l) => l.status === 'road').sort(newestFirst);
  const fundLeft = fund(loads, costs).balance;
  const latest = ['pay', 'wallet'].map((k) => all.find((m) => m.kind === k)).filter(Boolean);
  const needWallet = s.moved > 0 && !all.some((m) => m.kind === 'wallet');
  return html`<div class="head" ref=${top}><h1>Mobile money</h1>${data.canEdit() && html`<div class="file"><input id="mm-file" type="file" accept="application/pdf" disabled=${reading || busy} onChange=${choose} /><label for="mm-file">${reading ? 'Reading the statement' : 'Upload statement'}</label></div>`}</div>
    <div role="status">${note && html`<p class=${note.ok ? 'done' : 'alert'}>${note.text}</p>`}</div>
    ${found && html`<${Preview} found=${found} list=${list} busy=${busy} onSave=${keep} onCancel=${() => setFound(null)} setWay=${(id, way) => setFound({ ...found, lines: found.lines.map((m) => (m.id === id ? { ...m, way: way || null } : m)) })} />`}
    ${!all.length ? html`<section class="card"><h2>No statement yet</h2><p class="muted">${data.canEdit() ? 'Download the PDF from MTN\'s statement site and upload it here. You can check everything before it is saved, and uploading the same days twice never counts anything twice.' : 'Transactions show here once the owner uploads a statement.'}</p></section>`
      : html`<section class="card balance">${latest.map((m) => html`<div key=${m.kind} class="big"><div class="muted">${ACCOUNT[m.kind]}, ${niceDate(m.day)}</div><div>${cedis(m.balance)}</div></div>`)}
          <div><div class="muted">Money in</div><div class="num">${cedis(s.in)}</div></div><div><div class="muted">Money out</div><div class="num">${cedis(s.out)}</div></div>${s.moved > 0 && html`<div><div class="muted">Moved to main wallet</div><div class="num">${cedis(s.moved)}</div></div>`}${s.charges > 0 && html`<div><div class="muted">Charges</div><div class="num">${cedis(s.charges)}</div></div>`}</section>
        ${needWallet && html`<p class="warn">${cedis(s.moved)} was moved from MoMo Pay to the number's main wallet. This statement does not show what it was spent on after that. Upload the main wallet's statement as well to see it.</p>`}
        <section class="card"><div class="head"><h2>Transactions</h2><div class="field"><select aria-label="Which transactions to show" value=${now} onChange=${(e) => { setShow(e.target.value); setMany(30); }}><option value="sort">To sort (${sort.length})</option><option value="all">All (${all.length})</option><option value="in">Money in</option><option value="out">Money out</option></select></div></div>
          ${!shown.length ? html`<p class="muted">${now === 'sort' ? 'Everything is sorted.' : 'None.'}</p>` : html`<div class="list">${shown.slice(0, many).map((m) => html`<${Item} key=${m.key} m=${m} list=${list} loads=${loads} costs=${costs} road=${road} fundLeft=${fundLeft} run=${run} />`)}</div>`}
          ${shown.length > many && html`<div><button type="button" class="link" onClick=${() => setMany(many + 30)}>Show more</button></div>`}
          <p class="muted small">Matching a payment to a load does not change its revenue. Only "Add as expense" changes your numbers.</p></section>`}`;
}

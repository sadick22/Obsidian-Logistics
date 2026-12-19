import { html, useState, useRef } from './preact.js';
import * as data from './data.js';
import { Field, Bar, newestFirst } from './ui.js';
import { ExpenseForm, Receipt } from './payments.js';
import { GENERAL, FUND_TARGET, fund, blankExpense, checkExpense, toExpenseForm, toNumber, round2, cedis, niceDate } from './lib.js';

const signed = (v) => (v > 0 ? '+' : '') + cedis(v);
export const blankUse = () => ({ form: { ...blankExpense(), category: 'Repairs', fromFund: true }, photo: null, load: GENERAL });

function Line({ e, load, onEdit, onRemove, onReceipt }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const remove = async () => { setBusy(true); if (!(await onRemove())) { setBusy(false); setSure(false); } };
  const x = e.spend;
  const closed = !!load && load.status === 'done';
  const about = x ? (x.note || x.category) + ', ' + cedis(x.amount) : '';
  const why = !x ? (e.profit > 0 ? e.share + '% of ' + cedis(e.profit) + ' profit' : 'no profit, nothing added')
    : [x.note ? x.category : '', load ? 'for ' + load.ref : '', x.currency === 'CFA' ? x.paid.toLocaleString('en-GB') + ' CFA at ' + x.rate : ''].filter(Boolean).join(', ');
  return html`<li class="move"><div class="ends"><div class="what"><strong>${x ? x.note || x.category : html`<a class="link" href=${'#/history/' + e.ref}>${e.ref}</a>`}</strong>
      <div class="muted small">${[niceDate(e.day), why].filter(Boolean).join(', ')}</div></div>
      <div class="n"><strong class=${e.change < 0 ? 'late' : e.change > 0 ? 'ok' : 'muted'}>${signed(e.change)}</strong><div class="muted small">${cedis(e.balance)} in fund</div></div></div>
    ${x && html`<div class="acts">${sure ? html`<span>Delete this and put ${cedis(x.amount)} back in the fund?</span><button type="button" class="btn danger" disabled=${busy} onClick=${remove}>Delete</button><button type="button" class="btn line" disabled=${busy} onClick=${() => setSure(false)}>Keep</button>`
      : html`${x.receipt && html`<button type="button" class="link" onClick=${onReceipt} aria-label=${'See receipt for ' + about}>See receipt</button>`}
        ${closed ? html`<a class="link" href=${'#/history/' + load.ref}>Open ${load.ref}</a>`
          : data.canEdit() && html`<button type="button" class="link" onClick=${onEdit} aria-label=${'Edit ' + about}>Edit</button><button type="button" class="link" onClick=${() => setSure(true)} aria-label=${'Delete ' + about}>Delete</button>`}`}</div>`}</li>`;
}

export function Fund({ loads, costs, draft, setDraft }) {
  const [edit, setEdit] = useState(null); // { old, form, photo, keep }
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [all, setAll] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const top = useRef(null);
  if (!loads || !costs) return html`<div class="head"><h1>Emergency fund</h1></div><p class="muted">Loading the fund</p>`;

  const { balance, log } = fund(loads, costs);
  const putIn = round2(log.reduce((t, e) => t + (e.spend ? 0 : e.change), 0));
  const used = round2(log.reduce((t, e) => t + (e.spend ? e.spend.amount : 0), 0));
  const lines = [...log].reverse();
  const road = loads.filter((l) => l.status === 'road').sort(newestFirst);
  const now = edit || draft;
  const forLoad = edit ? edit.old.load : road.some((l) => l.ref === draft.load) ? draft.load : GENERAL;
  const change = (patch) => { setNote(null); setErrors({}); edit ? setEdit({ ...edit, ...patch }) : setDraft({ ...draft, ...patch }); };
  const has = edit ? fund(loads, costs.filter((x) => x.id !== edit.old.id)).balance : balance;
  const typed = round2((toNumber(now.form.paid) || 0) * (now.form.currency === 'CFA' ? (toNumber(now.form.rate) || 0) / 1000 : 1));
  const toTop = () => top.current && top.current.scrollIntoView({ block: 'start' });
  const leave = () => { setEdit(null); setErrors({}); };
  const run = async (work, text) => {
    setBusy(true);
    let good = true;
    try { await work(); setNote({ ok: true, text }); } catch (e) { good = false; setNote({ ok: false, text: data.problem(e) }); }
    setBusy(false);
    toTop();
    return good;
  };
  const save = async () => {
    if (busy) return;
    const { expense, errors: bad, ok } = checkExpense({ ...now.form, fromFund: true }, has);
    if (bad.fromFund) bad.paid = has > 0 ? 'The fund only has ' + cedis(has) + '. Put the rest in Payments as a normal expense.' : 'The fund is empty. Put this in Payments as a normal expense.';
    setErrors(bad);
    if (!ok) {
      setNote(null);
      const first = document.getElementById('e-' + Object.keys(bad).find((k) => k !== 'fromFund'));
      if (first) first.focus();
      return;
    }
    const good = await run(() => data.saveExpense({ load: forLoad, values: expense, old: edit && edit.old, photo: now.photo, keep: !!edit && edit.keep }),
      (expense.note || expense.category) + (edit ? ' updated. ' : ' saved, ' + cedis(expense.amount) + '. ') + cedis(round2(has - expense.amount)) + ' left in the fund.');
    if (!good) return;
    if (edit) leave(); else setDraft(blankUse());
  };

  return html`<div class="head" ref=${top}><h1>Emergency fund</h1></div>
    <div role="status">${note && html`<p class=${note.ok ? 'done' : 'alert'}>${note.text}</p>`}</div>
    <section class="card"><div class="balance"><div class=${'big' + (balance < 0 ? ' minus' : '')}><div class="muted">In the fund</div><div>${cedis(balance)}</div></div>
        <div><div class="muted">Put in by trips</div><div class="num">${cedis(putIn)}</div></div><div><div class="muted">Used</div><div class="num">${cedis(used)}</div></div><div><div class="muted">Target</div><div class="num">${cedis(FUND_TARGET)}</div></div></div>
      <${Bar} part=${balance / FUND_TARGET} label=${cedis(balance) + ' of ' + cedis(FUND_TARGET)} />
      <p class="muted">${balance < 0 ? 'More has been used than finished trips have put in. Check for a trip that was reopened or changed.'
        : balance >= FUND_TARGET ? 'Target reached, so 15% of the next trip\'s profit goes in. If you use the fund and it drops below ' + cedis(FUND_TARGET) + ', it goes back to 30%.'
        : cedis(FUND_TARGET - balance) + ' to go until ' + cedis(FUND_TARGET) + '. Until then, 30% of each finished trip\'s profit goes in. After that, 15%.'}</p></section>
    <div class=${data.canEdit() ? 'two' : ''}>
      ${data.canEdit() && html`<${ExpenseForm} key=${edit ? edit.old.id : 'new'} fund=${true} form=${now.form} setForm=${(form) => change({ form })} photo=${now.photo} setPhoto=${(photo) => change({ photo })}
        kept=${edit && edit.keep ? edit.old.receipt : null} dropKept=${() => change({ keep: false })} errors=${errors} busy=${busy} editing=${!!edit} fundLeft=${has} onSave=${save} onCancel=${leave} summary=${html`<p class="sumline"><span>In the fund now</span><strong>${cedis(has)}</strong><span>Left after this</span><strong class=${typed > has ? 'late' : ''}>${cedis(round2(has - typed))}</strong></p>`}>
        ${!edit && road.length > 0 && html`<${Field} id="e-load" label="Was it for a load?"><select id="e-load" value=${forLoad} onChange=${(e) => change({ load: e.target.value })}><option value=${GENERAL}>No, for the truck in general</option>${road.map((l) => html`<option key=${l.ref} value=${l.ref}>${l.ref}, ${l.from} to ${l.to}</option>`)}</select><//>`}<//>`}
      <section class="card"><h2>Money in and out</h2>
        ${!lines.length ? html`<p class="muted">Nothing yet. The fund starts filling when a trip is closed with a profit.</p>`
          : html`<ul class="log">${(all ? lines : lines.slice(0, 10)).map((e) => html`<${Line} key=${e.spend ? e.spend.id : e.ref} e=${e} load=${e.spend && loads.find((l) => l.ref === e.spend.load)} onReceipt=${() => setReceipt(e.spend.receipt)}
              onEdit=${() => { setEdit({ old: e.spend, form: toExpenseForm(e.spend), photo: null, keep: !!e.spend.receipt }); setErrors({}); setNote(null); toTop(); }}
              onRemove=${async () => { const good = await run(() => data.removeExpense(e.spend), (e.spend.note || e.spend.category) + ' deleted. ' + cedis(e.spend.amount) + ' is back in the fund.'); if (good && edit && edit.old.id === e.spend.id) leave(); return good; }} />`)}</ul>
            ${lines.length > 10 && html`<div><button type="button" class="link" onClick=${() => setAll(!all)}>${all ? 'Show less' : 'Show all ' + lines.length}</button></div>`}`}
        <p class="muted small">Anything paid from the fund also counts as an expense in your profit, so there is no need to add it again in Payments.</p></section></div>
    ${receipt && html`<${Receipt} key=${receipt.id} receipt=${receipt} onClose=${() => setReceipt(null)} />`}`;
}

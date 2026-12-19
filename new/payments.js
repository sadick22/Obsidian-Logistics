import { html, useState, useEffect, useRef } from './preact.js';
import * as data from './data.js';
import { Field, newestFirst } from './ui.js';
import { prepareReceipt } from './photo.js';
import {
  GENERAL, CATEGORIES, blankExpense, checkExpense, toExpenseForm, expensesFor, costOf, profitOf, fund,
  sameExpense, checkDistance, knownDistance, cedis, niceDate, progress, today, toNumber, round2, daysBetween,
} from './lib.js';

export function Receipt({ receipt, title = 'Receipt', onClose }) {
  const box = useRef(null);
  const [got, setGot] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let url = '';
    let here = true;
    box.current.showModal();
    data.getReceipt(receipt.id).then((f) => { if (here) { url = URL.createObjectURL(f.blob); setGot({ ...f, url }); } })
      .catch((e) => { console.error(e); if (here) setError('Could not open this. Check your connection and try again.'); });
    return () => { here = false; if (url) URL.revokeObjectURL(url); };
  }, []);
  return html`<dialog ref=${box} onClose=${onClose} aria-label=${title}>
    <div class="head"><h2>${title}</h2><button type="button" class="btn line" onClick=${() => box.current.close()}>Close</button></div>
    ${error ? html`<p class="alert" role="alert">${error}</p>` : !got ? html`<p class="muted">Opening it</p>`
      : got.type === 'application/pdf' ? html`<p><a class="link" href=${got.url} target="_blank" rel="noopener">Open ${got.name}</a></p>`
      : html`<img src=${got.url} alt=${title + ' ' + got.name} />`}
  </dialog>`;
}

// fund: the form on the Emergency fund page, where every cost is paid by the fund
export function ExpenseForm({ fund: own, summary, children, form, setForm, photo, setPhoto, kept, dropKept, errors, busy, editing, fundLeft, loadRate, onSave, onCancel }) {
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const cfa = form.currency === 'CFA';
  const worth = cfa && toNumber(form.paid) && toNumber(form.rate) ? 'Equals ' + cedis(round2(toNumber(form.paid) * toNumber(form.rate) / 1000)) : '';
  const cost = (toNumber(form.paid) || 0) * (cfa ? (toNumber(form.rate) || 0) / 1000 : 1);
  const each = cost && toNumber(form.litres) ? cedis(round2(cost / toNumber(form.litres))) + ' a litre' : '';
  const input = (k, props) => html`<input id=${'e-' + k} value=${form[k]} onInput=${set(k)} autocomplete="off" aria-invalid=${errors[k] ? 'true' : 'false'} aria-describedby=${errors[k] ? 'e-' + k + '-err' : undefined} ...${props} />`;
  const choose = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setReading(true); setFileError('');
    try { setPhoto(await prepareReceipt(f)); } catch (x) { if (!x.friendly) console.error(x); setFileError(x.friendly || 'That file could not be read. Try another.'); }
    setReading(false);
  };
  const named = photo ? photo.name : kept ? kept.name : '';
  return html`<form class=${'card' + (editing ? ' editing' : '')} onSubmit=${(e) => { e.preventDefault(); onSave(); }} novalidate>
    <h2>${own ? (editing ? 'Edit this payment' : 'Use the fund') : editing ? 'Edit expense' : 'Add an expense'}</h2>
    <${Field} id="e-category" label="What was it for?"><select id="e-category" value=${form.category} onChange=${set('category')}>${(CATEGORIES.includes(form.category) ? CATEGORIES : [form.category, ...CATEGORIES]).map((c) => html`<option key=${c} value=${c}>${c}</option>`)}</select><//>
    ${children}
    <div class="pair">
      <${Field} id="e-paid" label=${cfa ? 'Amount (CFA)' : 'Amount (GHS)'} error=${errors.paid} hint=${worth}>${input('paid', { inputmode: 'decimal' })}<//>
      <${Field} id="e-currency" label="Paid in"><select id="e-currency" value=${form.currency} onChange=${(e) => setForm({ ...form, currency: e.target.value, rate: form.rate || (loadRate ? String(loadRate) : '') })}><option value="GHS">Cedis (GHS)</option><option value="CFA">CFA</option></select><//>
      ${cfa && html`<${Field} id="e-rate" label="Cedis for 1,000 CFA" error=${errors.rate}>${input('rate', { inputmode: 'decimal' })}<//>`}
      <${Field} id="e-spentOn" label="Date" error=${errors.spentOn}>${input('spentOn', { type: 'date' })}<//>
    </div>
    ${form.category === 'Fuel' && html`<${Field} id="e-litres" label="Litres (optional)" error=${errors.litres} hint=${each || 'Add the litres to see how much fuel the truck uses.'}>${input('litres', { inputmode: 'decimal' })}<//>`}
    <${Field} id="e-note" label=${form.category === 'Other' ? 'What was it?' : own ? 'Details (optional)' : 'Note (optional)'} error=${errors.note}>${input('note', { placeholder: own ? 'Gearbox maintenance' : form.category === 'Fuel' ? 'Tema to Kumasi' : form.category === 'Road expenses' ? 'Cash given to the driver' : '' })}<//>
    <div class="field"><div class="file"><input id="e-file" type="file" accept="image/*,application/pdf" onChange=${choose} disabled=${reading || busy} /><label for="e-file">${reading ? 'Reading the file' : named ? 'Change receipt' : 'Add receipt photo'}</label>
      ${named && html`<span class="muted small">${named}</span><button type="button" class="link" onClick=${() => { setPhoto(null); if (!photo && kept) dropKept(); }}>Remove</button>`}</div>
      ${fileError && html`<span class="err" role="alert">${fileError}</span>`}</div>
    ${!own && html`<div><label class="tick"><input id="e-fromFund" type="checkbox" checked=${form.fromFund} disabled=${fundLeft <= 0 && !form.fromFund} onChange=${(e) => setForm({ ...form, fromFund: e.target.checked })} />Paid from the emergency fund</label>
      ${errors.fromFund ? html`<span class="err">${errors.fromFund}</span>` : html`<span class="hint">${fundLeft > 0 ? cedis(fundLeft) + ' in the fund. It will only lower the fund, not your profit.' : 'The fund is empty. It starts filling when you close a trip with a profit.'}</span>`}</div>`}
    ${summary}
    <div class="row-btns"><button class="btn" disabled=${busy || reading}>${busy ? 'Saving' : editing ? 'Save changes' : own ? 'Save' : 'Add expense'}</button>
      ${editing && html`<button type="button" class="btn line" onClick=${onCancel} disabled=${busy}>Cancel</button>`}</div>
  </form>`;
}

export function Cost({ x, locked, onEdit, onRemove, onReceipt }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const remove = async () => { setBusy(true); if (!(await onRemove())) { setBusy(false); setSure(false); } };
  const about = x.category + ', ' + cedis(x.amount);
  return html`<div class="cost"><div class="what"><strong>${x.category}</strong><div class="muted small">${[niceDate(x.spentOn), x.litres ? x.litres.toLocaleString('en-GB') + ' litres at ' + cedis(round2(x.amount / x.litres)) : '', x.note, x.currency === 'CFA' ? x.paid.toLocaleString('en-GB') + ' CFA at ' + x.rate : '', x.fromFund ? 'paid by the emergency fund, not taken off your profit' : ''].filter(Boolean).join(', ')}</div></div>
    <strong>${cedis(x.amount)}</strong>
    ${(x.receipt || !locked) && html`<div class="acts">${sure
      ? html`<span>Delete this expense?</span><button type="button" class="btn danger" disabled=${busy} onClick=${remove}>Delete</button><button type="button" class="btn line" disabled=${busy} onClick=${() => setSure(false)}>Keep</button>`
      : html`${x.receipt && html`<button type="button" class="link" onClick=${onReceipt} aria-label=${'See receipt for ' + about}>See receipt</button>`}
        ${!locked && html`<button type="button" class="link" onClick=${onEdit} aria-label=${'Edit ' + about}>Edit</button><button type="button" class="link" onClick=${() => setSure(true)} aria-label=${'Delete ' + about}>Delete</button>`}`}</div>`}
  </div>`;
}

function CloseTrip({ load, loads, its, busy, onClose }) {
  const [km, setKm] = useState(load.distance ? String(load.distance) : '');
  const [kmError, setKmError] = useState('');
  const before = km.trim() ? null : knownDistance(loads, load.from, load.to);
  const [asking, setAsking] = useState(false);
  const [day, setDay] = useState(load.lastFinishedOn || (today() < load.loadedOn ? load.loadedOn : today()));
  const [error, setError] = useState('');
  const missing = ['Fuel', 'Driver pay'].filter((c) => !its.some((x) => x.category === c)).map((c) => c.toLowerCase());
  const go = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return setError('Choose the day the trip finished.');
    if (day < load.loadedOn) return setError('The trip was loaded on ' + niceDate(load.loadedOn) + ', so it cannot finish before that.');
    if (day > today()) return setError('That day has not come yet.');
    setError('');
    const far = checkDistance(km);
    setKmError(far.error || '');
    if (far.error) return undefined;
    return onClose(day, far.distance);
  };
  if (!asking) return html`<div class="close"><p class="muted">When the truck arrives and every cost is in, close the trip.</p><button type="button" class="btn" onClick=${() => setAsking(true)}>Mark trip as done</button></div>`;
  return html`<div class="close"><h2>Close ${load.ref}?</h2>
    ${missing.length > 0 && html`<p class="warn">You have not added ${missing.join(' or ')} for this trip. Add it first if there was any.</p>`}
    <${Field} id="c-day" label="Day the trip finished" error=${error}><input id="c-day" type="date" value=${day} onInput=${(e) => setDay(e.target.value)} /><//>
    <${Field} id="c-km" label="Distance driven in km (optional)" error=${kmError} hint=${before ? html`Last time it was ${before} km. <button type="button" class="link small" onClick=${() => setKm(String(before))}>Use it</button>` : 'With the litres, this shows how much fuel the truck used.'}><input id="c-km" inputmode="decimal" autocomplete="off" value=${km} onInput=${(e) => { setKm(e.target.value); setKmError(""); }} /><//>
    <div class="row-btns"><button type="button" class="btn" disabled=${busy} onClick=${go}>${busy ? 'Closing' : 'Close trip'}</button><button type="button" class="btn line" disabled=${busy} onClick=${() => { setAsking(false); setError(''); }}>Not yet</button></div></div>`;
}

export function Payments({ loads, costs, sel, setSel, draft, setDraft }) {
  const [edit, setEdit] = useState(null); // { old, form, photo, keep }
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [twice, setTwice] = useState(false);
  const top = useRef(null);
  if (!loads || !costs) return html`<div class="head"><h1>Payments</h1></div><p class="muted">Loading your payments</p>`;

  const road = loads.filter((l) => l.status === 'road').sort(newestFirst);
  const done = loads.filter((l) => l.status === 'done').sort(newestFirst);
  const id = sel === GENERAL || loads.some((l) => l.ref === sel) ? sel : road[0] ? road[0].ref : GENERAL;
  const load = loads.find((l) => l.ref === id) || null;
  const closed = !!load && load.status === 'done';
  const locked = closed || !data.canEdit();
  const its = expensesFor(costs, id).sort((a, b) => (a.spentOn < b.spentOn ? 1 : a.spentOn > b.spentOn ? -1 : ((b.createdAt && b.createdAt.seconds) || 9e15) - ((a.createdAt && a.createdAt.seconds) || 9e15)));
  const left = load ? profitOf(load, costs) : 0;
  const now = edit || draft;
  const change = (patch) => { setNote(null); setTwice(false); setErrors({}); edit ? setEdit({ ...edit, ...patch }) : setDraft({ ...draft, ...patch }); };
  const money = fund(loads, edit ? costs.filter((x) => x.id !== edit.old.id) : costs).balance;
  const toTop = () => top.current && top.current.scrollIntoView({ block: 'start' });
  const leave = () => { setEdit(null); setErrors({}); };
  const run = async (work, text) => {
    setBusy(true);
    let good = true;
    try { await work(); setNote({ ok: true, text }); } catch (e) { good = false; setNote({ ok: false, text: data.problem(e) }); toTop(); }
    setBusy(false);
    return good;
  };

  const save = async () => {
    if (busy) return;
    const { expense, errors: bad, ok } = checkExpense(now.form, money);
    setErrors(bad);
    if (!ok) {
      setNote(null);
      const first = document.getElementById('e-' + Object.keys(bad)[0]);
      if (first) first.focus();
      return;
    }
    if (!edit && !twice && sameExpense(costs, id, expense)) {
      setTwice(true);
      setNote({ ok: false, text: 'You have already added ' + expense.category + ' ' + cedis(expense.amount) + ' for that day. If it really is a second one, press Add expense again.' });
      toTop();
      return;
    }
    setTwice(false);
    const good = await run(() => data.saveExpense({ load: id, values: expense, old: edit && edit.old, photo: now.photo, keep: !!edit && edit.keep }),
      expense.category + ' ' + cedis(expense.amount) + (edit ? ' updated.' : ' added to ' + (load ? load.ref : 'general truck costs') + '.'));
    if (!good) return;
    if (edit) leave(); else setDraft({ form: { ...blankExpense(), spentOn: expense.spentOn }, photo: null });
  };
  const close = async (day, km) => {
    const late = daysBetween(load.loadedOn, day) + 1 - load.daysExpected;
    if (await run(() => data.finishTrip(load.ref, day, km), load.ref + ' closed. Final profit ' + cedis(left) + (late > 0 ? ', ' + late + (late === 1 ? ' day late.' : ' days late.') : '.'))) { setSel(load.ref); leave(); toTop(); }
  };
  const label = (l) => l.ref + ', ' + l.from + ' to ' + l.to;

  return html`<div class="head" ref=${top}><h1>Payments</h1></div>
    <div role="status">${note && html`<p class=${note.ok ? 'done' : 'alert'}>${note.text}</p>`}</div>
    <div class="pick"><${Field} id="p-load" label="Which load is this for?"><select id="p-load" value=${id} onChange=${(e) => { setSel(e.target.value); leave(); setNote(null); }}>
      ${road.length > 0 && html`<optgroup label="On the road">${road.map((l) => html`<option key=${l.ref} value=${l.ref}>${label(l)}</option>`)}</optgroup>`}
      <option value=${GENERAL}>General truck costs, no load</option>
      ${done.length > 0 && html`<optgroup label="Finished">${done.map((l) => html`<option key=${l.ref} value=${l.ref}>${label(l)}</option>`)}</optgroup>`}
    </select><//></div>
    <section class="card balance">${load
      ? html`<div class=${'big' + (left < 0 ? ' minus' : '')}><div class="muted">${closed ? 'Final profit' : 'Left from this load'}</div><div>${cedis(left)}</div></div>
        <div><div class="muted">Revenue</div><div class="num">${cedis(load.revenue)}</div></div><div><div class="muted">Spent</div><div class="num">${cedis(costOf(its))}</div></div>
        <div><div class="muted">${closed ? 'Finished' : 'On the road'}</div><div class="num">${closed ? niceDate(load.finishedOn) : progress(load).text}</div></div>`
      : html`<div class="big"><div class="muted">General costs so far</div><div>${cedis(costOf(its))}</div></div><p class="muted">For costs that belong to the truck and not to one load, like insurance or a battery.</p>`}</section>
    <div class=${locked ? '' : 'two'}>
      ${!locked && html`<${ExpenseForm} key=${edit ? edit.old.id : 'new'} form=${now.form} setForm=${(form) => change({ form })} photo=${now.photo} setPhoto=${(photo) => change({ photo })}
        kept=${edit && edit.keep ? edit.old.receipt : null} dropKept=${() => change({ keep: false })} errors=${errors} busy=${busy} editing=${!!edit} fundLeft=${money} loadRate=${load && load.rate} onSave=${save} onCancel=${leave} />`}
      <section class="card"><h2>${closed ? 'Expenses' : 'Expenses so far'}</h2>
        ${its.length ? html`<div class="list">${its.map((x) => html`<${Cost} key=${x.id} x=${x} locked=${locked} onReceipt=${() => setReceipt(x.receipt)}
          onEdit=${() => { setEdit({ old: x, form: toExpenseForm(x), photo: null, keep: !!x.receipt }); setErrors({}); setNote(null); toTop(); }}
          onRemove=${async () => { const good = await run(() => data.removeExpense(x), x.category + ' ' + cedis(x.amount) + ' deleted.'); if (good && edit && edit.old.id === x.id) leave(); return good; }} />`)}</div>`
          : html`<p class="muted">No expenses yet.${locked ? '' : ' Add the first one as soon as money goes out.'}</p>`}
        ${load && !locked && html`<${CloseTrip} key=${load.ref + (load.distance || '')} load=${load} loads=${loads} its=${its} busy=${busy} onClose=${close} />`}
        ${closed && data.canEdit() && html`<div class="close"><p class="muted">This trip is closed. Reopen it if a cost was missed or wrong.</p><button type="button" class="btn line" disabled=${busy} onClick=${() => run(() => data.reopenTrip(load.ref), load.ref + ' is open again.')}>Reopen trip</button></div>`}
      </section>
    </div>
    ${receipt && html`<${Receipt} key=${receipt.id} receipt=${receipt} onClose=${() => setReceipt(null)} />`}`;
}

import { html, useState, useRef } from './preact.js';
import * as data from './data.js';
import { Field } from './ui.js';
import { Receipt } from './payments.js';
import { prepareReceipt } from './photo.js';
import { RENEWALS, LICENCE, blankRenewal, checkRenewal, checkExpiry, renewalName, renewalState, dueRenewals, calendarLink, usedBefore, niceDate, today } from './lib.js';

const tone = { expired: 'late', soon: 'soon', fine: 'ok' };

// Shown at the top of the Dashboard while anything is due
export function DueNotes({ list }) {
  const due = dueRenewals(list);
  if (!due.length) return null;
  return html`<section class=${'due' + (due.some((r) => renewalState(r).state === 'expired') ? ' bad' : '')} aria-label="Renewals due"><div>${due.map((r) => html`<p key=${r.id}><strong>${renewalName(r)}, ${r.who}:</strong> ${renewalState(r).text.toLowerCase()}, ${niceDate(r.expiresOn)}.</p>`)}</div><a class="link" href="#/renewals">See renewals</a></section>`;
}

function Paper({ id, photo, setPhoto, kept, dropKept, busy }) {
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const choose = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setReading(true); setError('');
    try { setPhoto(await prepareReceipt(f)); } catch (x) { if (!x.friendly) console.error(x); setError(x.friendly || 'That file could not be read. Try another.'); }
    setReading(false);
  };
  const named = photo ? photo.name : kept ? kept.name : '';
  return html`<div class="field"><div class="file"><input id=${id} type="file" accept="image/*,application/pdf" onChange=${choose} disabled=${reading || busy} /><label for=${id}>${reading ? 'Reading the file' : named ? 'Change photo' : 'Add photo of the paper'}</label>
    ${named && html`<span class="muted small">${named}</span><button type="button" class="link" onClick=${() => { if (photo) setPhoto(null); else dropKept(); }}>Remove</button>`}</div>
    ${error && html`<span class="err" role="alert">${error}</span>`}</div>`;
}

function Form({ loads, others, old, run, onDone }) {
  const [form, setForm] = useState(() => (old ? { kind: old.kind, name: old.name, who: old.who, expiresOn: old.expiresOn, remind: String(old.remind), note: old.note } : blankRenewal()));
  const [photo, setPhoto] = useState(null);
  const [keep, setKeep] = useState(!!(old && old.paper));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const put = (patch) => { setErrors({}); setForm({ ...form, ...patch }); };
  const person = form.kind === LICENCE;
  const pickKind = (kind) => put({ kind, who: kind === LICENCE ? (form.who === 'TGA MAN' ? '' : form.who) : form.kind === LICENCE ? 'TGA MAN' : form.who });
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const r = checkRenewal(form, others);
    setErrors(r.errors);
    if (!r.ok) { const el = document.getElementById('n-' + Object.keys(r.errors)[0]); if (el) el.focus(); return; }
    setBusy(true);
    const name = renewalName(r.values) + ', ' + r.values.who;
    if (await run(() => (old ? data.saveRenewal(old.id, r.values, photo, keep) : data.addRenewal(r.values, photo)), name + (old ? ' updated.' : ' added. ' + renewalState(r.values).text + '.'))) {
      if (old) onDone(); else { setForm(blankRenewal()); setPhoto(null); }
    }
    setBusy(false);
  };
  const input = (k, props) => html`<input id=${'n-' + k} value=${form[k]} onInput=${(e) => put({ [k]: e.target.value })} autocomplete="off" aria-invalid=${errors[k] ? 'true' : 'false'} aria-describedby=${errors[k] ? 'n-' + k + '-err' : undefined} ...${props} />`;
  return html`<form class=${'card' + (old ? ' editing' : '')} onSubmit=${save} novalidate><h2>${old ? 'Edit ' + renewalName(old) : 'Add something to renew'}</h2>
    <${Field} id="n-kind" label="What is it?"><select id="n-kind" value=${form.kind} onChange=${(e) => pickKind(e.target.value)}>${RENEWALS.map((k) => html`<option key=${k} value=${k}>${k}</option>`)}</select><//>
    ${form.kind === 'Other' && html`<${Field} id="n-name" label="What needs renewing?" error=${errors.name}>${input('name')}<//>`}
    <${Field} id="n-who" label=${person ? "Driver's name" : 'Which truck or person?'} error=${errors.who}>${input('who', { list: 'n-names' })}<//>
    <datalist id="n-names">${usedBefore(loads, person ? 'driver' : 'truck').map((v) => html`<option key=${v} value=${v} />`)}</datalist>
    <div class="pair"><${Field} id="n-expiresOn" label="Expiry date" error=${errors.expiresOn}>${input('expiresOn', { type: 'date' })}<//>
      <${Field} id="n-remind" label="Start reminding"><select id="n-remind" value=${form.remind} onChange=${(e) => put({ remind: e.target.value })}>${[14, 30, 60, 90].map((d) => html`<option key=${d} value=${d}>${d} days before</option>`)}</select><//></div>
    <${Field} id="n-note" label="Note (optional)">${input('note', { placeholder: 'Where to renew, or a contact' })}<//>
    <${Paper} id="n-file" photo=${photo} setPhoto=${setPhoto} kept=${keep ? old.paper : null} dropKept=${() => setKeep(false)} busy=${busy} />
    <div class="row-btns"><button class="btn" disabled=${busy}>${busy ? 'Saving' : old ? 'Save changes' : 'Add to the list'}</button>${old && html`<button type="button" class="btn line" disabled=${busy} onClick=${onDone}>Cancel</button>`}</div></form>`;
}

function Item({ r, run, onEdit, onPaper }) {
  const [mode, setMode] = useState(''); // '', 'renew' or 'delete'
  const [day, setDay] = useState('');
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const s = renewalState(r);
  const label = renewalName(r) + ', ' + r.who;
  const go = (m) => { setMode(m); setError(''); setDay(''); setPhoto(null); };
  const act = async (work, text) => { setBusy(true); const ok = await run(work, text); setBusy(false); if (ok) go(''); };
  const renew = (e) => {
    e.preventDefault();
    const bad = checkExpiry(day) || (day <= r.expiresOn ? 'The new date must be after ' + niceDate(r.expiresOn) + '.' : '');
    setError(bad);
    if (bad) { document.getElementById('new-' + r.id).focus(); return; }
    act(() => data.saveRenewal(r.id, { expiresOn: day }, photo, true, today()), label + ' renewed until ' + niceDate(day) + '.');
  };
  return html`<div class=${'person renewal ' + s.state} role="group" aria-label=${label}>
    <div class="ends"><strong>${renewalName(r)}</strong><strong class=${tone[s.state]}>${s.text}</strong></div>
    <div class="muted">${r.who}, ${s.days < 0 ? 'expired' : 'valid until'} ${niceDate(r.expiresOn)}${r.note ? '. ' + r.note : ''}</div>
    ${r.past.length > 0 && html`<div class="muted small">Last renewed ${niceDate(r.past[r.past.length - 1].renewedOn)}</div>`}
    ${mode === 'renew' ? html`<form onSubmit=${renew} novalidate><${Field} id=${'new-' + r.id} label="New expiry date" error=${error}><input id=${'new-' + r.id} type="date" value=${day} onInput=${(e) => { setDay(e.target.value); setError(''); }} /><//>
        <${Paper} id=${'paper-' + r.id} photo=${photo} setPhoto=${setPhoto} busy=${busy} />
        <div class="row-btns"><button class="btn" disabled=${busy}>${busy ? 'Saving' : 'Save new date'}</button><button type="button" class="btn line" disabled=${busy} onClick=${() => go('')}>Cancel</button></div></form>`
      : mode === 'delete' ? html`<div class="row-btns"><span>Delete ${label} for good?</span><button type="button" class="btn danger" disabled=${busy} onClick=${() => act(() => data.removeRenewal(r.id), label + ' deleted.')}>Delete</button><button type="button" class="btn line" disabled=${busy} onClick=${() => go('')}>Keep</button></div>`
      : html`<div class="row-btns">${data.canEdit() && html`<button type="button" class="btn line" onClick=${() => go('renew')} aria-label=${'Mark as renewed: ' + label}>Mark as renewed</button>`}
          ${r.paper && html`<button type="button" class="link" onClick=${onPaper} aria-label=${'See paper for ' + label}>See paper</button>`}
          <a class="link" href=${calendarLink(r)} target="_blank" rel="noopener noreferrer" aria-label=${'Add to Google Calendar: ' + label}>Add to calendar</a>
          ${data.canEdit() && html`<button type="button" class="link" onClick=${onEdit} aria-label=${'Edit ' + label}>Edit</button><button type="button" class="link" onClick=${() => go('delete')} aria-label=${'Delete ' + label}>Delete</button>`}</div>`}
  </div>`;
}

export function Renewals({ list, loads }) {
  const [edit, setEdit] = useState(null);
  const [note, setNote] = useState(null);
  const [paper, setPaper] = useState(null);
  const top = useRef(null);
  if (!list || !loads) return html`<div class="head"><h1>Renewals</h1></div><p class="muted">Loading your renewals</p>`;
  const toTop = () => top.current && top.current.scrollIntoView({ block: 'start' });
  const run = async (work, text) => {
    let ok = true;
    try { await work(); setNote({ ok, text }); } catch (e) { ok = false; setNote({ ok, text: data.problem(e) }); }
    toTop();
    return ok;
  };
  const sorted = [...list].sort((a, b) => (a.expiresOn < b.expiresOn ? -1 : a.expiresOn > b.expiresOn ? 1 : 0));
  const editing = edit && list.find((r) => r.id === edit);
  return html`<div class="head" ref=${top}><h1>Renewals</h1></div>
    <div role="status">${note && html`<p class=${note.ok ? 'done' : 'alert'}>${note.text}</p>`}</div>
    <div class=${data.canEdit() ? 'two' : ''}>${data.canEdit() && html`<${Form} key=${editing ? editing.id : 'new'} loads=${loads} others=${list.filter((r) => !editing || r.id !== editing.id)} old=${editing || null} run=${run} onDone=${() => setEdit(null)} />`}
      <section class="card"><h2>What needs renewing</h2>${!sorted.length ? html`<p class="muted">Nothing here yet. Add the truck's insurance, roadworthiness and the driver's licence first.</p>`
        : html`<div class="list">${sorted.map((r) => html`<${Item} key=${r.id} r=${r} run=${run} onEdit=${() => { setEdit(r.id); setNote(null); toTop(); }} onPaper=${() => setPaper(r)} />`)}</div>`}
        <p class="muted small">Reminders show in the dashboard when someone opens it. Press Add to calendar to get one on your phone as well.</p></section></div>
    ${paper && paper.paper && html`<${Receipt} key=${paper.paper.id} receipt=${paper.paper} title=${renewalName(paper)} onClose=${() => setPaper(null)} />`}`;
}

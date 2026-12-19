import { html, render, useState, useEffect, useRef } from './preact.js';
import * as data from './data.js';
import { Field, newestFirst } from './ui.js';
import { Payments } from './payments.js';
import { blankLoad, checkLoad, toForm, usedBefore, progress, cedis, niceDate, toNumber, round2, blankExpense, expensesFor, total } from './lib.js';

const PAGES = [
  ['dashboard', 'Dashboard', 'Dashboard', 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z', 6],
  ['shipments', 'Shipments', 'Shipments', 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8', 2],
  ['payments', 'Payments', 'Payments', 'M2 5h20v14H2zM2 10h20', 3],
  ['history', 'Trip history', 'History', 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6', 4],
  ['reports', 'Reports', 'Reports', 'M5 20v-6M12 20V4M19 20V10', 7],
  ['savings', 'Savings and debts', 'Savings', 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4', 5],
];
const OUT = 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9';

const Icon = ({ d }) => html`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${d} /></svg>`;

const Logo = ({ size = 42 }) => html`<svg width=${size} height=${size} viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="20" fill="#25252b" /><g transform="translate(24 17) scale(.52)"><polygon points="50,5 85,16 100,45 85,95 50,110 15,95 0,45 15,16" fill="#3a3a3c" /><polygon points="50,5 85,16 72,55 50,48" fill="#5a5a5e" /><polygon points="15,16 50,5 50,48 28,55" fill="#484848" /><polygon points="50,48 72,55 85,95 50,110 15,95 28,55" fill="#111" /></g></svg>`;

const pageFromUrl = () => {
  const p = location.hash.replace(/^#\/?/, '');
  return PAGES.some((x) => x[0] === p) ? p : 'shipments';
};

// The current dashboard already stores this person's name and role in the browser
function profileFor(user) {
  try {
    const p = JSON.parse(localStorage.getItem('obsidian_admin_profile') || 'null');
    if (p && (p.email || '').trim().toLowerCase() === user.email.toLowerCase()) return { name: p.name || user.name, role: p.role || 'Admin' };
  } catch (e) { /* storage can be blocked; the Google name is fine */ }
  return { name: user.name, role: 'Admin' };
}

function Login({ error, checking }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const go = async () => { setBusy(true); setMsg(''); setMsg(await data.signIn()); setBusy(false); };
  return html`<main class="login"><div class="box">
    <${Logo} size=${60} /><div class="brand">OBSIDIAN LOGISTICS CO.</div>
    <div class="card"><h2>Admin dashboard</h2><p class="muted">Sign in with your admin Google account.</p>
      ${(msg || error) && html`<p class="alert" role="alert">${msg || error}</p>`}
      <button type="button" class="btn" disabled=${busy || checking} onClick=${go}>${busy || checking ? 'Connecting' : 'Sign in with Google'}</button>
    </div></div></main>`;
}

function LoadForm({ form, setForm, errors, loads, busy, editing, onSave, onCancel }) {
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const input = (k, props = {}) => html`<input id=${'f-' + k} value=${form[k]} onInput=${set(k)} autocomplete="off" aria-invalid=${errors[k] ? 'true' : 'false'} aria-describedby=${errors[k] ? 'f-' + k + '-err' : undefined} ...${props} />`;
  const num = { inputmode: 'decimal' };
  const cfa = form.currency === 'CFA';
  const worth = cfa && toNumber(form.amount) && toNumber(form.rate) ? 'Equals ' + cedis(round2(toNumber(form.amount) * toNumber(form.rate) / 1000)) : '';
  const places = [...new Set([...usedBefore(loads, 'from'), ...usedBefore(loads, 'to')])];
  const options = (id, list) => html`<datalist id=${id}>${list.map((v) => html`<option value=${v} key=${v} />`)}</datalist>`;
  return html`<form class=${'card' + (editing ? ' editing' : '')} onSubmit=${(e) => { e.preventDefault(); onSave(); }} novalidate>
    <h2>${editing ? 'Edit ' + editing : 'New load'}</h2>
    <div class="grid">
      <${Field} id="f-from" label="From" error=${errors.from}>${input('from', { list: 'places', placeholder: 'Tema' })}<//>
      <${Field} id="f-to" label="To" error=${errors.to}>${input('to', { list: 'places', placeholder: 'Niamey, Niger' })}<//>
      <${Field} id="f-goods" label="Type of goods" error=${errors.goods}>${input('goods', { list: 'goods', placeholder: 'Cooking oil' })}<//>
      <${Field} id="f-weight" label="Weight (tonnes)" error=${errors.weight}>${input('weight', num)}<//>
      <${Field} id="f-currency" label="Paid in"><select id="f-currency" value=${form.currency} onChange=${set('currency')}><option value="GHS">Cedis (GHS)</option><option value="CFA">CFA</option></select><//>
      <${Field} id="f-amount" label=${cfa ? 'Revenue (CFA)' : 'Revenue (GHS)'} error=${errors.amount} hint=${worth}>${input('amount', num)}<//>
      ${cfa && html`<${Field} id="f-rate" label="Cedis for 1,000 CFA" error=${errors.rate} hint="Use the rate you were paid at.">${input('rate', num)}<//>`}
      <${Field} id="f-loadedOn" label="Loading date" error=${errors.loadedOn}>${input('loadedOn', { type: 'date' })}<//>
      <${Field} id="f-daysExpected" label="Days expected on the road" error=${errors.daysExpected}>${input('daysExpected', { inputmode: 'numeric' })}<//>
      <${Field} id="f-driver" label="Driver" error=${errors.driver}>${input('driver', { list: 'drivers', placeholder: "Driver's name" })}<//>
      <${Field} id="f-truck" label="Truck" error=${errors.truck}>${input('truck', { list: 'trucks' })}<//>
    </div>
    ${options('places', places)}${options('goods', usedBefore(loads, 'goods'))}${options('drivers', usedBefore(loads, 'driver'))}${options('trucks', usedBefore(loads, 'truck'))}
    <div class="row-btns"><button class="btn" disabled=${busy}>${busy ? 'Saving' : editing ? 'Save changes' : 'Save shipment'}</button>
      ${editing && html`<button type="button" class="btn line" onClick=${onCancel} disabled=${busy}>Cancel</button>`}</div>
  </form>`;
}

function Load({ l, costs, onEdit, onRemove, onPay }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = progress(l);
  const remove = async () => { setBusy(true); if (!(await onRemove())) { setBusy(false); setSure(false); } };
  return html`<div class="load">
    <div class="what"><span class="ref">${l.ref}</span><div><strong>${l.from} to ${l.to}</strong></div>
      <div class="muted">${l.goods}, ${l.weight} tonnes. ${l.driver}, ${l.truck}</div>
      <div class="small"><span class=${p.late ? 'late' : 'ok'}>${p.text}</span><span class="muted">, loaded ${niceDate(l.loadedOn)}</span></div></div>
    <div class="money"><strong>${cedis(l.revenue)}</strong>${costs.length > 0 && html`<div class="muted small">${cedis(round2(l.revenue - total(costs)))} left</div>`}${l.currency === 'CFA' && html`<div class="muted small">${l.amount.toLocaleString('en-GB')} CFA at ${l.rate}</div>`}</div>
    ${sure
      ? html`<div class="row-btns" role="group" aria-label=${'Delete ' + l.ref}><span>Delete ${l.ref}${costs.length ? ' and its ' + costs.length + (costs.length === 1 ? ' expense' : ' expenses') : ''} for good?</span><button type="button" class="btn danger" disabled=${busy} onClick=${remove}>Delete</button><button type="button" class="btn line" disabled=${busy} onClick=${() => setSure(false)}>Keep</button></div>`
      : html`<div class="row-btns"><button type="button" class="btn line" onClick=${onPay} aria-label=${'Add expense to ' + l.ref}>Add expense</button><button type="button" class="btn line" onClick=${onEdit} aria-label=${'Edit ' + l.ref}>Edit</button><button type="button" class="btn line" onClick=${() => setSure(true)} aria-label=${'Delete ' + l.ref}>Delete</button></div>`}
  </div>`;
}

function Shipments({ loads, costs, draft, setDraft, onPay }) {
  const [edit, setEdit] = useState(null); // { ref, form }
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { ok, text }
  const top = useRef(null);
  const form = edit ? edit.form : draft;
  const setForm = (f) => { setNote(null); edit ? setEdit({ ...edit, form: f }) : setDraft(f); };
  const toTop = () => top.current && top.current.scrollIntoView({ block: 'start' });

  const save = async () => {
    if (busy) return;
    const { load, errors: bad, ok } = checkLoad(form);
    setErrors(bad);
    if (!ok) {
      setNote(null);
      const first = document.getElementById('f-' + Object.keys(bad)[0]);
      if (first) first.focus();
      return;
    }
    setBusy(true);
    try {
      if (edit) { await data.saveShipment(edit.ref, load); setNote({ ok: true, text: edit.ref + ' updated.' }); setEdit(null); }
      else { const ref = await data.addShipment(load); setNote({ ok: true, text: ref + ' saved: ' + load.from + ' to ' + load.to + ', ' + cedis(load.revenue) + '.' }); setDraft(blankLoad()); }
    } catch (e) { setNote({ ok: false, text: data.problem(e) }); }
    setBusy(false);
    toTop();
  };
  const remove = async (l) => {
    try {
      await data.removeShipment(l.ref, expensesFor(costs, l.ref));
      if (edit && edit.ref === l.ref) { setEdit(null); setErrors({}); }
      setNote({ ok: true, text: l.ref + ' deleted.' });
      return true;
    } catch (e) { setNote({ ok: false, text: data.problem(e) }); toTop(); return false; }
  };
  const road = (loads || []).filter((l) => l.status === 'road').sort(newestFirst);

  return html`<div class="head" ref=${top}><h1>Shipments</h1></div>
    <div role="status">${note && html`<p class=${note.ok ? 'done' : 'alert'}>${note.text}</p>`}</div>
    <${LoadForm} key=${edit ? edit.ref : 'new'} form=${form} setForm=${setForm} errors=${errors} loads=${loads || []} busy=${busy} editing=${edit && edit.ref} onSave=${save} onCancel=${() => { setEdit(null); setErrors({}); }} />
    <section class="card"><h2>On the road now</h2>
      ${!loads || !costs ? html`<p class="muted">Loading your shipments</p>`
        : !road.length ? html`<p class="muted">Nothing on the road. Save a load above and it will show here.</p>`
        : html`<div class="list">${road.map((l) => html`<${Load} key=${l.ref} l=${l} costs=${expensesFor(costs || [], l.ref)} onPay=${() => onPay(l.ref)} onRemove=${() => remove(l)} onEdit=${() => { setEdit({ ref: l.ref, form: toForm(l) }); setErrors({}); setNote(null); toTop(); }} />`)}</div>`}
    </section>`;
}

const Soon = ({ title, step }) => html`<div class="head"><h1>${title}</h1></div><section class="card"><h2>Not built yet</h2><p class="muted">This page comes in step ${step}. Shipments and Payments are ready to use now.</p></section>`;

function Shell({ user }) {
  const [page, setPage] = useState(pageFromUrl());
  const [loads, setLoads] = useState(null);
  const [costs, setCosts] = useState(null);
  const [draft, setDraft] = useState(blankLoad);
  const [payDraft, setPayDraft] = useState(() => ({ form: blankExpense(), photo: null }));
  const [sel, setSel] = useState('');
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const on = () => { setPage(pageFromUrl()); scrollTo(0, 0); };
    addEventListener('hashchange', on);
    const fail = (e) => { console.error(e); setLost(true); };
    const stop = data.watchShipments(setLoads, fail);
    const stopCosts = data.watchExpenses(setCosts, fail);
    return () => { removeEventListener('hashchange', on); stop(); stopCosts(); };
  }, []);
  const me = profileFor(user);
  const initials = me.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const current = PAGES.find((p) => p[0] === page);
  useEffect(() => { document.title = current[1] + ', Obsidian Logistics'; }, [page]);
  return html`<div class="shell">
    <header class="topbar"><div class="brand">Obsidian Logistics</div><button type="button" class="out" onClick=${data.signOut}>Log out</button></header>
    <aside class="side">
      <div class="logo"><${Logo} /><div class="brand">OBSIDIAN<br />LOGISTICS CO.</div></div>
      <div class="me"><div class="avatar" aria-hidden="true">${initials}</div><div><strong>${me.name}</strong><div class="muted small">${me.role}</div></div></div>
      <nav class="nav" aria-label="Pages">${PAGES.map(([id, name, , d]) => html`<a key=${id} href=${'#/' + id} aria-current=${id === page ? 'page' : undefined}><${Icon} d=${d} />${name}</a>`)}</nav>
      <button type="button" class="out" onClick=${data.signOut}><${Icon} d=${OUT} />Log out</button>
    </aside>
    <main class="main">
      <p class="test">Test version. Entries here will be cleared before you start with your real trips.</p>
      ${lost && html`<p class="alert" role="alert">Could not load your data. Check your connection and refresh the page.</p>`}
      ${page === 'shipments' ? html`<${Shipments} loads=${loads} costs=${costs} draft=${draft} setDraft=${setDraft} onPay=${(ref) => { setSel(ref); location.hash = '#/payments'; }} />`
        : page === 'payments' ? html`<${Payments} loads=${loads} costs=${costs} sel=${sel} setSel=${setSel} draft=${payDraft} setDraft=${setPayDraft} />` : html`<${Soon} title=${current[1]} step=${current[4]} />`}
    </main>
    <nav class="tabs" aria-label="Pages">${PAGES.map(([id, , short]) => html`<a key=${id} href=${'#/' + id} aria-current=${id === page ? 'page' : undefined}>${short}</a>`)}</nav>
  </div>`;
}

function App() {
  const [s, setS] = useState({ checking: true });
  useEffect(() => data.watchUser((next) => setS((old) => (next.user === null && !next.error && old.error ? old : next))), []);
  return s.user ? html`<${Shell} user=${s.user} />` : html`<${Login} error=${s.error} checking=${s.checking} />`;
}

const root = document.getElementById('app');
root.textContent = '';
render(html`<${App} />`, root);

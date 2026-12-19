import { html } from './preact.js';
import { Field } from './ui.js';
import { usedBefore, knownDistance, cedis, toNumber, round2 } from './lib.js';

export function LoadForm({ form, setForm, errors, loads, busy, editing, onSave, onCancel }) {
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const input = (k, props = {}) => html`<input id=${'f-' + k} value=${form[k]} onInput=${set(k)} autocomplete="off" aria-invalid=${errors[k] ? 'true' : 'false'} aria-describedby=${errors[k] ? 'f-' + k + '-err' : undefined} ...${props} />`;
  const num = { inputmode: 'decimal' };
  const cfa = form.currency === 'CFA';
  const worth = cfa && toNumber(form.amount) && toNumber(form.rate) ? 'Equals ' + cedis(round2(toNumber(form.amount) * toNumber(form.rate) / 1000)) : '';
  const before = form.distance.trim() ? null : knownDistance(loads, form.from, form.to);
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
      ${form.finishedOn !== undefined && html`<${Field} id="f-finishedOn" label="Day the trip finished" error=${errors.finishedOn}>${input('finishedOn', { type: 'date' })}<//>`}
      <${Field} id="f-daysExpected" label="Days expected on the road" error=${errors.daysExpected}>${input('daysExpected', { inputmode: 'numeric' })}<//>
      <${Field} id="f-distance" label="Distance in km (optional)" error=${errors.distance} hint=${before ? html`Last time it was ${before} km. <button type="button" class="link small" onClick=${() => setForm({ ...form, distance: String(before) })}>Use it</button>` : ''}>${input('distance', num)}<//>
      <${Field} id="f-driver" label="Driver" error=${errors.driver}>${input('driver', { list: 'drivers', placeholder: "Driver's name" })}<//>
      <${Field} id="f-truck" label="Truck" error=${errors.truck}>${input('truck', { list: 'trucks' })}<//>
    </div>
    ${options('places', places)}${options('goods', usedBefore(loads, 'goods'))}${options('drivers', usedBefore(loads, 'driver'))}${options('trucks', usedBefore(loads, 'truck'))}
    <div class="row-btns"><button class="btn" disabled=${busy}>${busy ? 'Saving' : editing ? 'Save changes' : 'Save shipment'}</button>
      ${editing && html`<button type="button" class="btn line" onClick=${onCancel} disabled=${busy}>Cancel</button>`}</div>
  </form>`;
}

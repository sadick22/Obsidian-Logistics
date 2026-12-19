import { html, useState } from './preact.js';
import * as data from './data.js';
import { tripsCsv, expensesCsv, today } from './lib.js';

function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const base64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};

export function Backup({ loads, costs, debts, renewals }) {
  const [state, setState] = useState(null); // { busy, ok, text }
  const full = async () => {
    const withReceipt = [...costs.filter((x) => x.receipt).map((x) => x.receipt), ...renewals.filter((r) => r.paper).map((r) => r.paper)];
    const receipts = {};
    const missing = [];
    for (const [i, x] of withReceipt.entries()) {
      setState({ busy: true, text: 'Collecting file ' + (i + 1) + ' of ' + withReceipt.length });
      try { const f = await data.getReceipt(x.id); receipts[x.id] = { name: f.name, type: f.type, base64: await base64(f.blob) }; }
      catch (e) { console.error(e); if (e.code !== 'gone') return setState({ ok: false, text: 'The backup stopped because a receipt could not be read. Check your connection and try again.' }); missing.push(x.name); }
    }
    download('obsidian-backup-' + today() + '.json', 'application/json', JSON.stringify({ made: new Date().toISOString(), shipments: loads, expenses: costs, debts, renewals, receipts }, null, 1));
    return setState({ ok: true, text: 'Backup made: ' + loads.length + ' trips, ' + costs.length + ' expenses, ' + renewals.length + ' renewals and ' + Object.keys(receipts).length + ' receipts and papers.' + (missing.length ? ' Missing: ' + missing.join(', ') + '.' : '') });
  };
  return html`<section class="card"><h2>Keep a copy</h2><p class="muted">Deleted entries cannot be brought back, so download a full backup about once a month. It holds every trip, expense, debt, renewal and receipt.</p>
    <div class="row-btns"><button type="button" class="btn" disabled=${state && state.busy} onClick=${full}>${state && state.busy ? 'Making the backup' : 'Download full backup'}</button>
      <button type="button" class="btn line" onClick=${() => download('obsidian-trips-' + today() + '.csv', 'text/csv', tripsCsv(loads, costs))}>Trips for Excel</button>
      <button type="button" class="btn line" onClick=${() => download('obsidian-expenses-' + today() + '.csv', 'text/csv', expensesCsv(costs))}>Expenses for Excel</button></div>
    <div role="status">${state && html`<p class=${state.busy ? 'muted' : state.ok ? 'done' : 'alert'}>${state.text}</p>`}</div></section>`;
}

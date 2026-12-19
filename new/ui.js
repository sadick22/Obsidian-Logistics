import { html } from './preact.js';

export function Field({ id, label, error, hint, children }) {
  return html`<div class="field"><label for=${id}>${label}</label>${children}${error ? html`<span class="err" id=${id + '-err'}>${error}</span>` : hint ? html`<span class="hint">${hint}</span>` : null}</div>`;
}

// Newest reference first: OBS-010 before OBS-009, OBS-1000 before OBS-999
export const newestFirst = (a, b) => b.ref.length - a.ref.length || (a.ref < b.ref ? 1 : -1);

// part is 0 to 1
export const Bar = ({ part, label }) => html`<div class="bar" role="img" aria-label=${label}><div style=${{ width: Math.max(0, Math.min(100, part * 100)) + '%' }}></div></div>`;

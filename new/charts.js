import { html, useState } from './preact.js';
import { cedis } from './lib.js';

// Half-circle gauge. part is 0 to 1; anything outside is held at the ends.
export function Gauge({ part, color, label }) {
  const pct = Math.max(0, Math.min(100, part * 100));
  const shown = (pct > 0 && pct < 10 ? pct.toFixed(1) : String(Math.floor(pct))) + '%';
  return html`<div class="gauge" role="img" aria-label=${label + ', ' + shown}><svg viewBox="0 0 200 112" aria-hidden="true">
    <path d="M16 100a84 84 0 0 1 168 0" fill="none" stroke="#2c2b38" stroke-width="20" stroke-linecap="round" />
    ${pct > 0 && html`<path d="M16 100a84 84 0 0 1 168 0" fill="none" stroke=${color} stroke-width="20" stroke-linecap="round" pathLength="100" stroke-dasharray=${pct + ' 200'} />`}</svg><div>${shown}</div></div>`;
}

const name = (month, opts) => new Date(month + '-15T12:00:00').toLocaleDateString('en-GB', opts);
const short = (v) => (v >= 1e6 ? +(v / 1e6).toFixed(2) + 'm' : v >= 1000 ? +(v / 1000).toFixed(1) + 'k' : String(v));

// Round top value that splits into four clean steps
function niceTop(max) {
  const raw = Math.max(max, 1) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return 4 * p * [1, 2, 2.5, 5, 10].find((s) => s * p >= raw);
}

// Puts the pop-up next to the month, on the side with more room, and never past the edge
const beside = (i, n) => {
  const left = i + 1 <= n - i;
  return { [left ? 'left' : 'right']: 'max(0px, min(' + (left ? i + 1 : n - i) / n * 100 + '%, 100% - 220px))' };
};

export function MonthlyChart({ data }) {
  const [at, setAt] = useState(null);
  const { months, cut } = data;
  if (!months.length) return html`<p class="muted">Nothing to show for this period yet.</p>`;
  const top = niceTop(Math.max(...months.flatMap((m) => [m.revenue, m.spent])));
  const tip = at === null ? null : months[at];
  return html`<div class="legend"><span><i class="rev"></i>Revenue</span><span><i class="exp"></i>Expenses</span>${cut && html`<span class="muted">Last 12 months</span>`}</div>
    <div class="plot"><div class="ticks" aria-hidden="true">${[4, 3, 2, 1, 0].map((i) => html`<span key=${i}>${short(top * i / 4)}</span>`)}</div>
      <div class="cols" onMouseLeave=${() => setAt(null)}>${months.map((m, i) => html`<button type="button" key=${m.month} class=${'col' + (at === i ? ' on' : '')} onMouseEnter=${() => setAt(i)} onFocus=${() => setAt(i)} onBlur=${() => setAt(null)} onClick=${() => setAt(i)}
          aria-label=${name(m.month, { month: 'long', year: 'numeric' }) + ', revenue ' + cedis(m.revenue) + ', expenses ' + cedis(m.spent) + ', profit ' + cedis(m.profit)}>
          <span class="bars"><span class="rev" style=${{ height: m.revenue / top * 100 + '%' }}></span><span class="exp" style=${{ height: m.spent / top * 100 + '%' }}></span></span>
          <span class="mon">${name(m.month, { month: 'short' }).slice(0, 3)}${(m.month.endsWith('-01') || (i === 0 && !(months[1] && months[1].month.endsWith('-01')))) && html`<small>${m.month.slice(0, 4)}</small>`}</span></button>`)}
        ${tip && html`<div class="tip" aria-hidden="true" style=${beside(at, months.length)}><div class="muted small">${name(tip.month, { month: 'long', year: 'numeric' })}</div>
          <div><i class="rev"></i><strong>${cedis(tip.revenue)}</strong> revenue</div><div><i class="exp"></i><strong>${cedis(tip.spent)}</strong> expenses</div><div><i></i><strong>${cedis(tip.profit)}</strong> profit</div></div>`}
      </div></div>
    <details class="table"><summary>Show as a table</summary><table><thead><tr><th scope="col">Month</th><th scope="col" class="n">Revenue</th><th scope="col" class="n">Expenses</th><th scope="col" class="n">Profit</th></tr></thead>
      <tbody>${[...months].reverse().map((m) => html`<tr key=${m.month}><th scope="row">${name(m.month, { month: 'short', year: 'numeric' })}</th>${[m.revenue, m.spent, m.profit].map((v) => html`<td class="n">${cedis(v).replace('GHS ', '')}</td>`)}</tr>`)}</tbody></table></details>`;
}

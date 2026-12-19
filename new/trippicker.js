import { html, useState, useEffect, useRef } from './preact.js';
import { findTrips } from './lib.js';

// A dropdown of tick boxes: no ticks means all trips
export function TripPicker({ trips, picks, setPicks }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef(null);
  const button = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); button.current.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const one = picks.length === 1 && trips.find((l) => l.ref === picks[0]);
  const text = !picks.length ? 'All trips' : one ? one.ref + ', ' + one.from + ' to ' + one.to : picks.length + ' trips';
  const toggle = (ref) => setPicks(picks.includes(ref) ? picks.filter((r) => r !== ref) : [...picks, ref]);
  const shown = findTrips(trips, { q, status: 'all' });
  return html`<div class="picker" ref=${box}><button ref=${button} type="button" class="pickbtn" aria-expanded=${open} aria-label=${'Trips: ' + text} onClick=${() => { setOpen(!open); setQ(''); }}><span>${text}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
    ${open && html`<div class="menu" role="group" aria-label="Choose trips">
      ${trips.length > 8 && html`<input type="search" aria-label="Find a trip" placeholder="Find a trip" value=${q} onInput=${(e) => setQ(e.target.value)} autocomplete="off" />`}
      <div class="opts"><label><input type="checkbox" checked=${!picks.length} onChange=${(e) => { e.target.checked = true; setPicks([]); }} /><span><strong>All trips</strong></span></label>
        ${shown.map((l) => html`<label key=${l.ref}><input type="checkbox" checked=${picks.includes(l.ref)} onChange=${() => toggle(l.ref)} /><span><strong>${l.ref}</strong>, ${l.from} to ${l.to}<small>${l.status === 'done' ? 'Finished' : 'On the road'}</small></span></label>`)}
        ${!shown.length && html`<p class="muted small">${trips.length ? 'Nothing matches that.' : 'No trips in this period.'}</p>`}</div>
      <button type="button" class="btn" onClick=${() => { setOpen(false); button.current.focus(); }}>Done</button></div>`}</div>`;
}

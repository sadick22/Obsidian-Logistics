import { html, useState, useEffect } from './preact.js';

export function save(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// make: (say) => { name, blob, note }. stamp changes whenever the numbers do, so an old file is never shared.
export function PdfButton({ label, make, stamp }) {
  const [state, setState] = useState({});
  useEffect(() => setState({}), [stamp]);
  const go = async () => {
    setState({ busy: 'Making the PDF' });
    try {
      const { name, blob, note } = await make((busy) => setState({ busy }));
      const file = new File([blob], name, { type: 'application/pdf' });
      save(name, blob);
      setState({ file, note, share: !!(navigator.canShare && navigator.canShare({ files: [file] })) });
    } catch (e) { console.error(e); setState({ error: 'The PDF could not be made. Check your connection and try again.' }); }
  };
  const share = async () => { try { await navigator.share({ files: [state.file], title: state.file.name }); } catch (e) { if (e.name !== 'AbortError') setState({ ...state, share: false, note: 'Sharing did not work here. Send the downloaded file instead.' }); } };
  return html`<div class="pdfbtn"><div class="row-btns"><button type="button" class="btn line" disabled=${!!state.busy} onClick=${go}>${state.busy || label}</button>
      ${state.share && html`<button type="button" class="btn" onClick=${share}>Share PDF</button>`}</div>
    <div role="status">${state.error ? html`<span class="err">${state.error}</span>` : state.file ? html`<span class="small muted">Saved to your downloads. ${state.note || ''}</span>` : ''}</div></div>`;
}

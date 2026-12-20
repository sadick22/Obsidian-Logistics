// Reads an MTN mobile money statement. The PDF is opened on this device and never sent anywhere:
// only the lines the owner chooses to save go to the database.
import { round2 } from './lib.js';

const refuse = (text) => { throw Object.assign(new Error(text), { friendly: text }); };
const COLUMNS = [['date', /^date and/i], ['type', /^payment type/i], ['party', /^to\/from/i], ['name', /^account name/i], ['amount', /^amount/i], ['id', /^transaction( id)?$/i], ['fees', /^fees/i], ['tax', /^tax/i], ['balance', /^balance/i], ['note', /^reference/i]];
const DATE = /^(\d{2})\/(\d{2})\/(\d{4})/;
// "GHS 5,088.50diesel" happens when two columns touch: the number, then whatever belongs to the next column
const split = (s) => { const m = /^(?:GHS)?\s*(-?\d[\d,]*(?:\.\d{1,2})?)\s*(.*)$/i.exec(String(s || '').trim()); return m ? [round2(Number(m[1].replace(/,/g, ''))), m[2]] : [null, '']; };
const money = (s) => split(s)[0];
const charge0 = (s) => (String(s || '').trim() ? money(s) : 0);
export const last9 = (s) => String(s || '').replace(/\D/g, '').slice(-9);

// pages: for each page, the pieces of text with their position
export function readPages(pages) {
  let columns = null;
  let account = '';
  let number = '';
  const rows = [];
  for (const items of pages) {
    const list = items.map((i) => ({ ...i, text: i.text.trim() })).filter((i) => i.text).sort((a, b) => b.y - a.y || a.x - b.x);
    const beside = (label) => { const at = list.find((i) => label.test(i.text)); const right = at && list.filter((i) => Math.abs(i.y - at.y) < 3 && i.x > at.x).sort((a, b) => a.x - b.x)[0]; return right ? right.text : ''; };
    if (!account) account = beside(/^account:$/i);
    if (!number) number = beside(/^wallet number:?$/i);
    const head = list.find((i) => /^payment type/i.test(i.text));
    let below = Infinity;
    if (head) {
      const line = list.filter((i) => Math.abs(i.y - head.y) < 3);
      const found = COLUMNS.map(([key, label]) => [key, line.find((i) => label.test(i.text))]).filter(([, i]) => i);
      if (found.length === COLUMNS.length) columns = found.map(([key, i]) => ({ key, x: i.x }));
      below = head.y - 14; // the labels can take two lines
    }
    if (!columns) continue;
    const starts = list.filter((i) => i.y < below && DATE.test(i.text) && Math.abs(i.x - columns[0].x) < 8).map((i) => ({ y: i.y, cells: {} }));
    for (const i of list) {
      if (i.y >= below || /authorised Financial Service|^Website:|^Page \d/i.test(i.text)) continue;
      // text above the first date on a page is the end of the line before the page break
      const row = [...starts].reverse().find((r) => r.y >= i.y - 2) || rows[rows.length - 1];
      if (!row) continue;
      const column = [...columns].reverse().find((c) => c.x <= i.x + 3) || columns[0];
      row.cells[column.key] = ((row.cells[column.key] || '') + ' ' + i.text).trim();
    }
    rows.push(...starts);
  }
  if (!columns) refuse('This does not look like an MTN mobile money statement. Use the PDF from MTN\'s statement site.');
  if (!rows.length) refuse('This statement has no transactions in it.');
  return { account, number, rows: rows.map((r) => r.cells) };
}

// Follows the running balance to tell money in from money out, because the statement does not say
function follow(rows) {
  let before = null;
  let good = 0;
  const out = rows.map((r) => {
    const charge = round2(r.fees + r.tax);
    let way = null;
    let fits = true;
    const same = (a, b) => Math.abs(a - b) < 0.011;
    if (before !== null) {
      const step = round2(r.balance - before);
      if (same(step, r.amount) || same(step, r.amount - charge)) way = 'in';
      else if (same(step, -r.amount) || same(step, -r.amount - charge)) way = 'out';
      else { fits = false; way = step > 0 ? 'in' : step < 0 ? 'out' : null; }
      if (fits) good += 1;
    }
    before = r.balance;
    return { ...r, way, fits };
  });
  return { rows: out, good };
}

export function understand({ account, number, rows }) {
  const kind = /pay/i.test(account) ? 'pay' : 'wallet';
  const clean = rows.map((c) => {
    const [, d, m, y] = DATE.exec(c.date) || [];
    const r = { id: (c.id || '').replace(/\D/g, ''), day: y + '-' + m + '-' + d, type: (c.type || '').replace(/\s+/g, ' '), party: (c.party || '').replace(/\s+/g, ' '), name: (c.name || '').replace(/\s+/g, ' '), amount: money(c.amount), fees: charge0(c.fees), tax: charge0(c.tax), balance: money(c.balance), note: (split(c.balance)[1] + ' ' + (c.note || '')).trim().replace(/\s+/g, ' ').slice(0, 200) };
    if (!r.id || !d || Number(m) > 12 || r.amount === null || r.fees === null || r.tax === null || r.balance === null) refuse('One line of this statement could not be read, so nothing was taken from it. Download the statement again and retry.');
    return r;
  });
  // The statement may run oldest first or newest first: the right order is the one where the balances add up
  const a = follow(clean);
  const b = follow([...clean].reverse());
  const lines = (b.good > a.good ? b : a).rows.map((r, i) => {
    const own = !!last9(number) && last9(r.party) === last9(number);
    let { way } = r;
    if (i === 0) {
      if (own) way = kind === 'pay' ? 'out' : 'in';
      else if (Math.abs(r.balance - r.amount) < 0.011) way = 'in';
    }
    return { ...r, way, own, kind };
  });
  return { kind, account: account || 'Mobile money account', number, lines };
}

export async function readStatement(file) {
  if (file.type && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) refuse('Choose the statement PDF from MTN.');
  const pdfjs = await import('./vendor-pdfjs.js');
  pdfjs.GlobalWorkerOptions.workerSrc = '/new/vendor-pdfjs-worker.js';
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      const text = await (await doc.getPage(n)).getTextContent();
      pages.push(text.items.filter((i) => i.str).map((i) => ({ text: i.str, x: i.transform[4], y: i.transform[5] })));
    }
    return understand(readPages(pages));
  } catch (e) {
    if (e.name === 'PasswordException') refuse('This PDF is locked with a password. Save an unlocked copy and use that.');
    if (e.name === 'InvalidPDFException') refuse('That file is not a PDF that can be read.');
    throw e;
  } finally { task.destroy(); }
}

// Draws the PDF reports. The drawing library is only downloaded when someone makes a PDF.
import { costOf, expensesFor, profitOf, fund, fuelOf, tripText, byCategory, round2, cedis, niceDate, today } from './lib.js';

const INK = [34, 32, 44];
const SOFT = [104, 100, 120];
const GOLD = [220, 191, 136];
const DARK = [21, 21, 26];
const LINE = [214, 211, 224];
const RED = [178, 45, 38];
const M = 15; // page margin in mm
const W = 210;
const H = 297;

async function start(title, subtitle) {
  const { jsPDF, autoTable, regular, bold } = await import('./vendor-pdf.js');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.addFileToVFS('r.ttf', regular); doc.addFont('r.ttf', 'Open', 'normal');
  doc.addFileToVFS('b.ttf', bold); doc.addFont('b.ttf', 'Open', 'bold');
  doc.setProperties({ title, author: 'Obsidian Logistics' });
  const p = { doc, autoTable, y: 0 };
  const font = (weight, size, color) => { doc.setFont('Open', weight); doc.setFontSize(size); doc.setTextColor(...color); };
  p.font = font;
  font('bold', 19, GOLD);
  const lines = doc.splitTextToSize(title, W - 2 * M);
  const band = 27 + lines.length * 8;
  doc.setFillColor(...DARK); doc.rect(0, 0, W, band, 'F');
  font('bold', 10, GOLD); doc.text('OBSIDIAN LOGISTICS CO.', M, 12);
  font('normal', 9, [190, 186, 204]); doc.text('Made ' + niceDate(today()), W - M, 12, { align: 'right' });
  font('bold', 19, [255, 255, 255]); doc.text(lines, M, 23);
  font('normal', 10, [190, 186, 204]); doc.text(doc.splitTextToSize(subtitle, W - 2 * M)[0], M, band - 5);
  p.y = band + 9;
  p.room = (need) => { if (p.y + need > H - 18) { doc.addPage(); p.y = 18; } };
  p.heading = (text) => { p.room(28); font('bold', 12, INK); doc.text(text, M, p.y); p.y += 3; };
  p.para = (text) => {
    font('normal', 9, SOFT);
    const l = doc.splitTextToSize(text, W - 2 * M);
    p.room(l.length * 4.4 + 4);
    doc.text(l, M, p.y + 1);
    p.y += l.length * 4.4 + 5;
  };
  // Figures in a row of boxes
  p.boxes = (list) => {
    const gap = 3;
    const w = (W - 2 * M - gap * (list.length - 1)) / list.length;
    list.forEach(([label, value, red], i) => {
      const x = M + i * (w + gap);
      doc.setFillColor(244, 243, 248); doc.roundedRect(x, p.y, w, 21, 2, 2, 'F');
      font('normal', 8, SOFT); doc.text(doc.splitTextToSize(label, w - 6), x + 3, p.y + 5.5);
      let size = 12.5;
      font('bold', size, red ? RED : INK);
      while (doc.getTextWidth(value) > w - 6 && size > 7) { size -= 0.5; doc.setFontSize(size); }
      doc.text(value, x + 3, p.y + 17);
    });
    p.y += 30;
  };
  p.table = (head, body, foot, right = [], widths = {}) => {
    autoTable(doc, {
      startY: p.y, margin: { left: M, right: M, top: 18, bottom: 18 }, head: head ? [head] : undefined, body, foot: foot ? [foot] : undefined, showFoot: 'lastPage', rowPageBreak: 'avoid', theme: 'plain',
      styles: { font: 'Open', fontSize: 9, textColor: INK, cellPadding: { top: 2, bottom: 2, left: 2, right: 2 }, lineColor: LINE, overflow: 'linebreak' },
      headStyles: { fontStyle: 'bold', textColor: SOFT, fontSize: 8 }, footStyles: { fontStyle: 'bold' },
      columnStyles: Object.fromEntries([...new Set([...right, ...Object.keys(widths).map(Number)])].map((i) => [i, { ...(widths[i] ? { cellWidth: widths[i] } : {}) }])),
      didParseCell: (c) => { if (right.includes(c.column.index)) c.cell.styles.halign = 'right'; c.cell.styles.lineWidth = { bottom: 0.2 }; if (c.section === 'body' && right.includes(c.column.index) && String(c.cell.raw).startsWith('-')) c.cell.styles.textColor = RED; },
    });
    p.y = doc.lastAutoTable.finalY + 10;
  };
  p.finish = () => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i += 1) { doc.setPage(i); font('normal', 8, SOFT); doc.text('Obsidian Logistics Co. ' + title, M, H - 8, { maxWidth: W - 2 * M - 30 }); doc.text('Page ' + i + ' of ' + n, W - M, H - 8, { align: 'right' }); }
    return doc.output('blob');
  };
  return p;
}

const byDay = (a, b) => (a.spentOn < b.spentOn ? -1 : a.spentOn > b.spentOn ? 1 : 0);
const plain = (v) => cedis(v).replace('GHS ', '');
const margin = (profit, revenue) => (revenue ? (profit / revenue * 100).toFixed(1) + '%' : '0%');
const about = (x) => [x.note, x.litres ? x.litres.toLocaleString('en-GB') + ' litres' : '', x.currency === 'CFA' ? x.paid.toLocaleString('en-GB') + ' CFA at ' + x.rate : ''].filter(Boolean).join(', ');

export const fileName = (text) => 'obsidian-' + text.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) + '.pdf';

// receipts: [{ expense, blob, type }], already fetched
export async function tripPdf(load, loads, expenses, receipts = []) {
  const done = load.status === 'done';
  const its = expensesFor(expenses, load.ref).sort(byDay);
  const own = its.filter((x) => !x.fromFund);
  const byFund = its.filter((x) => x.fromFund);
  const profit = profitOf(load, expenses);
  const share = fund(loads, expenses).log.find((e) => !e.spend && e.ref === load.ref);
  const p = await start(load.ref + ', ' + load.from + ' to ' + load.to, 'Trip report. ' + tripText(load).text + (done ? ', ' + niceDate(load.finishedOn) : ', still on the road') + '.');
  p.boxes([['Revenue', cedis(load.revenue)], ['Expenses', cedis(costOf(its))], [done ? 'Net profit' : 'Left so far', cedis(profit), profit < 0], ['Profit margin', margin(profit, load.revenue), profit < 0],
    ...(done ? [['Profit after emergency fund', cedis(round2(profit - (share ? share.change : 0))), profit < 0]] : [])]);
  if (!done) p.para('This trip is not finished, so these numbers will change.');
  else if (share && share.change > 0) p.para(cedis(share.change) + ' (' + share.share + '% of the net profit) went into the emergency fund.');
  const fuel = fuelOf(load, expenses);
  const facts = [['Goods', load.goods + ', ' + load.weight + ' tonnes'], ['Driver', load.driver], ['Truck', load.truck], ['Loaded', niceDate(load.loadedOn)], ['Days expected', String(load.daysExpected)],
    done && ['Finished', niceDate(load.finishedOn)], load.currency === 'CFA' && ['Paid in CFA', load.amount.toLocaleString('en-GB') + ' at ' + load.rate + ' cedis for 1,000'],
    load.distance && ['Distance', load.distance.toLocaleString('en-GB') + ' km'], fuel.litres > 0 && ['Fuel', fuel.litres.toLocaleString('en-GB') + ' litres' + (fuel.complete ? '' : ', some missing')], fuel.per100 !== null && ['Fuel use', fuel.per100.toFixed(1) + ' litres per 100 km']].filter(Boolean);
  p.heading('Trip details');
  const rows = [];
  for (let i = 0; i < facts.length; i += 2) rows.push([...facts[i], ...(facts[i + 1] || ['', ''])]);
  p.table(null, rows.map((r) => [{ content: r[0], styles: { textColor: SOFT } }, { content: r[1], styles: { fontStyle: 'bold' } }, { content: r[2], styles: { textColor: SOFT } }, { content: r[3], styles: { fontStyle: 'bold' } }]), null, [], { 0: 28, 1: 62, 2: 28, 3: 62 });
  p.heading('Expenses');
  if (own.length) p.table(['Date', 'What for', 'Details', 'GHS'], own.map((x) => [niceDate(x.spentOn), x.category, about(x), plain(x.amount)]), ['', 'Total', '', plain(costOf(its))], [3], { 0: 28, 1: 36, 3: 30 });
  else { p.y += 3; p.para('No expenses were added.'); }
  if (byFund.length) {
    p.heading('Paid by the emergency fund');
    p.table(['Date', 'What for', 'Details', 'GHS'], byFund.map((x) => [niceDate(x.spentOn), x.category, about(x), plain(x.amount)]), null, [3], { 0: 28, 1: 36, 3: 30 });
    p.y -= 4; p.para('These are not taken off the profit, because the money was already set aside.');
  }
  for (const r of receipts) {
    const bytes = new Uint8Array(await r.blob.arrayBuffer());
    p.doc.addPage();
    p.font('bold', 12, INK); p.doc.text('Receipt: ' + r.expense.category + ', ' + cedis(r.expense.amount) + ', ' + niceDate(r.expense.spentOn), M, 18);
    const size = p.doc.getImageProperties(bytes);
    const k = Math.min((W - 2 * M) / size.width, (H - 45) / size.height);
    p.doc.addImage(bytes, 'JPEG', (W - size.width * k) / 2, 24, size.width * k, size.height * k);
  }
  return p.finish();
}

// t: the totals on screen, so the PDF always matches the page
export async function reportPdf(t, expenses, loads, period, byFund) {
  const p = await start('Business report', period);
  p.boxes([['Total revenue', cedis(t.revenue)], ['Total expenses', cedis(t.spent)], ['Net profit', cedis(t.profit), t.profit < 0], ['Profit margin', margin(t.profit, t.revenue), t.profit < 0], ['Profit after emergency fund', cedis(t.after), t.after < 0]]);
  const open = t.trips.filter((l) => l.status !== 'done');
  const notes = [t.done + (t.done === 1 ? ' finished trip' : ' finished trips') + ', ' + (t.done - t.late) + ' on time and ' + t.late + ' late.', t.putIn > 0 && cedis(t.putIn) + ' of the net profit went into the emergency fund.', byFund > 0 && 'The fund also paid for ' + cedis(byFund) + ', which is not counted as an expense.',
    open.length > 0 && open.map((l) => l.ref).join(' and ') + (open.length === 1 ? ' is' : ' are') + ' still on the road, so these numbers will change.'].filter(Boolean);
  p.para(notes.join(' '));
  p.heading('Trips');
  if (t.trips.length) {
    const s = (k) => plain(round2(t.trips.reduce((n, l) => n + l[k], 0)));
    p.table(['Trip', 'Route', 'Finished', 'Revenue', 'Expenses', 'Profit'], t.trips.map((l) => [l.ref, l.from + ' to ' + l.to, l.status === 'done' ? niceDate(l.finishedOn) + (l.late ? ', late' : '') : 'On the road', plain(l.revenue), plain(l.spent), plain(l.profit)]),
      ['Total', '', '', s('revenue'), s('spent'), s('profit')], [3, 4, 5], { 0: 21, 2: 34, 3: 24, 4: 24, 5: 24 });
  } else { p.y += 3; p.para('No finished trips in this report.'); }
  if (t.general.length) {
    p.heading('General truck costs');
    p.table(['Date', 'What for', 'Details', 'GHS'], [...t.general].sort(byDay).map((x) => [niceDate(x.spentOn), x.category, about(x), plain(x.amount)]), ['', 'Total', '', plain(t.generalCost)], [3], { 0: 28, 1: 36, 3: 30 });
  }
  const cats = byCategory(t, expenses);
  if (cats.length) {
    p.heading('Where the money went');
    p.table(['Type', 'Share', 'GHS'], cats.map((c) => [c.name, (c.amount / t.spent * 100).toFixed(1) + '%', plain(c.amount)]), ['Total', '', plain(t.spent)], [1, 2], { 1: 30, 2: 34 });
  }
  p.para('The emergency fund holds ' + cedis(fund(loads, expenses).balance) + ' today, counting every trip.');
  return p.finish();
}

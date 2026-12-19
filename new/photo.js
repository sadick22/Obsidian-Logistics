// Gets a receipt small enough to keep in the database, which allows about 1 MB per record.
const MAX = 900 * 1024;

const refuse = (text) => { throw Object.assign(new Error(text), { friendly: text }); };

export async function prepareReceipt(file) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX) refuse('That PDF is too big. Take a photo of the receipt instead, or use a PDF under 900 KB.');
    return { bytes: new Uint8Array(await file.arrayBuffer()), type: 'application/pdf', name: file.name };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch (e) { refuse('That file could not be read as a photo. Use a JPG, a PNG or a PDF.'); }
    for (const [side, quality] of [[1600, 0.72], [1400, 0.6], [1100, 0.5], [800, 0.45]]) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((done) => c.toBlob(done, 'image/jpeg', quality));
      if (blob && blob.size <= 350 * 1024 || (side === 800 && blob && blob.size <= MAX)) {
        return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'image/jpeg', name: file.name.replace(/\.\w+$/, '') + '.jpg' };
      }
    }
    return refuse('That photo could not be made small enough. Try taking it again.');
  } finally { URL.revokeObjectURL(url); }
}

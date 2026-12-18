/* =====================================================================
 * signatures.js · Firmas transparentes
 *  - Dibujar con dedo / S-Pen / ratón
 *  - Escanear firma física (foto sobre papel blanco -> PNG sin fondo)
 *  - Biblioteca de firmas guardadas en el propio dispositivo (localStorage)
 * ===================================================================== */
import { normalizeLight, loadImageToCanvas } from './scanner.js';

const LIB_KEY = 'escaner.firmas.v1';
const $ = (s) => document.querySelector(s);

/* ---------- Biblioteca ---------- */
const readLib = () => { try { return JSON.parse(localStorage.getItem(LIB_KEY)) || []; } catch { return []; } };
const writeLib = (l) => localStorage.setItem(LIB_KEY, JSON.stringify(l));

/* ---------- Recorte de los bordes vacíos ---------- */
export function trimTransparent(canvas, pad = 8) {
  const { width: w, height: h } = canvas;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null; // vacío
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/* ---------- Foto de firma -> PNG transparente ---------- */
export function cleanSignaturePhoto(canvas) {
  const norm = normalizeLight(canvas);           // papel uniformemente blanco
  const tmp = document.createElement('canvas');
  cv.imshow(tmp, norm); norm.delete();
  const ctx = tmp.getContext('2d');
  const img = ctx.getImageData(0, 0, tmp.width, tmp.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    // alfa: 0 con papel claro (>=215), 1 con tinta oscura (<=100)
    let a = Math.min(1, Math.max(0, (215 - g) / 115));
    if (a < 0.06) { d[i + 3] = 0; continue; }
    // Quita el blanco mezclado para que el trazo quede nítido
    for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, Math.max(0, (d[i + c] - (1 - a) * 255) / a));
    d[i + 3] = Math.round(Math.pow(a, 0.8) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return trimTransparent(tmp);
}

/* ---------- Lienzo para firmar ---------- */
class Pad {
  constructor(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.ink = '#111827'; this.drawing = false;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => canvas.addEventListener(t, () => { this.drawing = false; }));
  }
  xy(e) { const r = this.c.getBoundingClientRect(); return { x: (e.clientX - r.left) * this.c.width / r.width, y: (e.clientY - r.top) * this.c.height / r.height }; }
  down(e) { e.preventDefault(); this.c.setPointerCapture(e.pointerId); this.drawing = true; this.last = this.xy(e); this.mid = this.last; this.dot(e); }
  dot(e) { const p = this.xy(e); this.ctx.fillStyle = this.ink; this.ctx.beginPath(); this.ctx.arc(p.x, p.y, this.width(e) / 2, 0, 7); this.ctx.fill(); }
  width(e) { return e.pointerType === 'pen' && e.pressure ? 2 + e.pressure * 7 : 5; }
  move(e) {
    if (!this.drawing) return;
    const p = this.xy(e), m = { x: (this.last.x + p.x) / 2, y: (this.last.y + p.y) / 2 };
    const x = this.ctx; x.strokeStyle = this.ink; x.lineWidth = this.width(e); x.lineCap = x.lineJoin = 'round';
    x.beginPath(); x.moveTo(this.mid.x, this.mid.y); x.quadraticCurveTo(this.last.x, this.last.y, m.x, m.y); x.stroke();
    this.last = p; this.mid = m;
  }
  clear() { this.ctx.clearRect(0, 0, this.c.width, this.c.height); }
  result() { const t = trimTransparent(this.c); return t ? t.toDataURL('image/png') : null; }
}

/* ---------- Ventana de firmas ---------- */
/**
 * @param {{onUse:(dataUrl:string)=>void, busy:(msg:string|false)=>void, toast:(m:string,err?:boolean)=>void, ready:()=>Promise<void>}} api
 */
export function initSignatures(api) {
  const dlg = $('#sigSheet');
  const pad = new Pad($('#padCanvas'));
  let scanned = null;

  const showTab = (name) => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === name));
    ['lib', 'draw', 'scan'].forEach((n) => { $('#tab-' + n).hidden = n !== name; });
    if (name === 'lib') renderLib();
  };
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));

  const use = (dataUrl) => { dlg.close(); api.onUse(dataUrl); };

  function renderLib() {
    const lib = readLib(), box = $('#sigLib');
    box.innerHTML = '';
    $('#sigLibEmpty').hidden = lib.length > 0;
    lib.forEach((s) => {
      const item = document.createElement('div'); item.className = 'sigitem';
      item.innerHTML = `<img alt="Firma guardada" src="${s.png}"><button class="x" aria-label="Borrar firma">✕</button>`;
      item.addEventListener('click', () => use(s.png));
      item.querySelector('.x').addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm('¿Borrar esta firma de la biblioteca?')) { writeLib(readLib().filter((t) => t.id !== s.id)); renderLib(); }
      });
      box.appendChild(item);
    });
  }

  const saveAndUse = (png) => {
    const lib = readLib(); lib.unshift({ id: Date.now(), png }); writeLib(lib.slice(0, 20));
    use(png);
  };

  // Dibujar
  document.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => {
    pad.ink = b.dataset.ink; document.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b));
  }));
  document.querySelector('.swatch').classList.add('on');
  $('#padClear').addEventListener('click', () => pad.clear());
  $('#padUse').addEventListener('click', () => {
    const png = pad.result();
    if (!png) return api.toast('Primero dibuja tu firma.', true);
    pad.clear(); saveAndUse(png);
  });

  // Escanear firma física
  const onPhoto = async (file) => {
    if (!file) return;
    try {
      api.busy('Quitando el fondo de la firma…');
      await api.ready();
      const src = await loadImageToCanvas(file);
      const k = Math.min(1, 1400 / Math.max(src.width, src.height));
      const small = document.createElement('canvas'); small.width = Math.round(src.width * k); small.height = Math.round(src.height * k);
      small.getContext('2d').drawImage(src, 0, 0, small.width, small.height);
      const clean = cleanSignaturePhoto(small);
      if (!clean) throw new Error('No se ve ninguna firma. Prueba con más luz y papel blanco.');
      scanned = clean.toDataURL('image/png');
      $('#scanPreview').src = scanned; $('#scanPreviewBox').hidden = false; $('#scanUse').hidden = false;
    } catch (err) { api.toast(err.message, true); } finally { api.busy(false); }
  };
  $('#scanCam').addEventListener('click', () => $('#inSigCam').click());
  $('#scanFile').addEventListener('click', () => $('#inSigFile').click());
  ['#inSigCam', '#inSigFile'].forEach((id) => $(id).addEventListener('change', (e) => { onPhoto(e.target.files[0]); e.target.value = ''; }));
  $('#scanUse').addEventListener('click', () => { if (scanned) { const s = scanned; scanned = null; $('#scanPreviewBox').hidden = true; $('#scanUse').hidden = true; saveAndUse(s); } });

  $('#sigClose').addEventListener('click', () => dlg.close());

  return { open() { showTab(readLib().length ? 'lib' : 'draw'); dlg.showModal(); } };
}

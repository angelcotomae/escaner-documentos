/* =====================================================================
 * app.js · Director de orquesta: flujo de 3 pasos
 *  1 Capturar/Ajustar  ->  2 Filtro y firma  ->  3 Guardar en Drive
 * ===================================================================== */
import { loadOpenCV, loadImageToCanvas, detectCorners, defaultCorners, warp, applyFilter } from './scanner.js';
import { CropEditor } from './cropEditor.js';
import { StampLayer, composePage } from './stampLayer.js';
import { initSignatures } from './signatures.js';
import { buildPdf } from './pdf.js';
import { uploadToDrive, listFolder, makeFolder, renameItem, moveItem, trashItem, fileToBase64, MAX_UPLOAD_MB, getSettings, saveSettings } from './drive.js';

const $ = (s) => document.querySelector(s);

/* ---------- Estado ---------- */
const state = {
  pages: [],      // { flat, filter, views:{}, stamps:[], thumb }
  cur: -1,
  draft: null,    // foto recién hecha, pendiente de recortar
  lastPdf: null,
  path: [{ id: '', name: 'Inicio' }],   // carpetas por las que se ha entrado (la última es la actual)
  dest: [{ id: '', name: 'Inicio' }],   // carpeta donde se guardará el escaneo
  picking: false,                       // true = eligiendo carpeta destino
  moving: null,                         // elemento que se está moviendo { id, name, isFolder }
  moveFrom: null,                       // carpeta de donde venía, para volver a ella
  item: null,                           // elemento cuyo menú ⋯ está abierto
};
const here = () => state.path[state.path.length - 1];
const pathText = (p) => '📁 ' + p.map((x) => x.name).join(' › ');

/* ---------- Avisos y espera ---------- */
function busy(msg) {
  $('#busy').hidden = !msg;
  if (msg) $('#busyMsg').textContent = msg;
  return new Promise((r) => setTimeout(r, 40)); // deja que se pinte antes del trabajo pesado
}
let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = err ? 'err' : ''; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, err ? 6000 : 3000);
}

/* ---------- Motor de visión ---------- */
const cvReady = loadOpenCV();
cvReady.then(() => { const c = $('#cvStatus'); c.textContent = 'Motor listo'; c.classList.add('ready'); })
  .catch((e) => { $('#cvStatus').textContent = 'Sin motor'; toast(e.message, true); });
const ready = () => cvReady;

/* ---------- Pasos ---------- */
function goStep(n) {
  $('#home').hidden = true; $('#stepsNav').hidden = false;
  [1, 2, 3].forEach((i) => { $('#step' + i).hidden = i !== n; });
  document.querySelectorAll('.step').forEach((el) => {
    const i = +el.dataset.step;
    el.classList.toggle('active', i === n); el.classList.toggle('done', i < n);
  });
  window.scrollTo({ top: 0 });
}

/* ================= PASO 1: capturar y ajustar ================= */
const editor = new CropEditor($('#editor'), $('#cropCanvas'), $('#magnifier'));

function showCaptureChoice() {
  state.draft = null;
  $('#emptyCapture').hidden = false; $('#editorWrap').hidden = true;
  $('#btnBackPages').hidden = state.pages.length === 0;
  $('#btnCancelCapture').hidden = state.pages.length > 0;
  goStep(1);
}
$('#btnCancelCapture').addEventListener('click', () => showHome());

async function onPhoto(file) {
  if (!file) return;
  try {
    await busy('Leyendo la foto y buscando el documento…');
    await ready();
    const src = await loadImageToCanvas(file);
    const corners = detectCorners(src);
    state.draft = { src };
    $('#emptyCapture').hidden = true; $('#editorWrap').hidden = false;
    editor.setImage(src, corners);
  } catch (e) { toast(e.message, true); showCaptureChoice(); } finally { busy(false); }
}

$('#btnCamera').addEventListener('click', () => $('#inCamera').click());
$('#btnUpload').addEventListener('click', () => $('#inFile').click());
['#inCamera', '#inFile'].forEach((id) => $(id).addEventListener('change', (e) => { onPhoto(e.target.files[0]); e.target.value = ''; }));
$('#btnRetake').addEventListener('click', showCaptureChoice);
$('#btnBackPages').addEventListener('click', () => { goStep(2); renderPage(); });
$('#btnRedetect').addEventListener('click', async () => {
  await busy('Buscando el documento…');
  try { editor.setCorners(detectCorners(state.draft.src)); } finally { busy(false); }
});

$('#btnCropOk').addEventListener('click', async () => {
  try {
    await busy('Enderezando el documento…');
    const flat = warp(state.draft.src, editor.getCorners());
    const page = { flat, filter: 'magic', views: {}, stamps: [], thumb: makeThumb(flat) };
    state.pages.push(page); state.cur = state.pages.length - 1;
    goStep(2); await renderPage();
  } catch (e) { toast('No se pudo enderezar: ' + e.message, true); } finally { busy(false); }
});

function makeThumb(canvas) {
  const c = document.createElement('canvas'); c.width = 112; c.height = 144;
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.6);
}

/* ================= PASO 2: filtro y firma ================= */
const stage = new StampLayer($('#stage'));
window.addEventListener('resize', () => stage.fit());

/** Devuelve el canvas de la página con su filtro (se guarda para no repetir cálculo). */
function viewOf(page) {
  if (!page.views[page.filter]) page.views[page.filter] = applyFilter(page.flat, page.filter);
  return page.views[page.filter];
}

function saveStamps() { const p = state.pages[state.cur]; if (p) p.stamps = stage.getStamps(); }

async function renderPage() {
  const page = state.pages[state.cur];
  if (!page) return;
  await busy('Aplicando filtro…');
  try {
    stage.setBackground(viewOf(page));
    stage.load(page.stamps);
    document.querySelectorAll('#filters .chip-btn').forEach((b) => b.classList.toggle('on', b.dataset.filter === page.filter));
    renderThumbs();
  } finally { busy(false); }
}

function renderThumbs() {
  const box = $('#thumbs'); box.innerHTML = '';
  state.pages.forEach((p, i) => {
    const b = document.createElement('button'); b.className = i === state.cur ? 'on' : '';
    b.innerHTML = `<img alt="Página ${i + 1}" src="${p.thumb}">`;
    b.addEventListener('click', () => { saveStamps(); state.cur = i; renderPage(); });
    box.appendChild(b);
  });
}

$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('.chip-btn'); if (!b) return;
  saveStamps(); state.pages[state.cur].filter = b.dataset.filter; renderPage();
});

$('#btnAddPage').addEventListener('click', () => { saveStamps(); showCaptureChoice(); });
$('#btnDelPage').addEventListener('click', () => {
  if (!confirm('¿Quitar esta página?')) return;
  state.pages.splice(state.cur, 1);
  if (!state.pages.length) { state.cur = -1; showCaptureChoice(); return; }
  state.cur = Math.max(0, state.cur - 1); renderPage();
});

const signatures = initSignatures({ onUse: (png) => stage.add(png), busy, toast, ready });
$('#btnSign').addEventListener('click', () => signatures.open());
$('#btnToSave').addEventListener('click', () => { saveStamps(); goStep(3); updateSummary(); });

/* ================= PASO 3: guardar ================= */
const todayStr = () => new Date().toISOString().slice(0, 10);
function updateSummary() {
  $('#destPath').textContent = pathText(state.dest);
  const n = state.pages.length;
  $('#saveSummary').textContent = `${n} página${n === 1 ? '' : 's'} lista${n === 1 ? '' : 's'} para el PDF.`;
  $('#saveForm').hidden = false; $('#saveDone').hidden = true;
  setTimeout(() => $('#docName').focus(), 100);
}
$('#btnBackEdit').addEventListener('click', () => { goStep(2); renderPage(); });

/** Compone todas las páginas (filtro + firmas) y crea el PDF. */
async function makePdf() {
  const canvases = [];
  for (const p of state.pages) canvases.push(await composePage(viewOf(p), p.stamps));
  return buildPdf(canvases);
}
const fileName = () => `${todayStr()} - ${$('#docName').value.trim() || 'Documento'}`;

$('#btnChangeDest').addEventListener('click', () => {
  state.picking = true; state.path = state.dest.map((x) => ({ ...x })); showHome();
});

$('#btnSave').addEventListener('click', async () => {
  try {
    await busy('Creando el PDF…');
    const pdf = await makePdf();
    state.lastPdf = pdf;
    $('#busyMsg').textContent = 'Subiendo a Google Drive…';
    const res = await uploadToDrive({ parentId: state.dest[state.dest.length - 1].id, name: fileName() + '.pdf', mime: 'application/pdf', base64: pdf.base64 });
    $('#doneName').textContent = `${fileName()}.pdf  ·  ${pathText(state.dest)}`;
    $('#doneLink').href = res.url;
    $('#saveForm').hidden = true; $('#saveDone').hidden = false;
  } catch (e) { toast(e.message, true); } finally { busy(false); }
});

$('#btnDownload').addEventListener('click', async () => {
  try {
    await busy('Creando el PDF…');
    const pdf = await makePdf();
    const a = document.createElement('a'); a.href = URL.createObjectURL(pdf.blob); a.download = fileName() + '.pdf'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { toast(e.message, true); } finally { busy(false); }
});

$('#btnNew').addEventListener('click', () => {
  state.pages = []; state.cur = -1; state.lastPdf = null; $('#docName').value = ''; stage.clear(); showHome();
});

/* ================= INICIO: carpetas y subcarpetas ================= */
async function showHome() {
  [1, 2, 3].forEach((i) => { $('#step' + i).hidden = true; });
  $('#stepsNav').hidden = true; $('#home').hidden = false;
  $('#homeActions').hidden = state.picking; $('#pickBar').hidden = !state.picking;
  $('#pickMsg').textContent = state.moving ? `Elige dónde mover «${state.moving.name}»` : 'Elige la carpeta donde guardar';
  $('#btnPickHere').textContent = state.moving ? '✔ Mover aquí' : '✔ Guardar aquí';
  window.scrollTo({ top: 0 });
  await loadFolder();
}

function renderCrumbs() {
  const box = $('#crumbs'); box.innerHTML = '';
  state.path.forEach((p, i) => {
    if (i) { const s = document.createElement('span'); s.textContent = '›'; box.appendChild(s); }
    const b = document.createElement('button'); b.textContent = p.name;
    b.addEventListener('click', () => { state.path = state.path.slice(0, i + 1); loadFolder(); });
    box.appendChild(b);
  });
}

const fileIcon = (m = '') => m.startsWith('video/') ? '🎬' : m.includes('pdf') ? '📄' : m.startsWith('image/') ? '🖼️' : '📎';
const fmtSize = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');

function row(tag, icon, name, meta) {
  const el = document.createElement(tag); el.className = 'row';
  el.innerHTML = '<span class="ico"></span><span class="nm"></span><span class="meta"></span>';
  el.children[0].textContent = icon; el.children[1].textContent = name; el.children[2].textContent = meta;
  return el;
}

async function loadFolder() {
  renderCrumbs();
  const box = $('#folderList');
  box.innerHTML = '<p class="hint">Cargando…</p>';
  try {
    const r = await listFolder(here().id);
    box.innerHTML = '';
    r.folders.forEach((f) => {
      if (state.moving && f.id === state.moving.id) return; // no se puede mover dentro de sí misma
      const el = row('button', '📁', f.name, '›');
      el.addEventListener('click', () => { state.path.push({ id: f.id, name: f.name }); loadFolder(); });
      box.appendChild(withMenu(el, f, true));
    });
    if (!state.picking) r.files.forEach((f) => {
      const el = row('a', fileIcon(f.mime), f.name, fmtSize(f.size));
      el.href = f.url; el.target = '_blank'; el.rel = 'noopener';
      box.appendChild(withMenu(el, f, false));
    });
    if (!box.children.length) box.innerHTML = '<p class="hint">Esta carpeta está vacía.</p>';
  } catch (e) { box.innerHTML = ''; const p = document.createElement('p'); p.className = 'hint'; p.textContent = e.message; box.appendChild(p); }
}

/** Envuelve una fila con su botón ⋯ (solo cuando no se está eligiendo carpeta). */
function withMenu(main, item, isFolder) {
  const w = document.createElement('div'); w.className = 'rw'; w.appendChild(main);
  if (!state.picking) {
    const d = document.createElement('button'); d.className = 'dots'; d.textContent = '⋯'; d.setAttribute('aria-label', 'Opciones');
    d.addEventListener('click', () => { state.item = { id: item.id, name: item.name, isFolder }; $('#itemTitle').textContent = item.name; $('#itemDlg').showModal(); });
    w.appendChild(d);
  }
  return w;
}

$('#itemClose').addEventListener('click', () => $('#itemDlg').close());

$('#itRename').addEventListener('click', async () => {
  $('#itemDlg').close();
  const name = prompt('Nuevo nombre:', state.item.name);
  if (!name || !name.trim() || name.trim() === state.item.name) return;
  try { await busy('Cambiando nombre…'); await renameItem(state.item.id, name.trim()); await loadFolder(); }
  catch (e) { toast(e.message, true); } finally { busy(false); }
});

$('#itDelete').addEventListener('click', async () => {
  $('#itemDlg').close();
  if (!confirm(`¿Borrar «${state.item.name}»?${state.item.isFolder ? '\nSe borrará también todo lo que tenga dentro.' : ''}\nIrá a la papelera de Google Drive y podrás recuperarlo desde allí.`)) return;
  try { await busy('Borrando…'); await trashItem(state.item.id); await loadFolder(); }
  catch (e) { toast(e.message, true); } finally { busy(false); }
});

$('#itMove').addEventListener('click', () => {
  $('#itemDlg').close();
  state.moving = state.item; state.moveFrom = state.path.map((x) => ({ ...x })); state.picking = true; showHome();
});

function endMove() { state.path = state.moveFrom; state.moving = null; state.moveFrom = null; state.picking = false; }

$('#btnHome').addEventListener('click', () => { state.picking = false; state.moving = null; state.path = [state.path[0]]; showHome(); });
$('#btnScan').addEventListener('click', () => { state.dest = state.path.map((x) => ({ ...x })); showCaptureChoice(); });
$('#btnPickHere').addEventListener('click', async () => {
  if (state.moving) {
    const target = here().id, id = state.moving.id;
    try { await busy('Moviendo…'); await moveItem(id, target); toast('Movido'); }
    catch (e) { toast(e.message, true); } finally { busy(false); }
    endMove(); showHome(); return;
  }
  state.dest = state.path.map((x) => ({ ...x })); state.picking = false; goStep(3); updateSummary();
});
$('#btnPickCancel').addEventListener('click', () => {
  if (state.moving) { endMove(); showHome(); return; }
  state.picking = false; goStep(3); updateSummary();
});

$('#btnMkdir').addEventListener('click', async () => {
  const name = prompt('Nombre de la nueva carpeta:');
  if (!name || !name.trim()) return;
  try { await busy('Creando carpeta…'); await makeFolder(here().id, name.trim()); await loadFolder(); }
  catch (e) { toast(e.message, true); } finally { busy(false); }
});

// Subir vídeo, foto o PDF ya hecho a la carpeta actual
$('#btnUploadFile').addEventListener('click', () => $('#inAny').click());
$('#inAny').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (file.size > MAX_UPLOAD_MB * 1e6) return toast(`El archivo pesa ${fmtSize(file.size)}. El máximo ahora es ${MAX_UPLOAD_MB} MB.`, true);
  try {
    await busy(`Subiendo «${file.name}»…`);
    await uploadToDrive({ parentId: here().id, name: file.name, mime: file.type, base64: await fileToBase64(file) });
    toast('Archivo subido'); await loadFolder();
  } catch (err) { toast(err.message, true); } finally { busy(false); }
});

/* ================= Ajustes de Drive ================= */
const setDlg = $('#settingsDlg');
$('#btnSettings').addEventListener('click', () => { const s = getSettings(); $('#setUrl').value = s.url; $('#setToken').value = s.token; setDlg.showModal(); });
$('#setClose').addEventListener('click', () => setDlg.close());
$('#setSave').addEventListener('click', () => { saveSettings({ url: $('#setUrl').value, token: $('#setToken').value }); setDlg.close(); toast('Ajustes guardados'); });

/* ================= Instalación como app (PWA) ================= */
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#btnInstall').hidden = false; });
$('#btnInstall').addEventListener('click', async () => {
  if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#btnInstall').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#btnInstall').hidden = true; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

/* ---------- Arranque ---------- */
showHome();

// Para pruebas desde la consola del navegador
window.__escaner = { detectCorners, warp, applyFilter, defaultCorners };

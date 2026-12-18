/**
 * Escáner de documentos · servidor en Google Drive
 * Pega este código en https://script.google.com (proyecto nuevo) y publícalo
 * como "Aplicación web". Pasos en COMO_PONERLO_EN_MARCHA.md
 *
 * Acciones que entiende: list (ver carpeta), mkdir (crear carpeta), upload (subir archivo).
 * Solo trabaja dentro de la carpeta raíz que indiques abajo.
 */

// 1) ID de la carpeta raíz de Drive (lo que va después de /folders/ en su dirección)
const FOLDER_ID = 'PEGA_AQUI_EL_ID_DE_TU_CARPETA';

// 2) Clave inventada por ti. Debe ser la misma que pongas en ⚙️ Ajustes de la app.
const TOKEN = 'CAMBIA_ESTA_CLAVE';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.token !== TOKEN) return out({ ok: false, error: 'Clave incorrecta.' });
    if (d.action === 'list') return out(listFolder_(d.folderId));
    if (d.action === 'mkdir') return out(makeFolder_(d.parentId, d.name));
    if (d.action === 'upload') return out(upload_(d));
    if (d.action === 'rename') return out(rename_(d.id, d.name));
    if (d.action === 'move') return out(move_(d.id, d.targetId));
    if (d.action === 'trash') return out(trash_(d.id));
    return out({ ok: false, error: 'Acción desconocida.' });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

// Sirve para comprobar en el navegador que el script está activo.
function doGet() { return out({ ok: true, msg: 'Escáner activo' }); }

/** Devuelve la carpeta pedida solo si está dentro de la raíz permitida. */
function getFolder_(id) {
  const root = DriveApp.getFolderById(FOLDER_ID);
  if (!id || id === FOLDER_ID) return root;
  const f = DriveApp.getFolderById(id);
  let cur = f;
  for (let i = 0; i < 40; i++) {
    const p = cur.getParents();
    if (!p.hasNext()) break;
    cur = p.next();
    if (cur.getId() === FOLDER_ID) return f;
  }
  throw new Error('Carpeta fuera de la zona permitida.');
}

function listFolder_(folderId) {
  const f = getFolder_(folderId);
  const folders = [], files = [];
  const fi = f.getFolders();
  while (fi.hasNext()) { const x = fi.next(); folders.push({ id: x.getId(), name: x.getName() }); }
  folders.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
  const fl = f.getFiles();
  while (fl.hasNext()) {
    const x = fl.next();
    files.push({ id: x.getId(), name: x.getName(), mime: x.getMimeType(), url: x.getUrl(),
                 date: x.getLastUpdated().getTime(), size: x.getSize() });
  }
  files.sort((a, b) => b.date - a.date);
  return { ok: true, folder: { id: f.getId(), name: f.getName() }, folders: folders, files: files };
}

function makeFolder_(parentId, name) {
  const clean = String(name || '').replace(/[\\/:*?"<>|]/g, '-').trim().slice(0, 120);
  if (!clean) return { ok: false, error: 'Escribe un nombre.' };
  const f = getFolder_(parentId).createFolder(clean);
  return { ok: true, id: f.getId(), name: f.getName() };
}

function upload_(d) {
  if (!d.dataBase64) return { ok: false, error: 'No llegó ningún archivo.' };
  const name = String(d.name || 'Documento').replace(/[\\/:*?"<>|]/g, '-').slice(0, 150);
  const blob = Utilities.newBlob(Utilities.base64Decode(d.dataBase64), d.mime || 'application/octet-stream', name);
  const file = getFolder_(d.parentId).createFile(blob);
  return { ok: true, id: file.getId(), url: file.getUrl() };
}

/** Busca un archivo o carpeta por ID y comprueba que está dentro de la raíz (la raíz misma no se toca). */
function getItem_(id) {
  if (!id || id === FOLDER_ID) throw new Error('No se puede modificar la carpeta raíz.');
  let item, isFolder = true;
  try { item = DriveApp.getFolderById(id); } catch (e) { item = DriveApp.getFileById(id); isFolder = false; }
  let cur = item;
  for (let i = 0; i < 40; i++) {
    const p = cur.getParents();
    if (!p.hasNext()) break;
    cur = p.next();
    if (cur.getId() === FOLDER_ID) return { item: item, isFolder: isFolder };
  }
  throw new Error('Elemento fuera de la zona permitida.');
}

function rename_(id, name) {
  const clean = String(name || '').replace(/[\\/:*?"<>|]/g, '-').trim().slice(0, 150);
  if (!clean) return { ok: false, error: 'Escribe un nombre.' };
  getItem_(id).item.setName(clean);
  return { ok: true };
}

function move_(id, targetId) {
  const it = getItem_(id), target = getFolder_(targetId);
  if (it.isFolder) {
    // No se puede mover una carpeta dentro de sí misma ni de sus subcarpetas
    let cur = target;
    for (let i = 0; i < 40; i++) {
      if (cur.getId() === id) return { ok: false, error: 'No se puede mover una carpeta dentro de sí misma.' };
      const p = cur.getParents();
      if (!p.hasNext()) break;
      cur = p.next();
    }
  }
  it.item.moveTo(target);
  return { ok: true };
}

// Va a la papelera de Drive (se puede recuperar desde allí), no se borra para siempre.
function trash_(id) {
  getItem_(id).item.setTrashed(true);
  return { ok: true };
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

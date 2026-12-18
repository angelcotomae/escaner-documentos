/* =====================================================================
 * drive.js · Comunicación con Google Drive mediante Apps Script (Web App)
 * Acciones: ver carpeta, crear carpeta, subir archivo (PDF, vídeo, foto…).
 * ===================================================================== */

const K_URL = 'escaner.drive.url';
const K_TOKEN = 'escaner.drive.token';

/** Tamaño máximo de un archivo (Google limita cada envío a unos 50 MB con el texto base64). */
export const MAX_UPLOAD_MB = 35;

export const getSettings = () => ({ url: localStorage.getItem(K_URL) || '', token: localStorage.getItem(K_TOKEN) || '' });
export function saveSettings({ url, token }) {
  localStorage.setItem(K_URL, url.trim());
  localStorage.setItem(K_TOKEN, token.trim());
}

async function call(payload) {
  const { url, token } = getSettings();
  if (!url) throw new Error('Falta configurar Google Drive. Pulsa ⚙️ y pega la dirección del script.');
  // "text/plain" evita la comprobación previa de CORS, que Apps Script no admite.
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token, ...payload }),
  });
  let data;
  try { data = await res.json(); } catch { throw new Error('Google no respondió como se esperaba. Revisa la dirección del script y que esté publicado para «Cualquier persona».'); }
  if (!data.ok) throw new Error(data.error || 'Google rechazó la petición.');
  return data;
}

/** Contenido de una carpeta ('' = carpeta raíz). Devuelve { folders:[], files:[] }. */
export const listFolder = (folderId) => call({ action: 'list', folderId });

/** Crea una subcarpeta dentro de parentId. */
export const makeFolder = (parentId, name) => call({ action: 'mkdir', parentId, name });

/** Sube un archivo (base64) a la carpeta parentId. Devuelve { id, url }. */
export const uploadToDrive = ({ parentId, name, mime, base64 }) =>
  call({ action: 'upload', parentId, name, mime, dataBase64: base64 });

export const renameItem = (id, name) => call({ action: 'rename', id, name });
export const moveItem = (id, targetId) => call({ action: 'move', id, targetId });
/** Manda a la papelera de Drive (recuperable). */
export const trashItem = (id) => call({ action: 'trash', id });

/** Lee un archivo del dispositivo y lo devuelve en base64. */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    r.readAsDataURL(file);
  });
}

/* =====================================================================
 * scanner.js · Motor de visión artificial (OpenCV.js)
 *  - loadOpenCV(): descarga el motor una vez (queda guardado para uso sin conexión)
 *  - detectCorners(): encuentra las 4 esquinas del documento (Canny + contornos)
 *  - warp(): corrección de perspectiva (Four-Point Transform)
 *  - applyFilter(): Original / Color mejorado / Documento nítido
 * ===================================================================== */

export const MAX_SIDE = 2200; // lado máximo en píxeles (equilibrio calidad / peso del PDF)
const OPENCV_URL = 'https://docs.opencv.org/4.10.0/opencv.js';

let cvPromise = null;

/** Carga OpenCV.js una sola vez y devuelve una promesa que se cumple cuando está listo. */
export function loadOpenCV() {
  if (cvPromise) return cvPromise;
  cvPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = OPENCV_URL;
    s.async = true;
    s.onerror = () => { cvPromise = null; reject(new Error('No se pudo cargar el motor de imagen. Revisa la conexión.')); };
    s.onload = () => {
      // Según la versión, "cv" puede ser un objeto listo, una promesa o esperar a onRuntimeInitialized.
      const check = () => {
        if (window.cv && window.cv.Mat) return resolve();
        if (window.cv && typeof window.cv.then === 'function') {
          window.cv.then((m) => { window.cv = m; resolve(); });
        } else if (window.cv) {
          window.cv.onRuntimeInitialized = () => resolve();
        } else setTimeout(check, 100);
      };
      check();
    };
    document.head.appendChild(s);
  });
  return cvPromise;
}

/** Lee un archivo de imagen y lo devuelve en un canvas (reducido si es enorme). */
export function loadImageToCanvas(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
    img.src = url;
  });
}

/** Ordena 4 puntos como: arriba-izq, arriba-der, abajo-der, abajo-izq. */
export function orderPoints(pts) {
  const sum = pts.map((p) => p.x + p.y);
  const dif = pts.map((p) => p.y - p.x);
  const tl = pts[sum.indexOf(Math.min(...sum))];
  const br = pts[sum.indexOf(Math.max(...sum))];
  const tr = pts[dif.indexOf(Math.min(...dif))];
  const bl = pts[dif.indexOf(Math.max(...dif))];
  return [tl, tr, br, bl];
}

/** Rectángulo por defecto (con un pequeño margen) si no se detecta el documento. */
export function defaultCorners(canvas) {
  const mx = canvas.width * 0.06, my = canvas.height * 0.06;
  return [
    { x: mx, y: my }, { x: canvas.width - mx, y: my },
    { x: canvas.width - mx, y: canvas.height - my }, { x: mx, y: canvas.height - my },
  ];
}

/** Detecta el documento más grande de 4 lados. Devuelve 4 puntos en coordenadas de la imagen. */
export function detectCorners(canvas) {
  const src = cv.imread(canvas);
  const k = Math.min(1, 800 / Math.max(src.cols, src.rows));
  const small = new cv.Mat(), gray = new cv.Mat(), edges = new cv.Mat();
  const contours = new cv.MatVector(), hier = new cv.Mat();
  let found = null;
  try {
    cv.resize(src, small, new cv.Size(0, 0), k, k, cv.INTER_AREA);
    cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    cv.Canny(gray, edges, 50, 150);
    const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
    cv.dilate(edges, edges, kernel);          // cierra huecos en los bordes
    kernel.delete();
    cv.findContours(edges, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    const minArea = small.cols * small.rows * 0.15; // el documento debe ocupar al menos el 15 %
    let bestArea = 0;
    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i);
      const area = cv.contourArea(cnt);
      if (area > minArea && area > bestArea) {
        const approx = new cv.Mat();
        cv.approxPolyDP(cnt, approx, 0.02 * cv.arcLength(cnt, true), true);
        if (approx.rows === 4 && cv.isContourConvex(approx)) {
          const d = approx.data32S;
          found = [0, 1, 2, 3].map((j) => ({ x: d[j * 2] / k, y: d[j * 2 + 1] / k }));
          bestArea = area;
        }
        approx.delete();
      }
      cnt.delete();
    }
  } finally {
    src.delete(); small.delete(); gray.delete(); edges.delete(); contours.delete(); hier.delete();
  }
  return found ? orderPoints(found) : defaultCorners(canvas);
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Corrección de perspectiva: aplana el documento a partir de sus 4 esquinas. */
export function warp(canvas, corners) {
  const [tl, tr, br, bl] = orderPoints(corners);
  let w = Math.max(dist(br, bl), dist(tr, tl));
  let h = Math.max(dist(tr, br), dist(tl, bl));
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  w = Math.max(10, Math.round(w * k)); h = Math.max(10, Math.round(h * k));

  const src = cv.imread(canvas), dst = new cv.Mat();
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, [tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y]);
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]);
  const M = cv.getPerspectiveTransform(from, to);
  cv.warpPerspective(src, dst, M, new cv.Size(w, h), cv.INTER_CUBIC, cv.BORDER_REPLICATE);
  const out = document.createElement('canvas');
  cv.imshow(out, dst);
  [src, dst, from, to, M].forEach((m) => m.delete());
  return out;
}

/** Estima el "fondo" (papel + sombras) quitando el texto: se usa para igualar la luz. */
function estimateBackground(mat) {
  const small = new cv.Mat(), bg = new cv.Mat();
  const sz = new cv.Size(Math.max(1, Math.round(mat.cols / 8)), Math.max(1, Math.round(mat.rows / 8)));
  cv.resize(mat, small, sz, 0, 0, cv.INTER_AREA);
  const k = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5));
  cv.morphologyEx(small, small, cv.MORPH_CLOSE, k);   // borra las letras (trazos oscuros finos)
  cv.GaussianBlur(small, small, new cv.Size(5, 5), 0);
  cv.resize(small, bg, new cv.Size(mat.cols, mat.rows), 0, 0, cv.INTER_LINEAR);
  small.delete(); k.delete();
  return bg;
}

/** Quita sombras: divide la imagen entre su fondo estimado. Devuelve una matriz RGB. */
export function normalizeLight(canvas) {
  const rgba = cv.imread(canvas), rgb = new cv.Mat(), out = new cv.Mat();
  cv.cvtColor(rgba, rgb, cv.COLOR_RGBA2RGB);
  const bg = estimateBackground(rgb);
  cv.divide(rgb, bg, out, 255, -1);
  rgba.delete(); rgb.delete(); bg.delete();
  return out;
}

/** Aplica un filtro y devuelve un canvas nuevo. mode: 'original' | 'magic' | 'bw' */
export function applyFilter(canvas, mode) {
  if (mode === 'original') return canvas;
  const out = document.createElement('canvas');
  const norm = normalizeLight(canvas);
  if (mode === 'magic') {
    norm.convertTo(norm, -1, 1.15, -18);              // más contraste y color vivo
    cv.imshow(out, norm);
  } else {
    const gray = new cv.Mat();
    cv.cvtColor(norm, gray, cv.COLOR_RGB2GRAY);
    cv.adaptiveThreshold(gray, gray, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 31, 14);
    cv.imshow(out, gray);
    gray.delete();
  }
  norm.delete();
  return out;
}

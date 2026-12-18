/* =====================================================================
 * pdf.js · Une las páginas escaneadas en un único PDF ligero
 * Usa jsPDF (cargada en index.html). Cada página del PDF tiene la
 * proporción exacta de la página escaneada.
 * ===================================================================== */

/**
 * @param {HTMLCanvasElement[]} canvases páginas ya con filtro y firmas
 * @returns {{blob: Blob, base64: string}}
 */
export function buildPdf(canvases) {
  const { jsPDF } = window.jspdf || {};
  if (!jsPDF) throw new Error('El generador de PDF aún no se ha cargado. Revisa la conexión y recarga.');

  let doc = null;
  canvases.forEach((c, i) => {
    // Página de ancho A4 (210 mm) y alto según la proporción real de la imagen
    const wMm = 210, hMm = +(210 * c.height / c.width).toFixed(2);
    const orientation = wMm > hMm ? 'l' : 'p';
    if (!doc) doc = new jsPDF({ unit: 'mm', format: [wMm, hMm], orientation, compress: true });
    else doc.addPage([wMm, hMm], orientation);
    // JPEG al 82 %: texto nítido y archivo pequeño
    doc.addImage(c.toDataURL('image/jpeg', 0.82), 'JPEG', 0, 0, wMm, hMm, undefined, 'FAST');
  });

  const dataUri = doc.output('datauristring');
  return { blob: doc.output('blob'), base64: dataUri.split(',')[1] };
}

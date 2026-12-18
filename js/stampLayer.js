/* =====================================================================
 * stampLayer.js · Página + firmas estampadas
 * Cada firma se puede mover (arrastrar), cambiar de tamaño (esquina),
 * girar (círculo de arriba) y quitar (✕). Posiciones guardadas en fracciones
 * del tamaño de la página, así el resultado es idéntico en cualquier pantalla.
 * ===================================================================== */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class StampLayer {
  constructor(stage) {
    this.stage = stage;
    this.list = [];
    this.canvas = null;
    // Tocar fuera de una firma la deselecciona
    stage.addEventListener('pointerdown', (e) => { if (e.target === stage || e.target.tagName === 'CANVAS') this.select(null); });
  }

  /** Muestra la página (canvas) ajustada al espacio disponible. */
  setBackground(canvas) {
    this.stage.querySelectorAll('canvas').forEach((c) => c.remove());
    const view = document.createElement('canvas');
    view.width = canvas.width; view.height = canvas.height;
    view.getContext('2d').drawImage(canvas, 0, 0);
    this.stage.prepend(view);
    this.canvas = view;
    this.fit();
  }

  fit() {
    if (!this.canvas) return;
    const maxW = this.stage.parentElement.clientWidth || 340;
    const maxH = window.innerHeight * 0.52;
    const k = Math.min(maxW / this.canvas.width, maxH / this.canvas.height);
    this.stage.style.width = Math.round(this.canvas.width * k) + 'px';
  }

  clear() { this.list.forEach((s) => s.el.remove()); this.list = []; }

  /** Carga las firmas de una página. */
  load(stamps) { this.clear(); stamps.forEach((s) => this.make({ ...s })); }
  getStamps() { return this.list.map(({ el, ...s }) => ({ ...s })); }

  /** Añade una firma nueva (dataURL PNG transparente) en el centro-abajo de la página. */
  add(src) {
    const img = new Image();
    img.onload = () => {
      const s = { src, aspect: img.naturalHeight / img.naturalWidth, x: 0.5, y: 0.78, w: 0.32, rot: 0 };
      this.make(s); this.select(s);
    };
    img.src = src;
  }

  make(s) {
    const el = document.createElement('div');
    el.className = 'stamp';
    el.innerHTML = `<img alt="Firma" draggable="false" src="${s.src}"><i class="h h-del">✕</i><i class="h h-rot">⟳</i><i class="h h-size">⤡</i>`;
    s.el = el;
    this.stage.appendChild(el);
    this.list.push(s);
    this.apply(s);
    el.addEventListener('pointerdown', (e) => this.down(e, s));
    return s;
  }

  apply(s) {
    const st = s.el.style;
    st.left = s.x * 100 + '%'; st.top = s.y * 100 + '%'; st.width = s.w * 100 + '%';
    st.transform = `translate(-50%,-50%) rotate(${s.rot}rad)`;
  }

  select(s) { this.list.forEach((t) => t.el.classList.toggle('sel', t === s)); }

  down(e, s) {
    e.stopPropagation(); e.preventDefault();
    const cls = e.target.classList;
    if (cls.contains('h-del')) { s.el.remove(); this.list = this.list.filter((t) => t !== s); return; }
    this.select(s);
    const mode = cls.contains('h-size') ? 'size' : cls.contains('h-rot') ? 'rot' : 'move';
    const r = this.stage.getBoundingClientRect();
    const cx = r.left + s.x * r.width, cy = r.top + s.y * r.height;
    const start = { px: e.clientX, py: e.clientY, x: s.x, y: s.y, w: s.w, d: Math.hypot(e.clientX - cx, e.clientY - cy) || 1 };
    s.el.setPointerCapture(e.pointerId);

    const onMove = (ev) => {
      if (mode === 'move') {
        s.x = clamp(start.x + (ev.clientX - start.px) / r.width, 0, 1);
        s.y = clamp(start.y + (ev.clientY - start.py) / r.height, 0, 1);
      } else if (mode === 'size') {
        s.w = clamp(start.w * Math.hypot(ev.clientX - cx, ev.clientY - cy) / start.d, 0.05, 1.2);
      } else {
        s.rot = Math.atan2(ev.clientY - cy, ev.clientX - cx) + Math.PI / 2;
      }
      this.apply(s);
    };
    const onUp = () => { s.el.removeEventListener('pointermove', onMove); s.el.removeEventListener('pointerup', onUp); s.el.removeEventListener('pointercancel', onUp); };
    s.el.addEventListener('pointermove', onMove);
    s.el.addEventListener('pointerup', onUp);
    s.el.addEventListener('pointercancel', onUp);
  }
}

/** Dibuja las firmas sobre una copia de la página y devuelve el canvas final. */
export async function composePage(baseCanvas, stamps) {
  const c = document.createElement('canvas');
  c.width = baseCanvas.width; c.height = baseCanvas.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(baseCanvas, 0, 0);
  for (const s of stamps) {
    const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = s.src; });
    const w = s.w * c.width, h = w * s.aspect;
    ctx.save();
    ctx.translate(s.x * c.width, s.y * c.height);
    ctx.rotate(s.rot);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  return c;
}

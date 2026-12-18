/* =====================================================================
 * cropEditor.js · Editor táctil de las 4 esquinas con lupa
 * Se dibuja todo en un canvas: foto + zona oscurecida + 4 tiradores redondos.
 * Al arrastrar un tirador aparece una lupa que muestra la zona ampliada.
 * ===================================================================== */
import { orderPoints } from './scanner.js';

const HIT = 40;  // radio de toque cómodo para el dedo (px)
const ZOOM_SRC = 22; // mitad del lado (en px de pantalla) de la zona que se amplía

export class CropEditor {
  constructor(wrap, canvas, magnifier) {
    this.wrap = wrap; this.canvas = canvas; this.mag = magnifier;
    this.ctx = canvas.getContext('2d');
    this.img = null; this.pts = []; this.active = -1; this.scale = 1;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', (e) => this.up(e));
    window.addEventListener('resize', () => this.img && this.layout());
  }

  /** Carga la imagen y las 4 esquinas iniciales (en coordenadas de la imagen). */
  setImage(img, corners) {
    this.img = img;
    this.pts = corners.map((p) => ({ ...p }));
    this.layout();
  }

  getCorners() { return orderPoints(this.pts.map((p) => ({ ...p }))); }
  setCorners(c) { this.pts = c.map((p) => ({ ...p })); this.draw(); }

  /** Ajusta el tamaño del canvas a la pantalla. */
  layout() {
    const availW = this.wrap.parentElement.clientWidth || 340;
    const availH = Math.max(280, window.innerHeight * 0.58);
    this.scale = Math.min(availW / this.img.width, availH / this.img.height);
    this.cssW = Math.round(this.img.width * this.scale);
    this.cssH = Math.round(this.img.height * this.scale);
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = this.cssW * dpr; this.canvas.height = this.cssH * dpr;
    this.canvas.style.width = this.cssW + 'px'; this.canvas.style.height = this.cssH + 'px';
    this.wrap.style.width = this.cssW + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  toScreen(p) { return { x: p.x * this.scale, y: p.y * this.scale }; }

  draw() {
    const { ctx, cssW: W, cssH: H } = this;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.img, 0, 0, W, H);
    const s = this.pts.map((p) => this.toScreen(p));
    // Oscurece lo que queda fuera del documento
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.moveTo(s[0].x, s[0].y); s.slice(1).forEach((p) => ctx.lineTo(p.x, p.y)); ctx.closePath();
    ctx.fillStyle = 'rgba(15,23,42,.6)'; ctx.fill('evenodd');
    ctx.restore();
    // Contorno
    ctx.beginPath(); ctx.moveTo(s[0].x, s[0].y); s.slice(1).forEach((p) => ctx.lineTo(p.x, p.y)); ctx.closePath();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#38bdf8'; ctx.stroke();
    // Tiradores redondos
    s.forEach((p, i) => {
      ctx.beginPath(); ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
      ctx.fillStyle = i === this.active ? 'rgba(56,189,248,.7)' : 'rgba(56,189,248,.3)'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    });
  }

  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  down(e) {
    const m = this.pos(e);
    let best = -1, bd = HIT;
    this.pts.forEach((p, i) => {
      const s = this.toScreen(p), d = Math.hypot(s.x - m.x, s.y - m.y);
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0) return;
    this.active = best;
    this.canvas.setPointerCapture(e.pointerId);
    this.move(e);
  }

  move(e) {
    if (this.active < 0) return;
    const m = this.pos(e);
    const p = this.pts[this.active];
    p.x = Math.min(this.img.width, Math.max(0, m.x / this.scale));
    p.y = Math.min(this.img.height, Math.max(0, m.y / this.scale));
    this.draw();
    this.showMagnifier(p);
  }

  up() { this.active = -1; this.mag.hidden = true; this.draw(); }

  /** Lupa: muestra la zona alrededor del tirador ampliada, colocada fuera del dedo. */
  showMagnifier(p) {
    const s = this.toScreen(p), size = 120;
    const r = ZOOM_SRC / this.scale; // radio en píxeles de la imagen original
    const mc = this.mag.getContext('2d');
    mc.clearRect(0, 0, size, size);
    mc.drawImage(this.img, p.x - r, p.y - r, r * 2, r * 2, 0, 0, size, size);
    mc.strokeStyle = '#38bdf8'; mc.lineWidth = 2;
    mc.beginPath(); mc.moveTo(size / 2, 0); mc.lineTo(size / 2, size); mc.moveTo(0, size / 2); mc.lineTo(size, size / 2); mc.stroke();
    // Se coloca arriba del dedo; si no cabe, debajo.
    let top = s.y - size - 50;
    if (top < 0) top = s.y + 50;
    const left = Math.min(this.cssW - size, Math.max(0, s.x - size / 2));
    this.mag.style.left = left + 'px'; this.mag.style.top = top + 'px';
    this.mag.hidden = false;
  }
}

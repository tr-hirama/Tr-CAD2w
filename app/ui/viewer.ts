/**
 * 描画エリア。canvas への描画と、ホイール・ドラッグの受け付け。
 *
 * 図面を持つのはここだけで、外からは `setDrawing` / `fit` / `setOptions` で触る。
 */

import { boundsOf, fitCamera, panBy, toWorld, zoomAt, type Camera, type ScreenSize } from '../draw/camera.js';
import { DEFAULT_DRAW_OPTIONS, drawTrc, drawingPoints, type DrawOptions } from '../draw/renderer.js';
import { emptyDrawing, type TrcDrawing, type TrcVec } from '../trc/model.js';

/** ホイール 1 ノッチの倍率。 */
const WHEEL_STEP = 1.15;

export class TrcViewer {
  private drawing: TrcDrawing = emptyDrawing();
  private options: DrawOptions = DEFAULT_DRAW_OPTIONS;
  private camera: Camera = { center: { x: 0, y: 0 }, scale: 1 };
  private size: ScreenSize = { width: 0, height: 0 };
  private dirty = true;
  private dragging: { pointerId: number; x: number; y: number } | null = null;
  private readonly ctx: CanvasRenderingContext2D;

  /** カーソル位置（図面座標）が変わったときに呼ばれる。枠の外に出たら `null`。 */
  onCursorMove: (at: TrcVec | null) => void = () => {};

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas の 2D コンテキストが取れませんでした');
    this.ctx = ctx;
    this.bindInput();
    this.observeSize();
    requestAnimationFrame(() => this.frame());
  }

  setDrawing(drawing: TrcDrawing): void {
    this.drawing = drawing;
    this.fit();
  }

  getDrawing(): TrcDrawing {
    return this.drawing;
  }

  setOptions(patch: Partial<DrawOptions>): void {
    this.options = { ...this.options, ...patch };
    this.dirty = true;
  }

  getCamera(): Camera {
    return this.camera;
  }

  /** 図面全体が見えるところまで引く。 */
  fit(): void {
    this.camera = fitCamera(boundsOf(drawingPoints(this.drawing)), this.size);
    this.dirty = true;
  }

  /** 次のフレームで描き直す。 */
  invalidate(): void {
    this.dirty = true;
  }

  /**
   * その場で描き直す。
   *
   * ふだんの描画は `requestAnimationFrame` に任せているが、**タブが裏に回ると
   * `requestAnimationFrame` は止まる**ので、表示を待たずに描かせたいときはこれを使う
   * （実機の自動検証や、将来の印刷・画像書き出し）。
   */
  redraw(): void {
    this.dirty = false;
    drawTrc(this.ctx, this.drawing, this.camera, this.size, this.options);
  }

  private bindInput(): void {
    const c = this.canvas;

    c.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const r = c.getBoundingClientRect();
        const factor = ev.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
        this.camera = zoomAt(this.camera, this.size, ev.clientX - r.left, ev.clientY - r.top, factor);
        this.dirty = true;
      },
      { passive: false },
    );

    c.addEventListener('pointerdown', (ev) => {
      c.setPointerCapture(ev.pointerId);
      this.dragging = { pointerId: ev.pointerId, x: ev.clientX, y: ev.clientY };
    });

    c.addEventListener('pointermove', (ev) => {
      const d = this.dragging;
      if (d && d.pointerId === ev.pointerId) {
        this.camera = panBy(this.camera, ev.clientX - d.x, ev.clientY - d.y);
        d.x = ev.clientX;
        d.y = ev.clientY;
        this.dirty = true;
      }
      const r = c.getBoundingClientRect();
      this.onCursorMove(toWorld(this.camera, this.size, ev.clientX - r.left, ev.clientY - r.top));
    });

    const endDrag = (ev: PointerEvent): void => {
      if (this.dragging?.pointerId === ev.pointerId) this.dragging = null;
    };
    c.addEventListener('pointerup', endDrag);
    c.addEventListener('pointercancel', endDrag);
    c.addEventListener('pointerleave', () => this.onCursorMove(null));
    c.addEventListener('dblclick', () => this.fit());
    // 右ドラッグでパンできるようにメニューは出さない
    c.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }

  private observeSize(): void {
    const apply = (): void => {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.size = { width: w, height: h };
      this.dirty = true;
    };
    apply();
    new ResizeObserver(apply).observe(this.canvas);
  }

  private frame(): void {
    if (this.dirty) this.redraw();
    requestAnimationFrame(() => this.frame());
  }
}

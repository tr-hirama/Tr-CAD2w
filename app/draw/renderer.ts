/**
 * 図面を canvas に描く。
 *
 * 旧 VB 版 `frmTrCAD.Redraw` の描き方に合わせている（`C:\claude\Tr-viewer` の `drawTrc` 経由）。
 * 描く順は **点 → 線 → 円 → 連続線 → 文字 → 図枠 → 生垣**。
 *
 * ## 単位
 *
 * **座標は m、文字の高さは mm** で入っている（実データの座標が 100〜200 前後、
 * 文字高さが 200 や 400）。文字だけ 1/1000 して揃える。
 */

import { toScreen, type Camera, type ScreenSize } from './camera.js';
import { PAPER, TEXT_HEIGHT_DEFAULT, circleColor, insertColor, linePen, textColor, COLORS } from './style.js';
import { LAYER_SKETCH, type TrcDrawing, type TrcVec } from '../trc/model.js';

export interface DrawOptions {
  readonly showLines: boolean;
  readonly showLabels: boolean;
  readonly showTexts: boolean;
  readonly showFrame: boolean;
}

export const DEFAULT_DRAW_OPTIONS: DrawOptions = {
  showLines: true,
  showLabels: true,
  showTexts: true,
  showFrame: true,
};

/** 測点の × 印の腕の長さ（px）。旧 VB 版と同じ ±3px。 */
const POINT_MARK = 3;
/** 点名を出す位置（× の右上）。 */
const LABEL_DX = 2;
const LABEL_DY = -12;

export function drawTrc(
  ctx: CanvasRenderingContext2D,
  drawing: TrcDrawing,
  cam: Camera,
  size: ScreenSize,
  opts: DrawOptions = DEFAULT_DRAW_OPTIONS,
): void {
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, size.width, size.height);

  const sx = (p: TrcVec): number => toScreen(cam, size, p).x;
  const sy = (p: TrcVec): number => toScreen(cam, size, p).y;

  drawPoints(ctx, drawing, cam, size, opts);
  if (opts.showLines) drawLines(ctx, drawing, cam, size);
  drawCircles(ctx, drawing, cam, size);
  drawPolylines(ctx, drawing, cam, size);
  if (opts.showTexts) drawTexts(ctx, drawing, cam, size);
  if (opts.showFrame) drawInserts(ctx, drawing, cam, size);

  // 生垣（赤い植栽記号）
  ctx.strokeStyle = COLORS.red;
  ctx.lineWidth = 1;
  for (const h of drawing.hedges) {
    if (h.deleted) continue;
    drawHedge(ctx, sx(h.from), sy(h.from), sx(h.to), sy(h.to));
  }

  ctx.restore();
}

function drawPoints(
  ctx: CanvasRenderingContext2D,
  drawing: TrcDrawing,
  cam: Camera,
  size: ScreenSize,
  opts: DrawOptions,
): void {
  ctx.font = "12px 'MS UI Gothic','MS Gothic',monospace";
  ctx.strokeStyle = COLORS.black;
  ctx.lineWidth = 1;
  const labels: { text: string; x: number; y: number }[] = [];

  // × 印はすべて同じ見た目なので 1 本のパスにまとめて 1 回で描く
  ctx.beginPath();
  for (const p of drawing.points) {
    if (p.deleted || p.notDisplayed) continue;
    // スケッチ記号の点（点名が S で始まる）は出さない
    if (p.name.charAt(0) === LAYER_SKETCH) continue;
    const s = toScreen(cam, size, p.at);
    ctx.moveTo(s.x - POINT_MARK, s.y - POINT_MARK);
    ctx.lineTo(s.x + POINT_MARK, s.y + POINT_MARK);
    ctx.moveTo(s.x - POINT_MARK, s.y + POINT_MARK);
    ctx.lineTo(s.x + POINT_MARK, s.y - POINT_MARK);
    if (opts.showLabels && p.name !== '') {
      labels.push({ text: p.name, x: s.x + LABEL_DX, y: s.y + LABEL_DY });
    }
  }
  ctx.stroke();

  if (labels.length > 0) {
    ctx.fillStyle = COLORS.black;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const l of labels) ctx.fillText(l.text, l.x, l.y);
  }
}

function drawLines(ctx: CanvasRenderingContext2D, drawing: TrcDrawing, cam: Camera, size: ScreenSize): void {
  // 同じペンの線をまとめて 1 回で描く（破線はサブパスごとに先頭から当たるので見た目は変わらない）
  const groups = new Map<string, { color: string; width: number; dash: number[]; segs: number[] }>();
  for (const ln of drawing.lines) {
    if (ln.deleted) continue;
    const a = drawing.pointsByName.get(ln.fromPoint);
    const b = drawing.pointsByName.get(ln.toPoint);
    if (!a || !b) continue;
    const pen = linePen(ln.layer, ln.style, ln.sketch);
    const key = `${pen.color}/${pen.width}/${pen.dash.join(',')}`;
    let g = groups.get(key);
    if (!g) {
      g = { color: pen.color, width: pen.width, dash: [...pen.dash], segs: [] };
      groups.set(key, g);
    }
    const pa = toScreen(cam, size, a.at);
    const pb = toScreen(cam, size, b.at);
    g.segs.push(pa.x, pa.y, pb.x, pb.y);
  }

  for (const g of groups.values()) {
    ctx.strokeStyle = g.color;
    ctx.lineWidth = g.width;
    ctx.setLineDash(g.dash);
    ctx.beginPath();
    for (let i = 0; i < g.segs.length; i += 4) {
      ctx.moveTo(g.segs[i]!, g.segs[i + 1]!);
      ctx.lineTo(g.segs[i + 2]!, g.segs[i + 3]!);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
}

function drawCircles(ctx: CanvasRenderingContext2D, drawing: TrcDrawing, cam: Camera, size: ScreenSize): void {
  for (const c of drawing.circles) {
    if (c.deleted) continue;
    const s = toScreen(cam, size, c.center);
    const r = Math.max(1, c.radius * cam.scale);
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    if (c.sketch) {
      ctx.strokeStyle = COLORS.lightPink;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (c.filled) {
      ctx.fillStyle = circleColor(c.layer);
      ctx.fill();
    } else if (c.hasPhoto) {
      // 写真つきの円は太い橙。中身の表示は #62
      ctx.strokeStyle = COLORS.orange;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
    } else {
      ctx.strokeStyle = circleColor(c.layer);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

function drawPolylines(ctx: CanvasRenderingContext2D, drawing: TrcDrawing, cam: Camera, size: ScreenSize): void {
  ctx.lineWidth = 1;
  for (const pl of drawing.polylines) {
    if (pl.deleted || pl.points.length < 2) continue;
    ctx.strokeStyle = pl.sketch ? COLORS.lightPink : COLORS.black;
    ctx.beginPath();
    const first = toScreen(cam, size, pl.points[0]!);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < pl.points.length; i++) {
      const s = toScreen(cam, size, pl.points[i]!);
      ctx.lineTo(s.x, s.y);
    }
    ctx.stroke();
  }
}

function drawTexts(ctx: CanvasRenderingContext2D, drawing: TrcDrawing, cam: Camera, size: ScreenSize): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of drawing.texts) {
    if (t.deleted || t.text === '') continue;
    const heightMm = t.height > 0 ? t.height : TEXT_HEIGHT_DEFAULT;
    // mm → 座標の単位（m）→ 画面 px
    const px = Math.max(1, (heightMm / 1000) * cam.scale);
    ctx.fillStyle = textColor(t.layer);
    ctx.font = `${px}px 'MS UI Gothic','MS Gothic',sans-serif`;
    const s = toScreen(cam, size, t.at);
    if (t.angle !== 0) {
      ctx.save();
      ctx.translate(s.x, s.y);
      // 画面は Y が下向きなので、角度はそのまま（時計回り）で旧版と一致する
      ctx.rotate((t.angle * Math.PI) / 180);
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    } else {
      ctx.fillText(t.text, s.x, s.y);
    }
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawInserts(ctx: CanvasRenderingContext2D, drawing: TrcDrawing, cam: Camera, size: ScreenSize): void {
  for (const ins of drawing.inserts) {
    if (ins.deleted) continue;
    const block = drawing.blocks.get(ins.blockName);
    if (!block || block.points.length < 2) continue;
    ctx.strokeStyle = insertColor(ins.layer);
    ctx.lineWidth = 1;
    const rad = (ins.angle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    ctx.beginPath();
    for (let i = 0; i < block.points.length; i++) {
      const b = block.points[i]!;
      // ブロックの点は原点まわりに回してから挿入位置へ寄せる
      const p = { x: ins.at.x + (b.x * cos - b.y * sin), y: ins.at.y + (b.x * sin + b.y * cos) };
      const s = toScreen(cam, size, p);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    }
    ctx.stroke();
  }
}

/**
 * 生垣の植栽記号。旧 VB 版と同じく、**半円弧を交互に並べて**両端に点を打つ。
 *
 * 画面座標で組み立てる（記号の大きさはズームに追従せず見た目一定）。
 */
function drawHedge(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1) return;
  const count = Math.floor(len / 38) + 1;
  const unit = len / count / 3.8;
  const rad = Math.atan2(y2 - y1, x2 - x1);

  const move = (v: { x: number; y: number }, r: number, d: number) => ({
    x: v.x + Math.cos(r) * d,
    y: v.y + Math.sin(r) * d,
  });
  const dot = (v: { x: number; y: number }) => {
    ctx.beginPath();
    ctx.arc(v.x, v.y, 1, 0, Math.PI * 2);
    ctx.stroke();
  };
  const arc = (cx: number, cy: number, startDeg: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rad + Math.PI / 4);
    ctx.beginPath();
    ctx.arc(0, 0, unit, (startDeg * Math.PI) / 180, ((startDeg + 90) * Math.PI) / 180, false);
    ctx.stroke();
    ctx.restore();
  };

  let start = { x: x1, y: y1 };
  for (let i = 0; i < count; i++) {
    const a = move(start, rad, unit / 2);
    const b = move(a, rad - Math.PI / 4, unit);
    const c = move(b, rad + Math.PI / 4, unit * 2);
    const d = move(c, rad - Math.PI / 4, unit);
    const e = move(d, rad, unit / 2);
    dot(start);
    dot(e);
    arc(b.x, b.y, 0);
    arc(c.x, c.y, 180);
    start = e;
  }
}

/** 図面に含まれる座標をすべて返す（全体表示の範囲を決めるのに使う）。 */
export function* drawingPoints(drawing: TrcDrawing): Generator<TrcVec> {
  for (const p of drawing.points) {
    if (!p.deleted && !p.notDisplayed) yield p.at;
  }
  for (const c of drawing.circles) {
    if (c.deleted) continue;
    yield { x: c.center.x - c.radius, y: c.center.y - c.radius };
    yield { x: c.center.x + c.radius, y: c.center.y + c.radius };
  }
  for (const t of drawing.texts) if (!t.deleted) yield t.at;
  for (const h of drawing.hedges) {
    if (h.deleted) continue;
    yield h.from;
    yield h.to;
  }
  for (const pl of drawing.polylines) {
    if (pl.deleted) continue;
    yield* pl.points;
  }
  for (const ins of drawing.inserts) {
    if (ins.deleted) continue;
    const block = drawing.blocks.get(ins.blockName);
    if (!block) {
      yield ins.at;
      continue;
    }
    const rad = (ins.angle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    for (const b of block.points) {
      yield { x: ins.at.x + (b.x * cos - b.y * sin), y: ins.at.y + (b.x * sin + b.y * cos) };
    }
  }
}

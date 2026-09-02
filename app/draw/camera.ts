/**
 * ワールド（図面）と画面のあいだの変換。
 *
 * **ワールドは X が右・Y が上**（TRC の座標系）、画面は Y が下向き。
 * **Y をひっくり返すのはここだけ**の仕事で、描画側や入力側で `height - y` を書かない。
 */

import type { TrcVec } from '../trc/model.js';

export interface Camera {
  /** 画面の中央が指すワールド座標。 */
  readonly center: TrcVec;
  /** ワールド 1 単位が何 px か。 */
  readonly scale: number;
}

export interface ScreenSize {
  readonly width: number;
  readonly height: number;
}

/** 図面の範囲。空のときは `null`。 */
export interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export function toScreen(cam: Camera, size: ScreenSize, p: TrcVec): { x: number; y: number } {
  return {
    x: (p.x - cam.center.x) * cam.scale + size.width / 2,
    y: size.height / 2 - (p.y - cam.center.y) * cam.scale,
  };
}

export function toWorld(cam: Camera, size: ScreenSize, sx: number, sy: number): TrcVec {
  return {
    x: (sx - size.width / 2) / cam.scale + cam.center.x,
    y: (size.height / 2 - sy) / cam.scale + cam.center.y,
  };
}

/** 点をすべて含む範囲。1 点も無ければ `null`。 */
export function boundsOf(points: Iterable<TrcVec>): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let any = false;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    any = true;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return any ? { minX, minY, maxX, maxY } : null;
}

/**
 * 範囲が画面に収まるカメラを作る。
 *
 * 余白は `margin`（0〜1 の割合）。**点が 1 つしか無い**ときや範囲が潰れているときは
 * 倍率を決められないので、`fallbackScale` を使う。
 */
export function fitCamera(
  bounds: Bounds | null,
  size: ScreenSize,
  margin = 0.06,
  fallbackScale = 1,
): Camera {
  if (!bounds || size.width <= 0 || size.height <= 0) {
    return { center: { x: 0, y: 0 }, scale: fallbackScale };
  }
  const center = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const usableW = size.width * (1 - margin * 2);
  const usableH = size.height * (1 - margin * 2);
  const sx = w > 0 ? usableW / w : Infinity;
  const sy = h > 0 ? usableH / h : Infinity;
  const scale = Math.min(sx, sy);
  return { center, scale: Number.isFinite(scale) && scale > 0 ? scale : fallbackScale };
}

/** 倍率の下限・上限（行き過ぎて図面を見失わないように）。 */
export const MIN_SCALE = 1e-6;
export const MAX_SCALE = 1e7;

/**
 * カーソルの下のワールド座標を動かさずに拡大縮小する。
 *
 * ホイールズームで「指した場所が逃げない」ようにするための計算。
 */
export function zoomAt(cam: Camera, size: ScreenSize, sx: number, sy: number, factor: number): Camera {
  const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, cam.scale * factor));
  if (next === cam.scale) return cam;
  const anchor = toWorld(cam, size, sx, sy);
  // ズーム後も anchor が同じ画面位置に来るよう中心をずらす
  return {
    scale: next,
    center: {
      x: anchor.x - (sx - size.width / 2) / next,
      y: anchor.y + (sy - size.height / 2) / next,
    },
  };
}

/** 画面上の移動量ぶん、図面をずらす。 */
export function panBy(cam: Camera, dxPx: number, dyPx: number): Camera {
  return {
    scale: cam.scale,
    center: { x: cam.center.x - dxPx / cam.scale, y: cam.center.y + dyPx / cam.scale },
  };
}

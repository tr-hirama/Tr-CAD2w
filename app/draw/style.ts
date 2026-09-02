/**
 * 図面の見た目（色・線の太さ・破線）の**唯一の置き場**。
 *
 * 出どころは旧 VB 版 `frmTrCAD.Redraw` の画層・線種の分岐で、
 * `C:\claude\Tr-viewer\index.html`（`trcLinePen` / `trcCircleColor` / `trcMojiColor`）が
 * .NET の名前付き色を RGB に直したものをそのまま引き継いでいる。
 *
 * **描画側で色を直に書かない。必ずここを通す。**
 */

import {
  LAYER_DENCHU,
  LAYER_GAIKO,
  LAYER_HOUSE,
  LAYER_KYO,
  LAYER_KYOKAI,
  LAYER_LEVEL,
  LAYER_RINSETSU,
  LAYER_ROAD,
  LAYER_SKETCH,
  LAYER_YOBI,
  type TrcLineStyle,
} from '../trc/model.js';

/** 旧 VB 版が使っている .NET 名前付き色の RGB。 */
export const COLORS = {
  black: '#000000',
  blue: '#0000ff',
  green: '#008000',
  darkGreen: '#006400',
  lightPink: '#ffb6c1',
  brown: '#a52a2a',
  darkOliveGreen: '#556b2f',
  orange: '#ffa500',
  red: '#ff0000',
  /** 電柱。`Color.FromArgb(102,153,204)`。 */
  steelBlue: '#6699cc',
} as const;

/** 図面の紙の色。Tr-viewer と同じく**白固定**（画面の枠はダークでも図面は白）。 */
export const PAPER = '#ffffff';

/**
 * 文字高さの既定（mm）。**実データの 98.5% が高さ `0`** なので、
 * ここが実質すべての文字の大きさを決める。Tr-viewer・デスクトップ版と同じ 200。
 */
export const TEXT_HEIGHT_DEFAULT = 200;

/** 線の見た目。破線の刻みは**画面 px 固定**（ズームしても本数が変わらない）。 */
export interface Pen {
  readonly color: string;
  readonly width: number;
  readonly dash: readonly number[];
}

/** スケッチ（下書き）の線。線種だけ活かして色は薄桃に倒す。 */
function sketchPen(style: TrcLineStyle): Pen {
  switch (style) {
    case 1:
      return { color: COLORS.lightPink, width: 1, dash: [5, 5] };
    case 2:
      return { color: COLORS.lightPink, width: 1, dash: [40, 5] };
    case 3:
      return { color: COLORS.lightPink, width: 1, dash: [20, 5, 5, 5, 5, 5] };
    default:
      return { color: COLORS.lightPink, width: 1, dash: [] };
  }
}

/**
 * 線のペンを画層と線種から決める。
 *
 * **線種 `0` は実線。** ここを `|| 1` のように書くと実データの 94% が点線になる
 * （`C:\claude\Tr-viewer\index.html:559` がその誤り）。
 */
export function linePen(layer: string, style: TrcLineStyle, sketch: boolean): Pen {
  // レベルは下書きでも濃緑（旧 VB 版が最優先で分岐している）
  if (layer === LAYER_LEVEL) return { color: COLORS.darkGreen, width: 1, dash: [] };
  if (sketch) return sketchPen(style);

  switch (layer) {
    case LAYER_DENCHU:
      return { color: COLORS.steelBlue, width: 2, dash: [120, 10] };
    case LAYER_YOBI:
      return { color: COLORS.brown, width: 1, dash: [] };
    case LAYER_KYOKAI:
      return { color: COLORS.blue, width: 1, dash: [40, 5, 5, 5] };
    case LAYER_ROAD:
    case LAYER_GAIKO:
      return { color: COLORS.black, width: 1, dash: [] };
    case LAYER_HOUSE:
    case LAYER_RINSETSU:
      return style === 3
        ? { color: COLORS.green, width: 1, dash: [20, 5, 5, 5, 5, 5] }
        : { color: COLORS.green, width: 1, dash: [10, 2] };
    case LAYER_SKETCH:
      return sketchPen(style);
    default:
      if (style === 1) return { color: COLORS.black, width: 1, dash: [5, 5] };
      if (style === 2) return { color: COLORS.black, width: 1, dash: [40, 5] };
      return { color: COLORS.black, width: 1, dash: [] };
  }
}

export function circleColor(layer: string): string {
  switch (layer) {
    case LAYER_KYOKAI:
    case LAYER_KYO:
      return COLORS.blue;
    case LAYER_HOUSE:
      return COLORS.green;
    case LAYER_SKETCH:
      return COLORS.lightPink;
    default:
      return COLORS.black;
  }
}

export function textColor(layer: string): string {
  switch (layer) {
    case LAYER_KYOKAI:
      return COLORS.blue;
    case LAYER_HOUSE:
      return COLORS.green;
    case LAYER_LEVEL:
      return COLORS.darkGreen;
    case LAYER_SKETCH:
      return COLORS.lightPink;
    default:
      return COLORS.black;
  }
}

/** ブロックの配置（図枠など）の色。 */
export function insertColor(layer: string): string {
  if (layer === 'F') return COLORS.black;
  if (layer === LAYER_SKETCH) return COLORS.lightPink;
  return COLORS.darkOliveGreen;
}

import { describe, expect, it } from 'vitest';
import { boundsOf, fitCamera, panBy, toScreen, toWorld, zoomAt, MIN_SCALE, MAX_SCALE } from './camera.js';
import { circleColor, insertColor, linePen, textColor, COLORS, TEXT_HEIGHT_DEFAULT } from './style.js';
import { drawingPoints } from './renderer.js';
import { parseTrc } from '../trc/parse.js';

const SIZE = { width: 800, height: 600 };

describe('ワールドと画面の行き来', () => {
  const cam = { center: { x: 0, y: 0 }, scale: 2 };

  it('中心は画面の真ん中に来る', () => {
    expect(toScreen(cam, SIZE, { x: 0, y: 0 })).toEqual({ x: 400, y: 300 });
  });

  it('X は右、Y は上（画面では下向きに反転する）', () => {
    expect(toScreen(cam, SIZE, { x: 10, y: 0 })).toEqual({ x: 420, y: 300 });
    expect(toScreen(cam, SIZE, { x: 0, y: 10 })).toEqual({ x: 400, y: 280 });
  });

  it('戻すと元の座標になる', () => {
    const p = { x: 12.5, y: -6.25 };
    const s = toScreen(cam, SIZE, p);
    expect(toWorld(cam, SIZE, s.x, s.y)).toEqual(p);
  });

  it('画面をドラッグした分だけ図面がついてくる', () => {
    const moved = panBy(cam, 40, 20);
    // 右に 40px 動かしたら、画面の中心が指すワールドは左へ 20 単位ずれる
    expect(moved.center).toEqual({ x: -20, y: 10 });
    expect(moved.scale).toBe(2);
  });
});

describe('全体表示', () => {
  it('範囲がちょうど収まる倍率になる（余白ぶんだけ引く）', () => {
    const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    const cam = fitCamera(bounds, { width: 400, height: 400 }, 0);
    expect(cam.center).toEqual({ x: 50, y: 50 });
    expect(cam.scale).toBe(4);
  });

  it('横長の範囲は幅で決まる', () => {
    const cam = fitCamera({ minX: 0, minY: 0, maxX: 200, maxY: 50 }, { width: 400, height: 400 }, 0);
    expect(cam.scale).toBe(2);
  });

  it('点が 1 つだけなら倍率を決められないので既定に落ちる', () => {
    const cam = fitCamera({ minX: 5, minY: 5, maxX: 5, maxY: 5 }, SIZE, 0, 3);
    expect(cam.center).toEqual({ x: 5, y: 5 });
    expect(cam.scale).toBe(3);
  });

  it('図面が空なら原点・既定倍率', () => {
    expect(fitCamera(null, SIZE, 0, 1)).toEqual({ center: { x: 0, y: 0 }, scale: 1 });
  });

  it('範囲は有限な座標だけで決める', () => {
    expect(boundsOf([{ x: 1, y: 2 }, { x: NaN, y: 0 }, { x: 5, y: -1 }])).toEqual({
      minX: 1,
      minY: -1,
      maxX: 5,
      maxY: 2,
    });
    expect(boundsOf([])).toBeNull();
  });
});

describe('カーソル固定ズーム', () => {
  it('指した場所のワールド座標がずれない', () => {
    const cam = { center: { x: 0, y: 0 }, scale: 2 };
    const before = toWorld(cam, SIZE, 600, 200);
    const zoomed = zoomAt(cam, SIZE, 600, 200, 2);
    expect(zoomed.scale).toBe(4);
    const after = toWorld(zoomed, SIZE, 600, 200);
    expect(after.x).toBeCloseTo(before.x, 10);
    expect(after.y).toBeCloseTo(before.y, 10);
  });

  it('引きすぎ・寄りすぎで止まる', () => {
    const tiny = zoomAt({ center: { x: 0, y: 0 }, scale: MIN_SCALE }, SIZE, 0, 0, 0.5);
    expect(tiny.scale).toBe(MIN_SCALE);
    const huge = zoomAt({ center: { x: 0, y: 0 }, scale: MAX_SCALE }, SIZE, 0, 0, 2);
    expect(huge.scale).toBe(MAX_SCALE);
  });
});

/**
 * **線種 0 は実線。** Tr-viewer の `parseInt(...) || 1` を移植すると
 * 実データの 94% が点線になるので、ここで固めておく。
 */
describe('線の見た目', () => {
  it('既定の画層は線種のとおり（0 は破線パターンなし）', () => {
    expect(linePen('', 0, false)).toEqual({ color: COLORS.black, width: 1, dash: [] });
    expect(linePen('', 1, false).dash).toEqual([5, 5]);
    expect(linePen('', 2, false).dash).toEqual([40, 5]);
  });

  it('境界は青の一点鎖線', () => {
    expect(linePen('K', 0, false)).toEqual({ color: COLORS.blue, width: 1, dash: [40, 5, 5, 5] });
  });

  it('道路と外構は黒の実線', () => {
    expect(linePen('R', 0, false).dash).toEqual([]);
    expect(linePen('G', 0, false).color).toBe(COLORS.black);
  });

  it('家屋・隣接は緑（線種 3 だけ刻みが変わる）', () => {
    expect(linePen('H', 0, false)).toEqual({ color: COLORS.green, width: 1, dash: [10, 2] });
    expect(linePen('I', 3, false).dash).toEqual([20, 5, 5, 5, 5, 5]);
  });

  it('電柱は太い青灰', () => {
    expect(linePen('D', 0, false)).toEqual({ color: COLORS.steelBlue, width: 2, dash: [120, 10] });
  });

  it('レベルは下書きでも濃緑（ほかの分岐より優先）', () => {
    expect(linePen('L', 1, true)).toEqual({ color: COLORS.darkGreen, width: 1, dash: [] });
  });

  it('下書きは薄桃。線種の刻みは残る', () => {
    expect(linePen('K', 0, true).color).toBe(COLORS.lightPink);
    expect(linePen('K', 2, true).dash).toEqual([40, 5]);
  });
});

describe('色', () => {
  it('円は画層で決まる', () => {
    expect(circleColor('K')).toBe(COLORS.blue);
    expect(circleColor('Y')).toBe(COLORS.blue);
    expect(circleColor('H')).toBe(COLORS.green);
    expect(circleColor('S')).toBe(COLORS.lightPink);
    expect(circleColor('')).toBe(COLORS.black);
  });

  it('文字も画層で決まる', () => {
    expect(textColor('K')).toBe(COLORS.blue);
    expect(textColor('L')).toBe(COLORS.darkGreen);
    expect(textColor('X')).toBe(COLORS.black);
  });

  it('図枠は F が黒、下書きが薄桃、それ以外は暗いオリーブ', () => {
    expect(insertColor('F')).toBe(COLORS.black);
    expect(insertColor('S')).toBe(COLORS.lightPink);
    expect(insertColor('K')).toBe(COLORS.darkOliveGreen);
  });

  it('文字高さの既定は 200（実データの 98.5% が 0）', () => {
    expect(TEXT_HEIGHT_DEFAULT).toBe(200);
  });
});

describe('全体表示に使う座標', () => {
  it('円は半径のぶんまで含める', () => {
    const d = parseTrc('*Circle-Section*\n C1 , F , 100 , 100 , 8 , 0 , 0 , 0 , , 0\n*Section-End*');
    expect(boundsOf(drawingPoints(d))).toEqual({ minX: 92, minY: 92, maxX: 108, maxY: 108 });
  });

  it('消された図形と非表示の点は含めない', () => {
    const d = parseTrc(
      '*Point-Section*\n A , 0 , 0 , 0 , 0 , 0 , 0\n B , 1000 , 1000 , 1 , 0 , 0 , 0\n C , -500 , 0 , 0 , 0 , 1 , 0\n*Section-End*',
    );
    expect(boundsOf(drawingPoints(d))).toEqual({ minX: 0, minY: 0, maxX: 0, maxY: 0 });
  });

  it('配置したブロックは回転を効かせた位置で含める', () => {
    const d = parseTrc(
      [
        '*Block-Section*',
        ' B1',
        '  *BlockPoint-Section*',
        '   0 , 0',
        '   10 , 0',
        '  *BlockPoint-End*',
        '*Section-End*',
        '*Insert-Section*',
        ' I1 , F , B1 , 100 , 100 , 90 , 0',
        '*Section-End*',
      ].join('\n'),
    );
    const b = boundsOf(drawingPoints(d));
    // 90 度回すと (10,0) は (0,10) になり、挿入点 (100,100) を足して (100,110)
    expect(b?.maxY).toBeCloseTo(110, 10);
    expect(b?.maxX).toBeCloseTo(100, 10);
  });

  it('定義の無いブロックを指す配置は挿入点だけ含める', () => {
    const d = parseTrc('*Insert-Section*\n I1 , F , NOPE , 7 , 8 , 0 , 0\n*Section-End*');
    expect(boundsOf(drawingPoints(d))).toEqual({ minX: 7, minY: 8, maxX: 7, maxY: 8 });
  });
});

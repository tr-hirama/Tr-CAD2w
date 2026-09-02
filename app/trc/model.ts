/**
 * `.trc`（Tr-CAD の図面ファイル）を読んだ結果のモデル。
 *
 * **読み取り専用**（issue #26 Q4「書き出しは要らない・将来は必要」）。
 * ただし将来の書き出しに備え、各レコードは**読んだ生フィールドを `raw` に残す**。
 * この段階で解釈しない列（線の親線名・円の BaseVector など）も、そこから取り出せる。
 *
 * 仕様の正は**旧 VB 版**（`C:\claude\cad-trcad`）。
 * `C:\claude\Tr-viewer\index.html` の実装も参考にしたが、
 * **線種の既定値だけは Tr-viewer が誤っている**ので写していない（`TrcLineStyle` を参照）。
 */

/**
 * 図面座標。TRC は **X が画面の右・Y が画面の上**。
 *
 * 測量の慣習（X＝北 / Y＝東）とは軸が入れ替わっている点に注意。
 * （`C:\claude\Tr-viewer\README.md` はここを「X=東, Y=北」と書いているが誤り。
 * デスクトップ版 `C:\claude\TrCad2D\Trc.cs` の冒頭コメントが正しい。）
 */
export interface TrcVec {
  readonly x: number;
  readonly y: number;
}

/**
 * 線種。旧 VB 版 `TrCADclass` の定義。
 *
 * | 値 | 意味 |
 * |---|---|
 * | `0` | 実線 |
 * | `1` | 点線 |
 * | `2` | 破線 |
 * | `3` | 2F 線 |
 *
 * **実データは 94% が `0`（実線）**（実測 82 件で `0`=19,509 / `1`=584 / `2`=509 / `3`=204）。
 * Tr-viewer は `parseInt(f[6], 10) || 1` と書いていて **`0` を `1` に化かす**ため、
 * そのまま移植すると図面のほとんどが点線になる。**既定は `0`**。
 */
export type TrcLineStyle = 0 | 1 | 2 | 3;

/**
 * 画層記号（旧 VB 版 `TrCADclass.Layer`）。1 文字で持つ。
 * 色と線の見た目は `app/draw/style.ts` が唯一の置き場。
 */
export const LAYER_KYOKAI = 'K';
export const LAYER_SKETCH = 'S';
export const LAYER_ROAD = 'R';
export const LAYER_HOUSE = 'H';
export const LAYER_GAIKO = 'G';
export const LAYER_RINSETSU = 'I';
export const LAYER_YOBI = 'Q';
export const LAYER_LEVEL = 'L';
export const LAYER_DENCHU = 'D';
export const LAYER_KYO = 'Y';

/** 読んだ行の生フィールド（trim 済み）を残す土台。 */
export interface TrcRecord {
  /**
   * 元の行を区切った結果。**解釈しなかった列もそのまま入っている。**
   * 将来 TRC を書き出すときは、ここから元の行を組み直せる。
   */
  readonly raw: readonly string[];
}

/** 測点。`*Point-Section*`（実データは全 35,839 行が 7 列）。 */
export interface TrcPoint extends TrcRecord {
  readonly name: string;
  readonly at: TrcVec;
  /** 非表示（`NotDispFLG`）。 */
  readonly notDisplayed: boolean;
  readonly sketch: boolean;
  readonly deleted: boolean;
  /** 要点（`YotenFLG`）。 */
  readonly keyPoint: boolean;
}

/**
 * 線。`*Line-Section*`。
 *
 * **座標を持たず点名で両端を指す。** 描くときは `TrcDrawing.pointsByName` で引く。
 */
export interface TrcLine extends TrcRecord {
  readonly name: string;
  readonly layer: string;
  /** 始点の点名。 */
  readonly fromPoint: string;
  /** 終点の点名。 */
  readonly toPoint: string;
  readonly deleted: boolean;
  readonly sketch: boolean;
  readonly style: TrcLineStyle;
  /**
   * 親線名（8 列目）。オフセット（平行複写）の元になった線。
   * **実データの 22%（20,806 行中 4,605 行・82 ファイル中 81 件）で使われている**ので捨てない。
   */
  readonly parentLine: string;
  /** オフセット量（9 列目）。 */
  readonly offset: string;
}

/** 円。`*Circle-Section*`。 */
export interface TrcCircle extends TrcRecord {
  readonly name: string;
  readonly layer: string;
  readonly center: TrcVec;
  readonly radius: number;
  /** 塗りつぶし（`FillFLG`）。 */
  readonly filled: boolean;
  readonly deleted: boolean;
  readonly sketch: boolean;
  /** 対応する測点の名前（8 列目）。 */
  readonly pointName: string;
  /** 写真つき（`PhotoFLG`）。`*Photo-Section*` の割り当てと対応する。 */
  readonly hasPhoto: boolean;
  /**
   * 11・12 列目の点。中心と同じか、中心から半径ぶん X 方向にずれた点が入っている
   * （半径ハンドル相当と読めるが断定できないため、解釈せず座標のまま持つ）。
   */
  readonly baseVector: TrcVec | null;
}

/** 文字。`*Moji-Section*`。 */
export interface TrcText extends TrcRecord {
  readonly name: string;
  readonly layer: string;
  readonly text: string;
  readonly at: TrcVec;
  /**
   * 文字高さ（mm）。**実データの 98.5% が `0`**（10,507 / 10,665 行）。
   * `0` のときの既定は描画側（`app/draw/style.ts` の `TEXT_HEIGHT_DEFAULT`）が決める。
   */
  readonly height: number;
  readonly deleted: boolean;
  readonly sketch: boolean;
  /** 回転角（度）。 */
  readonly angle: number;
}

/** 生垣。`*Hedge-Section*`。2 点を結ぶ植栽記号として描く。 */
export interface TrcHedge extends TrcRecord {
  readonly name: string;
  readonly from: TrcVec;
  readonly to: TrcVec;
  readonly deleted: boolean;
}

/** 連続線。`*Pline-Section*` のヘッダ行＋入れ子の `*PlinePoint-Section*`。 */
export interface TrcPolyline extends TrcRecord {
  readonly name: string;
  readonly deleted: boolean;
  readonly sketch: boolean;
  readonly points: readonly TrcVec[];
}

/** ブロック定義。`*Block-Section*` のヘッダ行＋入れ子の `*BlockPoint-Section*`。 */
export interface TrcBlock extends TrcRecord {
  readonly name: string;
  readonly points: readonly TrcVec[];
}

/** ブロックの配置。`*Insert-Section*`。図枠がこれで入っている。 */
export interface TrcInsert extends TrcRecord {
  readonly name: string;
  readonly layer: string;
  /** 参照するブロック定義の名前。 */
  readonly blockName: string;
  readonly at: TrcVec;
  /** 回転角（度）。 */
  readonly angle: number;
  readonly deleted: boolean;
}

/**
 * 読み込んだ図面。
 *
 * この段階（issue #60）で解釈するのは**図形 8 種**だけ。
 * 表データ・写真・手書きは #61〜#63 で足す。
 */
export interface TrcDrawing {
  readonly points: readonly TrcPoint[];
  /** 点名 → 測点。線が両端を名前で指すので引きやすくしておく。 */
  readonly pointsByName: ReadonlyMap<string, TrcPoint>;
  readonly lines: readonly TrcLine[];
  readonly circles: readonly TrcCircle[];
  readonly texts: readonly TrcText[];
  readonly hedges: readonly TrcHedge[];
  readonly polylines: readonly TrcPolyline[];
  readonly blocks: ReadonlyMap<string, TrcBlock>;
  readonly inserts: readonly TrcInsert[];
  /**
   * **まだ解釈していないセクションを生行のまま抱えたもの**（セクション名 → 行）。
   *
   * 概要・レベル・まわりけん・コメント・野帳・写真の割り当てがここに入る。
   * **捨てないのは、第2弾（#61）で読むためと、将来 TRC を書き出すときに戻すため。**
   * 知らないセクションが増えてもここに溜まるだけで、読み込みは壊れない。
   */
  readonly rest: ReadonlyMap<string, readonly string[]>;
  /** 読み込みで気づいたこと（引けなかった点名など）。画面のメッセージに出す。 */
  readonly notes: readonly string[];
}

/** 空の図面（読み込み前の初期状態）。 */
export function emptyDrawing(): TrcDrawing {
  return {
    points: [],
    pointsByName: new Map(),
    lines: [],
    circles: [],
    texts: [],
    hedges: [],
    polylines: [],
    blocks: new Map(),
    inserts: [],
    rest: new Map(),
    notes: [],
  };
}

/** 図面に何か入っているか（空ファイルを開いたときの判定に使う）。 */
export function isEmptyDrawing(d: TrcDrawing): boolean {
  return (
    d.points.length === 0 &&
    d.lines.length === 0 &&
    d.circles.length === 0 &&
    d.texts.length === 0 &&
    d.hedges.length === 0 &&
    d.polylines.length === 0 &&
    d.inserts.length === 0
  );
}

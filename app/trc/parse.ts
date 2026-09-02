/**
 * TRC のテキストを図面モデルに直す。
 *
 * ## 書式
 *
 * ```
 * *Point-Section*
 *  T1 , 100 , 100 , 0 , 0 , 0 , 0
 * *Section-End*
 * ```
 *
 * - セクションの開始は `*名前-Section*`、終わりは `*Section-End*`
 * - 連続線とブロックだけ、点列が `*PlinePoint-Section*` … `*PlinePoint-End*` のように**入れ子**になる
 * - データ行は**位置指定**で読む（列に名札は無い）
 * - 改行は CRLF / CR / LF が混ざっていてよい。空行は飛ばす
 *
 * ## 知らないセクションは捨てない
 *
 * この段階（issue #60）で図形にするのは 8 種だけ。概要・レベル・まわりけん・コメント・
 * 野帳・写真の割り当ては **`rest` に生行のまま溜める**（#61 以降で読む）。
 * 知らないセクションが増えても、そこに溜まるだけで読み込みは壊れない。
 */

import { col, flagCol, numCol, splitTrcLine } from './csv.js';
import type {
  TrcBlock,
  TrcCircle,
  TrcDrawing,
  TrcHedge,
  TrcInsert,
  TrcLine,
  TrcLineStyle,
  TrcPoint,
  TrcPolyline,
  TrcText,
  TrcVec,
} from './model.js';

/** ここで図形として解釈するセクション。これ以外は `rest` 行き。 */
const SHAPE_SECTIONS: ReadonlySet<string> = new Set([
  '*Point-Section*',
  '*Line-Section*',
  '*Circle-Section*',
  '*Moji-Section*',
  '*Hedge-Section*',
  '*Pline-Section*',
  '*Block-Section*',
  '*Insert-Section*',
]);

/**
 * セクションの制御行かどうか。**`*` で始まり `*` で終わり、間に `*` を含まない**行。
 *
 * 末尾を `-Section*` / `-End*` で判定すると `*Mawariken-Section2*`（実データに 1 件ある）を
 * 取りこぼす（`C:\claude\Tr-viewer\index.html:512` がその判定で、拾えていない）。
 *
 * この形にすると、野帳の中の `*BASE -SECTION` `*DATA -SECTION` `*END-SECTION`（末尾に `*` が無い）と
 * `***  ファイル名  ***`（間に `*` がある）は制御行にならず、データ行として流れる。
 */
const SECTION_LINE = /^\*[^*]+\*$/;

/** 線種の読み取り。**既定は 0（実線）**。0〜3 以外が来たら実線に寄せる。 */
function readLineStyle(fields: readonly string[], index: number): TrcLineStyle {
  const v = Number.parseInt(col(fields, index), 10);
  return v === 1 || v === 2 || v === 3 ? v : 0;
}

function vec(fields: readonly string[], xi: number, yi: number): TrcVec {
  return { x: numCol(fields, xi), y: numCol(fields, yi) };
}

export function parseTrc(text: string): TrcDrawing {
  const points: TrcPoint[] = [];
  const lines: TrcLine[] = [];
  const circles: TrcCircle[] = [];
  const texts: TrcText[] = [];
  const hedges: TrcHedge[] = [];
  const polylines: TrcPolyline[] = [];
  const blocks = new Map<string, TrcBlock>();
  const inserts: TrcInsert[] = [];
  const rest = new Map<string, string[]>();
  const notes: string[] = [];

  let section = '';
  let inBlockPoints = false;
  let inPolylinePoints = false;
  /** 組み立て中の連続線・ブロック（点列を後から足すので可変で持つ）。 */
  let currentPolyline: { readonly def: TrcPolyline; readonly points: TrcVec[] } | null = null;
  let currentBlock: { readonly def: TrcBlock; readonly points: TrcVec[] } | null = null;

  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.trim();
    if (line === '') continue;

    if (SECTION_LINE.test(line)) {
      switch (line) {
        case '*BlockPoint-Section*':
          inBlockPoints = true;
          break;
        case '*BlockPoint-End*':
          inBlockPoints = false;
          break;
        case '*PlinePoint-Section*':
          inPolylinePoints = true;
          break;
        case '*PlinePoint-End*':
          inPolylinePoints = false;
          break;
        case '*Section-End*':
          section = '';
          currentPolyline = null;
          currentBlock = null;
          inBlockPoints = false;
          inPolylinePoints = false;
          break;
        default:
          section = line;
          // 空のセクションも「あった」ことを残す（第2弾で中身が入るかもしれない）
          if (!SHAPE_SECTIONS.has(section) && !rest.has(section)) rest.set(section, []);
      }
      continue;
    }

    if (!SHAPE_SECTIONS.has(section)) {
      if (section !== '') rest.get(section)?.push(line);
      continue;
    }

    const f = splitTrcLine(line);
    switch (section) {
      case '*Point-Section*':
        // Name(0), X(1), Y(2), NotDispFLG(3), SketchFLG(4), delFLG(5), YotenFLG(6)
        points.push({
          raw: f,
          name: col(f, 0),
          at: vec(f, 1, 2),
          notDisplayed: flagCol(f, 3),
          sketch: flagCol(f, 4),
          deleted: flagCol(f, 5),
          keyPoint: flagCol(f, 6),
        });
        break;

      case '*Line-Section*':
        // Name(0), Layer(1), 点名A(2), 点名B(3), delFLG(4), SketchFLG(5), Style(6), 親線名(7), Offset(8)
        lines.push({
          raw: f,
          name: col(f, 0),
          layer: col(f, 1),
          fromPoint: col(f, 2),
          toPoint: col(f, 3),
          deleted: flagCol(f, 4),
          sketch: flagCol(f, 5),
          style: readLineStyle(f, 6),
          parentLine: col(f, 7),
          offset: col(f, 8),
        });
        break;

      case '*Circle-Section*':
        // Name(0), Layer(1), X(2), Y(3), R(4), FillFLG(5), delFLG(6), SketchFLG(7),
        // 点名(8), PhotoFLG(9), BaseVector X(10), Y(11)
        circles.push({
          raw: f,
          name: col(f, 0),
          layer: col(f, 1),
          center: vec(f, 2, 3),
          radius: numCol(f, 4),
          filled: flagCol(f, 5),
          deleted: flagCol(f, 6),
          sketch: flagCol(f, 7),
          pointName: col(f, 8),
          hasPhoto: flagCol(f, 9),
          baseVector: f.length > 11 ? vec(f, 10, 11) : null,
        });
        break;

      case '*Moji-Section*':
        // Name(0), Layer(1), 文字(2), X(3), Y(4), Height(5), delFLG(6), SketchFLG(7), Angle(8)
        texts.push({
          raw: f,
          name: col(f, 0),
          layer: col(f, 1),
          text: col(f, 2),
          at: vec(f, 3, 4),
          height: numCol(f, 5),
          deleted: flagCol(f, 6),
          sketch: flagCol(f, 7),
          angle: numCol(f, 8),
        });
        break;

      case '*Hedge-Section*':
        // Name(0), X1(1), Y1(2), X2(3), Y2(4), delFLG(5)
        hedges.push({
          raw: f,
          name: col(f, 0),
          from: vec(f, 1, 2),
          to: vec(f, 3, 4),
          deleted: flagCol(f, 5),
        });
        break;

      case '*Insert-Section*':
        // Name(0), Layer(1), ブロック名(2), X(3), Y(4), Angle(5), delFLG(6)
        inserts.push({
          raw: f,
          name: col(f, 0),
          layer: col(f, 1),
          blockName: col(f, 2),
          at: vec(f, 3, 4),
          angle: numCol(f, 5),
          deleted: flagCol(f, 6),
        });
        break;

      case '*Pline-Section*':
        if (inPolylinePoints) {
          currentPolyline?.points.push(vec(f, 0, 1));
        } else {
          // ヘッダ: Name(0), delFLG(1), SketchFLG(2)
          const pts: TrcVec[] = [];
          const def: TrcPolyline = {
            raw: f,
            name: col(f, 0),
            deleted: flagCol(f, 1),
            sketch: flagCol(f, 2),
            points: pts,
          };
          currentPolyline = { def, points: pts };
          polylines.push(def);
        }
        break;

      case '*Block-Section*':
        if (inBlockPoints) {
          currentBlock?.points.push(vec(f, 0, 1));
        } else {
          // ヘッダはブロック名だけ使う
          const pts: TrcVec[] = [];
          const def: TrcBlock = { raw: f, name: col(f, 0), points: pts };
          currentBlock = { def, points: pts };
          blocks.set(def.name, def);
        }
        break;
    }
  }

  // 点名で引けるようにする。同名があれば後に出たものを採る（Tr-viewer と同じ）
  const pointsByName = new Map<string, TrcPoint>();
  let duplicated = 0;
  for (const p of points) {
    if (pointsByName.has(p.name)) duplicated++;
    pointsByName.set(p.name, p);
  }
  if (duplicated > 0) notes.push(`同じ点名が ${duplicated} 件ありました（後に出たものを使います）`);

  const dangling = lines.filter(
    (l) => !l.deleted && (!pointsByName.has(l.fromPoint) || !pointsByName.has(l.toPoint)),
  ).length;
  if (dangling > 0) notes.push(`両端の点が見つからない線が ${dangling} 本ありました（描きません）`);

  return { points, pointsByName, lines, circles, texts, hedges, polylines, blocks, inserts, rest, notes };
}

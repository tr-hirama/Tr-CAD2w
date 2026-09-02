import { describe, expect, it } from 'vitest';
import { splitTrcLine, col, numCol, flagCol } from './csv.js';
import { decodeTrcBytes } from './text.js';
import { parseTrc } from './parse.js';

describe('行を列に割る', () => {
  it('カンマ区切りで、前後の空白を落とす', () => {
    expect(splitTrcLine(' T1 , 100 , 100 , 0 ')).toEqual(['T1', '100', '100', '0']);
  });

  it('引用符の中のカンマは区切りにしない', () => {
    expect(splitTrcLine(' M1 , F , "あ,い" , 1 ')).toEqual(['M1', 'F', 'あ,い', '1']);
  });

  it('引用符の中の "" は " ひとつ', () => {
    expect(splitTrcLine('"a""b" , c')).toEqual(['a"b', 'c']);
  });

  it('末尾が空の列も落とさない（実データは行末がカンマで終わる）', () => {
    expect(splitTrcLine(' L1 , K , T1 , T2 , 0 , 0 , 0 , , ')).toEqual([
      'L1',
      'K',
      'T1',
      'T2',
      '0',
      '0',
      '0',
      '',
      '',
    ]);
  });

  it('無い列は空文字・0・false として読める', () => {
    const f = splitTrcLine('a');
    expect(col(f, 3)).toBe('');
    expect(numCol(f, 3)).toBe(0);
    expect(flagCol(f, 3)).toBe(false);
  });

  it('数値でない列は 0', () => {
    expect(numCol(splitTrcLine('x , '), 0)).toBe(0);
  });

  it('フラグは 0 と空欄だけが false', () => {
    const f = splitTrcLine('0 , 1 ,  , 2 , x');
    expect(flagCol(f, 0)).toBe(false);
    expect(flagCol(f, 1)).toBe(true);
    expect(flagCol(f, 2)).toBe(false);
    expect(flagCol(f, 3)).toBe(true);
    expect(flagCol(f, 4)).toBe(false);
  });
});

describe('文字コードの判定', () => {
  it('UTF-8 の BOM があれば UTF-8 として読み、BOM は落とす', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('あ')]);
    expect(decodeTrcBytes(bytes)).toEqual({ text: 'あ', encoding: 'utf-8' });
  });

  it('BOM が無くても UTF-8 として妥当なら UTF-8', () => {
    expect(decodeTrcBytes(new TextEncoder().encode('サンプル'))).toEqual({
      text: 'サンプル',
      encoding: 'utf-8',
    });
  });

  /** 実データ 82 件のうち 80 件が Shift-JIS。0x82 0xA0 は「あ」。 */
  it('UTF-8 として壊れていれば Shift-JIS で読む', () => {
    const r = decodeTrcBytes(new Uint8Array([0x82, 0xa0]));
    expect(r).toEqual({ text: 'あ', encoding: 'shift_jis' });
  });

  it('ASCII だけならどちらでも同じなので UTF-8 と答える', () => {
    expect(decodeTrcBytes(new TextEncoder().encode('T1,100'))).toEqual({
      text: 'T1,100',
      encoding: 'utf-8',
    });
  });
});

/** Tr-viewer 同梱の sample.trc と同じ形。 */
const SAMPLE = [
  '*Point-Section*',
  ' S0 , 0 , 0 , 1 , 0 , 0 , 0',
  ' T1 , 100 , 100 , 0 , 0 , 0 , 0',
  ' T2 , 150 , 110 , 0 , 0 , 0 , 1',
  '*Section-End*',
  '*Line-Section*',
  ' L1 , K , T1 , T2 , 0 , 0 , 0 , , ',
  '*Section-End*',
].join('\r\n');

describe('セクションを読む', () => {
  it('測点は 7 列（非表示・要点のフラグまで）', () => {
    const d = parseTrc(SAMPLE);
    expect(d.points).toHaveLength(3);
    expect(d.points[0]).toMatchObject({ name: 'S0', at: { x: 0, y: 0 }, notDisplayed: true });
    expect(d.points[1]).toMatchObject({ name: 'T1', at: { x: 100, y: 100 }, notDisplayed: false });
    expect(d.points[2]?.keyPoint).toBe(true);
  });

  it('点名で引ける', () => {
    const d = parseTrc(SAMPLE);
    expect(d.pointsByName.get('T2')?.at).toEqual({ x: 150, y: 110 });
  });

  it('線は座標を持たず点名で両端を指す', () => {
    const d = parseTrc(SAMPLE);
    expect(d.lines[0]).toMatchObject({ name: 'L1', layer: 'K', fromPoint: 'T1', toPoint: 'T2' });
  });

  it('CRLF・CR・LF が混ざっていても読める', () => {
    const d = parseTrc('*Point-Section*\r A , 1 , 2 , 0 , 0 , 0 , 0\n B , 3 , 4 , 0 , 0 , 0 , 0\r\n*Section-End*');
    expect(d.points.map((p) => p.name)).toEqual(['A', 'B']);
  });

  it('空行は飛ばす', () => {
    const d = parseTrc('*Point-Section*\n\n A , 1 , 2 , 0 , 0 , 0 , 0\n   \n*Section-End*');
    expect(d.points).toHaveLength(1);
  });
});

/**
 * **ここが最重要。** 実データの 94%（19,509 / 20,806 行）が線種 `0` の実線。
 * Tr-viewer は `parseInt(f[6],10) || 1` と書いていて 0 を 1（点線）に化かす。
 */
describe('線種', () => {
  const lineWith = (style: string) => parseTrc(`*Line-Section*\n L1 , K , A , B , 0 , 0 , ${style} , , \n*Section-End*`).lines[0];

  it('0 は実線のまま（点線に化けない）', () => {
    expect(lineWith('0')?.style).toBe(0);
  });

  it('1 点線 / 2 破線 / 3 2F線', () => {
    expect(lineWith('1')?.style).toBe(1);
    expect(lineWith('2')?.style).toBe(2);
    expect(lineWith('3')?.style).toBe(3);
  });

  it('空欄や範囲外は実線に寄せる', () => {
    expect(lineWith('')?.style).toBe(0);
    expect(lineWith('9')?.style).toBe(0);
    expect(lineWith('x')?.style).toBe(0);
  });
});

describe('捨てない列', () => {
  it('線の親線名とオフセット量を読む（実データの 22% で使われている）', () => {
    const d = parseTrc('*Line-Section*\n L9 , K , A , B , 0 , 0 , 0 , L8 , 120 \n*Section-End*');
    expect(d.lines[0]).toMatchObject({ parentLine: 'L8', offset: '120' });
  });

  it('円の 11・12 列目を座標として持つ', () => {
    const d = parseTrc('*Circle-Section*\n C3 , D , 94.5 , 101.7 , 0.15 , 0 , 0 , 0 , C3 , 1 , 94.65 , 101.7\n*Section-End*');
    expect(d.circles[0]?.baseVector).toEqual({ x: 94.65, y: 101.7 });
    expect(d.circles[0]?.hasPhoto).toBe(true);
  });

  it('列が足りなければ BaseVector は null', () => {
    const d = parseTrc('*Circle-Section*\n C1 , F , 130 , 130 , 8 , 0 , 0 , 0 , , 0\n*Section-End*');
    expect(d.circles[0]?.baseVector).toBeNull();
  });

  it('解釈しなかった列も raw に残る（将来の書き出し用）', () => {
    const d = parseTrc('*Point-Section*\n T1 , 100 , 100 , 0 , 0 , 0 , 0 , 追加列\n*Section-End*');
    expect(d.points[0]?.raw).toEqual(['T1', '100', '100', '0', '0', '0', '0', '追加列']);
  });
});

describe('入れ子のセクション', () => {
  const NESTED = [
    '*Pline-Section*',
    ' PL1 , 0 , 0',
    '  *PlinePoint-Section*',
    '   105 , 105',
    '   145 , 108',
    '  *PlinePoint-End*',
    '*Section-End*',
    '*Block-Section*',
    ' B1',
    '  *BlockPoint-Section*',
    '   0 , 0',
    '   10 , 0',
    '   10 , 5',
    '  *BlockPoint-End*',
    '*Section-End*',
    '*Insert-Section*',
    ' I1 , F , B1 , 50 , 60 , 90 , 0',
    '*Section-End*',
  ].join('\n');

  it('連続線はヘッダと点列に分かれる', () => {
    const d = parseTrc(NESTED);
    expect(d.polylines).toHaveLength(1);
    expect(d.polylines[0]?.name).toBe('PL1');
    expect(d.polylines[0]?.points).toEqual([
      { x: 105, y: 105 },
      { x: 145, y: 108 },
    ]);
  });

  it('ブロックは名前で引ける', () => {
    const d = parseTrc(NESTED);
    expect(d.blocks.get('B1')?.points).toHaveLength(3);
  });

  it('配置はブロック名と角度を持つ', () => {
    const d = parseTrc(NESTED);
    expect(d.inserts[0]).toMatchObject({ blockName: 'B1', at: { x: 50, y: 60 }, angle: 90 });
  });

  it('入れ子の途中で閉じても後続を壊さない', () => {
    const d = parseTrc('*Pline-Section*\n P1 , 0 , 0\n *PlinePoint-Section*\n 1 , 1\n*Section-End*\n*Point-Section*\n A , 5 , 5 , 0 , 0 , 0 , 0\n*Section-End*');
    expect(d.polylines[0]?.points).toEqual([{ x: 1, y: 1 }]);
    expect(d.points).toHaveLength(1);
  });
});

describe('まだ読まないセクションは捨てずに抱える', () => {
  const REST = [
    '*Overview-Section*',
    ' "0120" , "" , "" , "Tr-CAD Ver0.0.7.0" , "2026/05/30" , "" , "邸名" , "" ,  , ',
    ' , SAMPLE-PC , 2026/05/30 12:00:00',
    '*Section-End*',
    '*Level-Section*',
    ' BM , 1880 ,  , TB , ',
    '*Section-End*',
    '*Mawariken-Section*',
    '*Section-End*',
  ].join('\n');

  it('生の行のまま持つ', () => {
    const d = parseTrc(REST);
    expect(d.rest.get('*Level-Section*')).toEqual([' BM , 1880 ,  , TB , '.trim()]);
    expect(d.rest.get('*Overview-Section*')).toHaveLength(2);
  });

  it('空のセクションも「あった」ことを残す', () => {
    const d = parseTrc(REST);
    expect(d.rest.has('*Mawariken-Section*')).toBe(true);
    expect(d.rest.get('*Mawariken-Section*')).toEqual([]);
  });

  it('知らないセクションが来ても読み込みは壊れない', () => {
    const d = parseTrc('*Mawariken-Section2*\n*Section-End*\n*Point-Section*\n A , 1 , 2 , 0 , 0 , 0 , 0\n*Section-End*');
    expect(d.rest.has('*Mawariken-Section2*')).toBe(true);
    expect(d.points).toHaveLength(1);
  });

  /** 野帳の中の `*BASE -SECTION` は末尾が `*` でないので、セクションの開始と間違えない。 */
  it('野帳の見出し行はデータとして流れる', () => {
    const d = parseTrc(
      ['*SurveyData-Section*', '*BASE -SECTION', '***  ファイル名  ***', 'sample', '*END-SECTION', '*Section-End*', '*Point-Section*', ' A , 1 , 2 , 0 , 0 , 0 , 0', '*Section-End*'].join('\n'),
    );
    expect(d.rest.get('*SurveyData-Section*')).toEqual(['*BASE -SECTION', '***  ファイル名  ***', 'sample', '*END-SECTION']);
    expect(d.points).toHaveLength(1);
  });
});

describe('読み込みの気づき', () => {
  it('両端の点が引けない線を数える', () => {
    const d = parseTrc('*Point-Section*\n A , 0 , 0 , 0 , 0 , 0 , 0\n*Section-End*\n*Line-Section*\n L1 , K , A , Z , 0 , 0 , 0 , , \n*Section-End*');
    expect(d.notes.join()).toContain('1 本');
  });

  it('消された線は数に入れない', () => {
    const d = parseTrc('*Line-Section*\n L1 , K , A , Z , 1 , 0 , 0 , , \n*Section-End*');
    expect(d.notes).toEqual([]);
  });

  it('同じ点名は後に出たほうを採る', () => {
    const d = parseTrc('*Point-Section*\n A , 1 , 1 , 0 , 0 , 0 , 0\n A , 2 , 2 , 0 , 0 , 0 , 0\n*Section-End*');
    expect(d.pointsByName.get('A')?.at).toEqual({ x: 2, y: 2 });
    expect(d.notes.join()).toContain('同じ点名');
  });
});

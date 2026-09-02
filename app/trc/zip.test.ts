import { describe, expect, it } from 'vitest';
import { baseName, findEntry, listZipEntries, looksLikeZip, readZipEntry } from './zip.js';
import { openTrc } from './open.js';

/**
 * 無圧縮の ZIP を組み立てる（テスト用）。
 * CRC は読む側が見ないので 0 のままにしてある。
 */
function makeZip(files: { name: string; body: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const name = enc.encode(f.name);
    const local = new Uint8Array(30 + name.length + f.body.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, 0, true); // 無圧縮
    lv.setUint32(18, f.body.length, true);
    lv.setUint32(22, f.body.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(f.body, 30 + name.length);
    locals.push(local);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, f.body.length, true);
    cv.setUint32(24, f.body.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);

    offset += local.length;
  }

  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let p = 0;
  for (const l of locals) {
    out.set(l, p);
    p += l.length;
  }
  for (const c of centrals) {
    out.set(c, p);
    p += c.length;
  }
  out.set(eocd, p);
  return out;
}

const TRC_TEXT = ['*Point-Section*', ' T1 , 100 , 100 , 0 , 0 , 0 , 0', '*Section-End*'].join('\r\n');

describe('ZIP を読む', () => {
  it('先頭 4 バイトで ZIP か平文かを見分ける', () => {
    expect(looksLikeZip(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]))).toBe(true);
    expect(looksLikeZip(new TextEncoder().encode('*Overview-Section*'))).toBe(false);
    expect(looksLikeZip(new Uint8Array([0x50]))).toBe(false);
  });

  it('全エントリを列挙する（写真も手書きも拾う）', () => {
    const zip = makeZip([
      { name: 'TrDATA.trc', body: new TextEncoder().encode(TRC_TEXT) },
      { name: 'KIMG0990.JPG', body: new Uint8Array([0xff, 0xd8, 0xff]) },
      { name: 'TrDATA.isf', body: new Uint8Array([1, 2, 3]) },
    ]);
    expect(listZipEntries(zip).map((e) => e.name)).toEqual(['TrDATA.trc', 'KIMG0990.JPG', 'TrDATA.isf']);
  });

  it('無圧縮のエントリをそのまま取り出せる', async () => {
    const zip = makeZip([{ name: 'TrDATA.trc', body: new TextEncoder().encode('あ') }]);
    const entry = findEntry(listZipEntries(zip), 'TrDATA.trc');
    expect(entry).toBeDefined();
    expect(new TextDecoder().decode(await readZipEntry(entry!))).toBe('あ');
  });

  it('サブフォルダに入っていても名前で探せる', () => {
    const zip = makeZip([{ name: 'sub/TrDATA.trc', body: new Uint8Array([1]) }]);
    expect(findEntry(listZipEntries(zip), 'TrDATA.trc')?.name).toBe('sub/TrDATA.trc');
  });

  it('終端レコードが無ければ理由の分かる例外', () => {
    expect(() => listZipEntries(new Uint8Array(10))).toThrow('終端レコード');
  });

  it('パスからファイル名だけ取れる（写真は他人の PC の絶対パスで書かれている）', () => {
    expect(baseName('C:\\Users\\someone\\Desktop\\KIMG0990.JPG')).toBe('KIMG0990.JPG');
    expect(baseName('a/b/c.jpg')).toBe('c.jpg');
    expect(baseName('c.jpg')).toBe('c.jpg');
  });
});

describe('.trc を開く', () => {
  it('平文でも読める（自動保存の形）', async () => {
    const f = await openTrc('auto.trc', new TextEncoder().encode(TRC_TEXT));
    expect(f.container).toBe('plain');
    expect(f.drawing.points).toHaveLength(1);
    expect(f.photos.size).toBe(0);
    expect(f.ink).toBeNull();
  });

  it('ZIP から図面・写真・手書きを取り出す', async () => {
    const zip = makeZip([
      { name: 'TrDATA.trc', body: new TextEncoder().encode(TRC_TEXT) },
      { name: 'KIMG0990.JPG', body: new Uint8Array([0xff, 0xd8]) },
      { name: 'TrDATA.isf', body: new Uint8Array([7, 7]) },
    ]);
    const f = await openTrc('01200032232.trc', zip);
    expect(f.container).toBe('zip');
    expect(f.drawing.points).toHaveLength(1);
    expect([...f.photos.keys()]).toEqual(['KIMG0990.JPG']);
    expect(f.ink).toEqual(new Uint8Array([7, 7]));
  });

  it('図面が入っていない ZIP は理由の分かる例外', async () => {
    const zip = makeZip([{ name: 'other.txt', body: new Uint8Array([1]) }]);
    await expect(openTrc('x.trc', zip)).rejects.toThrow('TrDATA.trc');
  });

  it('Shift-JIS の中身でも文字化けしない', async () => {
    // 0x82 0xA0 は Shift-JIS の「あ」
    const body = new Uint8Array([
      ...new TextEncoder().encode('*Moji-Section*\n M1 , F , "'),
      0x82,
      0xa0,
      ...new TextEncoder().encode('" , 1 , 2 , 0 , 0 , 0 , 0\n*Section-End*'),
    ]);
    const f = await openTrc('sjis.trc', body);
    expect(f.encoding).toBe('shift_jis');
    expect(f.drawing.texts[0]?.text).toBe('あ');
  });
});

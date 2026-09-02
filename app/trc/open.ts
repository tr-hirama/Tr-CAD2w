/**
 * `.trc` を 1 本の入口で開く。
 *
 * ZIP でも平文でも同じように扱い、**同梱の写真と手書きも取り出して持っておく**
 * （表示は #62・#63 だが、ここで捨てると後から拾えないため）。
 */

import { parseTrc } from './parse.js';
import { decodeTrcBytes, type TrcEncoding } from './text.js';
import { baseName, findEntry, listZipEntries, looksLikeZip, readZipEntry } from './zip.js';
import type { TrcDrawing } from './model.js';

/** ZIP 内の図面テキストのエントリ名。 */
const DRAWING_ENTRY = 'TrDATA.trc';
/** ZIP 内の手書き（Windows Ink）のエントリ名。 */
const INK_ENTRY = 'TrDATA.isf';

const PHOTO_EXT = /\.(jpe?g|png|gif|bmp|webp)$/i;

export interface TrcFile {
  readonly fileName: string;
  readonly drawing: TrcDrawing;
  /** 同梱の写真（ファイル名 → バイト列）。名前は ZIP のエントリ名そのまま。 */
  readonly photos: ReadonlyMap<string, Uint8Array>;
  /** 同梱の手書き（`TrDATA.isf`）。無ければ `null`。 */
  readonly ink: Uint8Array | null;
  readonly encoding: TrcEncoding;
  /** ZIP に入っていたか、平文だったか。 */
  readonly container: 'zip' | 'plain';
}

export async function openTrc(fileName: string, bytes: Uint8Array): Promise<TrcFile> {
  if (!looksLikeZip(bytes)) {
    // 平文 TRC（自動保存など）
    const { text, encoding } = decodeTrcBytes(bytes);
    return {
      fileName,
      drawing: parseTrc(text),
      photos: new Map(),
      ink: null,
      encoding,
      container: 'plain',
    };
  }

  const entries = listZipEntries(bytes);
  const drawingEntry = findEntry(entries, DRAWING_ENTRY);
  if (!drawingEntry) throw new Error(`ZIP の中に ${DRAWING_ENTRY} がありません`);
  const { text, encoding } = decodeTrcBytes(await readZipEntry(drawingEntry));

  const photos = new Map<string, Uint8Array>();
  let ink: Uint8Array | null = null;
  for (const e of entries) {
    const name = baseName(e.name);
    if (PHOTO_EXT.test(name)) {
      photos.set(name, await readZipEntry(e));
    } else if (name.toLowerCase() === INK_ENTRY.toLowerCase()) {
      ink = await readZipEntry(e);
    }
  }

  return { fileName, drawing: parseTrc(text), photos, ink, encoding, container: 'zip' };
}

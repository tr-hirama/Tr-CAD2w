/**
 * ZIP から中身を取り出す（読むだけ）。
 *
 * `.trc` は **ZIP の中に `TrDATA.trc` が入っている**形が普通で、
 * 実データ 82 件はすべて ZIP だった（平文が出るのは自動保存のときだけ）。
 * ZIP には図面テキストのほかに**写真の JPEG** と**手書きの `TrDATA.isf`** も同梱される
 * （#62・#63 で使うので、ここでは**全エントリを列挙する**）。
 *
 * 伸長はブラウザ標準の `DecompressionStream('deflate-raw')` を使う。
 * **実行時の依存は増やさない**方針（CLAUDE.md）。
 */

export interface ZipEntry {
  readonly name: string;
  /** 圧縮方式。0＝無圧縮 / 8＝deflate。 */
  readonly method: number;
  /** 圧縮されたままのバイト列。伸長は `readZipEntry` で。 */
  readonly compressed: Uint8Array;
}

/** 先頭 4 バイトがローカルファイルヘッダ（`PK\x03\x04`）か。 */
export function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;

/**
 * セントラルディレクトリを辿って全エントリを列挙する。
 *
 * 終端レコード（EOCD）はコメント長が可変なので**末尾から後方に探す**。
 * 見つからない・壊れている場合は例外を投げる（呼び出し側でメッセージに出す）。
 */
export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.byteLength - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP の終端レコードが見つかりません');

  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const ascii = new TextDecoder('ascii');
  const out: ZipEntry[] = [];
  for (let k = 0; k < count; k++) {
    if (p + 46 > bytes.byteLength || view.getUint32(p, true) !== SIG_CENTRAL) break;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = ascii.decode(bytes.subarray(p + 46, p + 46 + nameLen));

    // ローカルヘッダ側の名前長・拡張長はセントラル側と異なることがあるので読み直す
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    out.push({ name, method, compressed: bytes.subarray(start, start + compressedSize) });

    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** エントリを伸長して中身を返す。 */
export async function readZipEntry(entry: ZipEntry): Promise<Uint8Array> {
  if (entry.method === 0) return entry.compressed;
  if (entry.method !== 8) throw new Error(`未対応の ZIP 圧縮方式です: ${entry.method}`);
  const stream = new Blob([entry.compressed as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * 名前でエントリを探す。**サブフォルダに入っていても拾う**
 * （`TrDATA.trc` が `foo/TrDATA.trc` として格納されている場合がある）。
 * 大文字小文字は区別しない（実データに `KIMG0990.JPG` と `.jpg` が混在する）。
 */
export function findEntry(entries: readonly ZipEntry[], fileName: string): ZipEntry | undefined {
  const want = fileName.toLowerCase();
  return entries.find((e) => {
    const n = e.name.toLowerCase();
    return n === want || n.endsWith('/' + want);
  });
}

/** パスからファイル名だけ取り出す（`C:\Users\…\KIMG0990.JPG` → `KIMG0990.JPG`）。 */
export function baseName(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return i < 0 ? path : path.slice(i + 1);
}

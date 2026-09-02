/**
 * TRC のバイト列を文字に直す。
 *
 * **文字コードは決め打ちできない。** 実 TRC 82 件を調べたところ 80 件が Shift-JIS だったが、
 * **1 件は UTF-8 でしか読めない**（Tr-CAD Ver0.9.0.15 が書いたもの）。
 * デスクトップ版 `C:\claude\TrCad2D\Trc.cs` は `Encoding.GetEncoding(932)` 決め打ちなので、
 * この 1 件を化けさせる。ここでは化けないほうに倒す。
 */

export type TrcEncoding = 'utf-8' | 'shift_jis';

export interface DecodedTrc {
  readonly text: string;
  readonly encoding: TrcEncoding;
}

/**
 * 判定の順序:
 *
 * 1. **UTF-8 の BOM があれば UTF-8**
 * 2. **厳密な UTF-8 として解釈できれば UTF-8**（`fatal: true` で不正バイト列を弾く）
 * 3. だめなら **Shift-JIS**
 *
 * ASCII だけのファイルはどちらで読んでも同じ結果になるので、この順序で不利益は無い。
 */
export function decodeTrcBytes(bytes: Uint8Array): DecodedTrc {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('shift_jis').decode(bytes), encoding: 'shift_jis' };
  }
}

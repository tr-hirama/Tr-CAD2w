/**
 * TRC のデータ行を列に割る。
 *
 * 区切りはカンマ。ダブルクォートで囲めばカンマを含められ、囲みの中の `""` は `"` 1 個。
 * **各列は前後の空白を落とす**（実データは ` T1 , 100 , 100 , …` のように空白で整形されている）。
 */
export function splitTrcLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c !== '"') {
        cur += c;
      } else if (line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        quoted = false;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur.trim());
  return out;
}

/** 列を取り出す（無ければ空文字）。`noUncheckedIndexedAccess` の下で毎回書かずに済むように。 */
export function col(fields: readonly string[], index: number): string {
  return fields[index] ?? '';
}

/** 列を数値で取り出す。**読めなければ 0**（旧 VB 版・Tr-viewer と同じ扱い）。 */
export function numCol(fields: readonly string[], index: number): number {
  const v = Number.parseFloat(fields[index] ?? '');
  return Number.isFinite(v) ? v : 0;
}

/**
 * 列をフラグで取り出す。
 *
 * `0` と空欄と数値でないものが false、それ以外が true。
 * （旧 VB 版の `CInt(...)` を経た真偽判定と同じ結果になる。）
 */
export function flagCol(fields: readonly string[], index: number): boolean {
  const v = Number.parseInt(fields[index] ?? '', 10);
  return Number.isFinite(v) && v !== 0;
}

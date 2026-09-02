/**
 * 画面の配線。
 *
 * 画面は #26 本文の「メニュー、描画エリア、メッセージエリア」の 3 つだけ。
 * **今できないことはボタンを出さない**（issue #58）ので、
 * 図面を開くまで「全体表示」も表示の切替も現れないし、
 * 図面に入っていない種類の切替も出ない。
 */

import { openTrc, type TrcFile } from './trc/open.js';
import { isEmptyDrawing, type TrcVec } from './trc/model.js';
import { TrcViewer } from './ui/viewer.js';

function need<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} が見つかりません`);
  return el as unknown as T;
}

const canvas = need<HTMLCanvasElement>('canvas');
const openInput = need<HTMLInputElement>('open-input');
const fitButton = need<HTMLButtonElement>('fit');
const toggles = need<HTMLDivElement>('toggles');
const fileInfo = need<HTMLSpanElement>('file-info');
const message = need<HTMLElement>('message');
const coord = need<HTMLDivElement>('coord');
const dropHint = need<HTMLDivElement>('drop');
const stage = need<HTMLElement>('stage');

const chkLine = need<HTMLInputElement>('chk-line');
const chkLabel = need<HTMLInputElement>('chk-label');
const chkText = need<HTMLInputElement>('chk-text');
const chkFrame = need<HTMLInputElement>('chk-frame');

const viewer = new TrcViewer(canvas);
let current: TrcFile | null = null;

viewer.onCursorMove = (at: TrcVec | null): void => {
  coord.textContent = at ? `X ${at.x.toFixed(3)}  Y ${at.y.toFixed(3)}` : '';
};

function setMessage(text: string, kind: 'info' | 'error' = 'info'): void {
  message.textContent = text;
  message.classList.toggle('error', kind === 'error');
}

/** 中身に合わせて、意味のある操作だけ出す。 */
function syncControls(): void {
  const d = current?.drawing;
  fitButton.hidden = !d;
  toggles.hidden = !d;
  dropHint.hidden = !!d;
  if (!d) return;

  const has = (n: number): boolean => n > 0;
  labelOf(chkLine).hidden = !has(d.lines.length);
  labelOf(chkLabel).hidden = !has(d.points.length);
  labelOf(chkText).hidden = !has(d.texts.length);
  labelOf(chkFrame).hidden = !has(d.inserts.length);
}

function labelOf(input: HTMLInputElement): HTMLElement {
  const label = input.closest('label');
  if (!label) throw new Error('チェックボックスの label が見つかりません');
  return label;
}

function applyOptions(): void {
  viewer.setOptions({
    showLines: chkLine.checked,
    showLabels: chkLabel.checked,
    showTexts: chkText.checked,
    showFrame: chkFrame.checked,
  });
}

/** 読み込んだ結果を 1 行にまとめる。 */
function summarize(file: TrcFile): string {
  const d = file.drawing;
  const parts: string[] = [];
  const add = (label: string, n: number): void => {
    if (n > 0) parts.push(`${label} ${n}`);
  };
  add('点', d.points.length);
  add('線', d.lines.length);
  add('円', d.circles.length);
  add('文字', d.texts.length);
  add('生垣', d.hedges.length);
  add('連続線', d.polylines.length);
  add('図枠', d.inserts.length);
  add('写真', file.photos.size);
  const head = parts.length > 0 ? parts.join(' / ') : '図形なし';
  const enc = file.encoding === 'utf-8' ? 'UTF-8' : 'Shift-JIS';
  const box = file.container === 'zip' ? 'ZIP' : '平文';
  return `${head}（${box} / ${enc}）`;
}

async function load(file: File): Promise<void> {
  setMessage(`${file.name} を読んでいます…`);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const opened = await openTrc(file.name, bytes);
    current = opened;
    viewer.setDrawing(opened.drawing);
    applyOptions();
    syncControls();

    fileInfo.textContent = opened.fileName;
    const notes = opened.drawing.notes;
    const tail = notes.length > 0 ? `　※ ${notes.join(' / ')}` : '';
    if (isEmptyDrawing(opened.drawing)) {
      setMessage(`${opened.fileName} を開きました — 表示できる図形がありません${tail}`);
    } else {
      setMessage(`${opened.fileName} を開きました — ${summarize(opened)}${tail}`);
    }
  } catch (err) {
    current = null;
    syncControls();
    fileInfo.textContent = '';
    const detail = err instanceof Error ? err.message : String(err);
    setMessage(`${file.name} を読めませんでした: ${detail}`, 'error');
    console.error('[Tr-CAD2w] TRC の読み込みに失敗しました', err);
  }
}

openInput.addEventListener('change', () => {
  const f = openInput.files?.[0];
  if (f) void load(f);
  // 同じファイルを続けて選べるように値を戻す
  openInput.value = '';
});

fitButton.addEventListener('click', () => viewer.fit());
for (const c of [chkLine, chkLabel, chkText, chkFrame]) {
  c.addEventListener('change', applyOptions);
}

// ドラッグ＆ドロップ
for (const ev of ['dragenter', 'dragover'] as const) {
  stage.addEventListener(ev, (e) => {
    e.preventDefault();
    dropHint.classList.add('over');
  });
}
for (const ev of ['dragleave', 'drop'] as const) {
  stage.addEventListener(ev, () => dropHint.classList.remove('over'));
}
stage.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (f) void load(f);
});
// 枠の外に落としてブラウザがファイルを開いてしまうのを止める
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

syncControls();
setMessage('.trc ファイルを開いてください');

declare global {
  interface Window {
    /**
     * 実機検証から触るための入口（`window.TrcViewer.viewer` など）。
     *
     * 旧アプリ（`src/main.ts`）が `window.TrCad2w` を使っているので名前を分けている。
     */
    TrcViewer: { viewer: TrcViewer; current: () => TrcFile | null; load: (f: File) => Promise<void> };
  }
}

window.TrcViewer = { viewer, current: () => current, load };

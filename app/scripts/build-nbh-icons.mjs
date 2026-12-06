/**
 * Sinh `app/src/nbhIcons.generated.ts`: bộ icon Noto Emoji (Google, Apache-2.0) cho game "Nhà Bác Học".
 * Quét mọi emoji trong shared/src/nhabachoc*.ts, NhaBacHocScreen.tsx và phần nhabachoc của messages.ts.
 * Chạy: npm run build:nbh:icons (trong thư mục app/)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const REPO = path.resolve(ROOT, '..');
const OUT = path.join(ROOT, 'src', 'nbhIcons.generated.ts');

const noto = require('@iconify-json/noto/icons.json');
const chars = require('@iconify-json/noto/chars.json');

const SOURCES = [
  path.join(REPO, 'shared/src/nhabachoc.ts'),
  path.join(REPO, 'shared/src/nhabachoc-board.ts'),
  path.join(ROOT, 'src/screens/NhaBacHocScreen.tsx'),
];

const EMOJI_RE =
  /\p{Regional_Indicator}{2}|[#*0-9]️?⃣|\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})*(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})*)*/gu;

/** Lấy phần liên quan đến nhabachoc trong messages.ts: dòng GAME_META và khối RULES */
function messagesSlice() {
  const lines = fs.readFileSync(path.join(ROOT, 'src/messages.ts'), 'utf8').split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*nhabachoc:\s*\{/.test(lines[i])) out.push(lines[i]);
    else if (/^\s*nhabachoc:\s*\[/.test(lines[i])) {
      for (let j = i; j < lines.length; j++) {
        out.push(lines[j]);
        if (/^\s*\],?\s*$/.test(lines[j])) break;
      }
    }
  }
  return out.join('\n');
}

const found = new Set();
const texts = SOURCES.map((f) => fs.readFileSync(f, 'utf8'));
texts.push(messagesSlice());
for (const t of texts) for (const m of t.matchAll(EMOJI_RE)) found.add(m[0].replace(/️/g, ''));

function resolve(name) {
  if (noto.icons[name]) return noto.icons[name];
  const al = noto.aliases?.[name];
  if (al && noto.icons[al.parent]) {
    const p = noto.icons[al.parent];
    const w = p.width ?? noto.width ?? 128;
    return al.hFlip ? { ...p, body: `<g transform="translate(${w},0) scale(-1,1)">${p.body}</g>` } : p;
  }
  return null;
}

function cps(s) {
  return [...s].map((c) => c.codePointAt(0).toString(16));
}

function lookup(e) {
  const cp = cps(e);
  const tries = [cp.join('-'), cp.filter((c) => c !== '200d').join('-'), cp.filter((c) => !/^1f3f[b-f]$/.test(c)).join('-')];
  for (const k of tries) {
    const name = chars[k] ?? (noto.icons[k] ? k : undefined);
    const def = name && resolve(name);
    if (def) return def;
  }
  return null;
}

const W = noto.width ?? 128;
const H = noto.height ?? 128;
const icons = {};
const missing = [];
for (const e of [...found].sort()) {
  const d = lookup(e);
  if (!d) {
    missing.push(e);
    continue;
  }
  icons[e] = { v: `0 0 ${d.width ?? W} ${d.height ?? H}`, b: d.body };
}

const header = `/* eslint-disable */
// AUTO-GENERATED bởi app/scripts/build-nbh-icons.mjs — đừng sửa tay.
// Nguồn: Noto Emoji của Google (https://github.com/googlefonts/noto-emoji) qua gói npm @iconify-json/noto.
// Giấy phép: Apache License 2.0 (https://github.com/googlefonts/noto-emoji/blob/main/svg/LICENSE).
// Key là chuỗi emoji đã bỏ U+FE0F. Dạng {v,b} tương thích VectorDef trong components/Icons.tsx.

export interface NbhVector {
  readonly v: string;
  readonly b: string;
}

`;
fs.writeFileSync(OUT, `${header}export const NBH_ICONS: Record<string, NbhVector> = ${JSON.stringify(icons, null, 1)};\n`);

const kb = (fs.statSync(OUT).size / 1024).toFixed(0);
console.log(`Quét được ${found.size} emoji, có icon Noto: ${Object.keys(icons).length}, file ${kb} KB`);
if (missing.length) console.log(`Thiếu icon Noto (${missing.length}): ${missing.join(' ')}`);

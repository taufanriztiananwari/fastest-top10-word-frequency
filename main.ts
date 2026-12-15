// Fastest Top-10 Word Frequency Sprint in Node
// Reads lowercase ASCII words (a-z, whitespace separated), writes the
// top 10 words as "<word> <count>", sorted by count descending, then
// word lexicographically ascending. Fewer than 10 distinct words: all.
//
// Modes (the grader runs this file as `node main.ts`):
//   node main.ts < sample.txt           stdin  -> stdout
//   /input/<id>.in present              file   -> /output/<id>.out
//   node main.ts in.txt out.txt         explicit paths (extra)
// Plain JavaScript syntax only, so Node 22 type-stripping runs it as-is;
// main.mjs is kept as an identical copy for the brief's sample command.
//
// Strategy (standard library only, no string allocation per word):
//   * Stream the input in 8 MiB Buffer chunks; scan raw bytes. Per the
//     brief the input is only lowercase a-z plus whitespace, so a byte
//     > 32 is a letter and anything else is a separator (one compare).
//     A word is accumulated as a single base-26 integer code
//     (code = code*26 + letter) plus its length.
//   * Length 1-4  : direct-indexed Uint32Array (26+676+17576+456976
//                   slots) -- counting is one array increment, no hash.
//   * Length 5-10 : custom open-addressing hash table over typed arrays
//                   (Float64Array keys, Uint32Array counts), key =
//                   code*8 + (len-5), one probe sequence per word.
//   * Length 11+  : rare; falls back to a string-keyed Map. The word
//                   bytes are only materialised for these words.
//   * Words split across chunk boundaries carry (code, len) state;
//     the byte piece is saved only when a word actually spans chunks.
//   * Top-10 extraction scans the tables once, decoding a word only
//     when its count can still enter the top 10.
import { readSync, writeSync, readdirSync, openSync, closeSync } from 'node:fs';

// ---- input / output selection -------------------------------------------
let inFd = 0; // stdin
let outPath = null;
if (process.argv[2]) {
  inFd = openSync(process.argv[2], 'r');
  outPath = process.argv[3] || null;
} else {
  try {
    const f = readdirSync('/input').find((x) => x.endsWith('.in'));
    if (f) {
      inFd = openSync('/input/' + f, 'r');
      outPath = '/output/' + f.slice(0, -3) + '.out';
    }
  } catch { /* no /input directory: stdin mode */ }
}

// ---- counting structures -------------------------------------------------
// Direct array for lengths 1..4, offsets per length.
const OFF = [0, 0, 26, 26 + 676, 26 + 676 + 17576];
const shortCounts = new Uint32Array(26 + 676 + 17576 + 456976);

// Open-addressing hash table for lengths 5..10. Stored key = key+1 so
// that 0 marks an empty slot. key = code*8 + (len-5) < 26^10*8 < 2^53.
let cap = 1 << 16;
let mask = cap - 1;
let hKeys = new Float64Array(cap);
let hCounts = new Uint32Array(cap);
let hSize = 0;
let growAt = (cap * 0.7) | 0;

function grow() {
  const oldKeys = hKeys, oldCounts = hCounts;
  cap <<= 1; mask = cap - 1; growAt = (cap * 0.7) | 0;
  hKeys = new Float64Array(cap);
  hCounts = new Uint32Array(cap);
  for (let i = 0; i < oldKeys.length; i++) {
    const k = oldKeys[i];
    if (k !== 0) {
      let idx = (Math.imul(k | 0, 2654435761) ^ Math.imul((k / 4294967296) | 0, 2246822519)) & mask;
      while (hKeys[idx] !== 0) idx = (idx + 1) & mask;
      hKeys[idx] = k;
      hCounts[idx] = oldCounts[i];
    }
  }
}

const longCounts = new Map(); // length >= 11, string keys

// ---- scan ----------------------------------------------------------------
const buf = Buffer.allocUnsafe(1 << 23); // 8 MiB
let code = 0;       // base-26 code of the current word (exact up to len 11)
let len = 0;        // length of the current word
let segBase = 0;    // len carried into this chunk (for byte-piece math)
let longParts = null; // saved byte pieces of a word spanning chunks

function countLong(endPos) {
  const piece = buf.toString('latin1', endPos - (len - segBase), endPos);
  const word = longParts ? longParts.join('') + piece : piece;
  longCounts.set(word, (longCounts.get(word) || 0) + 1);
}

for (;;) {
  const n = readSync(inFd, buf, 0, buf.length, null);
  if (n === 0) break;
  segBase = len;
  for (let i = 0; i < n; i++) {
    const c = buf[i];
    if (c > 32) {
      code = code * 26 + c - 97;
      len++;
    } else if (len !== 0) {
      if (len <= 4) {
        shortCounts[OFF[len] + code]++;
      } else if (len <= 10) {
        if (hSize >= growAt) grow();
        const k = code * 8 + (len - 5) + 1;
        let idx = (Math.imul(k | 0, 2654435761) ^ Math.imul((k / 4294967296) | 0, 2246822519)) & mask;
        for (;;) {
          const ek = hKeys[idx];
          if (ek === k) { hCounts[idx]++; break; }
          if (ek === 0) { hKeys[idx] = k; hCounts[idx] = 1; hSize++; break; }
          idx = (idx + 1) & mask;
        }
      } else {
        countLong(i);
      }
      code = 0; len = 0; segBase = 0; longParts = null;
    }
  }
  if (len !== 0) {
    // Word continues into the next chunk: save its bytes in case it
    // turns out to be a long (>= 11) word. Happens at most once/chunk.
    const piece = buf.toString('latin1', n - (len - segBase), n);
    if (longParts) longParts.push(piece); else longParts = [piece];
  }
}
if (inFd !== 0) closeSync(inFd);

// Flush a trailing word with no following whitespace.
if (len !== 0) {
  if (len <= 4) {
    shortCounts[OFF[len] + code]++;
  } else if (len <= 10) {
    if (hSize >= growAt) grow();
    const k = code * 8 + (len - 5) + 1;
    let idx = (Math.imul(k | 0, 2654435761) ^ Math.imul((k / 4294967296) | 0, 2246822519)) & mask;
    for (;;) {
      const ek = hKeys[idx];
      if (ek === k) { hCounts[idx]++; break; }
      if (ek === 0) { hKeys[idx] = k; hCounts[idx] = 1; hSize++; break; }
      idx = (idx + 1) & mask;
    }
  } else {
    const word = longParts ? longParts.join('') : '';
    longCounts.set(word, (longCounts.get(word) || 0) + 1);
  }
}

// ---- top-10 extraction ----------------------------------------------------
const topWords = [];
const topCounts = [];

function consider(word, count) {
  let pos = topWords.length;
  if (pos === 10) {
    const lc = topCounts[9];
    if (count < lc || (count === lc && word >= topWords[9])) return;
    pos = 9;
  }
  while (pos > 0) {
    const pc = topCounts[pos - 1];
    if (count > pc || (count === pc && word < topWords[pos - 1])) pos--;
    else break;
  }
  topWords.splice(pos, 0, word);
  topCounts.splice(pos, 0, count);
  if (topWords.length > 10) { topWords.length = 10; topCounts.length = 10; }
}

function decode(c, l) {
  const chars = new Array(l);
  for (let i = l - 1; i >= 0; i--) {
    const d = c % 26;
    chars[i] = String.fromCharCode(97 + d);
    c = (c - d) / 26;
  }
  return chars.join('');
}

// Short words first: they tend to hold the highest counts, which raises
// the top-10 threshold early and lets later scans skip decoding.
for (let l = 1; l <= 4; l++) {
  const base = OFF[l];
  const end = base + 26 ** l;
  for (let idx = base; idx < end; idx++) {
    const count = shortCounts[idx];
    if (count !== 0 && (topWords.length < 10 || count >= topCounts[9])) {
      consider(decode(idx - base, l), count);
    }
  }
}
for (let idx = 0; idx < cap; idx++) {
  const k = hKeys[idx];
  if (k !== 0) {
    const count = hCounts[idx];
    if (topWords.length < 10 || count >= topCounts[9]) {
      const key = k - 1;
      const l = 5 + (key % 8);
      consider(decode((key - (l - 5)) / 8, l), count);
    }
  }
}
for (const [word, count] of longCounts) {
  if (topWords.length < 10 || count >= topCounts[9]) consider(word, count);
}

// ---- output ----------------------------------------------------------------
let out = '';
for (let i = 0; i < topWords.length; i++) out += topWords[i] + ' ' + topCounts[i] + '\n';
if (outPath) {
  const fd = openSync(outPath, 'w');
  writeSync(fd, out);
  closeSync(fd);
} else if (out) {
  writeSync(1, out);
}

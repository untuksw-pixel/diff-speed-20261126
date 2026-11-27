// solve.js — a fast drop-in for makefun-diff 1.0.0.
//
// Written from scratch from the rule in the house baseline's vendor/makefun-diff/index.js header (read, not
// copied): lines are cut after every "\n" only; two lines are equal only when their code units match, newline or
// its absence included; the edit script is Myers's greedy search with the common prefix kept, then the common
// suffix of what is left, keeping on each diagonal the path furthest into the old text and taking the deletion
// when a deletion and an insertion reach the same point, never moving past either text's end, pruning no edge
// diagonal, and following every run of equal lines as far as it goes; the first path to reach both ends is the
// script. The patch is then built exactly as that header states.
//
// Speed, without changing a single answer:
//  - lines are interned to small integers (one Map per case), so every comparison in the search is an int
//    comparison and no line string is ever compared twice;
//  - the search runs on one packed typed array per d (x = old lines consumed, UNDEF = no path), with no
//    object allocated per (d, k) step, unlike the reference's linked path components, and no separate V
//    array: each d's array is filled in its own loop and kept as the snapshot the backtrack reads, and the
//    exact script is recovered by replaying the same candidate rule and the same tie-break;
//  - snapshots are Uint16 (x <= N <= 65534 here; Int32 is the fallback for huge inputs) and hold only the
//    reachable diagonals, halving the snapshot memory twice over;
//  - identical texts short-circuit before any tokenising; the common prefix/suffix are trimmed on ints.

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** A text's lines as interned ids, in order; `lines` holds each distinct line string once. */
function tokenize(text, ids, lines) {
  const out = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf('\n', start);
    if (nl < 0) break;
    const s = text.slice(start, nl + 1);
    let id = ids.get(s);
    if (id === undefined) {
      id = lines.length;
      ids.set(s, id);
      lines.push(s);
    }
    out.push(id);
    start = nl + 1;
  }
  if (start < text.length) {
    const s = text.slice(start);
    let id = ids.get(s);
    if (id === undefined) {
      id = lines.length;
      ids.set(s, id);
      lines.push(s);
    }
    out.push(id);
  }
  return out;
}

/**
 * The edit script of a[aLo..aHi) into b[bLo..bHi) as parallel arrays of run kinds and counts, in order.
 * Mirrors the reference exactly: d ascending, k ascending in steps of 2, deletion on a tie, snakes followed
 * as far as they go, the first (d, k) to reach both ends wins; backtracking replays the same candidate rule.
 */
function myersRuns(a, b, aLo, aHi, bLo, bHi) {
  const N = aHi - aLo;
  const M = bHi - bLo;
  const kinds = [];
  const counts = [];
  if (N === 0 && M === 0) return [kinds, counts];
  const maxD = N + M;
  // snaps[d] is V_d as a typed array of length d+1, index (k+d)/2 holding x (old lines consumed, UNDEF = no
  // path); each d's array is filled in its own loop, never copied. Packing only the reachable diagonals
  // halves the snapshot memory. Uint16 halves it again (x <= N <= 65534 here); Int32 is the fallback
  // for huge inputs.
  const use16 = N <= 65534;
  const UNDEF = use16 ? 0xffff : -1;
  const Arr = use16 ? Uint16Array : Int32Array;
  const snaps = [];
  // d = 0: the snake from (0, 0).
  let x = 0;
  while (x < N && x < M && a[aLo + x] === b[bLo + x]) x++;
  snaps.push(new Arr([x]));
  let D = 0;
  let kF = 0;
  let xF = x;
  if (x < N || x < M) {
    outer: for (let d = 1; d <= maxD; d++) {
      const prev = snaps[d - 1];
      const snap = new Arr(d + 1);
      snaps.push(snap);
      // xr is V_{d-1}[k-1], carried from the previous iteration's xa (= V_{d-1}[k+1] there); j indexes
      // V_{d-1}[k+1] in prev, starting at k = -d (diagonal -d+1, prev index 0) and stepping by 2.
      let xr = UNDEF;
      let j = 0;
      let si = 0;
      for (let k = -d; k < d; k += 2, j += 1, si += 1) {
        const xa = prev[j];
        const canR = xr !== UNDEF && xr < N;
        const canA = xa !== UNDEF && xa - 1 - k < M;
        // Branchless tie-break: byDel = canR ? xr : -2, byIns = canA ? xa-1 : -2; deletion wins ties.
        const byDel = canR ? xr : -2;
        const byIns = canA ? xa - 1 : -2;
        const mask = (byDel - byIns) >> 31; // 0 when byDel >= byIns, -1 when byDel < byIns
        let xp = xr + 1 + (mask & (xa - xr - 1));
        if (!canR && !canA) xp = UNDEF;
        if (xp !== UNDEF) {
          let y = xp - k;
          while (xp < N && y < M && a[aLo + xp] === b[bLo + y]) {
            xp++;
            y++;
          }
        }
        snap[si] = xp;
        if (xp !== UNDEF && xp >= N && xp - k >= M) {
          D = d;
          kF = k;
          xF = xp;
          break outer;
        }
        xr = xa;
      }
      // k = d: xa is V_{d-1}[d+1], unreachable, so the insertion is never a candidate.
      {
        const k = d;
        const xa = UNDEF;
        const canR = xr !== UNDEF && xr < N;
        const canA = false;
        const byDel = canR ? xr : -2;
        const byIns = -2;
        const mask = (byDel - byIns) >> 31;
        let xp = xr + 1 + (mask & (xa - xr - 1));
        if (!canR && !canA) xp = UNDEF;
        if (xp !== UNDEF) {
          let y = xp - k;
          while (xp < N && y < M && a[aLo + xp] === b[bLo + y]) {
            xp++;
            y++;
          }
        }
        snap[si] = xp;
        if (xp !== UNDEF && xp >= N && xp - k >= M) {
          D = d;
          kF = k;
          xF = xp;
          break outer;
        }
      }
    }
  }
  // Backtrack from (D, kF), replaying the forward candidate rule on the snapshots.
  let d = D;
  let k = kF;
  x = xF;
  while (d > 0) {
    const snap = snaps[d - 1];
    const iR = (k + d - 2) >> 1;
    const iA = (k + d) >> 1;
    const xr = iR >= 0 && iR < d ? snap[iR] : UNDEF;
    const xa = iA >= 0 && iA < d ? snap[iA] : UNDEF;
    const canR = xr !== UNDEF && xr < N;
    const canA = xa !== UNDEF && xa - 1 - k < M;
    const byDel = canR ? xr : -2;
    const byIns = canA ? xa - 1 : -2;
    let kind;
    let xPrev;
    let xp;
    if (byDel >= byIns) {
      kind = DELETE;
      xPrev = xr;
      xp = xr + 1;
      k = k - 1;
    } else {
      kind = INSERT;
      xPrev = xa;
      xp = xa;
      k = k + 1;
    }
    const snake = x - xp;
    if (snake > 0) {
      kinds.push(KEEP);
      counts.push(snake);
    }
    kinds.push(kind);
    counts.push(1);
    x = xPrev;
    d--;
  }
  if (x > 0) {
    kinds.push(KEEP);
    counts.push(x);
  }
  kinds.reverse();
  counts.reverse();
  // Merge runs of one kind that the backtrack split (zero-length snakes between two edits of a kind).
  let w = 0;
  for (let r = 0; r < kinds.length; r++) {
    if (w > 0 && kinds[w - 1] === kinds[r]) counts[w - 1] += counts[r];
    else {
      kinds[w] = kinds[r];
      counts[w] = counts[r];
      w++;
    }
  }
  kinds.length = w;
  counts.length = w;
  return [kinds, counts];
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? op + line : op + line + '\n%\n';
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldText = input.old;
  const newText = input.new;
  if (oldText === newText) {
    let n = 0;
    for (let i = 0; i < oldText.length; i++) if (oldText.charCodeAt(i) === 10) n++;
    if (oldText.length > 0 && oldText.charCodeAt(oldText.length - 1) !== 10) n++;
    return `makefun-diff/1 old=${n} new=${n} hunks=0 deleted=0 inserted=0\n`;
  }
  const ids = new Map();
  const lines = [];
  const a = tokenize(oldText, ids, lines);
  const b = tokenize(newText, ids, lines);
  const n = a.length;
  const m = b.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const [midKinds, midCounts] = myersRuns(a, b, prefix, n - suffix, prefix, m - suffix);
  const runsK = [];
  const runsC = [];
  if (prefix > 0) {
    runsK.push(KEEP);
    runsC.push(prefix);
  }
  for (let i = 0; i < midKinds.length; i++) {
    runsK.push(midKinds[i]);
    runsC.push(midCounts[i]);
  }
  if (suffix > 0) {
    runsK.push(KEEP);
    runsC.push(suffix);
  }

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < runsK.length; i++) {
    const kind = runsK[i];
    const count = runsC[i];
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes.length > 0 ? changes[changes.length - 1] : undefined;
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DELETE) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // The hunks: change runs at most 2 * 3 kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.length > 0 ? hunks[hunks.length - 1] : undefined;
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', lines[a[at]]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', lines[a[c.o + i]]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', lines[b[c.p + i]]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', lines[a[at]]));
  }
  return out.join('');
}

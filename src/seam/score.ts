import {
  BLANK,
  EVIDENCE_RATIO,
  MISMATCH_LIMIT,
  ROW_KIND_LABEL,
  SEAM_COLS,
  SEAM_OFFSET_MAX,
  SEAM_OFFSET_MIN,
  SEAM_ROWS,
} from './types';
import type { RowKind, SeamBand, SeamScore } from './types';
import type { SeamCloth } from './engine';
import { rightCell } from './engine';

/**
 * 逐行沿缝对看与区间合并。
 *
 * 判定规则（严格按题意）：
 * - 空白格画成缺证，不算相同色，也不计入“能对看的格”；
 * - 一行 256 格里能对看的格少于八成（< 204.8，即 ≤204）→ 整行缺证；
 * - 证据够的一行，错色格超过 8 个（>8，即 ≥9）→ 错纱；否则正常。
 *
 * 区间合并：相邻同类行合成一个区间；缺证行必然把相邻的错纱区间断开
 * （缺证与错纱不同类，合并自然中断）；缝头、缝尾各自成段。
 */

const ROW_NORMAL = 0;
const ROW_MISMATCH = 1;
const ROW_PENDING = 2;
const ROW_KIND_CODE: Record<RowKind, number> = {
  normal: ROW_NORMAL,
  mismatch: ROW_MISMATCH,
  pending: ROW_PENDING,
};

export function rowKindFromCode(code: number): RowKind {
  if (code === ROW_MISMATCH) return 'mismatch';
  if (code === ROW_PENDING) return 'pending';
  return 'normal';
}

const EVIDENCE_THRESHOLD = EVIDENCE_RATIO * SEAM_COLS; // 204.8

/** 对单个档位评分。comparisonCells 输出本次实际重新比对的格数。 */
export function scoreSeam(
  cloth: SeamCloth,
  face: 'front' | 'back',
  move: number,
): SeamScore {
  const rowKinds = new Uint8Array(SEAM_ROWS);
  const bands: SeamBand[] = [];
  let compared = 0;
  let errors = 0;
  let blanks = 0;
  let readyRows = 0;

  for (let y = 0; y < SEAM_ROWS; y += 1) {
    let comparable = 0;
    let mismatch = 0;
    const leftRow = y * SEAM_COLS;

    for (let x = 0; x < SEAM_COLS; x += 1) {
      const value = rightCell(cloth, x, y + move, face);
      if (value === BLANK) {
        blanks += 1;
        continue;
      }
      comparable += 1;
      if (value !== cloth.left[leftRow + x]) mismatch += 1;
    }

    compared += comparable;

    let kind: RowKind;
    if (comparable < EVIDENCE_THRESHOLD) {
      kind = 'pending';
    } else if (mismatch > MISMATCH_LIMIT) {
      kind = 'mismatch';
      readyRows += 1;
    } else {
      kind = 'normal';
      readyRows += 1;
    }
    rowKinds[y] = ROW_KIND_CODE[kind];

    const previous = bands[bands.length - 1];
    if (previous && previous.kind === kind) {
      previous.end = y;
    } else {
      bands.push({ kind, start: y, end: y });
    }
  }

  return { move, compared, errors, blanks, readyRows, bands, rowKinds };
}

/** 只保留需要展示/签认的非正常区间。 */
export function notableBands(score: SeamScore): SeamBand[] {
  return score.bands.filter((band) => band.kind !== 'normal');
}

export function bandText(band: SeamBand): string {
  return `${ROW_KIND_LABEL[band.kind]} · ${band.start}–${band.end} 行`;
}

/**
 * 档位评分缓存：键为 design+face。布面/批次不变时，25 个档位只算一遍，
 * 连续试位（滑杆往返）直接命中缓存，保证每次试位在 250ms 内跟上。
 */
interface CacheEntry {
  face: 'front' | 'back';
  scores: Map<number, SeamScore>;
}

const cache = new WeakMap<SeamCloth, CacheEntry>();

export function getCachedScore(
  cloth: SeamCloth,
  face: 'front' | 'back',
  move: number,
): { score: SeamScore; reused: boolean } {
  let entry = cache.get(cloth);
  if (!entry || entry.face !== face) {
    entry = { face, scores: new Map() };
    cache.set(cloth, entry);
  }
  const hit = entry.scores.get(move);
  if (hit) return { score: hit, reused: true };
  const score = scoreSeam(cloth, face, move);
  entry.scores.set(move, score);
  return { score, reused: false };
}

/** 预计算全部 25 个档位（冷开时后台完成，随后试位全部零计算）。 */
export function precomputeAllScores(
  cloth: SeamCloth,
  face: 'front' | 'back',
): SeamScore[] {
  const result: SeamScore[] = [];
  for (let move = SEAM_OFFSET_MIN; move <= SEAM_OFFSET_MAX; move += 1) {
    result.push(getCachedScore(cloth, face, move).score);
  }
  return result;
}

export function clearSeamCache(cloth: SeamCloth): void {
  cache.delete(cloth);
}

import {
  SEAM_OFFSET_MAX,
  SEAM_OFFSET_MIN,
} from './types';
import type { SeamBand, SeamDesign, SeamFace, SeamSignature } from './types';

/**
 * 接缝签认记录的本地持久化（localStorage 键 seam-signed，与校样台
 * weave-marks 相互独立）。回查时按批次、朝向、位移即可找回原有区间。
 */

const SEAM_KEY = 'seam-signed';

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isDesign(value: unknown): value is SeamDesign {
  return value === 'A' || value === 'B' || value === 'C';
}

function isFace(value: unknown): value is SeamFace {
  return value === 'front' || value === 'back';
}

function normalizeBand(raw: unknown): SeamBand | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const item = raw as Record<string, unknown>;
  if (item.kind !== 'normal' && item.kind !== 'mismatch' && item.kind !== 'pending') {
    return null;
  }
  if (
    typeof item.start !== 'number' ||
    typeof item.end !== 'number' ||
    !Number.isInteger(item.start) ||
    !Number.isInteger(item.end) ||
    item.start < 0 ||
    item.end < item.start
  ) {
    return null;
  }
  return { kind: item.kind, start: item.start, end: item.end };
}

function normalizeSignature(raw: unknown, index: number): SeamSignature | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const item = raw as Record<string, unknown>;
  if (!isDesign(item.design) || !isFace(item.face)) return null;
  if (
    typeof item.move !== 'number' ||
    !Number.isInteger(item.move) ||
    item.move < SEAM_OFFSET_MIN ||
    item.move > SEAM_OFFSET_MAX
  ) {
    return null;
  }
  const bands = Array.isArray(item.bands)
    ? item.bands.map(normalizeBand).filter((b): b is SeamBand => b !== null)
    : [];
  return {
    id: typeof item.id === 'string' && item.id ? item.id : `seam-legacy-${index}`,
    design: item.design,
    face: item.face,
    move: item.move,
    compared: typeof item.compared === 'number' ? item.compared : 0,
    errors: typeof item.errors === 'number' ? item.errors : 0,
    readyRows: typeof item.readyRows === 'number' ? item.readyRows : 0,
    bands,
    signedAt: typeof item.signedAt === 'number' ? item.signedAt : 0,
  };
}

export function loadSignatures(): SeamSignature[] {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(SEAM_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry, index) => normalizeSignature(entry, index))
      .filter((s): s is SeamSignature => s !== null);
  } catch {
    return [];
  }
}

export function persistSignatures(signatures: SeamSignature[]): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(SEAM_KEY, JSON.stringify(signatures));
  } catch {
    // 配额/隐私模式下降级为内存态。
  }
}

export function createSignatureId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `seam-${Date.now()}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

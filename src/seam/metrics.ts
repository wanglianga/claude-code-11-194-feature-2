import type { SeamDesign, SeamFace } from './types';

/**
 * 沿缝检查运行指标（挂到 window.__SEAM_PROOF__，供自动化验收读取）。
 *
 * 题目要求分别记录三段操作的：
 * - 成像等待 imagingWaitMs：从操作触发到对应缝边与区间完整上屏的墙钟耗时；
 * - 重新比对格数 recomparedCells：该次操作实际逐格对看的格数
 *   （命中档位缓存、未重新比对时为 0，并以 reused=true 标明）。
 *
 * 三段操作：
 * 1. cold-open：冷开直接对样；
 * 2. trial：往返试八个相邻档位（逐档记录）；
 * 3. flip / batch-switch：翻右幅并换批。
 */

export type SeamPhase = 'cold-open' | 'trial' | 'flip' | 'batch-switch';

export interface SeamPhaseMetric {
  phase: SeamPhase;
  design: SeamDesign;
  face: SeamFace;
  move: number;
  imagingWaitMs: number;
  recomparedCells: number;
  reused: boolean;
  paintMs: number;
  at: number;
}

export interface SeamLiveSnapshot {
  design: SeamDesign;
  face: SeamFace;
  move: number;
  readyRows: number;
  /** 没有任何证据足够的行：整幅只能留下待核状态。 */
  pendingOnly: boolean;
  bandCount: number;
  painted: boolean;
}

export interface SeamMetricsState extends SeamLiveSnapshot {
  startedAt: number;
  firstReadyMs: number | null;
  pictures: number;
  phases: SeamPhaseMetric[];
}

export interface SeamMetrics {
  readonly app: 'seam-proof-desk';
  readonly version: string;
  readonly startedAt: number;
  firstReadyAt: number | null;
  firstReadyMs: number | null;
  pictures: number;
  phases: SeamPhaseMetric[];
  live: SeamLiveSnapshot | null;
  recordPhase(metric: Omit<SeamPhaseMetric, 'at'>): SeamPhaseMetric;
  markPicture(): void;
  markFirstReady(): void;
  updateLive(patch: SeamLiveSnapshot): void;
  getState(): SeamMetricsState;
  reset(): void;
}

class SeamMetricsImpl implements SeamMetrics {
  readonly app = 'seam-proof-desk' as const;
  readonly version = '1.0.0';
  readonly startedAt = performance.now();
  firstReadyAt: number | null = null;
  firstReadyMs: number | null = null;
  pictures = 0;
  phases: SeamPhaseMetric[] = [];
  live: SeamLiveSnapshot | null = null;

  recordPhase(metric: Omit<SeamPhaseMetric, 'at'>): SeamPhaseMetric {
    const entry: SeamPhaseMetric = { ...metric, at: performance.now() };
    this.phases.push(entry);
    return entry;
  }

  markPicture(): void {
    this.pictures += 1;
  }

  markFirstReady(): void {
    if (this.firstReadyAt !== null) return;
    this.firstReadyAt = performance.now();
    this.firstReadyMs = this.firstReadyAt - this.startedAt;
  }

  updateLive(patch: SeamLiveSnapshot): void {
    this.live = patch;
  }

  getState(): SeamMetricsState {
    return {
      ...(this.live ?? {
        design: 'A',
        face: 'front',
        move: 0,
        readyRows: 0,
        pendingOnly: true,
        bandCount: 0,
        painted: false,
      }),
      startedAt: this.startedAt,
      firstReadyMs: this.firstReadyMs,
      pictures: this.pictures,
      phases: this.phases,
    };
  }

  reset(): void {
    this.firstReadyAt = null;
    this.firstReadyMs = null;
    this.pictures = 0;
    this.phases = [];
    this.live = null;
  }
}

export const seamMetrics: SeamMetrics = new SeamMetricsImpl();

declare global {
  interface Window {
    __SEAM_PROOF__?: SeamMetrics;
  }
}

if (typeof window !== 'undefined') {
  window.__SEAM_PROOF__ = seamMetrics;
}

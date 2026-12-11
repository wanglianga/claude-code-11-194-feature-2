import { BLANK, SEAM_COLS, SEAM_ROWS } from './types';
import type { SeamCloth } from './engine';
import { rightCell } from './engine';

/**
 * 沿缝画布：576×420，左右各 288 像素分别画左幅与右幅，
 * 中间的分界线即缝边。1024 行压缩到 420 像素、256 列压缩到 288 像素，
 * 逐像素取最近格（与复现附件的映射一致），单帧一次 putImageData 提交。
 */

export const SEAM_CANVAS_WIDTH = 576;
export const SEAM_CANVAS_HEIGHT = 420;
const HALF_WIDTH = SEAM_CANVAS_WIDTH / 2;

/** 沿缝检查专用的 8 色纱线调色板。 */
const PALETTE_HEX = [
  '#3b3b52',
  '#bc775e',
  '#e8cc90',
  '#4b7880',
  '#997383',
  '#6f9058',
  '#d7b5a0',
  '#87683f',
];
const RGB = PALETTE_HEX.map((hex) => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const;
});
/** 空白格：浅色底，画成缺证而不是任何纱色。 */
const BLANK_RGB = [245, 241, 237] as const;

/** 区间叠色：错纱偏红、缺证偏琥珀，半透明覆盖在布面上。 */
const TINT: Record<number, [number, number, number]> = {
  1: [200, 67, 55], // mismatch
  2: [176, 138, 52], // pending
};

export interface SeamPaintResult {
  paintMs: number;
  pixels: number;
}

export function paintSeam(
  canvas: HTMLCanvasElement,
  cloth: SeamCloth,
  face: 'front' | 'back',
  move: number,
  rowKinds: Uint8Array,
): SeamPaintResult {
  if (canvas.width !== SEAM_CANVAS_WIDTH) canvas.width = SEAM_CANVAS_WIDTH;
  if (canvas.height !== SEAM_CANVAS_HEIGHT) canvas.height = SEAM_CANVAS_HEIGHT;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D 上下文不可用');

  const image = context.createImageData(SEAM_CANVAS_WIDTH, SEAM_CANVAS_HEIGHT);
  const data = image.data;
  const startedAt = performance.now();

  for (let y = 0; y < SEAM_CANVAS_HEIGHT; y += 1) {
    const row = Math.floor((y * SEAM_ROWS) / SEAM_CANVAS_HEIGHT);
    const kind = rowKinds[row];
    const tint = kind === 0 ? null : TINT[kind];
    for (let x = 0; x < SEAM_CANVAS_WIDTH; x += 1) {
      const col = Math.min(
        SEAM_COLS - 1,
        Math.floor(((x % HALF_WIDTH) * SEAM_COLS) / HALF_WIDTH),
      );
      const isLeft = x < HALF_WIDTH;
      const cell = isLeft
        ? cloth.left[row * SEAM_COLS + col]
        : rightCell(cloth, col, row + move, face);
      const rgb = cell === BLANK ? BLANK_RGB : RGB[cell];
      const offset = (y * SEAM_CANVAS_WIDTH + x) * 4;
      if (tint) {
        // 半透明叠色：70% 原色 + 30% 区间色，缺证/错纱行在两幅上同时可见。
        data[offset] = (rgb[0] * 7 + tint[0] * 3) / 10;
        data[offset + 1] = (rgb[1] * 7 + tint[1] * 3) / 10;
        data[offset + 2] = (rgb[2] * 7 + tint[2] * 3) / 10;
      } else {
        data[offset] = rgb[0];
        data[offset + 1] = rgb[1];
        data[offset + 2] = rgb[2];
      }
      data[offset + 3] = 255;
    }
  }

  context.putImageData(image, 0, 0);

  // 缝边分界线：左幅与右幅之间画一条深色竖线，便于织工对准缝头/缝尾。
  context.fillStyle = 'rgba(38, 36, 56, 0.85)';
  context.fillRect(HALF_WIDTH - 1, 0, 2, SEAM_CANVAS_HEIGHT);

  const paintMs = performance.now() - startedAt;
  return { paintMs, pixels: SEAM_CANVAS_WIDTH * SEAM_CANVAS_HEIGHT };
}

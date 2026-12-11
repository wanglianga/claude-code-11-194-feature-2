import { BLANK, SEAM_COLS, SEAM_ROWS } from './types';
import type { SeamDesign } from './types';

/**
 * 两幅对看布的合成织机记录（全部数据在前端按固定公式生成，无网络依赖，
 * 因此冷开只受脚本解析与首帧成像约束）。
 *
 * 记录坐标系：左上角 (0,0)，行 y 向下、列 x 向右。
 * - 左幅 left：基准纹样，8 个色号循环；
 * - 右幅 rows：按批次带不同位移、缺证带与错纱段；BLANK=255 表示空白。
 *
 * 三批的固定情形（与复现说明一致）：
 * - A：+4 对齐；source 360..374、列 <92 为缺证带，位于 340..391 两小段错纱之间；
 * - B：-7 对齐主体纹样；顶部 160 行、列 <103 覆盖不足，形成缝头缺证；
 * - C：等待再拍，每行 141 列空白（115/256 ≈ 44.9% 可对看 < 80%），整幅缺证。
 */

export interface SeamCloth {
  readonly left: Uint8Array;
  readonly right: Uint8Array;
}

const ALIGN_SHIFT: Record<SeamDesign, number> = { A: 4, B: -7, C: -7 };

/** 生成左幅基准纹样与指定批次的右幅记录。 */
export function buildSeamCloth(design: SeamDesign): SeamCloth {
  const left = new Uint8Array(SEAM_ROWS * SEAM_COLS);
  // B/C 以 twice 为基准；A 直接用 left，省掉一份 26 万格数组的冷开初始化。
  const twice =
    design === 'A' ? null : new Uint8Array(SEAM_ROWS * SEAM_COLS);
  for (let y = 0; y < SEAM_ROWS; y += 1) {
    for (let x = 0; x < SEAM_COLS; x += 1) {
      const base = (x * 19 + y * 13 + (x ^ y) * 5 + Math.floor(y / 43)) % 8;
      const at = y * SEAM_COLS + x;
      left[at] = base;
      if (twice) twice[at] = (base + (x % 19 === 0 ? 1 : 0)) % 8;
    }
  }

  const shift = ALIGN_SHIFT[design];
  const right = new Uint8Array(SEAM_ROWS * SEAM_COLS);
  const base = design === 'A' ? left : (twice as Uint8Array);

  for (let y = 0; y < SEAM_ROWS; y += 1) {
    for (let x = 0; x < SEAM_COLS; x += 1) {
      const source = y - shift;
      const at = y * SEAM_COLS + x;

      // A 的缺证带：source 360..374（对齐 +4 时落在视图行 364..378）左侧 92 列空白。
      const absentBand =
        design === 'A' && source >= 360 && source < 375 && x < 92;
      // C 覆盖不足：每行左 141 列待再拍。
      const absentCover = design === 'C' && x < 141;
      // B 的缝头覆盖不足：前 160 行左侧 103 列。
      const absentHead = design === 'B' && y < 160 && x < 103;
      // A 的错纱段：source 340..391、列 60..74 整体偏一个色号。
      const defect =
        design === 'A' && source >= 340 && source < 392 && x >= 60 && x < 75 ? 1 : 0;

      const outOfRange = source < 0 || source >= SEAM_ROWS;
      // 稀疏缺证：固定散点空白，模拟对看时零星漏拍。
      const sparseBlank = (y + x * 3) % 29 === 0;

      if (outOfRange || sparseBlank || absentBand || absentCover || absentHead) {
        right[at] = BLANK;
      } else {
        right[at] = (base[source * SEAM_COLS + x] + defect) % 8;
      }
    }
  }

  return { left, right };
}

/**
 * 取右幅在视图坐标 (x, y) 处的格值。
 * 反面（从右边翻过来）按物理列左右镜像：视图列 x 读取记录列 W-1-x。
 * y 越界返回空白（缝头/缝尾对看超出右幅范围即缺证）。
 */
export function rightCell(
  cloth: SeamCloth,
  x: number,
  y: number,
  face: 'front' | 'back',
): number {
  if (y < 0 || y >= SEAM_ROWS) return BLANK;
  const column = face === 'back' ? SEAM_COLS - 1 - x : x;
  return cloth.right[y * SEAM_COLS + column];
}

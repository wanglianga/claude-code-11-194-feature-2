/**
 * 沿缝检查的领域常量与类型。
 *
 * 两幅对看区域各有 SEAM_ROWS 行、每行 SEAM_COLS 个格（1024 × 256）。
 * 格值 0..7 为正面色号，BLANK（255）表示空白：空白画成缺证，不算相同色，
 * 也不计入“能对看的格”。
 */

export const SEAM_ROWS = 1024;
export const SEAM_COLS = 256;
export const SEAM_CELLS = SEAM_ROWS * SEAM_COLS;

/** 对位针允许临时挪动的上下 12 行范围。 */
export const SEAM_OFFSET_MIN = -12;
export const SEAM_OFFSET_MAX = 12;

/** 一行内可对看格占比门槛：低于 80% 整行标缺证。 */
export const EVIDENCE_RATIO = 0.8;
/** 证据够的一行，错色格超过该数才标错纱。 */
export const MISMATCH_LIMIT = 8;

/** 空白格标记（与参考织机记录一致，使用 255 表示未拍到/缺证）。 */
export const BLANK = 255;

/** 沿缝检查的三个对样批：A、B 有足够证据，C 等待再拍、覆盖不足。 */
export type SeamDesign = 'A' | 'B' | 'C';
/** 右幅布面：front=正面原样，back=从右边翻过来（左右镜像）。 */
export type SeamFace = 'front' | 'back';

export type RowKind = 'normal' | 'mismatch' | 'pending';

export const ROW_KIND_LABEL: Record<RowKind, string> = {
  normal: '正常',
  mismatch: '错纱',
  pending: '缺证',
};

/** 相邻同类行合并后的区间；缝头与缝尾各自成段。 */
export interface SeamBand {
  kind: RowKind;
  start: number;
  end: number;
}

/** 单个档位的逐行对看结果。 */
export interface SeamScore {
  move: number;
  /** 实际参与对看的格数（空白不计）。 */
  compared: number;
  /** 对看上但颜色不同的格数。 */
  errors: number;
  /** 空白格数（画成缺证，不算相同色）。 */
  blanks: number;
  /** 证据足够（非缺证）的行数；为 0 时整幅只能留下待核状态。 */
  readyRows: number;
  bands: SeamBand[];
  /** 每个行号的判定，供画布叠加与验收逐行核对。 */
  rowKinds: Uint8Array;
}

/** 一次签下的接缝记录。 */
export interface SeamSignature {
  id: string;
  design: SeamDesign;
  face: SeamFace;
  move: number;
  compared: number;
  errors: number;
  readyRows: number;
  bands: SeamBand[];
  signedAt: number;
}

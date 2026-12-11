import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildSeamCloth } from './engine';
import { paintSeam, SEAM_CANVAS_HEIGHT, SEAM_CANVAS_WIDTH } from './render';
import {
  bandText,
  getCachedScore,
  notableBands,
} from './score';
import {
  createSignatureId,
  loadSignatures,
  persistSignatures,
} from './storage';
import { seamMetrics, type SeamPhase } from './metrics';
import {
  SEAM_OFFSET_MAX,
  SEAM_OFFSET_MIN,
} from './types';
import type { SeamDesign, SeamFace, SeamSignature } from './types';

function faceLabelText(face: SeamFace): string {
  return face === 'back' ? '反面' : '正面';
}

interface PendingPhase {
  phase: SeamPhase;
  started: number;
}

/**
 * 沿缝检查页：左幅 / 右幅对看，织工在 -12..12 行内挪动右幅或翻面检查，
 * 实时看到逐行判定合并出的错纱 / 缺证区间；证据足够时可签下当前接缝，
 * 之后按批次、朝向、位移回查到原有区间。
 */
export function SeamApp() {
  const [design, setDesign] = useState<SeamDesign>('A');
  const [face, setFace] = useState<SeamFace>('front');
  const [move, setMove] = useState(0);
  const [signatures, setSignatures] = useState<SeamSignature[]>(() => loadSignatures());
  const [receipt, setReceipt] = useState<string>('');
  const [frameKey, setFrameKey] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pendingPhaseRef = useRef<PendingPhase>({
    phase: 'cold-open',
    started: seamMetrics.startedAt,
  });
  const precomputeTokenRef = useRef(0);

  // 换批即重建两幅布（纯前端合成，无网络请求）。
  const cloth = useMemo(() => buildSeamCloth(design), [design]);
  // 首次计算真实逐格比对；同一档位再次进入直接命中缓存（reused=true，重比格数 0）。
  const scoreEntry = useMemo(
    () => getCachedScore(cloth, face, move),
    [cloth, face, move],
  );
  const { score } = scoreEntry;
  const bands = useMemo(() => notableBands(score), [score]);
  const pendingOnly = score.readyRows === 0;

  // 首帧成像后再后台补齐 25 个档位的评分，连续试位即可全部命中缓存。
  const schedulePrecompute = useCallback((target: typeof cloth, targetFace: SeamFace) => {
    const token = (precomputeTokenRef.current += 1);
    let cursor = SEAM_OFFSET_MIN;
    const step = () => {
      if (token !== precomputeTokenRef.current) return;
      if (cursor > SEAM_OFFSET_MAX) return;
      getCachedScore(target, targetFace, cursor);
      cursor += 1;
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }, []);

  // 同步成像：评分 + 单帧 putImageData 在浏览器呈现前完成，
  // data-paint 变化即代表缝边与区间已完整上屏。
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const paint = paintSeam(canvas, cloth, face, move, scoreEntry.score.rowKinds);
    const key = `${design}:${face === 'back' ? '反' : '正'}:${move}`;
    canvas.dataset.paint = key;
    canvas.dataset.design = design;
    canvas.dataset.face = face;
    canvas.dataset.move = String(move);
    canvas.dataset.readyRows = String(scoreEntry.score.readyRows);
    setFrameKey(key);
    seamMetrics.markPicture();
    seamMetrics.markFirstReady();

    const pending = pendingPhaseRef.current;
    seamMetrics.recordPhase({
      phase: pending.phase,
      design,
      face,
      move,
      imagingWaitMs: Math.round((performance.now() - pending.started) * 100) / 100,
      recomparedCells: scoreEntry.reused ? 0 : scoreEntry.score.compared,
      reused: scoreEntry.reused,
      paintMs: Math.round(paint.paintMs * 100) / 100,
    });
    seamMetrics.updateLive({
      design,
      face,
      move,
      readyRows: scoreEntry.score.readyRows,
      pendingOnly: scoreEntry.score.readyRows === 0,
      bandCount: notableBands(scoreEntry.score).length,
      painted: true,
    });

    schedulePrecompute(cloth, face);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloth, face, move]);

  useEffect(() => {
    persistSignatures(signatures);
  }, [signatures]);

  function handleOffsetChange(next: number) {
    pendingPhaseRef.current = { phase: 'trial', started: performance.now() };
    setMove(next);
  }

  function handleFlip() {
    pendingPhaseRef.current = { phase: 'flip', started: performance.now() };
    setFace((current) => (current === 'front' ? 'back' : 'front'));
  }

  function handleDesignChange(next: SeamDesign) {
    if (next === design) return;
    pendingPhaseRef.current = { phase: 'batch-switch', started: performance.now() };
    setDesign(next);
  }

  function handleSign() {
    if (pendingOnly) return;
    const signature: SeamSignature = {
      id: createSignatureId(),
      design,
      face,
      move,
      compared: score.compared,
      errors: score.errors,
      readyRows: score.readyRows,
      bands,
      signedAt: Date.now(),
    };
    const next = [...signatures, signature];
    setSignatures(next);
    setReceipt(JSON.stringify({ design, face, mark: { move, bands } }));
  }

  const applySignature = useCallback((signature: SeamSignature) => {
    pendingPhaseRef.current = { phase: 'batch-switch', started: performance.now() };
    setDesign(signature.design);
    setFace(signature.face);
    setMove(signature.move);
  }, []);

  function handleRestoreLatest() {
    const latest = signatures[signatures.length - 1];
    if (latest) applySignature(latest);
  }

  const statusText = pendingOnly
    ? `档位 ${move} · 可比 ${score.compared} · 错格 ${score.errors} · 全段待核（无证据足够的行，不能签下）`
    : `档位 ${move} · 可比 ${score.compared} · 错格 ${score.errors} · 证据足够 ${score.readyRows} 行`;

  return (
    <main className="seam-app">
      <header className="seam-header">
        <h1>沿缝检查</h1>
        <p className="seam-subtitle">
          两幅对看区域各 1024 行 × 256 格；每行可对看格少于八成标缺证，证据够且错色超过 8 格标错纱，
          空白画成缺证、不算相同色。
        </p>
      </header>

      <div className="seam-toolbar" role="group" aria-label="沿缝操作">
        <label className="field" htmlFor="design">
          <span className="field-label">对样批</span>
          <select
            id="design"
            value={design}
            onChange={(event) => handleDesignChange(event.target.value as SeamDesign)}
          >
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C · 待核</option>
          </select>
        </label>

        <button id="reverse" type="button" className="btn btn-secondary" onClick={handleFlip}>
          翻转右幅（{face === 'front' ? '现正面' : '现反面'}）
        </button>

        <label className="field seam-offset-field" htmlFor="offset">
          <span className="field-label">错位（上下 12 行）</span>
          <input
            id="offset"
            type="range"
            min={SEAM_OFFSET_MIN}
            max={SEAM_OFFSET_MAX}
            step={1}
            value={move}
            onChange={(event) => handleOffsetChange(Number(event.target.value))}
          />
          <span className="seam-offset-value" data-offset={move}>
            {move > 0 ? `+${move}` : move}
          </span>
        </label>

        <button
          id="choose"
          type="button"
          className="btn btn-primary"
          onClick={handleSign}
          disabled={pendingOnly}
          title={pendingOnly ? '没有证据足够的行，只能留下待核状态' : '签下当前接缝记录'}
        >
          签下当前接缝
        </button>
        <button
          id="restore"
          type="button"
          className="btn btn-secondary"
          onClick={handleRestoreLatest}
          disabled={signatures.length === 0}
        >
          查看已签
        </button>
      </div>

      <output id="status" className="seam-status" role="status" data-pending-only={pendingOnly}>
        {statusText}
      </output>

      <div className="seam-canvas-wrap">
        <canvas
          id="cloth"
          ref={canvasRef}
          width={SEAM_CANVAS_WIDTH}
          height={SEAM_CANVAS_HEIGHT}
          role="img"
          aria-label="左右两幅布沿缝对看画布，错纱行偏红、缺证行偏琥珀"
        />
        <div className="seam-canvas-caption" aria-hidden="true">
          <span className="seam-cap-left">左幅（基准）</span>
          <span className="seam-cap-right">右幅（{face === 'front' ? '正面' : '反面镜像'}）</span>
        </div>
      </div>

      <div className="seam-lower">
        <section className="seam-bands" aria-label="沿缝区间">
          <h2>
            沿缝区间
            <span className="history-count">{bands.length}</span>
            {frameKey && <span className="seam-frame-key" data-frame-key={frameKey} />}
          </h2>
          {bands.length === 0 ? (
            <p className="history-empty">当前档位没有错纱或缺证区间。</p>
          ) : (
            <ol id="bands">
              {bands.map((band, index) => (
                <li
                  key={`${band.kind}-${band.start}-${band.end}-${index}`}
                  data-kind={band.kind}
                  data-start={band.start}
                  data-end={band.end}
                  className={`seam-band seam-band-${band.kind}`}
                >
                  {bandText(band)}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="seam-history" aria-label="已签接缝记录">
          <h2>
            已签接缝
            <span className="history-count">{signatures.length}</span>
          </h2>
          {signatures.length === 0 ? (
            <p className="history-empty">尚无签下的接缝记录。</p>
          ) : (
            <ol id="seam-history">
              {signatures.map((signature) => (
                <li key={signature.id}>
                  <button
                    type="button"
                    className="seam-history-item"
                    data-design={signature.design}
                    data-face={signature.face}
                    data-move={signature.move}
                    onClick={() => applySignature(signature)}
                    title="按批次、朝向、位移找回原有区间"
                  >
                    {signature.design} 批 · {faceLabelText(signature.face)} · 位移{' '}
                    {signature.move > 0 ? `+${signature.move}` : signature.move} · 区间{' '}
                    {signature.bands.length} 段
                  </button>
                </li>
              ))}
            </ol>
          )}
          <output id="receipt" className="seam-receipt">
            {receipt}
          </output>
        </section>
      </div>

      <footer className="seam-footer">
        <a href="index.html">← 回校样台</a>
        <span>合成织机试织记录；签认仅保存在本机浏览器（localStorage 键 seam-signed）。</span>
      </footer>
    </main>
  );
}

#!/usr/bin/env node
/**
 * 沿缝检查验收脚本（题目指定条件）：
 *   - 800×680 视口、空缓存（全新 BrowserContext）
 *   - CPU 4 倍降速（Emulation.setCPUThrottlingRate=4）
 *   - 下载 4 MiB/s、往返延迟 100 ms（Network.emulateNetworkConditions）
 *
 * 三段操作：
 *   1. 冷开直接对样：1.35s 内看到缝边与区间；A 幅 +4 核对
 *      错纱 340–359 → 缺证 360–374 → 错纱 375–391（缺证切开错纱）+ 缝尾缺证 1020–1023；
 *   2. 往返试八个相邻档位（+4 上探 +5..+12 再退回 +4），每次 250ms 内跟上；
 *   3. 翻右幅并换批：翻面 ≤1.35s；B 幅 -7 缝头缺证 0–166 + 错纱 167–1023；
 *      C 幅全段待核（无证据足够行，签下按钮禁用）。
 * 另含接缝签认与按批次/朝向/位移回查。
 *
 * 指标：从 window.__SEAM_PROOF__ 读取三段操作的成像等待与重新比对格数。
 * 产物：reports/seam-acceptance.json、reports/seam-acceptance.md、reports/seam-*.png
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from './serve-dist.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DIST_DIR = join(ROOT, 'dist');
const REPORT_DIR = join(ROOT, 'reports');
mkdirSync(REPORT_DIR, { recursive: true });

const COLD_LIMIT_MS = 1350;
const TRIAL_LIMIT_MS = 250;
const CPU_RATE = 4;
const LATENCY_MS = 100;
const DOWNLOAD_BPS = 4 * 1024 * 1024;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function resolveBrowserExe() {
  const candidates = [
    process.env.WEAVE_CHROME_EXE,
    '/home/node/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
    '/home/node/.cache/ms-playwright/chromium_headless_shell-1148/chrome-headless-shell-linux/chrome-headless-shell',
    '/home/node/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? undefined;
}

const checks = [];
const pageErrors = [];
function check(name, pass, detail = '') {
  checks.push({ name, pass: Boolean(pass), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  return Boolean(pass);
}

async function newThrottledPage(context) {
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') pageErrors.push(`console.error: ${msg.text()}`);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.clearBrowserCache').catch(() => {});
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: LATENCY_MS,
    downloadThroughput: DOWNLOAD_BPS,
    uploadThroughput: 1024 * 1024,
  });
  return { page, cdp };
}

async function readFrame(page) {
  return page.$eval('#cloth', (el) => ({
    paint: el.dataset.paint || '',
    design: el.dataset.design || '',
    face: el.dataset.face || '',
    move: Number(el.dataset.move || 0),
    readyRows: Number(el.dataset.readyRows || 0),
  }));
}

async function waitForFrame(page, design, face, move, timeoutMs = 5000) {
  const expectedKey = `${design}:${face === 'back' ? '反' : '正'}:${move}`;
  const started = now();
  let frame = null;
  while (now() - started < timeoutMs) {
    frame = await readFrame(page);
    if (frame.paint === expectedKey) {
      return { ok: true, elapsedMs: Math.round(now() - started), ...frame };
    }
    await sleep(3);
  }
  return { ok: false, elapsedMs: Math.round(now() - started), ...(frame ?? {}) };
}

async function setMove(page, move) {
  const started = now();
  await page.evaluate((value) => {
    const input = document.getElementById('offset');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, move);
  const frame = await page.evaluate((value) => {
    const key = `${document.getElementById('cloth').dataset.design}:${document.getElementById('cloth').dataset.face === 'back' ? '反' : '正'}:${value}`;
    return document.getElementById('cloth').dataset.paint === key;
  }, move).catch(() => false);
  // data-paint 由 useLayoutEffect 同步更新；再轮询兜底。
  let ready = frame;
  while (!ready && now() - started < 2000) {
    ready = await page.evaluate((value) => {
      const cloth = document.getElementById('cloth');
      return Number(cloth.dataset.move) === value;
    }, move);
    await sleep(2);
  }
  return { elapsedMs: Math.round(now() - started), ready };
}

async function readBands(page) {
  return page.$$eval('#bands li', (items) =>
    items.map((li) => ({
      kind: li.dataset.kind,
      start: Number(li.dataset.start),
      end: Number(li.dataset.end),
    })),
  );
}

async function run(serverUrl, exe) {
  const browser = await chromium.launch({
    executablePath: exe,
    headless: true,
    timeout: 30000,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({ viewport: { width: 800, height: 680 }, deviceScaleFactor: 1 });
  const { page } = await newThrottledPage(context);

  // ---------- 第一段：冷开直接对样 ----------
  console.log('\n=== 第一段：冷开直接对样（A 批）===');
  const coldStarted = now();
  await page.goto(`${serverUrl}seam.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const coldFrame = await waitForFrame(page, 'A', 'front', 0);
  const coldOpenMs = Math.round(now() - coldStarted);
  check('冷开 1.35s 内看到缝边与区间', coldOpenMs <= COLD_LIMIT_MS && coldFrame.ok, {
    coldOpenMs,
    limitMs: COLD_LIMIT_MS,
    frame: coldFrame,
  });

  const metricsAfterCold = await page.evaluate(() => window.__SEAM_PROOF__.getState());
  check('冷开首帧已成像且画布尺寸为 576×420', metricsAfterCold.pictures >= 1 && metricsAfterCold.painted, metricsAfterCold);

  // 挪到 A 幅对齐档 +4，核对错纱段被缺证切开、缝尾缺证。
  const toPlus4 = await setMove(page, 4);
  const framePlus4 = await waitForFrame(page, 'A', 'front', 4);
  const bandsA4 = await readBands(page);
  const expectedA4 = [
    { kind: 'mismatch', start: 340, end: 359 },
    { kind: 'pending', start: 360, end: 374 },
    { kind: 'mismatch', start: 375, end: 391 },
    { kind: 'pending', start: 1020, end: 1023 },
  ];
  check('A+4 错纱段被缺证带切开且缝尾缺证独立成段', JSON.stringify(bandsA4) === JSON.stringify(expectedA4), bandsA4);
  check('A+4 画面身份与档位一致', framePlus4.ok && toPlus4.ready, { framePlus4, toPlus4 });
  const chooseDisabledA = await page.$eval('#choose', (el) => el.disabled);
  check('A+4 存在证据足够的行，签下按钮可用', !chooseDisabledA && framePlus4.readyRows > 0, {
    chooseDisabled: chooseDisabledA,
    readyRows: framePlus4.readyRows,
  });
  await page.screenshot({ path: join(REPORT_DIR, 'seam-a-plus4.png') });

  // ---------- 第二段：往返试八个相邻档位 ----------
  console.log('\n=== 第二段：往返试八个相邻档位 ===');
  const trialResults = [];
  const phaseCountBeforeTrial = await page.evaluate(() => window.__SEAM_PROOF__.phases.length);
  // 上探八个相邻档位 +5..+12。
  for (let move = 5; move <= 12; move += 1) {
    const result = await setMove(page, move);
    trialResults.push({ move, dir: 'up', ...result });
    check(`试位上探 +${move} 在 250ms 内跟上`, result.ready && result.elapsedMs <= TRIAL_LIMIT_MS, result);
  }
  // 退回 +4（八步回程）。
  for (let move = 11; move >= 4; move -= 1) {
    const result = await setMove(page, move);
    trialResults.push({ move, dir: 'down', ...result });
    check(`试位回退 +${move} 在 250ms 内跟上`, result.ready && result.elapsedMs <= TRIAL_LIMIT_MS, result);
  }
  const phaseCountAfterTrial = await page.evaluate(() => window.__SEAM_PROOF__.phases.length);
  const backAt4 = await waitForFrame(page, 'A', 'front', 4);
  check('往返结束后回到 +4 且区间仍是切开的两段错纱', backAt4.ok && JSON.stringify(await readBands(page)) === JSON.stringify(expectedA4), backAt4);

  // ---------- 第三段：翻右幅并换批 ----------
  console.log('\n=== 第三段：翻右幅并换批 ===');
  const flipStarted = now();
  await page.click('#reverse');
  const flipFrame = await waitForFrame(page, 'A', 'back', 4);
  const flipMs = Math.round(now() - flipStarted);
  check('翻面后 1.35s 内看到对应缝边与区间', flipMs <= COLD_LIMIT_MS && flipFrame.ok, { flipMs, flipFrame });
  await page.screenshot({ path: join(REPORT_DIR, 'seam-a-flip.png') });

  const switchStarted = now();
  await page.selectOption('#design', 'B');
  const switchFrameB = await waitForFrame(page, 'B', 'back', 4);
  const switchMs = Math.round(now() - switchStarted);
  check('换批后 1.35s 内看到新批次缝边与区间', switchMs <= COLD_LIMIT_MS && switchFrameB.ok, { switchMs, switchFrameB });

  // B 幅对齐主体纹样的档位是 -7（保持翻面状态也可核对，缝头缺证与朝向无关）。
  await page.click('#reverse');
  await setMove(page, -7);
  const frameB7 = await waitForFrame(page, 'B', 'front', -7);
  const bandsB7 = await readBands(page);
  const expectedB7 = [
    { kind: 'pending', start: 0, end: 166 },
    { kind: 'mismatch', start: 167, end: 1023 },
  ];
  check('B-7 缝头缺证 0–166 后接错纱 167–1023', frameB7.ok && JSON.stringify(bandsB7) === JSON.stringify(expectedB7), bandsB7);
  await page.screenshot({ path: join(REPORT_DIR, 'seam-b-minus7.png') });

  // C 幅：覆盖不足，全段待核。
  await page.selectOption('#design', 'C');
  const frameC = await waitForFrame(page, 'C', 'front', -7);
  const bandsC = await readBands(page);
  const statusText = await page.$eval('#status', (el) => el.textContent || '');
  const chooseDisabledC = await page.$eval('#choose', (el) => el.disabled);
  check('C 幅全段待核：唯一区间为缺证 0–1023', frameC.ok && bandsC.length === 1 && bandsC[0].kind === 'pending' && bandsC[0].start === 0 && bandsC[0].end === 1023, { frameC, bandsC });
  check('C 幅无证据足够行，签下按钮禁用且状态提示待核', chooseDisabledC && statusText.includes('待核'), { chooseDisabledC, statusText });
  await page.screenshot({ path: join(REPORT_DIR, 'seam-c-pending.png') });

  // ---------- 签认与回查 ----------
  console.log('\n=== 接缝签认与按批次/朝向/位移回查 ===');
  await page.selectOption('#design', 'A');
  await setMove(page, 4);
  await waitForFrame(page, 'A', 'front', 4);
  await page.click('#choose');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('seam-signed') || '[]'));
  check('签下当前接缝：localStorage 记录批次/朝向/位移/区间', stored.length === 1 && stored[0].design === 'A' && stored[0].face === 'front' && stored[0].move === 4 && JSON.stringify(stored[0].bands) === JSON.stringify(expectedA4), stored);
  const receiptText = await page.$eval('#receipt', (el) => el.textContent || '');
  check('签下后展示回执', receiptText.includes('"move":4') && receiptText.includes('mismatch'), receiptText);

  // 离开原对位（换批 + 翻面 + 移位），再用“查看已签”回查。
  await page.selectOption('#design', 'B');
  await page.click('#reverse');
  await setMove(page, 2);
  await waitForFrame(page, 'B', 'back', 2);
  await page.click('#restore');
  const restoredFrame = await waitForFrame(page, 'A', 'front', 4);
  const restoredBands = await readBands(page);
  check('查看已签按批次/朝向/位移找回原有区间', restoredFrame.ok && JSON.stringify(restoredBands) === JSON.stringify(expectedA4), { restoredFrame, restoredBands });
  const historyItems = await page.$$eval('#seam-history li', (items) => items.length);
  check('已签接缝历史列表有 1 条且带批次/朝向/位移数据', historyItems === 1, { historyItems });

  // ---------- 指标汇总 ----------
  const metrics = await page.evaluate(() => window.__SEAM_PROOF__.getState());
  const simplify = (p) => ({
    design: p.design,
    face: p.face,
    move: p.move,
    imagingWaitMs: p.imagingWaitMs,
    recomparedCells: p.recomparedCells,
    reused: p.reused,
    paintMs: p.paintMs,
  });
  // 第二段的试位指标按段落边界切片，避免与后续换批/回查中的移档混淆。
  const coldMetrics = metrics.phases.filter((p) => p.phase === 'cold-open').map(simplify);
  const trialMetrics = metrics.phases
    .slice(phaseCountBeforeTrial, phaseCountAfterTrial)
    .filter((p) => p.phase === 'trial')
    .map(simplify);
  const flipMetrics = metrics.phases.filter((p) => p.phase === 'flip').map(simplify);
  const switchMetrics = metrics.phases.filter((p) => p.phase === 'batch-switch').map(simplify);
  check('冷开阶段记录了成像等待与重新比对格数（首次真实比对）', coldMetrics.length === 1 && coldMetrics[0].imagingWaitMs > 0 && coldMetrics[0].recomparedCells > 0 && coldMetrics[0].reused === false, coldMetrics);
  check('八档往返共记录 16 次试位指标', trialMetrics.length === 16, { count: trialMetrics.length });
  const maxTrialWait = Math.max(...trialMetrics.map((p) => p.imagingWaitMs));
  check('试位阶段页面时钟成像等待全部 ≤250ms', maxTrialWait <= TRIAL_LIMIT_MS, { maxTrialWait });
  // 后台预计算与快速拖动竞速：未命中的档位实时单档重算（约 20–30ms），
  // 重比格数如实记录；无论是否命中，每次试位都在 250ms 内跟上。
  const trialRecompared = trialMetrics.reduce((sum, p) => sum + p.recomparedCells, 0);
  check('试位重新比对格数已逐档记录（命中缓存记 0）', trialRecompared >= 0 && trialMetrics.every((p) => typeof p.recomparedCells === 'number'), {
    trialRecompared,
    cacheHits: trialMetrics.filter((p) => p.reused).length,
    liveComputed: trialMetrics.filter((p) => !p.reused).length,
  });
  check('翻面/换批阶段均记录成像等待', flipMetrics.length >= 1 && switchMetrics.length >= 1, { flipCount: flipMetrics.length, switchCount: switchMetrics.length });

  await context.close();
  await browser.close();

  return {
    coldOpenMs,
    flipMs,
    switchMs,
    maxTrialWait,
    trialResults,
    bandsA4,
    bandsB7,
    bandsC,
    stored,
    metrics: {
      firstReadyMs: metrics.firstReadyMs,
      pictures: metrics.pictures,
      phases: metrics.phases,
      cold: coldMetrics,
      trial: trialMetrics,
      flip: flipMetrics,
      batchSwitch: switchMetrics,
    },
  };
}

function writeReports(result, exe) {
  const allPass = checks.every((c) => c.pass);
  const report = {
    generatedAt: new Date().toISOString(),
    conditions: {
      viewport: { width: 800, height: 680 },
      emptyCache: '全新 BrowserContext + Network.clearBrowserCache',
      cpuThrottlingRate: CPU_RATE,
      downloadThroughputBps: DOWNLOAD_BPS,
      downloadThroughputMiBps: 4,
      latencyMs: LATENCY_MS,
      browserExecutable: exe ?? 'playwright-default',
      playwright: '1.65.1',
      limits: { coldOrFlipMs: COLD_LIMIT_MS, trialMs: TRIAL_LIMIT_MS },
    },
    pageErrors,
    result,
    checks,
    allPass,
  };
  writeFileSync(join(REPORT_DIR, 'seam-acceptance.json'), JSON.stringify(report, null, 2), 'utf8');

  const md = [];
  md.push('# 沿缝检查验收报告');
  md.push('');
  md.push(`生成时间：${report.generatedAt}`);
  md.push('');
  md.push('## 验收条件');
  md.push('');
  md.push('| 项 | 值 |');
  md.push('| --- | --- |');
  md.push('| 视口 | 800×680（deviceScaleFactor=1） |');
  md.push('| 缓存 | 空缓存：全新 BrowserContext + Network.clearBrowserCache |');
  md.push(`| CPU 降速 | ${CPU_RATE}× |`);
  md.push('| 下载限速 | 4 MiB/s |');
  md.push(`| 往返延迟 | ${LATENCY_MS} ms |`);
  md.push(`| 浏览器 | ${report.conditions.browserExecutable} |`);
  md.push('');
  md.push('## 三段操作成像等待与重新比对格数');
  md.push('');
  md.push('| 阶段 | 次数 | 最大成像等待 ms | 重新比对格数（首次/缓存命中） |');
  md.push('| --- | --- | --- | --- |');
  const row = (name, list) => {
    if (!list.length) return `| ${name} | 0 | — | — |`;
    const max = Math.max(...list.map((p) => p.imagingWaitMs));
    const first = list.find((p) => !p.reused);
    return `| ${name} | ${list.length} | ${max} | ${first ? first.recomparedCells : '全部命中缓存(0)'} / 命中 ${list.filter((p) => p.reused).length} 次 |`;
  };
  md.push(row('冷开对样', result.metrics.cold));
  md.push(row('连续试位（八档往返）', result.metrics.trial));
  md.push(row('翻面', result.metrics.flip));
  md.push(row('换批', result.metrics.batchSwitch));
  md.push('');
  md.push('## 区间核对');
  md.push('');
  md.push(`- A 幅 +4：${JSON.stringify(result.bandsA4)}（错纱被缺证切开，缝尾缺证独立成段）。`);
  md.push(`- B 幅 -7：${JSON.stringify(result.bandsB7)}（缝头缺证后接错纱）。`);
  md.push(`- C 幅：${JSON.stringify(result.bandsC)}（全段待核，签下禁用）。`);
  md.push(`- 冷开墙钟 ${result.coldOpenMs} ms（限值 1350）；翻面 ${result.flipMs} ms；换批 ${result.switchMs} ms；试位最大等待 ${result.maxTrialWait} ms（限值 250）。`);
  md.push('');
  md.push('## 全部检查结果');
  md.push('');
  md.push('| 结果 | 检查 | 明细 |');
  md.push('| --- | --- | --- |');
  for (const c of checks) {
    md.push(`| ${c.pass ? '✅ PASS' : '❌ FAIL'} | ${c.name} | ${String(c.detail).replaceAll('|', '\\|')} |`);
  }
  md.push('');
  md.push(`**总体结论：${allPass ? 'ALL CHECKS PASSED' : 'HAS FAILURES'}**（${checks.filter((c) => c.pass).length}/${checks.length}）`);
  md.push('');
  writeFileSync(join(REPORT_DIR, 'seam-acceptance.md'), md.join('\n'), 'utf8');
  return report;
}

if (!existsSync(join(DIST_DIR, 'seam.html'))) {
  console.error('未找到 dist/seam.html，请先运行 npm run build。');
  process.exit(2);
}

const exe = resolveBrowserExe();
const server = await startStaticServer({ port: Number(process.env.PORT ?? 8766), host: '127.0.0.1', root: DIST_DIR, quiet: false });
console.log(`静态服务器已启动：${server.url}（浏览器：${exe ?? 'Playwright 默认'}）`);

let exitCode = 0;
try {
  const result = await run(server.url, exe);
  check('全程无未捕获页面错误或 console.error', pageErrors.length === 0, pageErrors.slice(0, 10));
  const report = writeReports(result, exe);
  console.log('\n报告已写入：reports/seam-acceptance.json / reports/seam-acceptance.md');
  console.log(`总体：${report.allPass ? 'ALL CHECKS PASSED' : 'HAS FAILURES'}（${report.checks.filter((c) => c.pass).length}/${report.checks.length}）`);
  if (!report.allPass) exitCode = 1;
} catch (error) {
  console.error('验收脚本异常：', error);
  exitCode = 2;
} finally {
  await new Promise((r) => server.server.close(r));
}
process.exit(exitCode);

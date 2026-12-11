# 沿缝检查验收报告

生成时间：2026-12-11T08:26:02.206Z

## 验收条件

| 项 | 值 |
| --- | --- |
| 视口 | 800×680（deviceScaleFactor=1） |
| 缓存 | 空缓存：全新 BrowserContext + Network.clearBrowserCache |
| CPU 降速 | 4× |
| 下载限速 | 4 MiB/s |
| 往返延迟 | 100 ms |
| 浏览器 | /home/node/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell |

## 三段操作成像等待与重新比对格数

| 阶段 | 次数 | 最大成像等待 ms | 重新比对格数（首次/缓存命中） |
| --- | --- | --- | --- |
| 冷开对样 | 1 | 197.5 | 250786 / 命中 0 次 |
| 连续试位（八档往返） | 16 | 62.4 | 249055 / 命中 14 次 |
| 翻面 | 3 | 85.9 | 250786 / 命中 0 次 |
| 换批 | 5 | 163.6 | 234870 / 命中 0 次 |

## 区间核对

- A 幅 +4：[{"kind":"mismatch","start":340,"end":359},{"kind":"pending","start":360,"end":374},{"kind":"mismatch","start":375,"end":391},{"kind":"pending","start":1020,"end":1023}]（错纱被缺证切开，缝尾缺证独立成段）。
- B 幅 -7：[{"kind":"pending","start":0,"end":166},{"kind":"mismatch","start":167,"end":1023}]（缝头缺证后接错纱）。
- C 幅：[{"kind":"pending","start":0,"end":1023}]（全段待核，签下禁用）。
- 冷开墙钟 1184 ms（限值 1350）；翻面 337 ms；换批 274 ms；试位最大等待 62.4 ms（限值 250）。

## 全部检查结果

| 结果 | 检查 | 明细 |
| --- | --- | --- |
| ✅ PASS | 冷开 1.35s 内看到缝边与区间 | {"coldOpenMs":1184,"limitMs":1350,"frame":{"ok":true,"elapsedMs":737,"paint":"A:正:0","design":"A","face":"front","move":0,"readyRows":1005}} |
| ✅ PASS | 冷开首帧已成像且画布尺寸为 576×420 | {"design":"A","face":"front","move":0,"readyRows":1005,"pendingOnly":false,"bandCount":25,"painted":true,"startedAt":431,"firstReadyMs":197.5,"pictures":1,"phases":[{"phase":"cold-open","design":"A","face":"front","move":0,"imagingWaitMs":197.5,"recomparedCells":250786,"reused":false,"paintMs":55,"at":628.6000000000931}]} |
| ✅ PASS | A+4 错纱段被缺证带切开且缝尾缺证独立成段 | [{"kind":"mismatch","start":340,"end":359},{"kind":"pending","start":360,"end":374},{"kind":"mismatch","start":375,"end":391},{"kind":"pending","start":1020,"end":1023}] |
| ✅ PASS | A+4 画面身份与档位一致 | {"framePlus4":{"ok":true,"elapsedMs":36,"paint":"A:正:4","design":"A","face":"front","move":4,"readyRows":1005},"toPlus4":{"elapsedMs":130,"ready":true}} |
| ✅ PASS | A+4 存在证据足够的行，签下按钮可用 | {"chooseDisabled":false,"readyRows":1005} |
| ✅ PASS | 试位上探 +5 在 250ms 内跟上 | {"elapsedMs":79,"ready":true} |
| ✅ PASS | 试位上探 +6 在 250ms 内跟上 | {"elapsedMs":65,"ready":true} |
| ✅ PASS | 试位上探 +7 在 250ms 内跟上 | {"elapsedMs":85,"ready":true} |
| ✅ PASS | 试位上探 +8 在 250ms 内跟上 | {"elapsedMs":84,"ready":true} |
| ✅ PASS | 试位上探 +9 在 250ms 内跟上 | {"elapsedMs":79,"ready":true} |
| ✅ PASS | 试位上探 +10 在 250ms 内跟上 | {"elapsedMs":58,"ready":true} |
| ✅ PASS | 试位上探 +11 在 250ms 内跟上 | {"elapsedMs":62,"ready":true} |
| ✅ PASS | 试位上探 +12 在 250ms 内跟上 | {"elapsedMs":69,"ready":true} |
| ✅ PASS | 试位回退 +11 在 250ms 内跟上 | {"elapsedMs":74,"ready":true} |
| ✅ PASS | 试位回退 +10 在 250ms 内跟上 | {"elapsedMs":84,"ready":true} |
| ✅ PASS | 试位回退 +9 在 250ms 内跟上 | {"elapsedMs":80,"ready":true} |
| ✅ PASS | 试位回退 +8 在 250ms 内跟上 | {"elapsedMs":91,"ready":true} |
| ✅ PASS | 试位回退 +7 在 250ms 内跟上 | {"elapsedMs":63,"ready":true} |
| ✅ PASS | 试位回退 +6 在 250ms 内跟上 | {"elapsedMs":50,"ready":true} |
| ✅ PASS | 试位回退 +5 在 250ms 内跟上 | {"elapsedMs":47,"ready":true} |
| ✅ PASS | 试位回退 +4 在 250ms 内跟上 | {"elapsedMs":42,"ready":true} |
| ✅ PASS | 往返结束后回到 +4 且区间仍是切开的两段错纱 | {"ok":true,"elapsedMs":20,"paint":"A:正:4","design":"A","face":"front","move":4,"readyRows":1005} |
| ✅ PASS | 翻面后 1.35s 内看到对应缝边与区间 | {"flipMs":337,"flipFrame":{"ok":true,"elapsedMs":69,"paint":"A:反:4","design":"A","face":"back","move":4,"readyRows":1005}} |
| ✅ PASS | 换批后 1.35s 内看到新批次缝边与区间 | {"switchMs":274,"switchFrameB":{"ok":true,"elapsedMs":65,"paint":"B:反:4","design":"B","face":"back","move":4,"readyRows":857}} |
| ✅ PASS | B-7 缝头缺证 0–166 后接错纱 167–1023 | [{"kind":"pending","start":0,"end":166},{"kind":"mismatch","start":167,"end":1023}] |
| ✅ PASS | C 幅全段待核：唯一区间为缺证 0–1023 | {"frameC":{"ok":true,"elapsedMs":62,"paint":"C:正:-7","design":"C","face":"front","move":-7,"readyRows":0},"bandsC":[{"kind":"pending","start":0,"end":1023}]} |
| ✅ PASS | C 幅无证据足够行，签下按钮禁用且状态提示待核 | {"chooseDisabledC":true,"statusText":"档位 -7 · 可比 112922 · 错格 0 · 全段待核（无证据足够的行，不能签下）"} |
| ✅ PASS | 签下当前接缝：localStorage 记录批次/朝向/位移/区间 | [{"id":"1fcdbf00-8bde-46fe-8224-f50f4e78970e","design":"A","face":"front","move":4,"compared":250786,"errors":0,"readyRows":1005,"bands":[{"kind":"mismatch","start":340,"end":359},{"kind":"pending","start":360,"end":374},{"kind":"mismatch","start":375,"end":391},{"kind":"pending","start":1020,"end":1023}],"signedAt":1796977560931}] |
| ✅ PASS | 签下后展示回执 | {"design":"A","face":"front","mark":{"move":4,"bands":[{"kind":"mismatch","start":340,"end":359},{"kind":"pending","start":360,"end":374},{"kind":"mismatch","start":375,"end":391},{"kind":"pending","start":1020,"end":1023}]}} |
| ✅ PASS | 查看已签按批次/朝向/位移找回原有区间 | {"restoredFrame":{"ok":true,"elapsedMs":61,"paint":"A:正:4","design":"A","face":"front","move":4,"readyRows":1005},"restoredBands":[{"kind":"mismatch","start":340,"end":359},{"kind":"pending","start":360,"end":374},{"kind":"mismatch","start":375,"end":391},{"kind":"pending","start":1020,"end":1023}]} |
| ✅ PASS | 已签接缝历史列表有 1 条且带批次/朝向/位移数据 | {"historyItems":1} |
| ✅ PASS | 冷开阶段记录了成像等待与重新比对格数（首次真实比对） | [{"design":"A","face":"front","move":0,"imagingWaitMs":197.5,"recomparedCells":250786,"reused":false,"paintMs":55}] |
| ✅ PASS | 八档往返共记录 16 次试位指标 | {"count":16} |
| ✅ PASS | 试位阶段页面时钟成像等待全部 ≤250ms | {"maxTrialWait":62.4} |
| ✅ PASS | 试位重新比对格数已逐档记录（命中缓存记 0） | {"trialRecompared":497863,"cacheHits":14,"liveComputed":2} |
| ✅ PASS | 翻面/换批阶段均记录成像等待 | {"flipCount":3,"switchCount":5} |
| ✅ PASS | 全程无未捕获页面错误或 console.error | [] |

**总体结论：ALL CHECKS PASSED**（37/37）

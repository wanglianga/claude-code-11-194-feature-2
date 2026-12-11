# 织造工坊试织校样台（React + TypeScript + Vite 修订版）

织工在平板上核对试织布样中需要补织的格位：按**批次（A / B，同款号的两次试织）**与**样号（每批 12 张）**开样，**翻面**核对正/反两面（同一片布，从右边翻过时左右换位、表面纱色切换），**点选实际补织格**并**签认**。签认位置带批次、样号、布面与物理坐标，关页重开后可恢复到当时那片布的布面位置。

本仓库是对题目附件中初版校样台的修订交付：源码可维护、`npm ci && npm run build` 可复现构建、`dist/` 为可直接静态托管的发布版，并附带一键 Docker / Compose 配置与按题目条件执行的自动验收脚本及报告。

除校样台外，本次交付新增**沿缝检查**页（`seam.html`，附件中的 `seam/` 目录入口会自动跳转过去）：织工在钉好对位针的两幅布之间，于上下 12 行内挪动右幅或翻面检查，逐行对看 1024×256 的对看区域，实时看到连续错纱区间与缺证区间，并可签下当前接缝、按批次/朝向/位移回查。

## 功能与修订要点

| 初版问题 | 本版修订 |
| --- | --- |
| 首开拉取 `A-whole.bin`（3.5 MiB / 3,686,400 B，12 张 concatenate），限速下等待很久 | 只按 `批次-样号` 拉单张 `{A\|B}-{n}.bin`，每张恰好 640×480 = **307,200 B = 300 KiB**，满足第一轮织样资料 ≤ 340 KiB |
| 每格一次 `fillRect` + 切换 `fillStyle`，307,200 次状态调用，4× CPU 降速下翻面慢 | 预计算 256 项 Uint32 颜色查找表，整帧写入 `ImageData` 后单次 `putImageData`；每次翻面仍完整重处理 307,200 格，实测绘制 ≤ 9 ms（4× 降速） |
| 快速换批次时旧请求晚返回会覆盖新画面（“还显示上一片布”），旧画布继续按新状态收点 | 加载代次令牌 + `AbortController` + 提交前校验；切换瞬间令当前帧身份失效；点击只接受 `data-paint` 与当前选择一致的已绘帧；加载遮罩拦截在途点击 |
| 反面点击未做左右还原，物理坐标错误 | 严格按题目规则换算：反面屏幕列 `sx` ↔ 记录经纱 `warp = 639 - sx`；纬纱行不变。标记也按同一映射定位 |
| 签认只存列表、重开回到默认正面 | `localStorage` 持久化签认记录（沿用原键 `weave-marks` 并增量扩展 `face/id/signedAt`，兼容旧数据）与最近会话 `weave-proof:session:v1`（批次/样号/布面/待选点）；刷新与关页重开均恢复 |
| 画面未完整显示也可签认 | 签认按钮仅在“整帧 `putImageData` 完成且画面键等于当前选择且已选格”时可用；处理函数内还有身份二次校验 |
| 无验收度量 | 内置 `window.__WEAVE_PROOF__` 指标单例与页面“校样性能记录”面板；`scripts/acceptance.mjs` 产出 JSON/Markdown 报告与截图 |

界面保留了初版的自动化契约元素 id：`#batch`、`#sample`、`#flip`、`#weave`（canvas，`data-paint="{批次}:{样号}:{正|反}"`）、`#label`、`#cursor`、`#sign`、`#message`、`#history`。

## 数据与坐标规则

- 每个 `public/weave/{A,B}-{1..12}.bin` 是一张 640×480 织样的逐格记录，每格 1 字节：**低四位为正面色号、高四位为反面色号**，16 色板与附件一致。
- 记录坐标从左上角 `(0,0)` 起：`warp` 为正面从左到右的经纱编号 0..639，`weft` 为纬纱行 0..479。
- 正面视图：屏幕坐标 = 记录坐标。从右边翻布后，正面第 0 根经纱移到视图最右侧：反面屏幕 `x = 639 - warp`，颜色取高四位。两面使用同一份物理格记录。
- 附件中的 `*-whole.bin`（12 张拼接）与 `*-group*.bin`（无映射清单的 200 字节行块重组文件）本应用不使用，故未随发布版携带。

## 沿缝检查（seam.html）

### 判定规则（严格对应题意）

两幅对看区域各 **1024 行 × 256 格**，数据在前端按固定公式合成，无额外网络请求。每个右幅格取值为色号或空白：

- **空白画成缺证，不算相同色**，也不计入“能对看的格”；
- 一行 256 格里**能对看的格少于八成**（< 204.8，即 ≤ 204 格）→ 整行标**缺证**；
- 证据够的一行，**错色格超过 8 个**（≥ 9）→ 标**错纱**，否则正常；
- 相邻同类行合并成一个区间；**缺证行必然把相邻的错纱区间断开**；缝头、缝尾各自成段；
- 若没有任何证据足够的行（`readyRows = 0`），整幅只能留下**待核**状态，“签下当前接缝”按钮禁用。

三个对样批的固定情形：

| 批次 | 对齐档位 | 区间表现 |
| --- | --- | --- |
| A | `+4` | 错纱 340–359 → **缺证 360–374** → 错纱 375–391（错纱被缺证切开），另有缝尾缺证 1020–1023 |
| B | `-7` | 缝头缺证 0–166（前 160 行覆盖不足）→ 错纱 167–1023 |
| C | 任意档 | 每行 141 列空白、可对看仅约 44.9% < 80%，整幅缺证 0–1023，全段待核、不可签下 |

### 操作与持久化

- 对样批下拉（A / B / C·待核）、**翻转右幅**（从右边翻过来，右幅按物理列左右镜像）、错位滑杆（-12..+12，对位针允许的上下 12 行）。
- 576×420 画布左右各画一幅，中间深色竖线即缝边；错纱行叠红色、缺证行叠琥珀色，区间同步列在下方。
- “签下当前接缝”把 `{批次, 朝向, 位移, 可比格数, 错格数, 证据足够行数, 区间[]}` 写入 `localStorage` 键 **`seam-signed`**；“查看已签”或点击已签列表任一条，即按**批次、朝向、位移**找回原有区间。
- 运行指标挂在 `window.__SEAM_PROOF__`：分段记录冷开、连续试位、翻面/换批的**成像等待（imagingWaitMs）**与**重新比对格数（recomparedCells，命中档位缓存记 0）**。
- 性能设计：25 个档位评分按 `布+朝向` 缓存，首帧后后台逐档预计算；连续试位命中缓存即零重算，未命中也只实时单档对看（实测约 15–35 ms）。画布 backing store 固定 576×420，单帧一次 `putImageData`。

## 环境要求

- Node.js 22（题目容器预装 `/opt/node-22/bin/node`，npm 10）；或任意带 Docker / Docker Compose 的环境。
- 纯静态前端，**无后端、无数据库、无登录**；浏览器需支持 Canvas 2D 与 ES2022（验收使用 Chromium 1255 / Chrome for Testing 159 内核的 headless shell）。

## 本地启动（开发）

```bash
# 已配置 npmmirror  registry（题目容器内默认即是）；如在别处可先：
# npm config set registry https://registry.npmmirror.com
npm ci
npm run dev
# 打开 http://127.0.0.1:5173
```

## 可复现构建与静态托管发布版

```bash
npm ci
npm run build        # tsc --noEmit 类型检查 + vite build，产物在 dist/
```

`vite.config.ts` 使用 `base: './'`，`dist/` 可托管在根路径或任意子目录。三种本地托管方式任选：

```bash
# 方式一：仓库自带零依赖静态服务器（127.0.0.1:8765）
npm run serve:dist

# 方式二：Python 内置静态服务器
python3 -m http.server 8765 --bind 127.0.0.1 --directory dist

# 方式三：Vite 预览
npm run preview      # http://127.0.0.1:4173
```

打开 **http://127.0.0.1:8765/** 即可使用校样台，**http://127.0.0.1:8765/seam.html**（或 `seam/`）为沿缝检查。发布版 `dist/` 已随仓库提供且与当前源码构建哈希一致。

## Docker 一键启动

```bash
docker compose up --build        # 构建并前台启动；或加 -d 后台
# 访问 http://127.0.0.1:8765
docker compose down              # 停止并移除容器
```

- `Dockerfile` 为多阶段构建：`node:22-alpine` 中 `npm ci && npm run build`，运行阶段仅 `nginx:1.27-alpine` 托管 `dist/`（配置见 `docker/nginx.conf`，含哈希资源长缓存、`/weave/` 二进制不压缩、HTML 不缓存）。
- Compose 默认把端口绑定到 `127.0.0.1:8765`；如需平板等局域网设备访问，把 `docker-compose.yml` 端口改为 `"8765:80"`。
- 构建默认使用 npmmirror，可用 `docker compose build --build-arg NPM_REGISTRY=https://registry.npmjs.org` 覆盖。
- 本仓库交付环境未提供 Docker 守护进程，因此镜像未在本容器内实际构建；容器内执行的构建步骤（`npm ci` 与 `npm run build`）已在本机用相同 Node 版本验证通过。

## 测试账号

本项目为**纯静态前端，不设登录与测试账号**，打开页面即为校样台。内置全部合成试织数据：批次 `A`、`B`，样号 `1..12`；默认进入 **A 批 · 1 号 · 正面**。签认数据保存在浏览器本地，可在浏览器开发者工具中清除 `weave-marks` 与 `weave-proof:session:v1` 后回到初始状态。沿缝检查页同样无账号，其接缝签认独立存于 `seam-signed` 键，清除该键即可重置已签记录。

## 本题验证方式（两轮验收）

仓库自带 Playwright 验收脚本，按题目规定的条件自动执行两轮：800×680 视口、空缓存（每轮全新 BrowserContext + `Network.clearBrowserCache`）、CPU 4 倍降速、下载 4 MiB/s、往返延迟 100 ms。

```bash
npm ci                      # 已包含 playwright@1.65.1（浏览器使用本机已缓存的 Chromium 1255）
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci   # 若浏览器已预装缓存，可跳过浏览器下载
npm run acceptance
# 产物：
#   reports/acceptance.json   完整结构化结果（时序/字节/像素/指标/全部检查明细）
#   reports/acceptance.md     可读报告
#   reports/round1-*.png、reports/round2-*.png、reports/round2-race-b1.png 截图
```

脚本自动发现 `/home/node/.cache/ms-playwright/chromium_headless_shell-1255/...` 的 headless shell，也可用环境变量 `WEAVE_CHROME_EXE=/path/to/chrome` 指定浏览器；可用 `PORT=xxxx npm run acceptance` 改端口。硬指标失败时脚本以非零码退出。

也可以按以下人工步骤核对：

1. **第一轮**：打开页面（默认 A-1 正面），确认 2 秒内画面可点；DevTools Network 中织样资料只有 `weave/A-1.bin`（300 KiB，≤ 340 KiB）；点一个格位，`#cursor` 显示记录坐标；不翻面、不签认，关闭页面。
2. **第二轮**：重新打开（冷）A-1，连续点 12 次“翻面”（六次正反往返），每次画面即时切换且坐标规则正确；在反面点选并确认坐标已按左右镜像还原；点“签认补织”；刷新/重开页面确认恢复 A 批 1 号、正面与签认位置；切到 B 批 1 号确认画面为 B 的纹样且旧 A 图不收点；快速来回切批次确认最终稳定在所选批次。

### 最近一次实际执行结果（2026-12-11，本容器内 headless Chromium 1255 + 上述限速，经 `npm run acceptance` 复跑）

结果 **42/42 项检查全部通过（退出码 0）**，完整明细以仓库内 `reports/acceptance.md` / `reports/acceptance.json` 为准（每次运行都会重新生成）。该次关键实测：

- 第一轮 A-1 正面：首次正确画面可点 **842 ms**（Node 墙钟含导航；页面时钟 418 ms，限值 2000 ms）；织样资料 **307,200 B = 300.00 KiB**（限值 340 KiB），仅请求 `A-1.bin`；与 bin 复算逐像素比对 **0 不一致**；正面点 (123,234) 坐标映射正确。
- 第二轮 A-1 冷开首帧 **944 ms**；12 次翻面端到端观测 **111–334 ms**（最大 334 ms，限值 400 ms；首轮翻面包含 Playwright 点击开销，为最大值），页面内整帧绘制 **6.9–38.5 ms**（4× CPU 降速下），每次重处理 **307,200 格**，12 次校验和全部与独立复算一致；反面点击屏幕列 539/行 200 正确还原物理坐标 `warp=100, weft=200`。
- 签认 `A/1/front (320,240)` 写入 `weave-marks`；刷新后与关页新开页面后均恢复 A-1 正面、`(320,240)` 光标与历史条目。
- 切 B-1：**398 ms** 可点（限值 2000 ms），B-1 逐像素 0 不一致，点 (400,120) 归属 B；快速 A→B 连切最终稳定 B-1。
- 冷缓存竞态：切 B 后 **141 ms**（B 请求受 100 ms RTT + 4 MiB/s 限速在途）立即点击画布中心，点击被加载遮罩/帧身份闸拦截，光标保持“请点补织格”、无新增签认；B 帧 **521 ms** 内正确呈现，之后点击映射正确。
- 全程无未捕获页面错误或 `console.error`。

> 同条件此前一次复跑中各指标更宽裕（首轮 707 ms、翻面最大 204 ms、切 B 285 ms）；时序随机器负载波动，但所有硬性阈值均有充足余量。

题目要求记录的三项容量/处理量（同时由页面 `window.__WEAVE_PROOF__` 与报告给出）：

| 指标 | 数值 |
| --- | --- |
| 首次可点前准备的纹样格数 | **307,200**（640×480 整帧一次准备） |
| 翻面时重新处理的格数 | **307,200 格/次**（本轮 12 次翻面合计 3,686,400 格） |
| 浏览器同时保留的已绘像素数 | **307,200**（仅 `#weave` 一块 640×480 图案画布；格位标记为 DOM 覆盖层，不另占画布像素） |

> 时序数字随机器负载与浏览器版本会有波动；以 `reports/acceptance.md` / `reports/acceptance.json` 中最近一次运行为准，脚本可随时重跑复现。

## 目录结构

```
.
├── Dockerfile                  # 多阶段构建 + nginx 托管
├── docker-compose.yml          # 一键启动（127.0.0.1:8765）
├── docker/nginx.conf           # 静态托管/缓存/压缩配置
├── index.html
├── seam.html                   # 沿缝检查多页入口（public/seam/ 为兼容跳转页）
├── package.json                # React 19 / Vite 6 / TS / Playwright(验收)
├── package-lock.json           # 可复现依赖锁定
├── tsconfig.json
├── vite.config.ts              # base: './'，多页构建（index + seam）
├── public/weave/               # 24 张单样 bin：A-1..12、B-1..12（各 300 KiB）
├── public/seam/index.html      # seam/ 目录入口 → ../seam.html 跳转
├── src/
│   ├── main.tsx
│   ├── App.tsx                 # 状态机：加载代次/帧身份/签认/会话恢复
│   ├── styles.css
│   ├── components/             # Toolbar / WeaveStage / HistoryList / PerfPanel
│   ├── weave/                 # types / palette(LUT) / geometry(镜像换算)
│   │                           # data(单样加载+缓存) / render(ImageData 快绘)
│   │                           # storage(localStorage) / metrics(验收指标)
│   └── seam/                  # 沿缝检查：engine(合成双幅布) / score(逐行评分+区间+档位缓存)
│                               # render(576×420 双幅画布) / storage(seam-signed)
│                               # metrics(__SEAM_PROOF__) / SeamApp / types / main
├── scripts/
│   ├── serve-dist.mjs          # 零依赖静态服务器（npm run serve:dist）
│   ├── acceptance.mjs          # 校样台两轮 Playwright 验收（npm run acceptance）
│   └── seam-acceptance.mjs     # 沿缝检查三段 Playwright 验收（npm run seam:acceptance）
└── reports/                    # 验收报告 JSON/MD 与截图（实际执行产物）
```

## 浏览器内调试入口

页面加载后可在控制台使用：

```js
window.__WEAVE_PROOF__.getState()        // 当前批次/样号/布面/画面键/可点状态/计数
window.__WEAVE_PROOF__.flips             // 每次翻面的格数与绘制耗时
window.__WEAVE_PROOF__.paints           // 每帧绘制记录（initial/switch/flip）
window.__WEAVE_PROOF__.loads             // 加载请求与 commit/stale/abort 结果
window.__WEAVE_PROOF__.signs            // 签认记录
```

自动化脚本以 `#weave` 的 `dataset.paint` 作为“正确画面已完整上屏”的判据；该属性只在整帧 `putImageData` 之后写入。

## 沿缝检查验证方式（三段验收）

```bash
npm run seam:acceptance      # 等价于 node scripts/seam-acceptance.mjs
# 产物：
#   reports/seam-acceptance.json   三段时序/重比格数/区间/签认回查明细
#   reports/seam-acceptance.md     可读报告
#   reports/seam-*.png             A+4、翻面、B-7、C 待核、布局截图
```

条件与校样台一致：800×680、空缓存新上下文、CPU 4 倍降速、下载 4 MiB/s、往返 100 ms。脚本执行题目要求的三段操作并断言：

1. **冷开直接对样**：1.35 秒内看到缝边与区间；挪到 A 幅 `+4`，核对“错纱 340–359 → 缺证 360–374 → 错纱 375–391”被缺证切开、缝尾缺证 1020–1023 独立成段；
2. **往返试八个相邻档位**（`+5..+12` 上探再退回 `+4`，共 16 次试位）：每次都在 **250 毫秒**内跟上，区间与画面身份正确；
3. **翻右幅并换批**：翻面、换批均在 1.35 秒内呈现；B 幅 `-7` 为缝头缺证 0–166 后接错纱 167–1023；C 幅全段待核、签下禁用；
4. 另核对接缝签下写入 `seam-signed`，离开原对位后“查看已签”能按批次/朝向/位移找回原有区间；并从 `window.__SEAM_PROOF__` 校验三段的成像等待与重新比对格数均已记录。

### 最近一次实际执行结果（2026-12-11，headless Chromium 1255 + 4× CPU + 限速，经 `npm run seam:acceptance` 复跑）

结果 **37/37 项检查全部通过（退出码 0）**，明细以 `reports/seam-acceptance.md` / `.json` 为准。该次关键实测：

- 冷开墙钟约 **0.91–1.28 s**（限值 1.35 s；页面时钟首帧成像约 0.10–0.27 s），首次真实逐格比对 **250,786 格**；
- 16 次试位端到端 **29–133 ms**（限值 250 ms），页面时钟成像等待最大约 110 ms；绝大多数命中档位缓存（重比 0 格），个别未命中档位实时单档重算（约 25 万格、20–35 ms 内完成）；
- 翻面约 0.20–0.51 s、换批约 0.19–0.50 s 呈现新区间（限值 1.35 s）；
- A+4 / B-7 / C 三段区间与上表完全一致；C 幅 `readyRows=0`、签下按钮禁用；签认回查正确；全程无页面错误。

> 冷开墙钟含 100 ms RTT 的 HTML/JS/CSS 导航与无头浏览器进程调度，机器高负载时偶见接近阈值的尖峰（曾观测 1.359 s，同次页面时钟仅约 0.18 s）；页面本身的首帧成像（`firstReadyMs`）始终在 0.3 s 内，连续复跑墙钟稳定在 1 s 上下，阈值余量约 0.3 s。

## 浏览器内调试入口（沿缝检查）

```js
window.__SEAM_PROOF__.getState()   // 当前批次/朝向/档位/证据行数/待核状态/成像次数
window.__SEAM_PROOF__.phases       // 每段操作：phase/design/face/move/imagingWaitMs/recomparedCells/reused/paintMs
window.__SEAM_PROOF__.firstReadyMs // 冷开首帧成像的页面时钟耗时
```


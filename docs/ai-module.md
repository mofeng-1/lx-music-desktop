# AI-Rec 实现说明与设计对照

## 1. 实现基线

- 原始仓库：`https://github.com/lyswhut/lx-music-desktop`
- 基线提交：`84b463818107c13933505d937519f3554225f537`（v2.12.7，2026-11-28）
- 个人 Fork `https://github.com/mofeng-1/lx-music-desktop` 已创建并作为最终交付仓库。实现从可访问的上游基线开始，随后把完整提交推送到该 Fork；本包与其默认分支一致，不是无关历史镜像。
- 许可证：Apache-2.0；新增源文件保留 Apache-2.0 许可声明，原有文件仅在必要挂接点做少量修改。

## 2. 设计到实现的关键映射

实际 v2.12.7 采用 TypeScript、Vue 3 `<script setup>`、webpack 与 pnpm，目录为 `src/renderer/router.ts`、`src/renderer/views/<Name>/index.vue`、`src/renderer/components/layout/Aside/NavBar.vue`。SDS 以较早的示意目录描述，故做以下等价落地，业务语义不变：

| SDS 设计单元 | 实际实现文件 | 说明 |
|---|---|---|
| `AiRecommend` 业务类 | `src/common/aiRecommend.js` | CommonJS 类，无 Vue/Electron/播放器依赖；可注入 fetch、IPC、时钟做单元测试 |
| 输入净化、提示词、偏好算法 | `src/common/ai/` | 拆为 `textUtils`、`preference`、`prompt`、`recommendParser`、`errorCodes`、`channels`，全部为纯函数或常量 |
| AI 推荐页 | `src/renderer/views/AIRecommend/index.vue` | 侧边栏入口、自然语言输入、偏好标签、状态区、结果列表、播放/收藏/心得操作 |
| 歌曲详情 AI 简介 | `src/renderer/components/AiSongDesc.vue` | 新基线没有独立 `SongDetailDialog.vue`；从推荐行的“心得”打开新模态框，原有 `PlayDetail` 不改动 |
| 三个设计 IPC 通道 | `src/main/ipc/aiHandlers.js` | `get-play-history`、`save-ai-preference`、`get-ai-config` 名称与契约保持 |
| 补充的读写通道 | 同上 | `get-ai-preference` 补足 `loadPreferenceLocal` 的读取契约；`record-play-history` 让 AI-001 的原始历史可由应用真实采集。两个通道都仅本机、可序列化、最小字段 |
| 主进程启动挂接 | `src/main/index.ts` | 在 `app` 就绪、配置初始化后注册处理器，数据目录为 `<userData>/LxDatas/ai` |
| 侧边栏入口 | `src/renderer/components/layout/Aside/NavBar.vue`、`Icons.vue` | 新增“AI 智能推荐”星芒图标，沿用原有导航布局与尺寸 |
| 路由 | `src/renderer/router.ts` | 新增 `/ai-recommend`，沿用现有路由风格 |

## 3. 历史采集为何采用旁路监听

基线 v2.12.7 没有可直接读取的“播放历史”表。为满足 AI-001 而不修改 Player 核心，新增 `src/renderer/core/aiHistory.ts` 与纯逻辑 `aiHistoryTracker.js`：

- 仅通过 Vue `watch` 观察 `playMusicInfo.musicInfo`、`isPlay`，并监听原有 `playerEnded` 事件；不调用、不替换播放器内部方法，不阻断音频线程。
- 暂停冻结累计时长；切歌时按实际收听比例判断跳过（低于 30% 记为跳过），自然播完不记跳过；时长未知时以 15 秒作为切换时的弱判定阈值。
- 每条记录仅保存 `song.{id,name,singer,album,duration,genre}`、`playTime`、`playDuration`、`isSkip`。基线在线歌曲元数据没有曲风字段，此时 `genre` 为空，偏好算法会自然退回歌手维度；若历史记录带有曲风，则按设计权重参与提取。
- 原始记录经 `record-play-history` 原子写入本机；最多保留最新 200 条。界面外发仍只有标签与自然语言，不包含此记录。

## 4. 与 SDS 的其它实现取舍

1. **结果上限**：SDS 5.6.4 的解析器示例写最多 20 条，配置表写默认 `maxSongs=10`。实现把 20 作为解析器绝对上限，把配置值（默认 10）作为实际截断值；提示词与 `max_tokens` 同步跟随配置。
2. **全部非法字段**：SDS P217 规定“清洗后为空数组返回 success=true、data=[]”，P238 又把“字段全部缺失”列为 E-AI-005。实现按更具体的解析规则处理：非法 JSON/非数组/缺少 Chat 响应结构为 E-AI-005；合法数组但元素全部不合格为空结果成功。界面显示“没有找到符合条件的歌曲”。
3. **简介缓存**：SDS 7.4 将简介缓存列为本地键，本次实现为 `AiRecommend.descCache` 进程内 Map，7 天 TTL、强制刷新、按“歌名｜歌手”隔离；应用重启后缓存清空，不整包上传历史。此为本阶段范围取舍并如实记录。
4. **添加歌单**：基线歌单选择弹窗结构较旧，推荐行提供“♡ 收藏”，按“歌名 + 歌手”二次检索后写入内置“我的收藏”歌单；播放则加入“试听列表”并调用原 `playList`。未改动歌单核心代码。
5. **输入净化边界**：本地净化能移除控制字符、零宽/双向覆盖字符、Markdown 围栏并限制长度；大模型对“素材区”的指令遵循无法由本地代码完全保证，因此最终以固定输出模板、服务端密钥最小暴露与白名单解析共同兜底。
6. **开发依赖**：本机无全局 npm，使用随环境提供的 pnpm 以 `--ignore-scripts --shamefully-hoist` 安装以通过上游 ESLint 插件加载。该安装方式仅影响本地 `node_modules`，不改变源码运行逻辑；交付压缩包不含 `node_modules`、`dist` 与安装日志。
7. **离线演示模式（仅课堂展示）**：真实模式行为不变；仅当配置严格 `demoMode: true` 时，`AiRecommend` 使用 `src/common/ai/demoProvider.js` 的内置示例语料、自然语言意图加权与轮换，不调用外部模型；界面持续显示“本地演示模式 · 示例数据”。`demo/setup-demo.mjs` 生成隔离配置、6 条带曲风示例历史与一段原创合成 24 秒 WAV；演示模式点击播放/收藏写入带“离线示例旋律/非原曲”标记的本地条目，复用原 Player 但**不冒充真实歌曲原声或真实在线音源**。正常模式仍执行真实 HTTPS 请求并保留全部错误码。
8. **运行时修正**：Chromium 中原生 `setTimeout` 以方法方式调用会出现 `Illegal invocation`，构造函数已绑定 `globalThis`；`LX_DEMO_USER_DATA` 必须通过 `globalThis.process.env` 读取以避免 webpack DefinePlugin 将 `process.env` 替换为编译期常量；演示启动器使用 Electron `--user-data-dir` 隔离全部配置与缓存。对应问题见测试报告 D-04—D-07。

## 5. 本地复现

环境：Node.js 22+（本项目实测 v24.22.3）、Git、pnpm 11+、Windows 10/11 或等价桌面环境。需联网安装依赖并访问所配置的 HTTPS 模型服务。

```bash
pnpm install --ignore-scripts --shamefully-hoist
pnpm run test:ai
pnpm run lint
pnpm run build
demo\start-demo.cmd
```

`test:ai` 使用 Node 内置测试运行器，共 114 个用例，不依赖网络与真实密钥；外部 HTTP 以可注入的 fetch 桩模拟，覆盖超时、取消、429/5xx、非法响应与并发，并含离线演示模式及浏览器定时器绑定回归。真实密钥联调需自行按 `docs/ai-config.md` 配置，不应写入源码或交给自动化测试。现场演示步骤与边界说明见 `docs/demo-guide.md`。

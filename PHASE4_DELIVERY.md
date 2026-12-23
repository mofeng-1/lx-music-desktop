# LX Music AI-Rec · 第四阶段最终源码包

本目录是课程实践第四阶段的最终源码交付物。

- 项目：LX Music 洛雪音乐桌面播放器（lx-music-desktop）
- 基线：上游 `lyswhut/lx-music-desktop` v2.12.7，commit `84b463818107c13933505d937519f3554225f537`
- 作者：杨凯杰（202426204017）
- 许可证：Apache-2.0（新增源文件保留许可声明；上游原文件版权归原作者）
- 本阶段新增：AI 智能推荐模块（AI-Rec）、最终源码测试、AI 配置与实现说明
- 演示增强：显式标注的离线演示模式、一键启动脚本、原创合成示例音频与真实 Electron 验收截图

## 交付内容

| 内容 | 位置 |
|---|---|
| AI 业务类与纯函数 | `src/common/aiRecommend.js`、`src/common/ai/` |
| 本地存储与 IPC | `src/main/ai/aiStore.js`、`src/main/ipc/aiHandlers.js` |
| 推荐页面与听歌心得弹窗 | `src/renderer/views/AIRecommend/index.vue`、`src/renderer/components/AiSongDesc.vue` |
| 听歌历史旁路采集 | `src/renderer/core/aiHistory.ts`、`src/renderer/core/aiHistoryTracker.js` |
| 自动化测试（114 用例） | `tests/ai/` |
| 配置与实现差异说明 | `docs/ai-config.md`、`docs/ai-module.md` |
| 离线演示模式与讲解指南 | `demo/start-demo.cmd`、`demo/setup-demo.mjs`、`docs/demo-guide.md` |

最终源码包不包含 `node_modules/`、`dist/`、`.git/` 或本地密钥。构建与运行方式见 `docs/ai-module.md` 及交付目录中的《软件用户手册》。

## 快速验证

在已安装依赖的源码根目录执行：

```bash
pnpm run test:ai   # 114 tests / 114 pass / 0 fail
pnpm run lint      # 0 errors
pnpm run build     # main、renderer、renderer-lyric、renderer-scripts 成功
demo\start-demo.cmd  # Windows 真机离线演示（示例库，无真实密钥）
```

AI 服务配置位于 Electron 用户数据目录 `<userData>/LxDatas/ai/ai-config.json`，示例与字段说明见 `docs/ai-config.md`。仓库及测试不含任何真实密钥，第三方接口与真实桌面交互需使用者在自己的环境联调；测试报告已如实列明边界。

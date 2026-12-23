# AI 智能推荐模块配置说明

本文档对应 LX Music v2.12.7 课程实践新增的 AI-Rec 模块。应用本身不内置任何模型密钥，也不会把密钥写入源码、日志或打包文件。

## 1. 配置文件位置

配置文件由主进程从 Electron 的 `userData` 目录读取，文件名为 `ai-config.json`，与播放历史、偏好标签保存在同一 `ai` 子目录：

- Windows 默认：`%APPDATA%\lx-music-desktop\LxDatas\ai\ai-config.json`
- Windows 便携版：`<应用目录>\portable\userData\LxDatas\ai\ai-config.json`
- macOS 典型位置：`~/Library/Application Support/lx-music-desktop/LxDatas/ai/ai-config.json`
- Linux 典型位置：`~/.config/lx-music-desktop/LxDatas/ai/ai-config.json`

程序在首次写入听歌历史或偏好时会自动创建目录；如果您要在首次使用前配置服务，目录尚不存在时请先手工新建。`ai-config.json` 需要您手动新建。若便携版或开发模式的目录名不同，以实际 Electron `userData` 路径下的 `LxDatas/ai` 为准。播放历史文件为 `play-history.json`，偏好文件为 `ai-preference.json`，均由程序维护，不需要手工编辑。

## 2. 创建并填写配置

在应用完全退出后，用 UTF-8 文本编辑器新建 `ai-config.json`，填写一个兼容 OpenAI Chat Completions 的 HTTPS 接口。下面的占位内容不是可用密钥，请替换成您自己的服务信息：

```json
{
  "enabled": true,
  "apiUrl": "https://your-api-provider.example/v1/chat/completions",
  "model": "your-model-name",
  "apiKey": "在这里填写您自己的密钥",
  "timeout": 8000,
  "maxSongs": 10,
  "historyLimit": 200
}
```

保存后重新启动 LX Music，在左侧导航栏点击带星芒图标的 **AI 智能推荐**。首次发起推荐时，主进程读取配置并交给渲染进程中的 `AiRecommend` 实例；运行期间修改配置后需要重启应用才会重新加载。

| 配置项 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `enabled` | boolean | `true` | AI 功能开关；设为 `false` 后推荐与心得请求返回 `E-AI-002`，原有播放功能不受影响 |
| `demoMode` | boolean | `false` | **仅课堂离线演示**设为 `true`：使用内置示例库与本地合成音频，不需要也不调用外部模型；必须严格为布尔 `true`。界面会明确显示“本地演示模式 · 示例数据” |
| `demoAudioPath` | string | 空 | 仅供演示启动器自动写入：本地合成 WAV 路径；演示模式点击歌曲播放时由原 Player 播放该“非原曲”示例旋律，正常模式忽略 |
| `apiUrl` | string | 空 | 完整 HTTPS 接口地址，必须是 OpenAI 兼容的 `/chat/completions` 端点；空值或非 HTTPS 不发送请求 |
| `model` | string | 空 | 服务商的模型标识；建议填写所用服务支持的模型名 |
| `apiKey` | string | 空 | 访问密钥；留空时提示检查配置，不发起请求 |
| `timeout` | number | `8000` | 单次 HTTP 请求超时毫秒数；配置值被限制在 3000—30000，推荐保持 8000 |
| `maxSongs` | number | `10` | 单次推荐的最大歌曲数；限制在 1—20，模型输出在此范围内截断 |
| `historyLimit` | number | `200` | 参与本地偏好计算的最大历史条数；限制在 1—200 |

`apiUrl`、`model`、`apiKey` 的前后空白会被去掉；非字符串字段按空值处理，非法或损坏的 JSON 按默认配置处理。设置 `apiKey` 后界面只显示配置是否可用，不显示密钥内容；`get-ai-config` 只在本机内存中返回必要字段，供请求头拼装使用。

> 课堂演示提示：直接双击项目内 `demo/start-demo.cmd` 会在隔离目录生成 `demoMode: true` 的演示配置、示例听歌历史与合成旋律，不需要手工修改正常配置。离线演示的推荐、心得、播放与收藏都明确标注为示例数据/合成示范，不等同于真实大模型或推荐歌曲原声；详见 `docs/demo-guide.md`。

## 3. 接口返回约定

请求由渲染进程的 `AiRecommend` 直接发出：

```http
POST <apiUrl>
Content-Type: application/json
Authorization: Bearer <apiKey>
```

请求体为 OpenAI Chat Completions 兼容的 JSON，包含 `model`、`messages`、`temperature` 与 `max_tokens`。成功响应需为 JSON，且正文位于 `choices[0].message.content`；推荐场景下该字段应为只含 `songName`、`singer` 的 JSON 数组，简介场景下为纯文本。请求不自动重试，单次超时为 8 秒并中止在途请求。

## 4. 隐私与安全

- 原始听歌历史只写入本机 `play-history.json`，不进入请求体；外发内容仅为至多 5 个偏好标签和净化后至多 100 字符的自然语言描述。
- 偏好提取、跳过惩罚、时间衰减与结果白名单清洗均在本机完成；播放地址不采信模型输出，而是由原音源模块按“歌名 + 歌手”二次检索。
- 不要把 `ai-config.json` 提交到 Git、上传到网盘或分享给他人；本仓库、测试用例及文档示例均不含真实密钥。怀疑密钥泄露时，应立即在服务商控制台吊销并更换。
- 本机文件权限由操作系统账户保护；共享电脑上请使用单独的系统账户，或在离开前删除包含密钥的配置文件。
- 模型生成的简介与推荐仅供辅助参考。界面以纯文本渲染结果，不执行其中的链接、HTML 或脚本。

## 5. 常见问题

| 现象 | 错误码 | 处理 |
|---|---|---|
| 界面提示“网络连接异常，请检查网络后重试” | `E-AI-001` | 检查网络、代理、DNS 与接口是否可达；超时 8 秒或响应体读取失败也归入此类，可点击“重试” |
| 提示“API 配置无效，请检查密钥设置” | `E-AI-002` | 检查 `ai-config.json` 是否位于正确目录、JSON 是否合法、`apiUrl` 是否为 HTTPS、密钥与模型名是否正确；修改后重启 |
| 提示“请求过于频繁，请稍后再试” | `E-AI-003` | 服务端返回 429；等待配额恢复后手动重试，程序不会自动重试 |
| 提示“AI 服务暂时不可用，请稍后重试” | `E-AI-004` | 服务端 5xx 或未知服务错误；稍后点击“重试” |
| 提示“AI 返回内容无法识别，请稍后重试” | `E-AI-005` | 响应不是合法 Chat Completions 结构，或推荐正文不是合法 JSON 数组/简介为空白；检查模型与接口兼容性后重试 |
| 提示“本地数据保存失败，本次偏好不会被记住” | `E-AI-006` | 检查 `LxDatas/ai` 目录是否可写、磁盘是否已满；本次内存中的偏好仍可使用，修复后重试 |

常见原因还包括：填写的地址是网页地址而不是 API 端点、模型标识拼写错误、账户额度耗尽、所选模型不支持 `max_tokens` 参数。错误提示只展示固定中文文案，详细排查信息不会写入包含密钥的日志。

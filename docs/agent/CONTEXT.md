# MOSSBRIDGE 独立 DSH 插件 · 需求边界

## 2026-12-27 用户明确要求

- 参考 Aa728848/dsh-chatgpt-subscription 内的 `relayone` 线路，为该中转站做独立的 MOSSBRIDGE 插件。参考实现见 https://github.com/Aa728848/dsh-chatgpt-subscription/tree/v2.10.1/src/host/providers/relayone 。
- 支持三条用户指定线路：直连 `https://mossbridge.top`、直连 `https://z1rry.cyou`、CF 加速 `https://api.z1rry.cyou`。
- 模型范围包括 OpenAI、国产模型、Claude、Gemini；不得只接 GPT 或只接固定模型名单。
- 支持图片、视频、音频作为模型输入。生图、生成视频、语音转文字、只发送文件路径都不等同于原始媒体输入。应区分模型本身的能力、所选中转线路提供的协议以及当前 Key 的权限。
- 2026-12-27 用户最新决定覆盖此前“未知能力保守关闭媒体”的约定：所有对话模型固定支持图片输入，不再允许逐模型关闭图片；上传的 `.png/.jpg/.jpeg/.webp/.gif` 即使以 DSH `file` 块传入，也必须按图片字节发送，不能转成普通文件路径。音频和视频仍按目录声明默认开启且可手动覆盖。上下文和最大输出优先使用目录官方字段；缺失时 OpenAI 默认上下文 300,000，其他模型默认 1,000,000，最大输出默认 128,000。上下文/最大输出可按模型覆盖并可恢复默认（新字段 `contextWindow`/`maxOutputTokens`；旧 `context` 不生效），不做隐藏的 context/2 截断。每个模型仍逐个选协议，手动协议不可静默改写。
- 2026-12-27 用户要求插件界面尽量与 MOSSBRIDGE 最新站点统一：黑白中性底、品牌蓝强调、品牌渐变、16px 卡片圆角、轻阴影、紧字距标题、淡品牌激活态。概览使用深蓝星夜余额卡；插件继续适配 DSH 明暗主题，不引入站点运行时资源。
- 2026-12-27 用户要求减少概览的区块和边框：额度必须与品牌头部进同一张深蓝面板，配置区用无框清单，底部只保留「官网」链接。此偏好优先于此前“多个独立轻边框卡片”的概览方案。
- 2026-12-27 用户否决只有小字的「官网 ↗」链接，要求把唯一外链做成完整的官网入口模块；不再恢复其他底部外链。
- 2026-12-27 用户明确任何 401/403/429 或其他错误都不能自动停用 Key。刷新失败只能提示，不能删除、切换或清空当前 Key、模型偏好及最后成功的目录；仅用户手动删除才删除凭据。
- 2026-12-27 用户明确思考强度档位是关闭、low、medium、high、xhigh、max，关闭的参数值使用 `none`，界面显示“关闭”。所有对话模型在目录未声明时也要提供这六档；未选择时使用模型默认，不主动发送强度参数。
- 2026-12-27 用户要求会话中已选模型不显示协议名，但保留 `图` 能力标记；模型徽标只显示能力，协议只在插件模型设置中配置。
- 2026-12-27 用户确认会话缓存采用最小方案：插件把 DSH `sessionId` 哈希后作为 `X-Session-Id` 头发送，让 MOSSBRIDGE 网关按其渠道亲和/缓存优先规则工作；不发原始 ID、不改请求体，不自己选择或锁定上游渠道。
- 2026-12-27 用户要求把缓存优化扩展到所有主要协议：OpenAI 家族 Chat/Responses 允许发送 `prompt_cache_key`；Anthropic 家族 Messages 允许发送显式 ephemeral `cache_control` 与 `metadata.user_id`；Gemini 仍只发送通用会话头，避免不支持字段。不发原始 sessionId；无 sessionId 不发缓存提示。连接沿用 DSH 全局 fetch/代理和连接池，刷新四项并发。
- 2026-12-27 用户要求继续优化连接 MOSSBRIDGE 服务器的首字与速度。已有目录过期时先返回、后台刷新；流式请求要求 `Accept-Encoding: identity`。不替换 DSH 全局 fetch/代理/连接池，不设置可能绕过代理的 http.Agent；当前保存的 origin 是 `https://mossbridge.top`，本机三轮 `/api/status` 首字节约 0.57–0.62s（api.z1rry CF 约 0.73–0.78s）。
- 2026-12-27 用户明确：优化范围是插件对 MOSSBRIDGE API 的调用，不是底层 HTTP/TLS 连接池。周期后台刷新只调用目录与价格，额度和状态留给首次/手动刷新。
- 2026-12-27 经真实 A/B 后用户批准更新上述范围：直连线路启用宿主 undici 的长连接池（keepAliveTimeout 5 分钟/最长 10 分钟/16 连接），代理环境、代理路由、FormData/复杂请求体、宿主模块不可用一律回退原生 fetch；不能为长连接绕过代理。
- 2026-12-27 用户升级到 DSH 0.4.0-rc.1 后要求适配。当前插件版本为 0.0.1，`engines.dsh` 同时支持 `^0.3.0-rc.5 || ^0.4.0-rc.1`；不要升级到 0.4 alpha（低于 rc.1）。
- 2026-12-27 OpenAI Responses 回放项可能带网关私有 `synthetic` 标记，官方 API 会报 `Unknown parameter: input[n].synthetic`；插件在 Responses input 中递归剔除它，其他协议不受影响。
- 较新 Claude 型号（Opus/Sonnet 4.6+、Haiku/Fable 5+）使用 adaptive thinking，必须发 `thinking.type=adaptive` + `output_config.effort`；不支持 `budget_tokens` 或 `thinking.type=disabled`，关闭档位应省略 thinking。

## 规划前已核实的事实

- 当前运行环境：DSH Desktop 0.4.0-rc.1（Node.js 24.22.3、Electron 44.11.5）；早期开发时是 0.3.0-rc.5。已有订阅插件 2.6.0。上游 v2.10.1 包含流式增量兼容修复，MIT；工作区旧源码快照并非该版本。
- 三站公开 `/api/pricing` 均返回 HTTP 200、各 40 条记录，不能由此推定某个 Key 能调用哪些模型，也没有得到逐模型的音视频输入支持清单。以所选站点 `/v1/models` 做账号可用目录。无带密钥推理验证。
- 当前宿主有原生图片消息。普通文件在进入模型适配器前投影为文本，必须另行验证原始音视频传递，不能从提示词里的路径随意取文件。
- 本文记录需求与核验事实，不代表实施计划、安装、付费测试或发布已经获准。

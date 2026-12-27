# MOSSBRIDGE 0.0.1 兼容性报告

检查环境：2026-12-27，Windows。当前适配与复验环境为 DSH Desktop 0.4.0-rc.1、Node.js 24.22.3、Electron 44.11.5；此前多数离线记录生成于 DSH 0.3.0-rc.5 / Node.js 22.23.2。除“真实模型实测/长连接池真实 A/B”明确使用已保存的 Key 且不输出凭据外，其余测试使用占位 Key。

| 范围 | 已验证 | 未验证 |
| --- | --- | --- |
| 三线路 | 直连 mossbridge.top、z1rry.cyou 及 CF api.z1rry.cyou 的公开 `/api/pricing` 均 HTTP 200、各 40 条记录；模拟切站后目录、额度均走新站；直连环境访问三站 `/api/status` 均返回有效状态。线路测速不带 Key、不改线路、不写设置；测试并发启动、逐站超时/断网/HTTP 错误/异常响应与单站重测。离线 fixture 只计调用次数并返回空数据，耗时用于验证流程而非公布站点速度 | 特定 Key 的权限、余额与区域差异；真实链路的耗时随网络变化，由用户界面实测确认。模型推理速度不在测速范围内 |
| 余额 | 三站无尾斜杠 `/api/usage/token` 都回应 301，尾斜杠 `/api/usage/token/` 对占位 Bearer 凭据回应 401，确认规范路径存在且接受 API Key 认证。适配统一请求规范路径，解析 `total_available`、`total_used`、`unlimited_quota`、可选的 `user_quota.total_available`、`expires_at` 与站点换算单位；覆盖 HTTP 200 但拒绝余额时仍保留模型目录 | 未读取真实 Key，未用真实账户验证最终显示金额；需用户在设置中刷新确认 |
| 模型归类 | 站点公开 `/api/pricing` 的厂商标识与名称已核对；归类优先使用该映射，缺失时按已知模型前缀和厂商别名回退。测试覆盖 Google、Anthropic、OpenAI、DeepSeek、智谱、Moonshot、阿里巴巴、MiniMax、字节跳动、小米、百度、阶跃星辰及自定义厂商；同厂商的多个模型保持同一组，不再按型号细分 | 未读取真实 Key 的完整授权目录；新分组需在用户刷新后查看 |
| 模型用途 | 图片生成家族 `nano-banana`、`gpt-image`、`seedream`、`flux`、`imagen`、`gemini-*-image`、`Midjourney` 以及目录声明 `image-generation`/`image-edits` 的模型归为 `image`，不进入对话模型列表；`nano-banana-2/2.1/pro/3` 在目录仅声明 `openai` 时仍正确分类 | 站点若引入未见过的新图片模型家族或使用无特征自定义名，仍需补充识别规则 |
| 模型/协议 | 仅列授权 ID；所有对话模型默认且固定开放图片输入，不因目录未声明 vision 关闭；音频/视频仍可由用户逐协议设置。上下文与最大输出优先目录官方值，缺省时 OpenAI 默认上下文 300,000、其他 1,000,000，最大输出 128,000；最大输出不再截成 context/2，旧自定义上下文不生效。各行独立切换，手动协议遇 404 不改投，自动模式不重提 401/429/500 | 真实上游是否允许每个模型接收图片、各型号实际上下文/输出限制及推理能力；没有做真实图片推理 |
| 图片、音频、视频 | 模拟数据验证各协议编码与拒绝条件，Chat WAV 真实字节编码；实际 DSH `LlmRuntime` 及 `AssistantStreamAccumulator` 配合内存附件与模拟网关，验证视频字节通过宿主投影进入 Gemini 请求；适配器元数据对四种协议都声明 text/image，未传输出上限时采用目录官方值或 128,000 默认 | 真实模型识别内容、时长限制、Gemini 原生路径与 Chat `video_url` 扩展能否被上游接受；所有模型能否实际识别图片未验证 |
| 推理与工具 | 四协议 SSE、单次 JSON、文本/思考、并行工具、签名、Token、取消和中断的离线测试 | 实际收费请求与长会话 |
| 思考强度 | 所有对话模型即使目录省略 `reasoning_efforts` 也提供 `none / low / medium / high / xhigh / max` 六档；`none` 显示为“关闭”，四协议编码器都把它映射为关闭思考（Chat `reasoning_effort: none`、Responses `effort: none`、Anthropic `thinking: disabled`、Gemini `thinkingBudget: 0`）；目录明确声明时保留其档位。插件元数据同样向 DSH 会话模型选择器暴露六档及关闭名称；没有默认档位时不主动发送参数 | 未用真实收费请求验证所有模型是否支持每个档位；不支持或仅支持部分档位的上游可能返回参数错误，届时改选模型默认或支持的档位 |
| 生成工具 | 模拟图片生成/编辑、视频生成、轮询、取消、结果写入；生成失败不重提 | 真实媒体生成、外部下载与上游计费 |
| DSH 0.4 适配 | 升级到 DSH 0.4.0-rc.1 后，原 `engines.dsh: ^0.3.0-rc.5` 被拒为 `incompatible-version`。根据安装包内 `v0.4.0-alpha.1`～`alpha.3` 升级指南核对：LLM 变更仅限 TypeScript 声明入口，本插件为纯 JS；未使用被改的 `agents.create`、`std:timer`、布尔监听器参数、Workspace/Forge/PTc 等表面。范围改为 `^0.3.0-rc.5 \|\| ^0.4.0-rc.1`，semver 验证接受 0.3.0-rc.5、0.4.0-rc.1、0.4.0，拒绝 0.4.0-alpha.3 和 0.5.0-rc.1；重新启用 bundle `application=applied`。0.4 宿主下 68 项测试、真实 Cordis 存储重载与 `LlmRuntime→附件→Gemini` 冒烟通过；Host 工具 `mossbridge_generate_image/video` 已注册、Client `settings.section` 的 mossbridge 控件 active | 未在真实界面逐页点测；0.4 的更低 alpha 版本不支持；未测试 0.5 或未来破坏性变更；`Config.listConfigs` 显示 absent 是本插件没有 Config schema，不代表未加载 |
| Responses synthetic 清理 | 用户遇到 HTTP 400 `Unknown parameter: 'input[5].synthetic'`。插件源码与 DSH 0.4 LLM 类型均不创建该字段，定位为 Responses 兼容网关/回放项携带的私有传输标记被原样回放。`encodeResponses` 现在递归删除 input 回放对象中的 `synthetic`，保留 id、reasoning、加密内容、工具调用及其它字段；新用例模拟嵌套 synthetic 标记，断言输出 body 不再包含该字段且原始内容保留。68 项测试通过 | 未在真实 MOSSBRIDGE GPT/Responses 会话中复现该网关私有字段，也未做收费复核；若用户使用其他供应商仍报同一错误，需要该供应商清理自己的回放字段 |
| 真实多模型两轮回放 | 使用保存的 Key、`mossbridge.top`、当前 DSH 0.4 插件代码与 `routedFetch` 真实请求，各模型两轮。GPT `gpt-6.1-terra (0.08x)` 自动 Responses：第一轮 200/stop，第二轮向真实回放项注入 `synthetic: true` 后仍 200/stop，两轮均回答“收到”（2.05s / 1.98s）。Claude `claude-haiku-5-5 (0.18x)` 自动 Anthropic：两轮 200/stop，回答“收到”（3.38s / 3.29s）。Gemini `gemini-4-neon (0.5x)` 自动 Chat：两轮 200/stop，回答“收到”（2.01s / 2.46s）。均无 reasoning delta，无 400/参数错误 | 每厂商只选了一个低成本型号，未覆盖全部 26 个 GPT / 18 个 Claude / 7 个 Gemini 型号，也未测工具调用/图片回放；测试为接口回归而非 DSH 实屏对话 |
| DSH 0.4 工具适配 | 核对 0.4 `ToolSchema` / `ToolDefinition` / `ToolRunContext`：`output.schema/render` 等本插件生成工具已具备，`fs.resolve/writeBytes` 与 `workingDirectory.ensure` 签名未变；Host 的 `mossbridge_generate_image/video` 与 Client 设置入口均 active。真实 `LlmRuntime` 工具投影测试：传入 `alpha` 和带 `deferLoading:true` 的 `beta` 及含 developer 文本/`tool-addition` 的消息，DSH 自动折叠为完整立即工具列表，请求体只含 user 正文且两个工具均无 `deferLoading`。真实模型工具闭环（GPT Responses `gpt-6.1-terra (0.08x)`、Claude Anthropic `claude-haiku-5-5 (0.18x)`、Gemini Chat `gemini-4-neon (0.5x)`）：第一轮均 HTTP 200/`tool-calls`，正确发出 `bench_echo` 参数 `{"text":"ping"}`；第二轮回传工具结果 `PONG` 后均 HTTP 200/`stop`，回答“工具返回 PONG” | 没有调用真实付费的 `mossbridge_generate_image/video` 生成工具，只验证注册/契约/宿主能力；未逐模型测试多工具并行、超长工具历史或工具引用历史；插件未声明 `toolUpdate`，由 DSH 折叠为完整工具表是预期行为 |
| DSH 其他能力 | 真实 Cordis 重载、卸载重装及配置保留（临时存储）；凭据命名；模拟桌面回环转发、同源所有者校验和跨站拒绝；本机链接版本及中英文标题；旧版存储占用后已重新确认插件和设置入口 active | 未做完整桌面视觉与交互回归 |
| 设置界面 | 0.0.1 连接控制台：官网 Logo、厂商图标导航、全部/已启用与逐厂商计数、全选/清空、行末复选框、搜索及模型详情页；详情可编辑并恢复上下文/最大输出默认值，文本与图片固定开启。检查客户端语法、双语 132 个文案键、安装资源及实时设置入口 active | 未实屏验收最新厂商导航、勾选与详情改动；尚未验证浅色、深色、窄屏、键盘与触控交互。运行状态不代表视觉验收 |
| 模型参数覆盖 | 目录值与 OpenAI/其他缺省仍作为初始值；按模型保存 `contextWindow`、`maxOutputTokens` 后可跨重载保留，清空或恢复默认会删除覆盖；越界、小数、空值与旧版 `context` 的隔离均有断言。适配器元数据采用覆盖后的上下文与最大输出，未显式指定时实际请求体发送覆盖后的最大输出；新增模型详情 760px 静态预览检查输入、默认值、已自定义标记和操作区 | 未用真实模型验证每个自定义窗口/输出值是否被上游接受；超出该模型实际能力时可能由上游报参数错误 |
| 模型面板高度 | 浏览器容器高度由固定 56vh 改为 `clamp(240px, 100dvh - 360px, 580px)`，窄屏上限 560px；厂商栏与模型列表在各自容器内滚动，切换厂商、状态或搜索词时滚动到顶部。客户端语法与 68 项离线测试通过 | 未重新获取实屏截图，需在 DSH 当前窗口高度与更小窗口里确认面板底边和滚动条均位于弹窗内 |
| 新版品牌视觉 | 参考本地 `127.0.0.1:32731` 最新 MOSSBRIDGE 站点（只读抓取并检查暗/浅首页与定价页；无运行时依赖），统一 DSH 内的圆角、边框、蓝强调、品牌渐变、胶囊导航和卡片层级；概览余额卡升级为深蓝星夜品牌卡。用从插件抽出的真实 CSS 做 760px 明暗预览、500px 窄宽预览，检查文字对比、布局、换行和水印；`node --check` 与 68 项回归通过 | 最新改版未在 DSH 已登录 GUI 实屏验收，需刷新后确认主题、字体回退与弹窗内滚动条位置 |
| 概览减层次 | 额度迁入 `Header` 内的 `QuotaBanner`，与品牌和导航共用一张深蓝星空面板；当前配置改为无外框、无图标底框的 `overviewList`，只保留行间发丝线；底部唯一入口改为浅品牌渐变的 `siteEntry` 官网模块，整块可点击，含官方标志、标题、说明与圆形跳转按钮。更新 760px 明暗静态预览，检查合并边界、标题间距、分隔线及入口模块对齐；双语 132 个文案键、`node --check`、结构断言及 68 项回归通过 | 未在 DSH 实屏确认浅/深主题字体与滚动；其他页面的深色头部只经过共用样式检查，未逐页截图；未实际点击外部官网链接 |
| 刷新失败与 Key 保留 | 模拟目录刷新返回 HTTP 401、403、429、500 和网络失败：当前选中的 Key、凭据、存储中的选择、模型偏好、额度和上次成功目录均保留，界面错误说明保留当前 Key，`connection()` 仍使用该 Key 与缓存目录；随后刷新成功会清除错误并载入新增模型。全程未调用密钥删除；推理适配器遇到 401/429 也不会重试、切换或停用 Key | 未对真实被吊销 Key 或真实限流账号联调；最后以用户实际界面确认错误提示与重试体验 |
| 会话模型标签 | 适配器元数据不再把协议名写入 `description` 或 `badge`；已选模型的徽标只保留能力文字（默认对话模型为 `图`）。断言四协议模型元数据的 `badge` 均为 `{text:'图',tone:'neutral'}` 且描述不含协议 | 未在 DSH 实屏确认最终标签像素宽度；需刷新后在会话模型选择器查看 |
| 会话粘性与提示缓存 | DSH `sessionId` → 稳定 SHA-256 前 32 位十六进制：四协议及自动回退统一 `X-Session-Id`；OpenAI 家族的 Chat/Responses 请求体写 `prompt_cache_key`；Anthropic 家族的 Messages 写 `metadata.user_id`，并在 system、最后一个 tool、最后一个用户消息的末尾可缓存块写入 ephemeral `cache_control`（最多三处）；Gemini 只带头，非对应组合不注入原生字段。断言会话稳定、不同会话隔离、不泄露原始 ID、无 sessionId 时无缓存字段，保留原有 body 语义 | 未对真实 OpenAI/Anthropic/Gemini 账号发起计费请求验证缓存命中、最小可缓存长度、TTL 及个别中转是否完全兼容这些字段；网关需启用渠道亲和/缓存优先 |
| 刷新并发与首字 | 四个刷新请求同时发起；已有成功目录超过 5 分钟后，`connection()`/`list()` 不等待目录或其它元数据，先用当前目录并只启动一份后台刷新；测试用假时钟和挂起的 `/v1/models` 确认两条路径在 100ms 内返回、无重复刷新，释放后才替换新目录。后台刷新只请求 `/v1/models`、`/api/pricing`，不请求额度与状态且保留上次额度；显式刷新仍取四项。旧代际/切换线路后的后台结果被丢弃。模型请求头断言 `Accept-Encoding: identity`。全量 68 项通过 | 未做 DSH 实屏首字对比；长连接池仅在直连路由启用，实际服务端排队仍由上游决定；代理线路的 A/B 未实测 |
| 当前线路实测 | 仅读取插件配置的 `origin=mossbridge.top`，未查看任何 Key/掩码。本机 `curl https://…/api/status` 三轮：`mossbridge.top` 首字节约 0.57–0.62s，`z1rry.cyou` 约 0.57–0.61s（同 IP 192.238.239.110），`api.z1rry.cyou` 经 Cloudflare IPv6 约 0.73–0.78s；单次 TLS 约 0.39–0.43s。Node 原生 fetch 在 1.2s 空闲后复用同一 socket，在 5.5s 空闲后新建（即使 fetch `keepalive:true`） | 测量是单机单时点，不能代表高峰/其它网络；DSH 全局 fetch 的连接池超时未调整，自行建 http.Agent 会绕过 DSH 代理，因此未采用 |
| 真实模型实测 | 2026-12-27 使用保存的 Key 与 `https://mossbridge.top`，通过真实 `createHub → createAdapter → SSE` 链路调用唯一启用的 `deepseek-flash (0.4x)`（Chat 协议），共 6 次真实请求。目录冷加载 656/682ms；模拟过期后 `connection()` 1.4ms（后台刷新 211ms）。6 次 HTTP 均为 200/`finish=stop`。2 token 短答的首个流增量：新连接 1134.9ms、0.7s 后复用 1453.5ms、空闲 6s 后 1700.0ms；首次 `cacheReadTokens=0`，随后 1792。正常回答（81–103 个中文字）首个流增量（含 reasoning）1.15/1.43/1.90s，首段正文 1.39/1.63/2.25s，总耗时 1.57/1.88/2.59s，输出 92/85/136 token；三次均 `cacheReadTokens=1792`、未缓存输入 254–261。请求头实际 `accept-encoding=identity` | 单机单时点、非严格 A/B；`deepseek-flash` 非 OpenAI 家族故未发送 `prompt_cache_key`。热连接未比新连接更快（服务端响应/排队主导），不能把本次差异归因 TLS；插件解析耗时仅约 fetch headers 后 0–8ms。未启用/测试 GPT、Claude、Gemini 模型，未做真实 5 分钟等待（用时钟推进模拟过期） |
| 长连接池真实 A/B | 当前直连 `mossbridge.top`，真实 `deepseek-flash (0.4x)`，每次请求前空闲 6.2s、交替 A/B，所有 200 且共享缓存命中。含思考各 4 次：默认池 4/4 次新建连接、首增量 1697.7ms→长池 1264.1ms（0/4 新建，省 433.6ms），总耗时 2401.4→1862.3ms。关闭思考各 3 次测可见首字：默认池 3/3 新建、均值 1892.7ms→长池 1289.2ms（0/3 新建，省 603.5ms，中位省 497.7ms），总耗时 2196.6→1635.1ms | 单机单时点的小样本真实 API 测试；未启用/测试 GPT、Claude、Gemini；代理线路需回退，不能套用这些数字；服务端关闭空闲连接后仍会重连 |
| 长连接池接入 | `src/transport.js` 从 DSH 安装位置解析宿主 `undici` 与 `@deepseek-ai/dsh-http-proxy`；仅当无代理环境、该 origin 判定直连、输入为字符串/URL 且 body 为简单类型时用宿主 `undici.fetch` + `Agent(keepAliveTimeout=300000, keepAliveMaxTimeout=600000, connections=16)`，否则回退原生 fetch。真实接入验证：目录加载后空闲 6.2s 调模型，新增连接 0、HTTP 成功、可见首字 1413ms、总耗时 1598ms；`FormData` 自动回退后本地 multipart 上传标记正确。单元断言直连走池、代理/策略异常/非法 URL/FormData/宿主不可用回退、销毁只调用一次；插件卸载销毁池 | 未会在真实 DSH 启用代理的进程里验证回退路径；宿主 `undici` 属 DSH 安装内部依赖，版本变化时若解析失败会回退全局 fetch；未在真实 DSH 实屏做开关对比 |

回归：`node --test --test-reporter=spec test/*.test.js` 68/68 通过。宿主检查：在 Desktop 的 Git Bash 会话内运行 `ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" test/desktop-smoke.mjs`；不读取个人凭据或历史。

## 界面验收（不发起推理）

1. 从概览进入密钥、模型、生成工具或网络；检查域名、掩码及当前项与已保存设置一致。确认删除对话可取消，不需要真正删除密钥。
2. 在模型页叠加搜索、厂商、启用状态，检查没有结果时能一键清空。点击模型进入设置页，核对协议、输入类型、启用开关、推理强度和窗口；返回后应保留筛选并回到该模型。切换宽度、深浅色，检查文本、焦点和控件是否被裁切。
3. 确认「多媒体」有单独的生成配置及返回「模型」的入口；未选择生成模型时不应误报已开启。
4. 在「网络」点击「测试全部线路」，三条线路应各自显示毫秒或明确的失败原因；切换任一线路后再测试，只改变对应状态，不更改当前线路或消耗额度。这是网络响应，不是推理速度。

## 小额联调建议（需自行授权消费）

1. 在设置中用低额度测试 Key 逐站验证，确认目录与网关控制台一致。选任意两个模型分别锁定不同协议，重新打开设置确认保留。
2. 每个厂商选一个当前有权限的模型，先发简短问答，再测试工具调用。不要将接口 200 等同于模型理解媒体。
3. 仅在明确支持的模型上分别发送含随机数字的图片、读出口令的 WAV、画面前后顺序不同的短 MP4，文件名与问题不要泄露答案；验证答案、账单及日志。
4. 换到纯文本模型，应拒绝不兼容媒体。生成任务另行选择默认模型测试；超时请先查已有任务，不要重复提交。

# R2.2 平台身份与真实 AI 能力接入设计

日期：2026-12-08（Asia/Shanghai）。状态：规划评审，未批准实施。承接已通过技术检查的R2.1，用户验收仍单独记录。本设计细化[架构70](70-cloud-rebuild-architecture.md)、[AI设计80](80-cloud-ai-execution.md)和[执行110](110-cloud-execution-r21.md)，不替代前序成果。

当前实施登记：用户已批准R2.2整体实施，并允许使用prod既有身份/工作区做MVP验收，优先推进可用链路。前述规划状态保留为审批时记录；本批已进入实施。独立Call账本采用追加0007与51表最终模型，原0004–0006及冻结模型不改；官方协议要求Atlas数据面usageType只能为normal，验收用途仅本地记录。已有加密mesh及SSH隧道是受控内网传输选项；公网只允许TLS。技能发布信任#145仍待上游核定，MVP使用产品私有方法及正式只读工具，不宣称外部技能已验证。

续进登记（2026-12-08）：用户要求继续R2.2。补强C2单产品响应的workspace/product绑定及bundled-only的null tier语义；中央会话失败不得落用旧权益。另将Runos可选结果反馈放到统一outbox业务事件确认之后，反馈失败不得重发已确认业务事件，只向受控观察端提供无原文的反馈状态。只对实际成功调用Runos的已完成Step反馈，纯模型Step不虚报工具结果。新增真实HTTP/PG反例，不追加付费模型或生产变更；AC05真实用户撤权演练与AC19上游信任仍分别保留。

## 1. 目标与唯一执行链

本批让真实身份、订阅、Atlas推理与Runos能力进入同一持久执行链：可信身份求值 → R1 Scope/RLS → R2.1 CommandReceipt/Run/Step → 外呼意图及预算 → 平台适配器 → 结果持久化 → 原验证器/Checkpoint → 原outbox/Projection。不是再造一套聊天调度器。

模块边界用于隔离职责；端到端验收必须贯通前序。R2.2输出可复用的能力接入底座，R3再接六环节领域规则和正式页面。仅“接口200”“能出字”不构成本批完成。

## 2. 前序承接与后序出口

| 前序已交付 | 本批怎样接入 | 不变量 / 交给R3 |
| --- | --- | --- |
| R1.1 IdentityPort、authorizeScope、生命周期 | 可信平台适配器签发进程内Scope；增加显式集成装配入口 | 不接受请求自报租户；默认候选仍未配置；R3通过同一入口取业务权限 |
| R1.2 PostgreSQL、事务Scope、RLS/列权限 | 身份、外呼、回执、授权修订均落同一租户模型 | 个人org可空；跨tenant/workspace/product无读写；无第二数据库 |
| R1.3 FileService、不可变文件版本、私有OSS | 输入Manifest引用已授权版本；大结果仍经ArtifactStore保存 | 不绕过文件授权，不重复实现对象上传；提供R3来源/结果接口 |
| R2.1命令、Run/Step/Attempt、租约/fence | Provider在每次操作绑定受控上下文；恢复仍走原Worker | 重领不等于安全重发，既有执行v2不静默改语义 |
| R2.1授权与Goal预算 | 把目标授权、短期票据和每次外呼预算分清，并追加必要增量 | 续票不清零Goal预算，用户/OBO不偷偷变service |
| R2.1事件/outbox/投影 | 服务进展映射为真实阶段、计数、最近数据时间和安全错误 | 主区/小瑜/任务栏以后读同一投影，不让客户端发起恢复 |

## 3. 已核对事实与待核定契约

来源：[固定源码清单](assets/r22-plan-sources-2026-12-08.json)。本仓基线765c4ca，平台本地2dd0fc0；远端只读Atlas854e3fd9、Runos3f2abff。源码不是部署证明，计划中的接口以实施A核定的版本为准。

| 项目 | 当前证据 | 本批处理 |
| --- | --- | --- |
| 平台换票 | product_210与token-exchange.service：OBO/service分离，RS256、单aud、300秒不可刷新、workspace覆盖检查 | 分开验证会话、成员、订阅、产品权益；换票成功不是全部对象授权 |
| Atlas流 | 官方runtime.types：text/reasoning/tool_call/done/error；旧消费端有SSE/[DONE]解析 | 核对运行契约、终止条件和真实最小样例；不套OpenAI格式猜 |
| Atlas期限 | timeoutMs可省略，thinking/maxTokens有正式字段 | 不默认继承90/240秒总限时；有限输出预算和数据空闲仍生效 |
| Runos | /v1/mcp；discover/resolve/invoke/report_outcome；sync正式，其他模式仍预留 | 只启用证实支持的操作；call_id及idempotent不等于费用去重或结果查询 |
| 技能摘要 | #139的delivery_digest/skill-package-v1已有源码 | 实际交付逐字节验摘要；不把摘要叫发布签名 |
| 技能信任 | [Runos#145](https://github.com/vxture-foundation/vxture-runos/issues/145)仍OPEN | 正式信任契约/样例是依赖；无法验证的包不执行，不用本地假验签替代 |
| 后台续权/撤权 | 本地有服务换票与OBO规则；跨会话恢复、撤销时效未在新链实证 | 核定正式会话/授权机制和撤销时效；缺能力登记到平台，相关出口保持未通过 |
| 外呼恢复 | 当前未证实面向消费者的Atlas结果取回、费用去重及逐操作Runos查询能力 | 一项项登记supported/unsupported/unknown；unknown先核对，不创造查询端点 |

## 4. 身份、订阅和后台目标授权

身份可信源、当前产品权益、具体对象权限和目标自动化授权分别求值。保留现有Jadera产品UUID、订阅、OIDC及bidproposal历史商用键；仓库改名不触发重新注册产品。

目标授权固定租户/工作区/产品、发起者、允许执行主体、项目/版本/资源Manifest、工具allowlist、自动采纳范围、预算和到期/撤销规则。R2.1现有resources.maxUnits与Scope到期快照不足以代表长期委托，需要显式演进；不是简单把expires_at延长。

- 实时OBO：使用平台认可的用户会话/刷新机制换受众票；cookie和refresh/access token不写入Job、事件、普通表或日志。只保存受控凭据库引用及安全元数据。
- 离线继续：用户在目标创建时明确批准产品后台执行，平台支持该workspace的service覆盖后，绑定服务actor、requestedBy和目标授权。不能在OBO失效后自动切service。现有OBO任务需显式续权或授权转换并记录修订。
- 关页面只断观察者；token到期、目标授权到期、撤权和订阅失效分别处理。每次新外呼和采纳前复验当前授权。缓存键至少含issuer/aud/client/mode/subject/tenant/workspace/product/授权修订，不跨主体共享票据。
- 明确成员移除、封禁、订阅变更、撤销和平台不可达的检测来源及最长生效窗口。未得到正式保证不能宣称即时撤权；过旧/无法确认的授权停止新外呼，不无限使用旧快照。
- 流中票据到期按服务契约处理，不武断截断仍合法的长流。撤权后在途结果只能在已获准的内部收口权限下隔离保存，不向无权用户展示或采纳；缺收口契约则记unknown_outcome，不能绕过RLS保存。

恢复时从受保护目标授权和当前平台求值重新取得Scope，不反序列化WeakSet对象。服务自报requestedBy不是委托证明；必须匹配有效目标授权和注册服务身份。

## 5. 能力绑定与Atlas适配

现有Provider.execute没有Scope参数，querySupported是实例级布尔值。禁止用全局当前用户、可变闭包或单一querySupported代表混合服务。本批定义按Scope/目标绑定的内部调用上下文，或等价的不可变ScopedProvider实例；每次执行/查询都重验绑定。Query能力按具体provider/operation/version确定。若需改变内部端口，明确版本和兼容适配，保留执行v2命令/既有故障测试。

每个Step固定能力、精确版本、路由策略、输入/输出schema、技能/方法版本、操作语义和信任证据。外发ContextManifest只装载被授权FileService版本与最小摘录；外部文本不能改写工具、目的地或权限。配置化目标校验TLS、允许主机、重定向和响应大小；不从模型输出取任意URL访问。

Atlas适配器负责正确aud/scope和租户归因，taskId关联持久Step、requestId关联一次真实外呼，记录Run/Step/Attempt/Call映射。禁止tenantId缺失时回退orgId或产品码；缺usage记unknown，不记免费/零费用，不由Jadera自报推理消费。

解析按官方版本契约完成UTF-8、跨chunk、帧大小、数据类型、工具调用和完成帧验证。只有合法非空text/reasoning/tool数据推进lastModelDataAt；心跳、注释和空包不推进。正文/思考计数按明确定义的Unicode码点累计；思考原文不进入公共日志和事件。工具续轮必需的reasoning信封仅按官方契约在受控私有上下文完整保留，不能用展示分片重建，也不丢未知签名字段。

传输HTTP200或done不自动等于可采纳业务结果；按正式终止契约、finishReason和输出schema核验。局部内容不采纳。持续有效流不设默认固定总时限；建连/首数据/有效数据空闲各自有有界配置，显式用户deadline及token/轮数预算仍能停止新工作。abort仅表示本地停止等待，不宣称远端停止或免费。

## 6. Runos技能、工具与受控循环

discover只负责查找；resolve固定精确版本、operation、schema和交互模式；通过信任与摘要检查后装载技能。私有Jadera方法留产品方法库，不冒称Runos已供给。缺正式信任契约时可验证其他独立分支，但本批相关技能装载出口仍受阻。

工具执行由服务器allowlist与Step资源权限控制，模型只能提出候选。服务端校验参数/schema、对象访问、风险、副作用、当前fence和授权，再持久化外呼意图。拒绝脚本shell、本地任意文件、任意网络或未受支持async模式。

模型调用 → 工具候选 → 授权/预算 → Runos调用 → 结构核验 → 受控tool result → 下一模型轮，每次出站都有独立Call记录、预算和恢复切点，不能全部藏进一个Provider.execute后遇错从头重跑。工具输出保持不可信，不得注入新的系统指令。

sync超时但执行结果不明，仍是unknown；idempotent=true不等于有结果取回/费用去重。已知调用前限流可按正式语义有界延后，泛化500/timeout/isError不可直接重试。report_outcome经原outbox尽力报告，失败不回滚已成功的业务产物，不冒充模型计量。

## 7. 持久账本、预算与恢复承接

在R1模型/0006之上登记必要增量，拟下一编号0007（实施前核定）。优先复用authorizations、input_manifests、tool_calls、budget_reservations、artifacts和outbox；既有tool_calls只表示工具，不混装所有Atlas调用。增加通用provider call及回执关联的逻辑模型，锁定字段后提交独立最终模型/升级反例，不改R1/R2.1冻结文件或承诺固定表数。

每个外呼至少保存：Scope/Run/Step/Attempt/fence、父Call/轮次、provider与精确operation/version、context/参数hash、授权修订、预算预留、发送阶段、requestId/call_id、查询与幂等语义、结果文件/hash、usage是否已知、服务端回执引用、状态/安全错误/时间。敏感内容走授权文件/私有上下文，非日志；票据只有受控引用。

R2.1 maxUnits继续表示本地执行上限，不暗称token或金额。新外呼分别预留可解释的token/金额上界；实际消费以Atlas/Runos可信服务端回执为准。stream usage丢失、已扣费无正文、断流和未知结果不得释放成“未花费”。真实金额无法预知时不得无限付费探测。

| 断点 | 承接前序的恢复动作 |
| --- | --- |
| 未发送 / prepared | 新fence及当前Scope核验后执行剩余操作 |
| dispatch_intent / 中途断流 | 用具体操作正式查询/取回契约核实；无支持则unknown，保留预留，禁止自动重发 |
| Atlas正文/工具结果已持久化 | 只恢复核验或下一轮，不重做已完成外呼 |
| 已verified / applied | 原Checkpoint、CAS、outbox续跑；调用数和采纳次数不增加 |
| 授权失效 | authorization_required；明确续权后承接同Goal预算与已完成产物 |
| 工具/技能版本改变 | 新绑定和显式重规划，只失效必要下游，不静默升级旧Step |

## 8. 联合装配与可见反馈

新增显式的集成验收装配入口，注入真实/协议fixture的身份、PG、对象、Provider和ArtifactStore。默认main不自动读生产配置或启动Worker；R3/R5再把该装配接业务路由和生产生命周期。不引入RUYIN包、SQLite、LibreOffice或新的框架。

同一Run联合验收：FileService合成输入 → 可信Scope → 命令 → Worker → Atlas → Runos只读工具 → Atlas续轮 → schema核验 → 大结果文件 → Checkpoint → outbox/Projection；中间退出控制进程并杀Worker，再从相同账本恢复。单测都绿但链路不通，本批不能完成。

既有投影扩展精确阶段（授权核验/换票/等待响应/正在分析/接收正文/调用工具/核验/结果待核对）、正文/思考计数、最近合法数据和错误关联号。用户能判断谁在执行、有没有新数据、为什么等待。只提供原统一投影及脱敏验收视图，不新造第二套工作台；R3接既有DS、48px一行头和全局小瑜状态。

## 9. 出口、缺口和验证边界

完整AC01–AC32在[任务470](../70-workplan/470-cloud-capability-r22-plan.md)。出口必须同时有前序回归、正式协议反例、真实PG/HTTP跨进程故障、同一Run联合链、少量真实服务结果及费用/调用记录。模拟不能替代真实接入，真实请求成功也不能替代崩溃测试。

平台后台授权/撤销契约、Atlas结果查询语义、Runos技能信任及可用只读工具逐项登记负责人/issue/版本/验证条件。前两项缺失时不能以service绕过或猜查询；信任不明不执行包；缺只读工具不换成付费模型假装工具验证。独立任务继续，受阻出口明确保留。

本批只提出将来真实调用的限额，当前不调用。实施审批对象及真实测试范围必须明确；缺现有合法账号/测试workspace/已配置服务访问，先完成非依赖项和具体受控测试材料，再就新增资源提出审批。生产DDL/Worker/部署、真实项目、全量小文件业务链、Office和R3实现不在本批范围。

## 2026-12-24：即将到期订阅的接入修正

本节承接既有C1/C2接入，修正登录后误拒绝，不改变业务流程、页面布局、租户Scope或成员权限。平台依据固定为`vxture-platform/vxture-platform@869baa9a992a8f2ac7890dc59500251a60f55758`的`workspace-entitlement.read.ts`及`entitlement-view.ts`：`expiring`在真实服务期结束前仍有覆盖，`current_period_end`是该订阅的实际期限。生产既有项目工作区的只读服务身份检查返回200、`expiring`、有效`starter`及未来到期时间；服务身份检查不等于用户登录验收。

Jadera继续接受平台确认的active、trialing和独立bundled覆盖；增加对expiring的有界接受：`current_period_end`必须为有效时间且严格晚于当前时间，到达期限立即拒绝；缺期限不得推断永久有效。可信Scope的有效期同时截到该期限，已有Scope也不能越过到期时间继续操作。其他非服务状态仍拒绝。工作区/产品绑定、中央会话、成员/账号有效性和只读权限原有检查全部保留，不增设服务身份回退。

验收覆盖原先误拒绝的未到期expiring、到期瞬间、已过期/缺失/畸形期限、停用状态、独立bundle、错工作区/产品及真实浏览器登录后的bootstrap/项目读取。仅本地合成能力；生产仅正常产品身份的只读C2诊断，不调用AI/Office、不改订阅或数据。上线仍经原PR检查和production人工审核；当前聊天无法连接浏览器，真实用户在线验收单独待确认。

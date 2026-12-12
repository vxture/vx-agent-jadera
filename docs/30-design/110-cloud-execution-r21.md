# R2.1 持久执行、恢复与统一状态：详细设计

初版：2026-12-06；实施更新：2026-12-08（Asia/Shanghai）。状态：用户批准A–F，R2.1本地实施与验证完成，待用户验收。
规划基线为911164d，实施分支从dae6bf8继续。R1已由用户整批验收通过；R2.1结果见[实施140](../40-implementation/140-cloud-execution-r21.md)，不代表真实AI或生产已接入。
任务：[460](../70-workplan/460-cloud-execution-r21-plan.md)。上位设计：[架构70](70-cloud-rebuild-architecture.md)、[执行80](80-cloud-ai-execution.md)。

## 1. 从已存在的结构到真正运行的后台

| 核查事实 | R2.1落位 |
| --- | --- |
| `execution`已有21张表，含goals/runs/steps/attempts、leases/dispatch、events/outbox/projections等 | 复用现有账本，补控制器与必要增量；不另造第二套Job库 |
| `createPostgresPersistence`已实现可信Scope、短事务、普通角色核查和连接池清理 | 调度、控制和提交都走同一事务机制；网络等待在事务外 |
| `session.ts`只有项目/文件固定SQL；未登记的执行语句会默认归project.write | 执行Repository新增固定SQL并显式绑定execution动作；未知语句拒绝，不借project.write权限 |
| `contracts.ts`的v1 JobState比数据库状态少；CapabilityPort返回unknown | 新执行契约v2独立登记完整状态/结果类型，不破坏v1项目/文件接口；真实能力适配在R2.2 |
| 默认main和lifecycle仍scheduler=disabled，尚无后台循环 | 本批新增显式隔离fixture Worker入口；旧Web与默认入口不自动启动调度 |
| 现有Scope由进程内WeakSet证明，不能跨进程序列化复用 | Worker每次通过受信Scope提供器重新鉴权；Run只存授权引用和身份事实 |

目标是可恢复的执行内核，不是用动画模拟AI。六阶段业务StepSpec及页面接入在R3，真实模型/技能/工具在R2.2。

## 2. 唯一权威与模块边界

控制端提交类型化命令 → PG事务落命令回执/Run/计划/步骤 → Worker受控领取 → 记录调用意图 → 能力执行 → 保存结果 → 核验 → CAS/fence采纳 → 事件/outbox → 统一投影。

| 模块 | 责任与限制 |
| --- | --- |
| CommandService | 校验actor、动作、expectedRevision、幂等请求hash和资源范围；不直接发能力请求 |
| PlanRegistry | 注册受控步骤kind、handlerVersion、输入/输出schema、验证器和恢复策略；拒绝环/跨计划依赖/任意脚本 |
| ExecutionRepository | 参数化SQL；同S、project、Run、plan、step关系；无任意客户端SQL和事务句柄泄漏 |
| Dispatcher / Worker | 领取、租约、执行闸门、生命周期与恢复；不从页面轮询触发执行 |
| AttemptProvider | 测试用typed execute/query结果，区分未发送、已知失败、完整成功、未知；不得只看HTTP200 |
| RecoveryController | 基于持久阶段与能力契约决定续接/核对/等待，不把所有非成功状态改running |
| ProjectionService | 同一快照/事件支持主区、小瑜、任务栏和首页；安全中文说明、精确sequence及观测时间 |

本批不引入Redis或额外队列服务。PG是持久事实源，outbox采用至少一次投递与消费者去重；不承诺外部供应商“恰好一次”。

## 3. 契约和控制命令

执行v2采用独立schemaVersion=2的类型与解析入口，v1保持原样。强类型command/result/progress及明确不支持版本的错误代替unknown透传。UUID、revision、cursor与bigint边界仍严格校验；不允许隐式截断为JS不安全整数。

所有写命令携带requestId/idempotencyKey/expectedRevision及受限payload；Scope/actor来自可信后端，不能由payload声明。回执按S+actor+operation+key唯一：先查相同hash的原回执，再做新命令CAS；同键不同内容冲突，丢回应重放返回原结果而不重复执行。

| 命令 | 行为 |
| --- | --- |
| start | 原子创建Goal/Run/计划/步骤/派发记录和回执；同版本同目标已有活动Run时返回已有活动目标或明确冲突 |
| pause | desired_state=paused；停止领取新步骤，在安全点收口在途调用；尚在收口时派生显示“正在暂停” |
| resume | 重新取得有效授权，重查当前输入、计划和依赖，只继续现有Run剩余可执行步骤 |
| cancel | desired_state=cancelled，记录明确actor与原因；在途结果仍按协议核对，不伪造远端已终止 |
| retrySelected | 只给明确选定、已知失败且符合策略的步骤新增Attempt；保留失败历史和有效上游 |
| restart | 已取消目标创建带parent_run_id的新Run；已验证且授权/指纹/契约仍有效的产物可建立复用记录，旧Attempt不复活 |
| replan | 新建不可变PlanRevision及输入manifest；局部失效必要下游；不覆盖人工稿，不偷偷扩大授权 |
| decide | 仅处理明确HumanRequest、选项与输入指纹，旧决定/旧修订拒绝；业务上如何取舍留R3 |

读取snapshot/events不创建任务、不续租、不发请求。无效或不存在的跨S资源不泄漏存在性。暂停、失败、超时、撤权和用户取消保留各自原因；父Run状态由当前有效计划/依赖归纳，旧失败记录不覆盖新成功结果。

## 4. 调度、执行权与租户隔离

1. Dispatcher只接收受信后端提供的有限授权Scope集合。隔离验收由测试权限提供器重新签发Scope，不接受客户端上传Scope JSON；跨租户业务队列发现与平台授权提供器在R2.2实现。
2. 每个S内按固定顺序有界领取，使用短事务和`FOR UPDATE SKIP LOCKED`或等价受审锁语句；按租户轮转，设每S持久并发限制和每进程总并发上限。
3. 领取同时写lease owner/fence/lease_until/heartbeat并固定Attempt的execution fence；fence递增以PG为准，不用客户端时钟判定租约到期。
4. 发出新调用前再次确认租约/授权/输入，提交dispatch_intent后才允许网络调用；两者无法与网络原子提交，崩溃窗口必须按未知处理。
5. Worker在网络等待期间用独立短事务续租。续租失败即停止新动作；旧调用仍可能返回，不允许凭本地缓存fence采纳。
6. 最终采纳再次锁定并比较owner/fence/lease/Run desired-state/当前plan/输入指纹/基线revision/授权。过期结果隔离为历史，不能覆盖当前稿或解锁下游。

重领步骤不修改旧Attempt的不可变fence。确认未发送时，新执行权创建新的派发尝试；核对或恢复已有结果时，单独记录恢复动作与原始Attempt关联，当前有效checkpoint使用新fence。不能把旧Worker的过期Attempt直接改成新owner继续写，也不能丢失原始生成来源。

运行角色继续非owner、无BYPASSRLS，所有事务带S。不能新增一个跨租户万能SELECT以方便调度。本批不承诺跨部署的供应商全局配额；真实服务限流和服务身份调度在R2.2接入后验证。

同目标活动槽位至少按S+project+compilationVersion+canonicalTarget区分，不包含可任意变化的requestId。暂停/待输入/未知结果仍占活动槽；failed/stale/succeeded/cancelled是否退出以明确终态矩阵为准。失败任务重试或旧任务重规划需重新竞争该槽位，已有新Run时拒绝并提示当前目标，避免恢复时出现两个有效写入者。

## 5. 调用账本与结果提交

| 持久阶段 | 崩溃后的恢复 |
| --- | --- |
| prepared，代码尚不允许外呼 | 新Worker重新鉴权和领取；新fence下可安全派发 |
| dispatch_intent，可能已经发送 | 进入reconciling，通过正式查询键核对；无查询/幂等契约时unknown_outcome，不能自动重发 |
| receiving，只有部分合法数据 | 部分流不是完成结果；查询完整结果或保留未知状态，不把半截文本当产物 |
| result_durable，完整输出与摘要已持久 | 只恢复核验，不重新执行生成能力 |
| verified，核验结论已持久 | 只恢复本地采纳事务；仍需重查授权/指纹/fence和revision |
| applied，检查点与提交已完成 | 只补outbox/投影/通知；不重复采纳或重新调用 |

每次能力调用一个Attempt，核验若需外呼也有独立Attempt；本批测试使用确定性核验器，不引入真实模型。生成、核验、采纳三个阶段有独立证据。
小结果复用`execution.artifacts.inline_result`的64KiB上限；大结果通过既有FileService先存不可变文件，再绑定artifact。R2.1验证用本地受控对象协议fixture，不为调度测试重复消耗真实OSS；不会把大正文塞进事件/回执。

短事务内同时提交业务测试产物绑定、Step/Run状态、Checkpoint、Event和Outbox；失败全回滚。对象上传已成功但绑定失败的产物走R1.3孤儿规则；不能以删除已确认文件“回滚”业务。
预算预留/结算/未知状态用确定性单位验证控制行为；真实计量以Atlas/Runos服务端回执为准，不把字数或测试单位当正式账单。

## 6. 暂停、取消和时间管理

desired_state表示用户目标，observed_state表示已观察事实。“正在暂停/取消”由二者和在途Attempt派生，不新增与两者冲突的第二个状态字段。

- pause：立即停新领取；已有调用可在授权有效时安全保存并核对结果；不派生下游，安全点达到后paused。resume复用已持久且有效结果。
- cancel：立即停新调度；有可靠cancel协议才请求远端取消。结果仍未知时保留核对标记，不谎称取消成功；收口后旧Run终态不能复活。
- timeout/授权失效：分别记超时或authorization_required，不修改成“用户取消”。重新授权也不能清除未知外呼事实。
- needs_input：只阻塞相关依赖，独立分支可继续；业务决定聚合方法在R3.3落地，本批用typed合成问题验证。

三类时钟：lease heartbeat只说明执行器活着；last_model_data_at只在合法非空正文/思考/工具事件到来时更新；last_commit_at只在业务检查点提交时更新。轮询、SSE注释、空包不能刷新后两者。
持续合法流不设固定90/240秒总耗时截断；首数据、有效数据空闲、授权/预算及有限修复次数各自处理。配置必须显式有界：租约续约间隔小于租约TTL的一半，读取/锁/停止均有上限；具体生产阈值留R2.2实测，本批用可控时钟和虚拟长流验证，不能据桩耗时承诺生产速度。
已知未执行的限流/暂时拒绝采用有界指数退避和抖动，服从Retry-After；无法确认是否执行的网络失败进入核对，不列为普通自动重试。

## 7. 增量数据影响

下表保留A工作包的设计要求。实际追加0006及独立R2.1模型，最终50表739列148个复合FK、177个CHECK；R1模型和0004/0005不改写。

| 对象 | 必要补充或核查 | 不变量 |
| --- | --- | --- |
| runs | 同目标concurrency_key与活动唯一索引；控制原因/命令来源 | 不同幂等键也只有一个有效活动目标；恢复重新竞争槽位 |
| steps / plan_revisions | 精确handler/验证策略版本、输入manifest和图校验结果 | 固定版本可重现；不把可执行任意代码放入JSON |
| attempts | 不可变执行fence、生命周期时间、合法正文/思考计数、受限错误分类 | 旧执行者不能提交；计数非负；未知与已知失败可区分 |
| artifacts / checkpoints | 必要的同S复用来源FK、生成Attempt和恢复来源关联；确认的文件版本引用；严格有效fence | 新Run复用旧产物有可追溯关联，不伪造本Run新生成；文件内容不可改 |
| command_receipts / execution_events | 命令语义hash、事件序列/版本，核对唯一键和索引 | 回执重放不新建任务；同Run事件单调且可去重 |
| outbox_entries / projections | 发送中崩溃后的claim过期/重领条件；事件版本和游标保护 | 重复投递不倒退，不能永久卡在sending |
| authorizations / budget / dispatch / leases | 固定语句和列权限补齐，重查授权与有限额度 | 授权引用不是bearer token；不释放未知调用的预算预留 |

表列/索引/约束数在完整增量清单审查后记录，不提前宣称固定数量。R1模型和0004/0005保持原样，增量及新模型单独保存；初始化、升级、重放、旧合成数据回归都要验证。历史数据若无法安全推导新语义字段，迁移必须明确拒绝或提出确定回填方案，不用随机默认值掩盖；真实数据迁移属于R4。

## 8. 统一投影与安全反馈

快照返回runId/planRevision/revision、desired/observed、sourceSequence、observedAt、已核验/总步骤、当前尝试、三类时钟、正文/思考字数、阻塞原因、允许动作和安全错误码/中文说明。
统一投影没有第二个业务调度器；状态提交、事件/outbox同事务。异步投影可能滞后，明确sourceSequence与观测时间；需要即时状态时通过单条固定一致快照SQL读取事实，不在读取时回写投影。

- 事件按S+Run+sequence读取；重复忽略，发现缺口重新读快照；带错Run/Scope的cursor拒绝。
- 新Attempt字数可以重新计数，但必须同时显示attemptId和调用阶段；旧Attempt字数不能串入新调用。
- 只显示“正在分析”、字数、最近有效数据和当前步骤，不保存/披露模型内部思考原文。
- 返回旧快照或读取失败时保留最近已知值并标“状态暂未更新”；不编造0、不更新假时间、不由heartbeat推导AI仍在输出。
- 没有固定有效工作量分母时不给百分比；分母随新计划改变必须有计划修订说明。
- 主区、小瑜、首页未来取同一contract；本批交付contract和账本演示，R3接入既有DS/48px一行头，不另造产品页面。

## 9. 测试实现方式

规则测试使用可控时钟；实际租约/锁/CAS/事务由隔离PG16和普通服务角色验证，不用管理员连接代替业务行为。进程测试使用独立Worker和确定性能力HTTP服务，后者的调用/结果账本不随Worker退出丢失。
在明确屏障阻塞Worker，父测试确认阶段已持久后真实终止该进程；再启动新Worker，并审查供应商模拟账本、PG记录和产物摘要。不能仅抛一个异常冒充所有重启场景。控制程序退出也要真实发生，不能只关一个组件。
测试专用授权提供器只允许事先声明的合成Scope，过期/撤权/接管测试有独立鉴权事实；不从持久Run反序列化Scope。身份实现与生产装配强隔离。
资源保护用固定测试实例、专用临时目录/端口、最大进程数、故障测试总时限和finally清理；明确失败，不静默skip。无真实模型费用，无生产PG/OSS写入。

## 10. 验收矩阵

下列30组均已在本地真实隔离PG16.11通过。EX05–15包含真实控制/Worker进程退出、杀进程或事件循环阻塞；EX23使用注入时钟推进360秒。具体证据与限制见[实施140](../40-implementation/140-cloud-execution-r21.md)；远端CI、Atlas/Runos和生产尚未验证。

| 编号 | 场景 | 必须证明 |
| --- | --- | --- |
| EX01 | start双击/回执丢失 | 同键同hash返回原Run/回执，不增加派发和预算 |
| EX02 | 同键不同payload或旧revision | 冲突拒绝；原回执/状态不被覆盖 |
| EX03 | 不同key并发启动同目标 | 活动唯一约束生效，不建立两个有效Run；失败后重试也重新竞争槽位 |
| EX04 | 有环/跨计划/缺依赖/未知handler图 | 创建事务拒绝且无半成品派发 |
| EX05 | 控制进程退出与重开 | Worker继续；重开只读原Run，不触发start |
| EX06 | prepared后杀Worker | 旧租约过期后新fence接续，只有一次实际调用 |
| EX07 | dispatch_intent后杀Worker | 无requestId也先核对；不默认安全重发 |
| EX08 | 部分输出后断流/重启 | 半截结果不采纳；能力账本次数不被无依据增加 |
| EX09 | provider成功但回应丢失，可查询 | 取回同一完整结果，生成次数不增加 |
| EX10 | 未知结果且无查询契约 | unknown_outcome/阻塞明确，无自动重发或释放预算 |
| EX11 | result_durable后杀Worker | 只恢复核验，生成调用计数不增加 |
| EX12 | verifier失败/格式损坏 | 仅修核验或选定步骤，保留已生成正文，修复次数有界 |
| EX13 | verified后杀Worker | 从核验结果继续CAS采纳，检查点不重复 |
| EX14 | applied后通知未发或发送中崩溃 | outbox可重领；重复通知不重新提交产物 |
| EX15 | A/B争抢、旧A晚到 | 单一有效fence；旧结果不可覆盖、旧A不可新发调用 |
| EX16 | 无在途/有在途时暂停再继续 | 停新领取；安全收口后paused；继续只做剩余步骤 |
| EX17 | 用户取消与远端取消不明 | 原因/actor准确，停止新调度，未知外呼继续可核对 |
| EX18 | 已取消后重新执行 | 新Run+lineage，旧Attempt不复活，可复用结果有来源FK/hash |
| EX19 | 选定失败步骤重试 | 仅新增所选Attempt，成功/无关分支不重跑 |
| EX20 | 到期/撤权/非原主体续接 | 停新动作；不得OBO降级service；无权限者不能读取结果 |
| EX21 | 修改输入或人工稿后晚到 | 仅必要下游stale，旧结果不覆盖当前稿，无关成功步骤保留 |
| EX22 | 决定重复/迟到/输入已变 | 幂等或冲突明确，不悄悄重提或解锁旧依赖 |
| EX23 | 连续合法长流超过90/240秒 | 虚拟时间越过旧限时仍可完成；不由总时长误杀 |
| EX24 | 心跳/注释/空包持续而无有效数据 | 不刷新数据/提交时钟；按空闲与未知策略收口 |
| EX25 | 已知未执行的限流/退避/预算耗尽 | 遵守Retry-After/上限，无忙循环或无限自动修复 |
| EX26 | 重复/乱序/缺口事件与旧快照 | sequence单调；缺口补快照；读失败不归零，不串Attempt字数 |
| EX27 | 跨tenant/workspace/product及pool.max=1复用 | 读/命令/领取/产物/事件/cursor均不泄漏或越权 |
| EX28 | 事务失败、连接断开、锁超时、提交回应丢失 | 原子提交或安全回滚；回执能确认已提交结果，坏连接不复用 |
| EX29 | DDL初始化/升级/重放、约束/权限变异 | 最终catalog匹配，缺库/坏库/删除关键约束真正失败；R1回归通过 |
| EX30 | 日志/证据/产物与交付审查 | 无凭据/业务正文/思考原文；调用账本/hash可核查；无宿主依赖，默认入口无生产调度 |

EX01/03/06–19重点检查调用与采纳次数，而非只看最终状态。跨进程/真实PG与纯规则用例分别标注；远端CI和真实服务没有运行就不能记通过。

## 11. 评审选择与后续边界

建议本批采用：PG单一权威、显式Worker、执行契约v2、短事务+fence、未知先核对、已完成结果复用、统一快照/事件、有限Scope调度、真实PG+独立进程故障验证。
本批不需要用户决定生产租约秒数、付费预算或模型路由；这些值由对应服务契约和实测在R2.2锁定。本批只锁有界配置关系与测试参数，并在实施记录说明数值。
R2.1完成验收后再做R2.2：平台产品身份/后台授权/订阅、Atlas流与真实回执、Runos技能和工具可信装载及调用。旧真实结果、秦岭项目、stable存储配置和桌面备份不因本批改变。

## 12. 2026-12-08 实际落位补充

R2.1 A–F完成本地验证：59单元、30数据、24文件、30执行组通过。最终模型50表739列148个复合FK、177个CHECK。具体模块、测试、差异和未验范围以[实施140](../40-implementation/140-cloud-execution-r21.md)为准。

独立能力桩采用私有IPC与独立磁盘账本，无额外监听端口；生产HTTP/SSE适配不在本批。共享状态动作字段为stateActions，只表达状态建议，不能产生权限。生产主体续权/委托在R2.2核验。
大结果以4MiB的类型化结果边界和FileService落盘验证；超过32KiB即走不可变文件，避免PG的64KiB JSON上限与中文字符/JSON格式开销。普通事件不携带产物正文。
新授权引用仍按同一Goal累计预算；原主体撤权后，同旧policy修订不能直接续权。恢复时保持原始派发身份，终态原Attempt不复活；新恢复Attempt有自己的有效fence。
outbox确认比较claim修订，补齐同owner名称重启的旧回调问题。提交回应丢失的连接直接淘汰，命令重放通过持久回执确认是否已提交。
命令语义摘要包含operation、expectedRevision和payload；requestId只用于链路关联。丢响应重放时即使换了requestId，仍返回相同幂等回执。

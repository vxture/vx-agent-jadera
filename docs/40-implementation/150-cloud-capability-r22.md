# R2.2 平台身份与真实AI能力接入：实施与联合验证

日期：2026-12-08（Asia/Shanghai）。基线5d7912a，分支codex/r22-capability-integration。用户批准A–H整体实施，随后允许复用prod，优先MVP；本记录区分已实现、协议验证、真实调用及尚未上线的部分。

## 1. 本批结果与前序承接

独立agent-server已接入可信签名身份、中央会话检查、S2S换票、受保护凭据续期端口、显式后台目标授权、Atlas流和Runos同步工具。新增逐Call持久账本，保持原Run/Step/Attempt/lease/fence、FileService、Checkpoint、outbox及统一Projection。

同一Run已真实完成：原FileService合成输入 → prod产品身份/权益 → Atlas工具选择 → Runos MarkItDown → Atlas续轮 → schema核验 → 结果文件/Checkpoint → 统一投影。推理和工具用真实服务，业务数据/执行库和对象服务使用本机隔离PG与官方OSS SDK协议fixture，没有把合成标书写进生产业务库。

这证明真实能力和新执行内核已经贯通，不代表新云端业务页面、生产调度/数据库切换或完整标书DOCX/PDF交付已上线。后者仍依赖R3领域/页面和R4/R5的具体迁移发布方案。

## 2. A–H实际落位

| 工作包 | 已落位与验收 | 保留边界 |
| --- | --- | --- |
| A 契约核定 | 在线Atlas契约c1-ccd1b2cb48f8；部署镜像Atlas854e3fd、Runos3f2abff；已授权目录/精确MarkItDown1.0.0契约 | 没有消费者结果取回协议；技能信任#145待核定 |
| B 可信身份/权益 | 独立RS256/JWKS验签、中央session/status、受众及tenant/ws绑定、当前权益读端口 | 实际prod验收采用service；未模拟对真实用户停用/移除成员，不宣称生产端到端撤权演练通过 |
| C 后台目标授权 | 合法OBO续期的受保护vault端口、显式delegateGoal、不可变授权修订、刷新Scope；不自动OBO转service | 跨进程vault实现须由部署受控凭据服务提供；本批提供接口/协议测试，不建明文token表 |
| D Atlas流 | 官方text/reasoning/tool_call/done/error及[DONE]、UTF8/帧上限、正文/思考计数、数据空闲、私有reasoning信封 | requestId只是关联号；远端未知无取回时停止重发 |
| E Runos | discover/resolve/invoke/report_outcome协议、精确版本/schema/只读闸门、产品私有方法与有限工具循环 | 外部技能包验摘要但缺信任适配器会拒绝执行；未把digest叫发布签名 |
| F 账本/预算/恢复 | 追加0007；逐Call发送意图/结果/回执/预留、Goal累计上限、终态触发器、fence及本地结果复用 | 未知调用不释放额度，不以本地reserved_units代替平台账单 |
| G 统一装配 | createIntegration显式注入；同Run合成文件→模型→工具→模型→产物/outbox/Projection；真正杀Worker后新进程承接 | 默认main/scheduler仍未配置；没有另建业务UI或内存任务权威 |
| H 验证/归档 | 单元、真实PG、HTTP协议和跨进程故障、真实2模型+1工具、服务端回执核对、CI审查与独立备份 | R2.2用户验收及生产发布另记，不冒写完成 |

## 3. 代码、数据与接口

- [platform/http.ts](../../agent-server/src/platform/http.ts)：固定origin，TLS、明确允许的加密mesh与已验证SSH回环隧道，不跟随重定向、不读环境凭据、不重试模型。网络API仅允许在此模块。
- [platform/jwt.ts](../../agent-server/src/platform/jwt.ts)、[identity.ts](../../agent-server/src/platform/identity.ts)、[policy.ts](../../agent-server/src/platform/policy.ts)：RS256/kid/issuer/aud/exp/nbf、签名票据上下文、session/status和C2读端口。JWT仅用Node crypto，密钥至少2048bit；没有增加外部依赖。
- [capabilities/atlas.ts](../../agent-server/src/capabilities/atlas.ts)、[runos.ts](../../agent-server/src/capabilities/runos.ts)、[schema.ts](../../agent-server/src/capabilities/schema.ts)、[provider.ts](../../agent-server/src/capabilities/provider.ts)：正式协议和有界多轮，服务端工具allowlist与对象授权回调，不允许任意shell或模型决定目的地。
- [execution/calls.ts](../../agent-server/src/execution/calls.ts)、[call-sql.ts](../../agent-server/src/execution/call-sql.ts)、[delegation.ts](../../agent-server/src/execution/delegation.ts)：固定参数化SQL、外呼意图/结果文件、Goal预算绑定和显式授权；旧预算随Goal累计，续票/恢复不清零。
- [integration.ts](../../agent-server/src/integration.ts)：唯一显式装配入口。Provider查询只表示检查本地持久Call并承接未执行部分，不能据querySupported=true推导Atlas有远端查询API。
- [0007](../../deploy/database/ddl/incr/0007_jadera_provider_calls.sql)与[独立R2.2模型](../30-design/assets/r22-physical-model-2026-12-08.json)：51表769列，新增provider_calls及attempt.tool_calls。原0004–0006、R1/R2.1模型字节不变。最小角色、RLS/FORCE、复合FK、不可变列和终态/修订守卫继续生效。

执行v2命令保持原字段；内部ProviderRequest增加run/project/当前Attempt/fence供逐Call验证，Progress增加工具调用计数；旧Provider可忽略可选字段。authorization_required、waiting_capability使用既有状态并提供内部结果类型。没有全局当前用户闭包。

## 4. 真实prod验收与成本

用户明确允许prod验收后，只读发现历史验收上下文workspace00000000-0000-4000-a000-000000000210、tenant00000000-0000-4000-a000-000000000200仍有效。原商用产品code=bidproposal和既有订阅保留。新物理库的product UUID是隔离合成绑定，没有新建/重命名商用产品。

真实Run43de57a5-26a6-4336-99c6-854e5d0a200c在同一Stepa20d17bd-644e-4b8a-b221-cefc5ddfa124内完成：

| 调用 | 服务端关联号 | 服务端结果 |
| --- | --- | --- |
| Atlas第一轮 | f8c69d16-4675-4837-bcc6-8d273f40ceb4 | deepseek-v4-flash；420输入/114输出；finish=tool_calls；1,446ms |
| Runos只读转换 | 01a2539d-2983-7b62-8a6d-ef2c844e8a33 | MarkItDown1.0.0，内联data URI合成HTML转换，无客户文件或任意网络读取 |
| Atlas续轮 | 8bbe9367-05fe-4aa2-9d66-a35fcfabddc6 | 597输入/11输出（缓存384输入）；finish=stop；1,123ms |

推理合计1,017输入、125输出，服务端计量1,142；服务端上游成本0.00228136CNY，平台billed_amount534+608，二者单位不可混写。Runos无token usage记null，不写零费用。实际计费采用normal，不由Jadera自报推理消费。

首次本机内网连接检查失败发生在模型调用前。随后一次请求因usageType=test被数据面拒绝，Atlas请求表查无推理记录；该拒绝不属于第三次推理。诊断纠正后仅运行上述2次成功推理和1次工具，没有重复整项目或追加付费重试。

既有worker02配置通过受控SSH读取；短期票据只在内存经stdin交给runner，未写文件/argv。实际调用通过临时SSH端口隧道，结束关闭隧道，隔离PG和对象fixture清理成功。正式线上服务没有重启、改配置、执行新DDL或迁移用户标书。

## 5. 验证方法与发现的问题

1. 单元/协议：真实HTTP JWKS、换票/session、RS256反例与轮换、SSE分块/UTF8/坏帧/心跳、usage未知、MCP200/isError和技能拒绝、vault轮换锁；验收purpose只在本地，发给Atlas始终是normal。
2. 真实PG/HTTP联合：可信Scope落RLS，有限工具循环、原文件服务、逐Call和Checkpoint/outbox；工具落库后异常/真杀Worker恢复只执行剩余部分。对端回应丢失明确unknown，计数证明不重发。
3. 授权与竞态：预授权service保留发起者；Scope刷新不变actor/mode；目标撤权与流返回竞态不采纳，明确authorization_required；预算不足阻止下一工具dispatch，改预算明确冲突。
4. 前序回归：DB01–30、F01–24、EX01–30维持原语义，当前模型新增表/列自然纳入逐表RLS/FK与catalog变异检查，非只改表数断言。
5. 真实服务：使用上节仅两次模型与一次非推理工具；服务端请求/用量与本地Call关联，保留失败/未知事实，不用线上成功代替故障测试。

主要修正：官方session/status的next_check_at是Unix秒而非毫秒；Atlas类型保留test但实现拒绝数据面test；官方ToolDefinition是name/description/parameters而非OpenAI外层function包装；目标撤权后不得停留假running；R2.1模型版本判断须让新增R2.2模型继续执行旧fence/active-slot守卫。

明确执行前RATE_LIMITED的工具会落not_sent回执，原Worker在nextRunAt之后承接同一调用链。逐工具最多3次，旧Call不可变，已持久化模型结果不重复生成；泛化错误仍unknown不重发。浏览器遗留验收的重启场景曾遇ECONNRESET，只对测试helper的读取GET使用Playwright最多2次连接重试；POST写操作不重试，HTTP错误也不因此掩盖。

当前验证结果以[独立交付清单](assets/r22-delivery-verification-2026-12-08.json)和[AC覆盖矩阵](assets/r22-acceptance-2026-12-08.json)为准。覆盖矩阵明确“协议/隔离通过”“prod实测”“依赖未关闭”，不能仅按32个编号全部标绿。

## 6. 外部依赖与MVP边界

| 事项 | 当前处置 | 关闭条件 |
| --- | --- | --- |
| Runos技能信任#145 | 已按既有用户授权补充[对接请求](https://github.com/vxture-foundation/vxture-runos/issues/145#issuecomment-7503670628)；无可信适配器拒绝装载外部包 | 正式版本化信任契约及符合性样例；digest不能代替签名 |
| 外部未知结果取回 | 本地已落库结果可恢复；发送但无结果时停unknown，不盲重付费 | 供应商提供正式query/取回/取消/费用语义并跑反例 |
| 真实用户撤权/成员变化 | 当前policy必须接可信实时来源；已有协议/隔离反例，未拿真实账号做破坏性演练 | R3接RP会话/成员权益源时实证时间窗口、停用与收口 |
| 生产装配与完整标书交付 | 保留统一入口；当前产物为合成验收结果 | MVP领域/页面接线、ONLYOFFICE/DOCX/PDF、生产DDL/唯一写入者/备份回滚及浏览器验收 |

用户最新要求以MVP为优先：产品私有编制方法＋已发布只读工具可用，不因可选外部技能包等待而阻断全部开发；外部技能装载与远端无损取回不冒称已经实现。完整R2.2中这些依赖项仍如实保留，MVP候选范围必须写明。

## 7. 复现、审查与下一步

agent-server目录：pnpm verify；配置隔离R12_PG_BIN后pnpm test:database、test:execution、test:capabilities。pnpm verify:database顺序运行全部。真实runner scripts/verify-capabilities-live.mjs只接受--config-stdin；普通CI不运行，不重复已验证付费链。

远端CI继续使用同一基础审查PR97，覆盖最终模型、协议/联合测试和原五门禁；生产发布流程保持受保护tag链。设计和证据长期保留，另存本地Git bundle、源码/设计ZIP及逐文件摘要。

MVP下一条完整业务路径是R3.1项目/版本/依据 → R3.2文件工作台 → R3.3解读/需求/规划 → R3.4编写/审核 → R3.5真实DOCX/PDF，再按具体R4/R5候选做生产接线和上线。复用本批能力入口，不重写身份、文件或调度底座。

## 8. 最终实现头部CI与设计归档

实现头部110e0d67（本地65cd02f，同树49700bf）在[CI47980591847](https://github.com/vxture/vx-agent-jadera/actions/runs/47980591847)全部通过：quality-gate、build、test-coverage、audit、gitleaks、static-checks、browser-delivery和Sonar。浏览器重启/下载验收已通过，不以初次ECONNRESET失败冒充成功；[CI逐项证据](assets/r22-ci-verification-2026-12-08.json)与[Linux数据库/文件/执行/能力原始验收](assets/r22-linux-acceptance-2026-12-08.json)长期保留。

本地最终全量verify:database已通过73单元、DB30/F24/EX30和14项R2.2联合用例；Linux再次独立复验。多页档案33页、1,522条HTML本地链接及锚点通过；当前修改的Markdown链接107条通过。3个R2.2页面均以1440px/614px实际切换深浅主题验证，无页面横向溢出，证据下载HTTP200；原第一份架构报告摘要不变。

上述CI固定到实际实现头部，随后设计/证据归档提交的最终头部仍须检查PR97，不能把前一个头部的通过算给后一个。交付备份使用独立新目录保存Git全refs bundle（verify通过）、源码/设计ZIP、安全证据和SHA256清单，不覆盖前序备份。当前未合并、打tag或发布；R2.1/R2.2用户验收、外部技能信任及生产业务MVP切换保持独立状态。

## 9. R2.2续进：权益边界与反馈隔离

用户继续推进本批后，复查正式平台C2契约与Runos consumption contract第7节，修正两个已复现缺口。平台依据为本地2dd0fc0的shared entitlement.types及platform-entitlements.router；bundled-only合法响应可以status=null、tier=null、bundled=true，不能因tier为空误拒绝，也不能接受其他workspace/product的响应。会话valid=false先拒绝，不继续读取权益；平台503归为依赖不可用，不能误写成用户已退出，更不能回退旧授权；成员/账号状态须明确为boolean true。

原可选report_outcome在业务send与outbox确认之间执行。其失败会留下sending事件，租约到期后再次投递业务事件；纯模型Step也会误报Runos结果。现先完成原publishOne的持久确认，再对实际有成功Runos调用回执的已完成Step尽力反馈。失败或观察器异常不撤销确认、不重放工具；observeOutcome只提供run/step、reported或unconfirmed及固定安全错误代码，不含token、思考或供应商原文。这是诊断观察端口，不是新的业务状态权威；没有新表、调度器或计量上报。

现75项单元测试通过，17项R2.2真实PG/HTTP联合用例通过（含3个反馈用例）；新增C2绑定/bundled-only/会话失败反例先在旧实现失败后通过。新增用例核对反馈前outbox已sent、失败后无待发送事件、每个事件序号仅交付一次、纯模型反馈0次、成功工具invoke仍1次。前序DB/F/EX回归交由当前PR全量CI再验。原第8节73单元/14联合及CI仍是先前实现的历史记录，不替代本次提交检查。

本轮付费推理0次、真实工具调用0次、生产写入0；复用前轮真实2模型/1工具回执。AC05的协议反例更充分，但真实用户停用/移除成员演练仍未执行；AC19对应Runos#145仍OPEN，无外部技能可信装载。当前[续进证据](assets/r22-continuation-2026-12-08.json)区分本地通过、远端CI待验和用户验收待确认。

## 10. 续进实现CI收口

本轮实现头部797cbbcf已在[CI47986851976](https://github.com/vxture/vx-agent-jadera/actions/runs/47986851976)通过全部检查，包含DB30/F24/EX30、75单元、17项能力联合测试和实际浏览器交互/下载验收；Sonar、审计及密钥扫描通过。[续进CI逐项记录](assets/r22-continuation-ci-2026-12-08.json)固定到本轮实现头部，原第8节CI与Linux记录保持历史不改。随后归档提交的最终检查仍以PR97当前头部为准。

本批补强项已完成代码、测试与设计同步。R2.2用户验收尚未确认；AC05真实用户撤权演练、AC19外部技能信任仍保留。没有新增付费调用、资源授权、生产写入或发布。

## 11. 登录后误拒绝：即将到期订阅（2026-12-24）

用户报告已登录但无权限。生产v0.3.39的既有Jadera客户端、原产品UUID及独立平台内网入口正确。正常产品service票的签名和产品/工作区绑定通过，读取既有项目工作区C2返回200、`status=expiring`、`tier=starter`、`bundled=false`、`current_period_end=2026-12-24T14:09:12.057Z`；实查时尚未到期。平台准确源`869baa9a`明确expiring在期限内仍提供覆盖。旧`readEntitlement`仅接受active/trialing/bundled，故这个实际返回必然被产品误拒绝。该诊断使用既有产品身份，无用户冒充；不等于证明用户当时的具体请求/工作区或完整登录路径。

新增期限反例在旧实现明确失败为FORBIDDEN。修复只增加有有效未来期限的expiring，并把云端Scope有效期截到同一期限；到期瞬间/过期/缺失或畸形期限继续拒绝，独立bundle不被主订阅期限误伤。中央会话、账号/成员、只读权限、租户/工作区/产品绑定继续走原检查，不使用service票替代用户授权。无DDL、凭据、私有配置、订阅或业务数据修改，无真实AI/Office/收费转换。UI/六环节/自动执行流程保持。

本地后台177项、云端35项单元测试、双方类型检查和生产编译通过。真实PostgreSQL+签名OIDC本地浏览器登录/会话/项目/设置/原件下载回归通过；新增浏览器检查确认expiring期限内bootstrap和projects为200、过期/缺期限为403，撤会话/移除角色仍拒绝。边界、文档编号、活动身份和占位守卫通过。远端准确源码CI、正式发布及正常用户在线验收须继续分别记录，不能将本地浏览器或service只读检查写成用户已恢复。

## 12. v0.3.40已发布，正常用户访问仍待验收（2026-12-24）

PR150准确头部37e20c2的CI51494035006、完整浏览器/数据库/构建产物、镜像、Sonar及密钥检查全部通过，合入6f37afe36fb6bb936dddd87acea9ad3ac7c756a9；主干源码树b6cefdaa879561d45d0b4b0acaa8152810c09a7c与已验PR一致，主干CI51496412430及其余准确版本检查全部通过。正式v0.3.40构建镜像4015fd1910007e60f2d49f2872696b8e35efbcee455a00c58bfa854ba3194695；预检确认同库、同私有配置及后台空闲。

stonesmoker人工批准production后，[deploy51498857266](https://github.com/vxture/vx-agent-jadera/actions/runs/51498857266)于03:23:04Z成功完成。03:27:56Z独立服务器核对实际版本v0.3.40、完整SHA/镜像及应用ID均与受保护回执一致；原bafbec0是登记的直接前驱，已停用并禁止自启。唯一writer=1，22个历史writer隔离。原PG系统7719417287626121251、80张FORCE RLS表、1250列、2项目/3版本/55产物/17调用保持；无租户Scope可见行数为0，无在途/未知调用及活动租约。没有重复发布、DDL或私有配置修改。

公网health/ready准确版本通过；项目/创建/历史页及原UI资源正常交付，未登录数据请求继续401。新鲜的正常产品service票交换和既有项目工作区C2均200，签名及产品/工作区绑定成立；仍返回尚未到期的expiring，准确已发布源码的权限规则对该实际安全字段接受，并截到其真实期限。服务身份和源码求值不替代用户请求；当前聊天浏览器仍返回`Local browser access is unavailable for this chat`，正常用户登录后的项目读取、目视及业务验收明确待确认，不宣称用户页面已恢复。

[永久发布及核验回执](assets/expiring-entitlement-production-release-2026-12-24.json)保留人工审批、准确版本/镜像、保护执行、独立服务器/公网、C2及验收边界。此次仅修正到期语义，UI及优化后的业务流程保留；真实AI、Office、收费转换调用均0。前节发布待执行表述为当时开发记录，本节为最新状态。

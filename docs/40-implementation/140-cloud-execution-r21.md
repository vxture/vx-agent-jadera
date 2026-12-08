# R2.1 持久执行与恢复：实施和验收证据

日期：2026-12-08（Asia/Shanghai）。用户已批准R2.1 A–F完整实施与验证。本批本地实施完成，等待用户验收；R2.2与生产接线尚未开始。
工作目录始终为 C:/Users/stonesomker/.codex/worktrees/bid-shared-runtime/vxture-ruyin，分支为 codex/jadera-r21-durable-execution，实施基线 dae6bf8。

## 1. 按大板块交付

| 板块 | 实际交付 | 状态 |
| --- | --- | --- |
| A 契约与数据库 | execution v2、精确bigint、DAG/handler版本/指纹；追加0006，独立最终模型 | 本地验证通过 |
| B 命令与任务图 | 八类命令、持久回执、CAS、同目标互斥、计划修订、人工决定 | 本地验证通过 |
| C 独立Worker | 可信Scope提供器、短事务领取、租约/心跳/fence、派发前复核、范围并发上限 | 多进程验证通过 |
| D 恢复与控制 | 分阶段恢复、未知先查询、暂停/取消/续接/重新执行、有限核验修复与预算 | 故障验证通过 |
| E 事件与反馈 | 同事务event/outbox/projection、过期重领、发送代次校验、只读快照与共享消费者 | 一致性验证通过 |
| F 测试与留存 | EX01–EX30、R1回归、依赖/结构守卫、CI接线、多页设计及独立备份 | 本地通过，远端CI未运行 |

## 2. 实现入口与数据变化

- [contracts.ts](../../agent-server/src/execution/contracts.ts)：命令精确字段、图校验、可信步骤版本、依赖绑定指纹、类型化provider结果和计数协议。
- [repository.ts](../../agent-server/src/execution/repository.ts)、[sql.ts](../../agent-server/src/execution/sql.ts)：受控命令、目标锁、回执、租约和原子状态提交，固定参数化SQL；没有任意SQL入口。
- [worker.ts](../../agent-server/src/execution/worker.ts)：独立执行、恢复、数据活跃检测、受限退避与停止信号。
- [artifacts.ts](../../agent-server/src/execution/artifacts.ts)：大结果通过既有FileService保存不可变JSON文件；[projection.ts](../../agent-server/src/execution/projection.ts)：重复/乱序忽略、缺口补快照、失败保留最近状态。
- [0006增量](../../deploy/database/ddl/incr/0006_jadera_durable_execution.sql)、[独立R2.1模型](../30-design/assets/r21-physical-model-2026-12-07.json)：50表739列、148个复合FK、177个CHECK、150条RLS策略。R1为719列，增量20列、5个FK、5个CHECK。

新增内容包括：目标活动唯一键、期望/观察控制来源、步骤处理器版本与当前Attempt、不可变执行fence和恢复来源、正文/思考计数与安全错误、产物生成/复用来源、人工问题的精确步骤/允许选项、outbox租约与发布者。
R1的0004/0005及原模型快照保持原样。普通服务角色没有owner/BYPASSRLS权限，新增字段继续受不可变列和复合FK保护。

## 3. 已验证的关键行为

同一命令重放返回原回执；同目标不同键并发也只有一个活动Run。同目标输入不同明确冲突。读取不会启动、续租或派发任务。

Worker将prepared、dispatch_intent、result_durable、verified、applied分开持久化。重领总是建立新fence与恢复Attempt，不改旧来源。未明确发送可安全执行；可能发送先查询；没有查询契约则停在unknown_outcome并保留预算。已保存结果只恢复核验，已核验结果只恢复本地采纳。

暂停阻止新派发，在途结果可先落库再收口；继续只做剩余工作。取消记录真实actor和原因，无法确认的远端调用仍显示待核对。确认已取消后重新执行建立带parent_run_id的新Run；复用结果必须有旧检查点、相同指纹和产物来源FK。重规划只使必要下游失效，旧Worker晚到无法覆盖新计划。

持续合法流没有90/240秒总限时。首数据与有效数据空闲分别检测；空包和心跳不刷新模型数据时钟，字数只表示计数。正文、思考原文不进入普通事件与快照。停止进程等待时使用独立执行器停止原因，不伪装用户取消或远端取消成功。

范围并发限制用PG事务咨询锁与活租约总数，覆盖同S多个Run；当前独立循环逐Scope串行，每进程同时执行上限1。多个Worker仍共同遵守范围上限。预算按整个Goal累计，续权不清零；未知结果不释放预留。步骤生成最多4次，计划最多32步；核验修复最多3次，超过上限明确拒绝。

同事务写检查点、状态、事件、outbox与投影。通知至少一次投递，通过claim修订校验旧发送者；同一owner名称复用也不能确认新一代claim。共享视图保留旧状态并标记未更新，不在读失败时清零。stateActions是状态建议，不是权限；命令仍重新检查actor、Scope、授权和revision。

## 4. 实际验证及边界

| 验证 | 实际环境/方法 | 结果 |
| --- | --- | --- |
| 单元及独立产物 | Node24.20.0、TypeScript5.9.3；无依赖目录的CLI、退出、契约和安全边界 | 59项通过 |
| R1数据回归 | 真实隔离PG16.11、普通服务角色；全部FK逐一探测、RLS/权限变异、断开真实连接、初始化/升级/重放 | DB01–DB30通过 |
| R1文件回归 | 真实PG＋本地HTTP对象协议服务＋官方OSS SDK V4；字节/摘要/私有ACL/上传确认/孤儿规则 | F01–F24通过 |
| R2.1故障 | 真实PG＋独立provider/控制/Worker进程；真实杀进程、事件循环阻塞、回复丢失、查询账本、fence与采纳次数 | EX01–EX30通过 |
| 长流与停止 | 注入单调时钟推进360秒；空包不算数据；provider忽略abort；退出信号不等待无限调用 | EX23/24通过 |
| 原子提交 | 真实行锁超时、提交回应丢失、延迟约束触发提交失败、回执重放与恢复 | EX28通过 |
| 大结果 | 超过64KiB合成结果经FileService与本地对象协议fixture保存并读回，SHA256一致 | EX30通过 |
| 默认装配 | main/lifecycle维持未配置、scheduler=disabled；18个JS模块/36个产物，仅pg和ali-oss两个运行依赖 | 守卫通过 |
| 真实Atlas/Runos/Office、线上标书、生产DDL/Worker/切换 | 本批范围外 | 未运行 |
| GitHub远端CI/正式发布 | 草稿PR97首次CI已运行；质量修复继续同一PR | 首次audit/Sonar失败，其余通过；未发布 |

原计划中的独立provider服务采用本地私有IPC，而非临时HTTP端口。provider有自己的进程和追加磁盘账本，Worker退出不会丢失调用结果；不模拟PG，不猜Atlas流协议，也不新增监听服务。HTTP、SSE和真实服务授权属于R2.2。
EX23的360秒是注入时钟，不是等待360秒的真实模型性能测试。EX29结合R1的初始化/升级/重放、FK逐项探测和catalog变异，不以表数相等代替结构正确。
这组验证证明执行内核语义，不等于真实标书流程已重新接通。

## 5. 长期证据

- [执行30组及跨进程调用摘要](assets/r21-execution-2026-12-08.json)：明确切点、原Attempt查询身份、provider独立PID、调用结果hash、进程退出与采纳数量；不含正文/思考原文。
- [本轮R1数据回归](assets/r21-r1-data-regression-2026-12-08.json)、[本轮R1文件回归](assets/r21-r1-file-regression-2026-12-08.json)。
- [整体交付验证清单](assets/r21-delivery-verification-2026-12-08.json)：源文件/编译产物指纹、基线保护检查和验证状态。
- [多页阅读入口](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/execution-acceptance-r21.html)、[正式设计110](../30-design/110-cloud-execution-r21.md)、[任务460](../70-workplan/460-cloud-execution-r21-plan.md)。

独立备份沿用 D:/MyWebSite/backups/jadera/2026-12-02-desktop-preservation-154546，新增 r21-durable-execution-2026-12-08 子目录，包含本地Git bundle、候选源码/产物、设计ZIP、证据与逐文件摘要；完成后写独立retention-manifest.json。早期桌面和所有既有备份保留。

## 6. 复现与操作说明

在本检出的agent-server目录运行pnpm type-check、pnpm build、pnpm test。设置R12_PG_BIN为专用PG16可执行目录，再顺序运行pnpm test:database和pnpm test:execution。pnpm verify:database串行执行全部候选验证；没有显式隔离PG配置就失败，不静默跳过。
也可使用显式声明为独占的一次性测试PG实例，具体约束见[README](../../agent-server/README.md)。不要把生产或共享数据库配置交给测试。

隔离测试自动创建/清理临时数据库、合成Scope、provider账本和有限子进程；崩溃切点由[r21-execution.test.mjs](../../agent-server/test-support/r21-execution.test.mjs)调用。测试没有生产环境变量回退。不要手工启动fixture入口处理真实业务。
未来生产装配须显式传入持久库、provider、可信Scope提供器和FileService产物适配器，再调用Worker.run。停止时先abort循环，等待在途调用被标记为待核对并释放租约，再关闭持久库。外部服务不保证取消，因此不声称停止信号等同远端已终止。

## 7. 用户验收与下一批

R1维持用户验收通过；R2.1 A–F现为技术交付完成、等待用户验收。已提交[草稿PR97](https://github.com/vxture/vx-agent-jadera/pull/97)供审查。未操作秦岭项目、真实模型、stable OSS配置或生产数据库；未合并、tag或发布。
下一批仅建议规划R2.2：平台身份/订阅/后台续权与撤权、Atlas流与查询/账单回执、Runos技能工具的信任/授权契约、真实能力适配验证。需R2.1验收与下一批审批后实施。

## 8. PR97质量修复与复验（2026-12-08）

首次远端检查确认根锁文件有cross-spawn7.1.0与DOMPurify3.4.18两项高危漏洞，分别定点升级7.1.1与3.5.0；只调整必要override、直接版本和对应锁记录。隔离目录由pnpm生成完整性值并安装补丁版本，根锁通过离线frozen校验，没有全量重解旧依赖图。

Sonar报告的5项可靠性问题已修正：3处字符串排序缺少比较器（共4条报告）、进程消息find回调误收下标参数。执行指纹继续使用UTF-16序号排序，避免localeCompare改变既有检查点和产物hash。补充非ASCII嵌套对象指纹、退避范围及一小时上限回归。

其余安全项逐项处理：CI测试PG改用随机短期凭据、仅回环随机端口；SELECT登记键改为exReadGrant，SQL仍固定且参数化；退避抖动改用crypto.randomInt；Git守卫使用经过绝对路径与文件名校验的可执行文件；对象协议fixture显式使用回环地址。22条单行控制流可读性报告对应的条件/循环已加明确块，不改变事务顺序与业务行为。

两份原始架构HTML由所有者要求长期原样保留。已审查其内联脚本仅处理固定图示、主题和锚点，无网络请求、业务输入或动态HTML执行；CSP禁止默认网络、base和表单提交。其unsafe-inline不适用于生产页面安全标准，因此在.sonarcloud.properties中只按完整文件名排除这两份历史报告。其余运行代码、测试及活动设计页继续分析；仓库身份守卫把两份LF规范化SHA256固定为70619f9d…d94c6b与cef38f02…7741f，并校验排除列表不能扩展。将来如需修改这两份报告，须重新审查而不能静默扩大例外。

本轮本地复验：61单元、DB01–30、F01–24、EX01–30全部通过；Edge实际执行DOMPurify3.5.0恶意标记过滤，cross-spawn7.1.1保留含空格/特殊字符的字面参数；CI YAML及6段多行shell语法通过。Linux CI负责再确认全量冻结安装、随机PG容器启动和远端审计。当前头部结果以[PR97检查](https://github.com/vxture/vx-agent-jadera/pull/97/checks)为准，不把首次失败或待运行写成通过。

本轮证据独立保存：[质量修复复验](assets/r21-quality-hardening-2026-12-08.json)，原R1/R2.1历史验收JSON和冻结DDL/模型不覆盖。

代码提交75ee0b5对应远端467ce3c（代码树完全相同），GitHub运行47963112065全部通过：quality-gate、build、test-coverage、audit、gitleaks、static-checks、browser-delivery及Sonar。Linux实际PG证据已下载核对，DB30/F24/EX30通过；随机凭据容器和冻结全量安装得到真实CI验证。Sonar可靠性、安全、可维护性均为A，新增重复率1.3%，0漏洞/0缺陷；仍有227条非阻断可维护性建议，未声称全部清零。

后续整理优先级：拆分执行控制/Worker复杂函数，并保持EX故障证据；逐项审核事务循环await，不破坏锁序和依赖顺序；独立处理活动页面表格语义和归档脚本可读性。冻结SQL中的重复常量保持原始迁移记录，不为消除分析建议改写历史DDL。本轮只完成获批质量阻断项与必要回归。

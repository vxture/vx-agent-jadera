# R3.3 招标解读、需求确认与编制规划：实施记录

2026-12-09（Asia/Shanghai）。用户批准计划510 A–H及有界验证。独立云端代码已实施，本地验证通过；真实内容完整性及确认→规划仍未通过，R3.3未关闭。当前工作副本虽保留历史目录名，origin为vxture/vx-agent-jadera；不操作默认RUYIN仓库。

## 1. 交付状态和前序承接

| 工作包 | 当前结果 |
| --- | --- |
| A 契约与数据 | 正式解析/Atlas合同核定，0010及65表997列模型；前序0004–0009不改 |
| B 原文与引用 | FileService授权取件/核hash、派生行锚点、95实际单位与43条引用复验 |
| C 自动解读 | 两批提取成功，已知截断/未知分开；语义去重与完整性仍有真实缺口 |
| D 决策与基线 | 本地集中决策、自动/人工主体、策略确认、主文件锁通过；真实未形成基线 |
| E 编制规划 | 本地稳定键、覆盖、整数预算、修订历史通过；真实规划输出截断 |
| F 后台与交互 | 原Run/Call/fence/PG链、48px头、跨页进度、幂等及编辑保护；实际Next浏览器验证 |
| G 联合验收 | 264项后端及前序浏览器通过；真实链部分通过，非全绿 |
| H 设计及证据 | 本文件、设计160/计划510/四页HTML、实际矩阵/脱敏质量、PR97及独立备份 |

R1已由用户验收；R2 AC05真实撤权/团队目录及AC19外部技能信任保留。R3.1已通过，R3.2真实Office/转换仍由原批次处理。本次无平台配置、生产DDL、路由、秦岭写入或发布。

## 2. 实现与事务边界

agent-server/src/tender的rules/batching/sql/service/workflow复用R1 Scope/PG/私有文件与R2执行账本。服务器固定tender_read→tender_extract→tender_confirm→tender_plan。创建/控制Run时在同事务绑定业务指针和调用预算；领域采纳在受fence的checkpoint事务内执行。读取或展开小瑜不创建Run。

0010新增tender_workflows、requirement_baselines、baseline_members、tender_issues、tender_decisions；复用source_units、requirements/revisions/citations、outline_revisions/nodes/links。新增5表75列，所有新关系按tenant/workspace/product及项目/版本复合FK、RLS和列grant约束。旧60表922列定义与DDL0004–0009保持；不在默认启动时迁移数据库。

解析合同markitdown.document-to-markdown@1.0.0/convert_to_markdown为sync/read，uri正式支持data URI。解析前FileService鉴权且核字节hash；仅派生Markdown行锚点，明确originalPage=false，不伪称DOCX页码或原表格单元格。缓存当前绑定源版本/parser/锚点版本；多个未缓存二进制依据受1次解析预算限制。

## 3. AI、预算和恢复

Atlas使用现有流式合同；500ms合并投影计数，正文和思考只显示字数/最近有效数据，不显示私密思考原文。有效流继续时没有90/240秒总时限；R2首数据/有效数据空闲规则仍在。服务器固定只读工具/方法版本，模型不能增加脚本、租户、权限或调用预算。

提取按不可变自然单元分至最多两批，u/r/i短编号映射回服务端UUID；先确定性校验，必要局部结构修复至多一次且共用预算。完整length终态保留回执、正文片段和用量，给中文输出上限错误，不能采纳不完整JSON。已知成功可同Run/Step/hash复用；发送后未知不盲重试。

复核只可标记带逐字证据的source_warning/deferred，choice=null且actor=assistant；不代选商务或法律选项。needs_input继续阻塞，人工决定单独记录。复核生成的规划候选通过精确需求集合/规划指纹验证后可在同Run复用，不再收费生成一遍。后序编写/正式交付仍须承接全部deferred与风险。

Office和Tender Worker按kind及原授权主体领取，不能误领同工作区另一人的任务。短票据只按原用户OBO续换；无自动service降级。Redis只保存加密唤醒引用，业务任务/结果/预算在PG/私有文件。凭据或唤醒丢失保留PG历史，需显式恢复，不显示假运行。

## 4. API和交互

沿原同源/api/jadera/projects/{pid}/versions/{vid}/workflow；GET及/history只读。/start服务器生成四步图；/control沿R2 v2。/decision、/requirement、/planning采用v1幂等命令，回执绑定actor/project/version/动作/完整内容和expectedRevision。丢响应/并发重试不重复修订，变更内容或跨版本同键拒绝。

三个页面复用原DS/Shell/48px头和全局导航、小瑜开合。首页和小瑜用同Run投影，跨页或关观察页后后台继续。引用弹层展示派生行与只读原件入口；需求和规划修订追加历史。取消导航保留未存输入；开始编辑的revision不随轮询更新，陈旧稿拒绝且保留。请求失败保留上一已知状态。

## 5. 本地验证与问题修复

264后端验证：88unit、56PG/OSS、32execution、18capability、25project、29document/Office协议、16tender。均无skip。前序实际Next/OIDC/Redis/PG/OSS浏览器套件保留，Office协议fixture不冒充真实Document Server。当前执行和后续CI指纹见机器记录。

新增反例覆盖错tenant/workspace/product、版本猜ID、只读写入、未采用asset排除、错引用/损坏hash、未知收费禁止重发、完整length不采纳、手动确认/规划闸门、暂停恢复/取消重启、Worker类型/主体隔离、显示名不重跑、篇幅变更复用需求、并发幂等、历史set hash、真实杀Worker恢复，以及needs_input不能靠重复确认强行消失。

修复的实质问题：创建Run与指针/预算的中间可执行窗口；领域采纳与checkpoint不共事务；Worker误领其他业务kind或其他actor；完成length误归为传输未知；每token进度网络调用；领域修订缺幂等；轮询更新编辑基线导致覆盖新稿。R22测试时钟边界改为显式PG就绪时间，生产调度语义未放宽。

[36项实际矩阵](../30-design/assets/r33-implementation-acceptance-2026-12-09.json)逐项列local_pass/partial/real_partial/real_pass/CI；不能把一个复合用例的部分反例通过当整例全通过。当前16本地通过、17部分、1真实部分、1真实预算通过、1待当前CI。

## 6. 真实有界验证与内容质量

源文件SHA256=846bc6e4aaae8c8039c4b3bdc33f75a4eac30898950858bde5db57e037407dcf，22527字节。按用户既有选择：测试采用详细评分表20/50/30，同时保留正文40/30/30冲突，未外推到其他标书。源文/原始输出/私有checkpoint不进仓库或CI上传。

总计4次Atlas、1次Runos解析；配置输出8192、规范化模型上下文64871B；真实17903输入/7401输出token。4条正式Atlas回执status=success：2条stop、2条length；上游费用合计0.09476312 CNY，在预核保守上界0.196608 CNY内。Atlas billedAmount保留原始单位，未猜换算为人民币或平台账单。

第一次整篇提取length后保留解析，拆为两批提取成功，得到33需求/43引用；最后复核加规划仍length。后续短编号压缩改动只经本地协议验证，没有偷偷再跑真实模型。真实有效基线=0、有效规划=0。额度已用完，未触发第五次调用。

逐字引用43条均通过span/hash核对，但代理对照发现价格分段公式/部分资格附件细节概括过粗，跨批次误报缺评分原文、重复语义和非阻断风险归组仍需验证。完整问题及回执见[真实质量记录](../30-design/assets/r33-real-quality-2026-12-09.json)。这些问题影响本批验收，不能当成R3.4已具备的规划包。

## 7. 当前MVP限制

确定性覆盖验证证明当前有效需求身份被安排，不证明章节语义充分。精确重复可归组，语义近义未作自动强合并。目录当前可改名/重排/页数/目的，拆并谱系暂不支持；页数合计有界但最低可行篇幅/不可行目标需进一步验证。派生行定位不替代原件版式核验。待补事实只是记录，不能用于虚构价格、资格或签章。

生产AI策略、部署配置与Office平台仍未启用；批次开发批准不等于运行目标授权。真实撤权/团队和外部技能信任不因新页面自动关闭。

## 8. 交付与停止点

代码、DDL候选、设计和脱敏证据在现有草稿PR97审阅；无合并/发布。源码与设计归档、Git bundle、文件hash及私有已付费检查点分别保存在独立备份。CI精确提交与备份结果由本次交付清单指向，原规划记录仍为历史。

| 总批次 | 当前状态 |
| --- | --- |
| R0 | 架构/旧桌面保留完成 |
| R1 | 完成，用户已验收 |
| R2 | 开发/CI通过；AC05/AC19待验 |
| R3 | R3.1通过；R3.2真实Office待验；R3.3本地实施，真实确认/规划与质量待闭环 |
| R4 | 迁移恢复/切换方案待实施 |
| R5 | 候选/批准发布及上线验收待实施 |

剩余3总批次/8子批次：R3.2、R3.3、R3.4、R3.5、R4.1、R4.2、R5.1、R5.2。本轮继续完成可独立的开发交付；额外模型验证另申请明确的最小额度，不启动R3.4。

## 9. 质量门禁修正与补测提案

首轮实施提交99931ad/远端111731d在Sonar触发9个可靠性问题：8处无显式比较器的结构字段排序、1处混合锚点正则优先级。已明确采用固定en比较器，将标题前缀判断与评分关键词拆开；同时展开新领域模块控制语句，方便核查事务及预算边界。没有调整Sonar规则、排除、跳过或依赖锁。

原有界额度已用完。最小新增范围在[计划510第10节](../70-workplan/510-cloud-analysis-requirements-planning-r33-plan.md#10-额外有界补测提案未批准未执行)：最多2次Atlas/4096配置输出/32KiB外发、0次解析，按当前已核价格保守上游上界0.098304 CNY，待批准。未调用第五次模型，不用本地测试代替真实内容质量。

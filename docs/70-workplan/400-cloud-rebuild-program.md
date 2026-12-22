## 当前按业务流程核对（2026-12-22）

最小Markdown主线与数据基础已上线，当前运行a6bf4dd。0017正式发布、实际备份恢复、旧字段对账与独立只读复验通过，详见[实施370](../40-implementation/370-proposal-data-foundation.md)及[发布380](../50-deployment/380-content-foundation-database-release.md)。当前独立云端的正常账号、真实AI从上传到下载的完整验收仍未完成。下表以当前实现、已完成验证和实际缺口分别计进度；旧“未切流/未部署”及原剩余批次数量保留为历史，不再当作当前结论。

| 业务板块 | 当前实现与交付 | 已有验证 | 实际剩余 |
| --- | --- | --- | --- |
| 项目、版本与资料 | 单页创建首版、版本配置、项目唯一主文件、外部原件只读、附件/澄清及阅读器；最小创建后直接进入本版 | 本地浏览器实际上传/创建/跳转，项目及主文件锁数据库回归通过 | 当前云端用正常账号完整走查上传、原件查看、设置与补充材料 |
| 招标解读 | 同一编制目标内读取、提取、引用核验、真实流式计数与必要疑点 | 历史有界真实能力调用保留；当前最小主线的模型协议夹具和隔离PG通过 | 当前线上真实解析/模型/落库同链验收；历史成功不代替当前部署验收 |
| 需求确认 | 响应范围、实质选择、需求基线；普通事项自动承接，同根因事项合并 | 多材料、必要决定、原任务续接及权限/指纹反例通过 | 核对真实用户仍需处理多少事项；复合义务拆分和完整事实卡尚未全部实现 |
| 编制规划 | 按当前基线自动目录与单元、覆盖关系；需求变化同步清空两处当前目录指针，旧目录保留 | 规划/覆盖、仅标题改名不重写及两条目录失效回归通过 | 当前线上真实解读到规划的连续验收；跨领域统一有效性仍待收口 |
| 正文与表图 | AI候选、章节采用、人工编辑、私有草稿检查点、正文修订和结构化表格；图片为prepared资源 | 实际PG正文/大内容往返、并发保护、私有草稿及浏览器编辑通过 | 当前线上真实生成/编辑验收；图片插入、编辑与导出未完成 |
| 校核、修复与协作 | 单元/全稿校核、发现与处置、人工稿保护、必要资料/决定后续接 | 合成能力的生成→核验→采用及恢复通过 | 真实模型下能否自动处理并完成当前内容稿尚待验收；完整事实/依赖失效仍有设计缺口 |
| Markdown成果 | 同版精确输入组稿、浏览/下载、成果清单与hash、旧成果保留历史 | 本地浏览器实际下载、精确hash、变更后恢复原任务并生成当前稿通过 | 当前线上正常账号真实AI内容稿实际下载，作为轻量MVP出口 |
| Office与正式格式 | 共享Office适配、保存/冲突/恢复及DOCX/PDF基础已有实现；当前markdown-mvp不开放正式格式 | 本地协议与历史旧端真实保存证据保留 | 当前独立云端Office端到端未验；正式转换未配置，许可/保真与最终交付不能标完成 |
| 小瑜、后台与页面 | 单一整版入口，解读/编写/成果三视图，同一Run暂停/继续/依据变化恢复，计数、加载及响应式面板 | 最小浏览器8组；关执行页后台继续、跨页/进程/丢回执及多宽度回归通过 | 线上真实进度一致性与操作体验走查；长期委托及多成员完整投影未全部交付 |
| 数据与运行基础 | 独立Jadera、PostgreSQL/私有OSS，80表强制RLS、同版同章关联，兼容服务与唯一writer | 生产0017、备份恢复、原数据保留、关联预检和公网ready已通过 | 复杂项目ACL按用户要求暂缓；真实撤权及外部技能信任专项仍单列，不宣称全面验收 |

本次核对发现的具体状态缺口：`agent-server/src/content/workflow.ts`的stageFacts仍部分依据“已有要求/基线/目录/正文”生成可用提示，不能据此判定当前业务全部有效或完成。[设计320](../30-design/320-data-ownership-and-consistency.md)的统一有效性投影及更广变更失效尚未完整实施；0017只修正两条目录写路径和明确的关联约束，不关闭该项。

当前收口顺序沿原任务推进：先核对当前有效输入与阶段状态的一致性，再以最小体量完成当前线上真实AI到Markdown下载的全链验收，并记录必要人工事项、切页/暂停恢复和页面体验。Office/正式DOCX/PDF、完整插图及更广设计按上表独立保留。此次仅核查和同步进度，没有新增业务批次、模型/Office/收费转换调用、生产变更或开发完成声明。

---

以下为历次推进记录；“当前”均指对应记录的历史日期。

当前2026-12-15实际推进：主干82684f5全量CI通过；受保护导入49514216891成功，独立服务器回读3735记录／51引用／33保全对象、2正常＋5历史容器、C3=2／2／6，runs0且源保持。修复镜像f6d19100已发布并实际匿名回读。PR108继续原出口：显式Markdown发布范围与受保护运行时升级包，5纯Python及真实只读前检通过；准确新CI／执行待验。当前仍未切流，AI正式配置、最终停写／增量、正常用户与唯一writer／恢复验收保留。具体见实施340；不是新增批次。

当前2026-12-15：独立候选ready已完成。主干复验发现资料保存40P01阻塞，已实际复现并修正，PR106全部检查通过后合并14cc824；本地21内容任务／14浏览器／4并发锁入口通过。受保护候选导入包已用真实源在独立PG导入和重放3735记录／51引用／2规范＋5历史项目，生产源65文件及C3只读匹配。导入包准确CI／production执行仍待完成，尚未导入客户业务或切流。具体下一出口为受控预置、最终停写源复核、运行时升级、正常用户登录和唯一writer切流，见[实施340](../40-implementation/340-controlled-cloud-candidate.md)。原5个未关闭子批次及AC05／AC19保持，不新增批次。以下旧候选待创建／待审批及PR97草稿状态均为历史。

当前2026-12-14：平台上游Atlas／Runos身份配置已完成，独立复核通过（旧0、新12／879；原ID／权限保持），解除等待平台#796。产品真实持票接入、独立目标／新鲜迁移／切换及R3.2／R3.5正式交付门禁仍保留，未关闭子批次仍5，不新增批次。见[当前交接](../80-liaison/10-jadera-commercial-and-protocol-cutover.md)。

当前2026-12-14：独立候选准备代码已随PR97合main301e56b，主干CI49200506804全部通过、准确镜像已发布并验证。新鲜源双目标恢复3735迁移记录／51文件引用／14资料21修订通过，原件新增7且未删除、旧任务0执行。初始化[run49203109576](https://github.com/vxture/vx-agent-jadera/actions/runs/49203109576)已排队，现有production reviewer=stonesmoker待审批；尚未初始化、切流或真实持票验收。详见[实施340](../40-implementation/340-controlled-cloud-candidate.md)。


Current2026-12-13 PLATFORM IDENTITY APPLIED: issue10107:43:29Z confirms final commercial/client/aud/plans jadera, originalUUID/secret unchanged, oldclient removed/refresh revoked. Candidate now strict jadera only; temporary nondefault binding removed. Product live stillv0.3.37/old identity and C3 watermarks1/2;Atlas12old active bindings remain. Implementation330/liaison10 current;no product/Atlas production writes,no newpaidcalls,5open sub. Earlier keep-client notes superseded.

## 当前R4.1完成与R4.2交付（2026-12-13）

历史迁移R4.1已开发关闭：真实固定源3728条／2目标恢复、2正常项目＋5历史容器、14资料17修订44文件引用及页面通过，准确运行CI49078717748全部11项通过，独立备份已核对。当前继续原R4.2，商业／协议身份分离、原开通水位承接、停写／切换／未知恢复和delta保护已实现本地验证；详细[实施330](../40-implementation/330-cloud-release-continuity-r42.md)。

平台issue101最终回执已完成jadera商业与协议身份，原UUID／订阅／凭据保持，取代PR794保留client方案。产品补齐最终身份、签名退出、C3与Atlas精确迁移；最终在用零旧代码仍待产品及Atlas同窗执行。当前没有生产停服／改码／DDL／流量或真实收费调用，不能报告全链身份已经完成。仍5个未关闭子批次：R3.2、R3.5、R4.2、R5.1、R5.2，原后文6项等记载是历史。每轮继续先报告已交付与具体剩余，不能仅重复批次数字。

## 当前交付与真实剩余范围（2026-12-13）

用户指出持续重复剩余批次数量，无法看见变化。当前报告先看能力交付和具体退出缺口，再附原编号；文档号640/650/660不是新增产品批次。本节为当前摘要，下面历次检查点保留历史。

| 能力 | 已交付／已验证 | 实际剩余 |
| --- | --- | --- |
| 云端基础 | 独立Jadera、PostgreSQL／OSS隔离；R1用户已通过 | 承接既有基础，无新一轮重建 |
| 项目到内容稿 | 项目／版本、只读原件、解读／需求／规划、编写／核验、MD；独立云端本地协议与准确CI已验 | 独立云端生产接入后的真实全链验收；不能将合成能力视作真实AI全程已验 |
| 小瑜与协作体验 | 已实现同父目标续接、必要资料／决定、人工稿保护；本批补自动私有稿检查点、资料确认后唤醒发现、准确状态／加载与成果说明 | 真实上线时统一用户验收；不再把这批已关闭工作报成待开发 |
| Office（R3.2） | 独立候选新合同代码及本地保存／恢复已验；当前在线旧端原生编辑保存和下载已验 | 新独立候选真实服务保存及原任务收口；接入650按用户要求延后 |
| 正式成果（R3.5） | MD闭环已验；DOCX／PDF基础与恢复已本地验证 | 共享服务正式转换、许可及真实文件质量门禁 |
| 历史迁移（R4.1） | 开发已关闭：3728条真实固定源双目标、规范项目／文件关系、原件与只读历史页面、准确CI和独立备份 | 生产维护窗的新鲜源／增量及实际导入归R4.2 |
| 切换与发布（R4.2／R5.1／R5.2） | 目录隔离完成；平台最终jadera身份已完成，候选身份／退出、C3／Atlas精确工具、持久切换与delta保护通过开发验证 | 产品配置／上游已完成回执核对、新鲜数据和候选真实持票接入；最终受保护切换／正式成果／在线验收 |

计划660 A–H已完成开发验收，运行候选f92f049b／CI49014274166通过，详见实施310。当前PR97仍为草稿，未合并／部署；以上新体验尚未出现在现在线上。最后文档提交不等于新运行候选重新检查。

当前3总批次／5个未关闭子批次（R3.2、R3.5、R4.2、R5.1、R5.2）；R4.1已开发关闭。这些是尚缺退出证据的条目，不是五轮全新开发。每次报告必须写本次关闭项、上述剩余差异、是否已经上线；不能仅重复总数，也不凭测试数量计算完成百分比。R2 AC05真实撤权与AC19外部技能信任单独可见。当前不据本条报告启动接入650、发布或另加新批次。

Current2026-12-13 plan660 development VERIFIED: [implementation310](../40-implementation/310-business-completeness-interaction.md), [actual screens](../30-design/assets/product-experience-2026-12-10/business-closure.html), [CI49014274166](https://github.com/vxture/vx-agent-jadera/actions/runs/49014274166). Runtime f92f049 all11 checks pass; A-H/24 local cases close with real PG/browser evidence. Plan650 deferred; no production/paid/DDL. Remaining3overall/6sub, AC05/AC19 retained. Final local doc receipt newer than checked runtime.

Current2026-12-13 business/UX local delivery: [implementation310](../40-implementation/310-business-completeness-interaction.md), [design260](../30-design/260-business-completeness-interaction.md), [plan660](../70-workplan/660-business-completeness-interaction.md), [actual screens](../30-design/assets/product-experience-2026-12-10/business-closure.html). Private checkpoints, six-stage facts/loading, honest MD/status and confirmed-evidence wake discovery fixed. Local checks passed; exactheadCI/finalhandoff pending. No production/paid/DDL; plan650 deferred, remaining3overall/6sub. Earlier planning states historical.

Current2026-12-13 BUSINESS/UX PRIORITY: owner explicitly defers plan650 access repair. [Plan660](660-business-completeness-interaction.md)/[design260](../30-design/260-business-completeness-interaction.md)/[HTML](../30-design/assets/product-experience-2026-12-10/next-batch.html) continue existing R3/plan640 product-quality closure first: completeness/reasonableness, useful AI, editing/MD and interaction. No new numbered sub-batch; remaining3overall/6sub. Plan650 resumes after this local acceptance and before actual candidate/release. Planning-only;0newruntime/production/config/DDL/paidcalls. Earlier next-step650 entries are superseded.

Current2026-12-13 NEXT PLAN: [plan650](650-subscription-continuity-candidate-access.md)/[design250](../30-design/250-subscription-continuity-candidate-access.md) and [HTML](../30-design/assets/shared-office-live-2026-12-13/next-batch.html). Existing subscription and current online native save VERIFIED. Next A-H/24 cases preserve original product UUID/entitlements, prepare platform repair and isolated candidate, close Office UX and validate actual candidate when protected access is ready. Planning only; no new runtime/production/config/DDL/paid work. Remaining3overall/6sub. Earlier checkpoints retain their historical approvals.

CURRENT2026-12-10 R4-R5 CONTINUATION AUTHORIZED: owner explicitly authorizes continuous R4-R5 progress while resting, with results for morning review. Read plan550/design200 before implementation. This supersedes prior no-R4/no-release statements only within the reviewed Jadera migration/release scope. Keep original data, RUYIN repo, desktops and historical DDL intact; same explicit checkout, no subagents/new worktree. R35 local6/6 and R33/R34 paid budgets remain exhausted, never reset. Production/release must obey exact candidate checks, truthful Office/convert gates, verified backup/restore, explicit tenant mapping and unique-writer/rollback; never bypass GitHub reviewer protection or modify the separate platform without a reviewed authorized need. Complete independent work through gates; do not ask repeated batch approval.

Current2026-12-10 R3.5 PLANNING: owner requests continued local validation, no publication. Design190/plan540 A-H/D35-01..36 delivered for approval. R34 exact finalCI48351460192 passed at localdd36b4b/remote501de14.77tables1184columns;0004-0012 frozen. Planning adds0model/0parse/0conversion; R33/R34 paid budgets remain exhausted. Default proposed implementation0newAtlas/Runos/external paid conversions, max6bounded local engine conversions only with approved configuration. No production/platform/Office change or release. Remaining3overall/6sub:R3.2,R3.5,R4.1,R4.2,R5.1,R5.2.

Earlier checkpoints below retain their historical approval states.

Current2026-12-09 R3.4 DEVELOPMENT-ACCEPTED: plan530 A-H/W34-01..36 passed.335backend/47workflowBrowser/24design; codeCI48343396782 all9checks/Sonar/audit/secrets passed.7Atlas0parse/10240output/31528contextB; budget exhausted. Read delivery190. Remaining3overall/6sub:R3.2,R3.5,R4.1,R4.2,R5.1,R5.2. No production/platform/Office change.

Earlier dated checkpoints below are historical; the current R34 record supersedes their next-step and remaining counts.


CURRENT2026-12-09 R3.3 CLOSEOUT DEVELOPMENT-ACCEPTED: plan520 A-H/RC01-24
passed,294backend/28workflowBrowser/30design checks; exact runtimeCI48302611806
all9checks/Sonar/audit/secrets passed. See design170/delivery180 section12.
Paid0/parse0, original33requirements48citations12nodes replayed offline.
0011 additive68tables1047columns; prior65/997 and0004-0010 frozen.
Private checkpoint+bundle backup verified. No production/platform changes,
Office restore,R3.4 writing,merge or release. External R32/AC05/AC19 retained.
Remaining3overall/7sub: R3.2,R3.4,R3.5,R4.1,R4.2,R5.1,R5.2. Next R3.4
detailed planning/approval; user system acceptance remains at launch.

CURRENT2026-12-09 plan520 closeout: owner approved A-H/RC01-24; implementation
and development acceptance in progress. Read design170 section9/delivery180
section12. New paid calls0; preserve deferred Office/AC05/AC19. Same Jadera
checkout. Remaining3overall/8sub until current CI and archive close.

Current next-step plan2026-12-09: [R3.3 closeout520](520-cloud-r33-closeout-plan.md)
and [design170](../30-design/170-cloud-r33-closeout-and-writing-handoff.md) propose
A-H/RC01-24 and the R3.4 input contract. Planning only, no implementation or paid
calls. Same R3.3 number; remaining3overall/8sub. User approval precedes execution.

Current2026-12-09 R3.3 SUPPLEMENT PASSED: owner-approved delta2Atlas/0parse
completed with2formalstopreceipts.33requirements/48current exact citations
(55including history), valid immutable baseline,12outline nodes/33covered/
12allocated pages. Current context30874B/output1946tokens, upstream0.015028CNY.
No extra inference during receipt restore or deterministic parent-page repair.
Broader partial cases remain in the actual matrix; R3.3 is not declared closed.
R32 real Office/conversion and R2 AC05/AC19 remain. Remaining3overall/8sub.

Earlier dated checkpoints below preserve their historical state.

Current2026-12-09 R3.3: owner approved A-H implementation and bounded tests.
Independent tender domain/cloud stages implemented;264 local backend checks and
actual Next suites passed. Real small-DOCX extraction retained33requirements/
43exact quotes;4Atlas/1parse exhausted, final review/planning truncated and
completeness gaps remain. R3.3 is NOT complete. Read
[delivery180](../40-implementation/180-cloud-analysis-requirements-planning-r33.md)
and the actual matrix linked there. No production/platform changes or R3.4.
R3.2 Office/conversion and R2 AC05/AC19 remain. Remaining3overall/8sub.
Older planning/approval checkpoints below are historical.

Current R3.3 planning2026-12-09: owner says Office is being corrected on the
platform and authorizes the next plan. [Plan510](510-cloud-analysis-requirements-planning-r33-plan.md)
and [design160](../30-design/160-cloud-analysis-requirements-planning-r33.md)
deliver A-H and J33-01..36, implementation unapproved. R3.2 local acceptance and
CI48207272704 passed (240 backend cases); matrix24local/7partial/5external stays
open for real Office/conversion. The proposed dependency adjustment allows
independent R3.3 business work while platform Office is corrected; approve it
with R3.3 implementation, not by silently closing R3.2. Remaining3overall/8sub.
No runtime code, DDL, paid call or production change in this planning round.
Earlier checkpoints below retain their historical approval states.

Earlier R3.2 planning2026-12-08: [plan490](490-cloud-file-workspace-r32-plan.md)
and [design150](../30-design/150-cloud-file-workspace-r32.md) are delivered for
A-H implementation approval. Read-only platform main91bb731c confirms the merged
Office create/read/renew/callback contract; production enrollment and conversion
remain explicit integration gates. No runtime code/DDL/config or paid calls.
R3.1 finalCI48017339371 passed. Remaining3 overall/8 sub-batches; no planning
count deduction. Earlier checkpoints below preserve historical approval states.

Current R3.1 development acceptance2026-12-08: owner approved A-H; independent
cloud project/version/source implementation, PG/browser and Linux standalone
acceptance, full CI48015588673 and Sonar passed. See [delivery160](../40-implementation/160-cloud-project-version-source-r31.md).
Remaining3 overall/8 sub-batches; next R3.2 planning. No production cutover.
Owner acceptance stays at launch. Earlier planning checkpoints below historical.

# Jadera independent cloud rebuild - incremental implementation register

Current owner workflow2026-12-08: the agent performs each batch's development
acceptance, records evidence and fixes issues; owner acceptance is consolidated
at launch. The owner can complete normal login when needed. Do not block the
next approved batch waiting for separate R2 owner acceptance. Specific batch
implementation approval and final production publication approval still apply.
R3.1 detailed planning is authorized: [plan480](480-cloud-project-version-source-r31-plan.md),
[design140](../30-design/140-cloud-project-version-source-r31.md). No R3.1
implementation is implied by this planning request.

Current2026-12-08 R2.2 checkpoint: owner approved A-H implementation and subsequently
permits using prod for bounded synthetic acceptance, prioritizing MVP delivery.
[Delivery150](../40-implementation/150-cloud-capability-r22.md) records the real
two-model/one-Runos chain, inherited execution/data/file acceptance and remaining
external-skill trust boundary. This is a new current record; earlier approval
states below remain historical. Production business cutover is not completed.

Recorded: 2026-12-02 (Asia/Shanghai).
Earlier authorization checkpoint (2026-12-08): R1 is owner-accepted; R2.1 A-F implementation
and local verification have completed under explicit owner approval, awaiting
owner acceptance. R2.2 and later implementation remain unapproved.
[Delivery140](../40-implementation/140-cloud-execution-r21.md) records actual
results. The owner additionally authorizes repository/configuration corrections
while reaffirming that Jadera and RUYIN are separate products/projects/repos;
[boundary120](../30-design/120-product-repository-boundaries.md) records that scope.
This does not start AI integration, business migration or publication.

Earlier planning checkpoint (2026-12-08): R2.1 technical closure and all PR97
checks passed; owner acceptance remains a separate pending fact. Owner requests
R2.2 planning, with explicit continuity across batches. [Plan470](470-cloud-capability-r22-plan.md)
and [design130](../30-design/130-cloud-capability-integration-r22.md) define A-H,
the inherited Scope/PG/files/execution chain and AC01-AC32 joint acceptance.
Only planning is authorized; R2.2 implementation and paid tests remain unapproved.

Architecture authority for this program:
[70-cloud-rebuild-architecture.md](../30-design/70-cloud-rebuild-architecture.md).
Readable multipage plan:
[implementation-plan.html](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/implementation-plan.html).

## 1. Execution agreement

1. Start one approved sub-batch at a time. Finish its verification and report
   before proposing the next step. Do not run broad parallel implementation.
2. Each sub-batch has an explicit file/interface/data impact list, entry conditions,
   outputs, meaningful verification and a stop point.
3. The agent executes per-batch development acceptance and records actual checks,
   gaps and fixes. Owner acceptance is consolidated at launch; request normal
   login only when needed. Implementation scope and publication approval remain
   separate facts; tests alone are not publication or business sign-off.
4. Keep production and protected user data intact. Never reset original checkouts,
   paid results or desktop archives. Use isolated fixtures and approved test scopes.
5. Record a material design change before implementing it. A necessary local
   implementation detail within an approved scope does not require repeated
   permission; expanding the scope does.
6. No fixed rush schedule. Evidence, not an arbitrary date, gates progression.

## 2. Overall batches

| Batch | Scope | Status |
| --- | --- | --- |
| R0 | Architecture, baseline preservation, durable docs and incremental plan | Local design/preservation complete; Git retention recorded below |
| R1 | Independent cloud foundation and isolation | Owner accepted R1 in full; actual OSS and worker02 stable storage verified |
| R2 | Durable execution and AI service integration | R2.1/R2.2 development/CI passed; owner acceptance at launch; two retained validations listed below |
| R3 | Six-stage business and file delivery | Existing business/MD/UX implemented; plan660 business completeness/reasonableness and interaction closure is current priority. Current online Office save verified; independent R3.2/formal R3.5 gates remain |
| R4 | Migration compatibility and recovery | Directory isolation, preservation and restore verified; canonical import, same-product identity, candidate ingress and cutover/rollback remain open; plan650 deferred until business/UX closure |
| R5 | Publication and authenticated online acceptance | Candidate development CI passed; final candidate and independent business launch/online acceptance remain open |
| D | Future Jadera desktop adaptation | Independently archived; separately planned |

### Current remaining scope (2026-12-13)

The cloud MVP has **3 remaining overall batches and6 planned implementation
sub-batches**, listed in order below. R0/R1 and the implemented R2.1/R2.2 are not
counted again as new work. R2 owner acceptance is consolidated at launch and is
not a per-batch blocking gate. Future desktop
adaptation D is outside this cloud MVP and has no agreed sub-batch count.

| Overall batch | Remaining sub-batches | Acceptance outcome |
| --- | --- | --- |
| R3 Business workflow and files | R3.2 independent candidate native Office; R3.5 formal output/conversion/license gates | Continuous AI-assisted business workflow, useful interactions and verifiable files; samples only trigger acceptance states |
| R4 Migration and cutover preparation | R4.1 isolated migration/restore rehearsal; R4.2 concrete production change/rollback plan | Tenant data reconciles and the production proposal is executable/reviewable |
| R5 Release and online acceptance | R5.1 verified release candidate; R5.2 approved cutover/online verification | Approved release works online with actual files, tenant isolation and recovery |

R2.2 retained items are AC05 real-user removal/revocation rehearsal and AC19
external skill trust (Runos145). Their protocol protections exist; they are not
fully accepted real-service outcomes. They stay visible in every report, attach
to the dependent release scope, and do not silently become new numbered batches.
R3.1 A-H was approved and development-accepted; see delivery160. R3.2 A-H was
approved and locally verified; see delivery170. Its real Office/conversion gate
is retained while the platform is corrected. R3.3 implementation and its bounded real supplement are approved and verified
within the recorded scope. Plan520/530 development closeout is verified. R3.5 local core and MD workflow are verified, with formal conversion/license gates open. Plan660 business/UX quality closure is the next priority, continuing plan640. Plan650 access repair is deferred to after local product acceptance and before real candidate/release; neither planning document claims implementation or production execution. Do not infer fixed duration or completion
percentages from batch counts. Any new/split/cancelled batch must state the
reason and update this remaining count explicitly.

## 3. Ordered sub-batches

R1.0–R1.3 is implemented and owner-accepted. R2.1/R2.2 development and CI
are verified; owner acceptance is at launch. R3.1 is development-accepted;
R3.2 is approved/locally verified with external gates open. R3.3 bounded real
analysis/confirmation/planning and plan520 closeout are development-accepted.
R3.4 plan530 is approved; later rows remain proposed and unapproved. Approval of
one row does not approve the subsequent rows. The order can change only through an explicit
record of dependencies and scope; do not silently start a later row.

| ID | Deliverable | Entry / exit and stop point |
| --- | --- | --- |
| R1.0 | Read-only implementation preflight | Verify code/data/service facts and produce evidence, gaps, file impact and R1.1 checklist. No business/config/schema writes, no paid calls. Stop for acceptance. |
| R1.1 | Independent cloud skeleton | Approved R1.0; build independent target module/entry/dependency boundaries in the same Jadera repo while retaining the old baseline. Cloud clean build/start without RUYIN/SQLite/LibreOffice; no production routing switch. |
| R1.2 | PostgreSQL model and tenant isolation | Approved physical model/RLS/roles/FK/transaction context; real isolated test DB with personal-tenant positive, cross-tenant/workspace/product and pool-reuse negative tests. No production DDL. |
| R1.3 | Object storage and base file access | Private-object adapter, upload intent/confirm, version metadata, original read/download and orphan handling. Real protocol under approved test bucket/prefix only; exact bytes and cross-tenant negatives pass. |
| R2.1 | Durable execution and shared projection | PG Job/Step/Attempt/lease/outbox with deterministic providers. Lost response, restart, fencing, stale write, pause/cancel and unknown outcome pass. No paid call needed. |
| R2.2 | Atlas/Runos real product integration | Verified service identity/background delegation and stream contract. Fault injection then a few explicitly scoped real calls; correlate receipts and prevent duplicate usage/replay. Missing contract is resolved, not guessed. |
| R3.1 | Project/version/source foundation | Shared create/edit, private drafts, immutable originals, project-wide main-file lock, adoption and invalidation. Atomic creation, idempotency, multi-version invariants pass. |
| R3.2 | ONLYOFFICE and shared file workspace | Direct view/edit/save-new-version/reopen plus PDF/MD/images. Verify single-service conversion, read-only rejection, scope, expired/stale/replayed callbacks. Old LibreOffice remains only in the uncut old system. |
| R3.3 | Analysis/requirements/planning | Xiaoyu extraction/verification/scope decisions and outline coverage on the user's small DOCX. Validate actual model/citations and preserve the scoring conflict with the selected detailed-table test policy. |
| R3.4 | [Writing/review plan530](530-cloud-writing-review-r34-plan.md) | Proposed A-H/W34-01..36: chapter evidence/generation/review/adoption, private drafts, bounded windows/repair, recovery and R35 handoff. Development-accepted A-H/W34-01..36; exact finalCI48351460192 passed; sample and archive complete. |
| R3.5 | [Local layout and delivery plan540](540-cloud-layout-delivery-r35-plan.md) | A-H/D35-01..36 planned; implementation pending approval. Fixed snapshot, native DOCX, ONLYOFFICE/PDF, formal manifest/authorized download and recovery. Default0newAI/parse/external paid conversion; no production. |
| R4.1 | Offline migration and restore rehearsal | Read-only legacy export, explicit scope/ID/revision mapping, isolated PG/object import and restore. Per-tenant counts/hashes/relations/decisions/outputs reconcile; no production mutation. |
| R4.2 | Concrete production change/cutover proposal | Propose exact DDL, backup/capacity/task checkpoints, cutover window, unique writer, rollback and new-write handling. This row prepares approval materials; it does not execute production changes. |
| R5.1 | Verified release candidate | Exact source/CI five contexts, image/dependency checks, browser/small real-file acceptance and migration/recovery evidence. Stop for candidate acceptance and explicit migration/publication approval. |
| R5.2 | Approved cutover and online acceptance | Only after specific approval, apply the accepted production plan, verify each live step, tenant access, model/Office flow and actual DOCX/PDF. Use preapproved abort/recovery criteria; no improvised scope expansion. |

## 4. R1.0 - approved preflight scope and results

### Approved on 2026-12-02; read-only inventory complete

- Read-only code/dependency and suitable reuse review. Classify retain/adapt/rewrite/
  remove, with actual file references and behavior tests to preserve.
- Verify legacy logical data inventory, object references, tenant ownership,
  schema/format and task states using non-sensitive metadata. Do not run AI or
  modify the user's actual project. Any live access outside existing authorization
  needs an explicit scope; missing access is a documented gap.
- Verify PostgreSQL governance, product schema/roles and isolated test method.
- Verify the existing object storage region/bucket/prefix, private access,
  allowed upload/download method and test scope. Ambient open console tabs are
  not authority to change buckets, policies or permissions.
- Verify the deployed ONLYOFFICE browser/session/save/convert interfaces,
  identity/S2S/OBO contract and accessible test method. Code stubs are not evidence
  of a working product round-trip. Do not alter the Office service or credentials.
- Verify Atlas/Runos capabilities, streaming/terminal events, request correlation,
  delegation/revocation and query/idempotency support. No paid requests in R1.0.
- Produce a design delta and the precise R1.1 file/interface impact plus exit tests.

### R1.0 deliverables and acceptance

| Artifact | Acceptance |
| --- | --- |
| Read-only evidence inventory | Each conclusion has source/config-metadata evidence or an explicit unknown; do not expose secrets/customer contents. |
| Code disposition update | Valuable behavior and tests identified; no deletion/rewrite yet. |
| Logical data and ownership inventory | Tenant/workspace/product boundaries, legacy conflicts and migration risks explicit. |
| Service contract/gap matrix | PostgreSQL/object/Office/Atlas/Runos prerequisites known or clearly blocked by a specific missing contract. |
| R1.1 execution checklist | Exact local files/commands, compatibility boundary and meaningful verification; no production changes hidden inside setup. |

Stop if a necessary service contract, data ownership or test scope is unknown.
Continue independent read-only inventory, but do not fill gaps with invented APIs,
default tenant IDs, a different Office service or copied RUYIN host code.

Outcome: [R1.0](../40-implementation/70-cloud-rebuild-preflight-r10.md) records
the 42 source fingerprints, dependency/data inventory, visible OSS facts and
Office/identity/test-scope gaps. It does not certify actual PG migration, Office
round-trip or live model execution. These unknowns gate their dependent batches;
they do not prevent the proposed local-only
[R1.1 candidate skeleton](410-cloud-skeleton-r11-plan.md).

## 5. Evidence and cost controls

- Prefer rule/protocol/fault-injection tests before real model calls.
- Use the owner-provided small file for the first real chain. Its detailed scoring
  table policy is 20/50/30 for this test with the 40/30/30 prose conflict retained.
  Do not convert a test decision into a universal automatic commercial rule.
- Do not repeatedly rerun the large Qinling project or already-paid steps.
- Validate PG/RLS and object access against real isolated services, not only mocks.
- Validate real Office edit-save-reopen and actual DOCX/PDF files, not a successful
  health response or a screenshot of text.
- Preserve the five contexts: quality-gate / build / test-coverage / audit /
  gitleaks. Final images must have zero RUYIN, SQLite and LibreOffice dependencies.
- Publication uses the Jadera product's existing tag/protected release flow;
  RUYIN's desktop installer/channel rules do not apply.

## 6. Per-batch report and approval record

Report these fields at each stop:

1. Overall batch, sub-batch and current approval/acceptance state.
2. Exact scope: changed files, contracts, data and configuration.
3. Concrete visible behavior/deliverable.
4. Checks, evidence locations, real-vs-synthetic boundaries and untested items.
5. Material design differences and whether they need further approval.
6. Recommended single next sub-batch; do not start it automatically.
7. Always show the overall batch status table and the remaining scope count:
   currently R3-R5,3 overall batches/7 sub-batches. List the remaining IDs and
   scope; distinguish planned, approved, implemented, verified, owner-accepted
   and published. Include acceptance-at-launch and the two R2 retained validations.
   This applies to every round's progress and final report, not only completion.

Fixed user-facing closing block:

| Overall batch | Status | Remaining sub-batches / next gate |
| --- | --- | --- |
| R0 Architecture/preservation | Complete | None |
| R1 Cloud foundation/isolation | Owner accepted | None |
| R2 Execution/AI integration | Development/CI passed; owner acceptance at launch | AC05/AC19 retained validations |
| R3 Business/files | R3.1/R3.3 development-accepted; R3.2 Office pending; R3.4 plan530 development-accepted | R3.2/R3.5 (2) |
| R4 Migration/cutover preparation | Planned; implementation unapproved | R4.1-R4.2 (2) |
| R5 Release/online acceptance | Planned; implementation unapproved | R5.1-R5.2 (2) |

State what this round completed/verified, then the single next step. Keep the
7-sub-batch list available inline or by a stable roadmap link. D is separate.

| Date | Entry | Status |
| --- | --- | --- |
| 2026-12-09 | Owner says platform Office is being corrected and requests the next task plan | R3.3 design160/plan510, A-H/J33-01..36 delivered; implementation and bounded real test unapproved. R3.2 remains open; no production changes. |
| 2026-12-02 | Owner requests long-term design retention and careful incremental planning | Documentation/planning authorized |
| 2026-12-02 | R0 permanent repository entry, multipage archive and plan | Local documentation retained; no business code or live changes |
| 2026-12-02 | Owner starts R1.0 and requests design updates on completion | Read-only preflight approved |
| 2026-12-02 | R1.0 inventory, gap matrix, data/identity corrections and R1.1 file checklist delivered | Completed; delegated walkthrough passed after documented corrections. R1.1 and later remain unapproved |
| 2026-12-02 | Owner delegates R1.0 walkthrough acceptance to the agent | Passed within the read-only/documentation scope; see [acceptance record](../40-implementation/80-cloud-rebuild-r10-acceptance.md). No R1.1 approval or implementation. |
| 2026-12-02 | Owner approves R1.1 implementation and design updates | Independent candidate implemented/locally verified; [90](../40-implementation/90-cloud-skeleton-r11.md), walkthrough pending. No R1.2+ approval. |
| 2026-12-06 | Owner requests AI workflow, background recovery and skills/tools design refinement | [Design review 420](420-ai-execution-design-review.md); documentation only. Existing batch gates remain; no R1.2+ implementation approval. |
| 2026-12-06 | Owner permits requests to Runos for missing skills/tools | Capability-gap lifecycle added; digest #139 already solved, trust-contract [#145](https://github.com/vxture-foundation/vxture-runos/issues/145) requested. No service/code changes or new batch approval. |
| 2026-12-06 | Owner requests continuation of R1.1 | Local technical walkthrough passed after R11-01 error-boundary correction; 51 tests pass. [Acceptance](../40-implementation/100-cloud-skeleton-r11-acceptance.md). Owner confirmation pending; R1.2 and publication unapproved. |
| 2026-12-06 | Owner will perform R1.1 acceptance and requests R1.2 detailed design/planning | [430 plan](430-cloud-data-r12-plan.md), [90 design](../30-design/90-cloud-data-isolation.md); only planning authorized. No R1.1 owner acceptance, R1.2 implementation or DB operation implied. |
| 2026-12-06 | Owner explicitly approves R1.2 implementation | [110 delivery](../40-implementation/110-cloud-data-r12.md): 50 tables, scoped pg transactions, 54 unit tests and 30 real PG groups passed. R1.1/R1.2 owner acceptance pending; no production/release or R1.3+ approval. |

## 7. Retention and working-copy boundary

All operations continue in the existing explicit checkout:
`C:/Users/stonesomker/.codex/worktrees/bid-shared-runtime/vxture-ruyin`.
Its remote is Jadera's `vxture/vx-agent-jadera`, despite the folder name.
No new worktree or edit to another product's main checkout is needed for this plan.

The design is preserved under `docs/30-design/assets/` with checksums and in the
existing independent local backup. Local Git history is not a remote push or a
release. Preserve original commits and documentation-only provenance; refresh
the implementation base from main only when starting the specifically approved
implementation batch, without dropping the design.

## 8. R1.3 and R1 consolidated checkpoint (2026-12-06)

Owner explicitly requests R1.3 implementation and completion of R1. [440](440-cloud-files-r13-plan.md), [100 design](../30-design/100-cloud-files-r13.md), [120 delivery](../40-implementation/120-cloud-files-r13.md). Local59 unit tests,30 PG data groups and24 file/protocol groups pass. Worker02 SSH has been restored and verified; the product .env and container have no OSS settings. The logged-in OSS/RAM console has now been checked; a dedicated test identity/prefix-scoped policy is proposed in450 and awaits explicit owner approval; its ready test launcher uses stdin credentials and a random test prefix. R1 cannot be declared fully accepted until that gate closes. R1.1/R1.2 owner acceptance is not inferred. No R2, production DDL, migration or publication.

## 9. OSS configuration and approval checkpoint

Owner authorizes logged-in OSS inspection but requires approval for additions. Existing agent-jadera-stable bucket is private/BPA enabled inBeijing. No dedicated Jadera test identity/custom policy observed; generic account PowerUserAccess is not selected. [450](450-cloud-oss-access-approval.md) contains a ready three-action RAM policy for r13-acceptance only. No user/AK/policy/grant/bucket change executed. R1 actual OSS exit remains open pending approval and real verification.

## 10. Current R1 acceptance and R2.1 planning checkpoint

The section8/9 checkpoints above retain their earlier facts. Owner later approved
stable setup; dedicated identity/minimum grant and protected worker02 configuration
are installed. RealOSS+isolatedPG9 and worker02stable8 checks passed, cleanupErrors0,
temporary acceptance grant detached and SDK403verified. No productionPG or old
Web cutover. Local delivery911164d and independent backup retain the evidence.

Owner then explicitly confirmed "R1 passed, continue planning the next batch".
[Acceptance130](../40-implementation/130-cloud-foundation-r1-acceptance.md) closes
owner acceptance for R1. R2.1 is planning only: PG-backed commands/Worker,
lease/fence/recovery, unified projection and EX01-EX30 realPG/multiprocess tests.
[Plan460](460-cloud-execution-r21-plan.md) defines A-F, file/schema impacts and
the approval boundary. No R2 code/DDL/paid calls/production work performed.

## 11. R2.1 approved implementation checkpoint（2026-12-08）

Owner subsequently approved R2.1 A-F full implementation and verification.
[Delivery140](../40-implementation/140-cloud-execution-r21.md) records the local
executionv2/PG0006/Worker/recovery/outbox/projection delivery:59 unit tests,
30 data,24 file and30 execution groups passed. RealPG and independent process
faults were exercised; realAtlas/Runos/Office and production were not.
R1 remains owner-accepted. R2.1 now awaits owner acceptance; R2.2 remains
unimplemented and requires its own approval. Earlier planning checkpoints above
are retained as historical records.

# Jadera：R1.2 PostgreSQL 模型与全量租户隔离详细设计

日期：2026-12-06（Asia/Shanghai）。状态：方案已获用户批准，R1.2本地实施验证完成，待用户验收。
用户明确保留 R1.1 的系统性验收；本设计不把技术走查通过当成用户验收。
原规划阶段仅完善设计；后续用户明确批准R1.2，实际DDL/适配器/真实隔离PG证据见[实施110](../40-implementation/110-cloud-data-r12.md)。下文保留获批设计与验收要求，不能将所有后续业务目标等同本批已实现。
来源基线：Jadera c9c42e1、平台 2dd0fc0；均为固定本地源码，不代表线上数据库现状。

## 1. 目标、出口与实施边界

R1.2 的结果应是：按已规划业务集完整设计并在隔离 PostgreSQL 建立数据结构，提供受 Scope 约束的事务基础和失败关闭的结构守卫，证明真实数据库的隔离、引用完整性、列锁及并发行为。功能编排仍在 R2/R3 实现。

- 覆盖项目/版本、来源依据、企业资料/模板、需求/规划/章节/审核、文件/Office/交付，以及目标/执行/授权/决定/事件账本；不能只建 projects/jobs 两张表后把完整性推迟。
- 只把必要数据访问基础接入独立 agent-server；保留现有 Web/API、合同 Prisma、商业产品 UUID/code、生产连接和桌面档案。
- R1.3 才实施 OSS 实际读写；R2 才实施调度和真实 AI；R3 才实施业务及 Office；R4/R5 才实施迁移/生产结构变更与切换。
- R1.1 用户验收、R1.2 方案审批及明确的隔离测试环境是代码实施入口；当前都不从本规划自动获得。

## 2. 已核实事实与架构选择

| 事项 | 已读证据 | 本设计处理 |
| --- | --- | --- |
| 新候选无持久存储 | agent-server 的 PersistencePort 仅有 Scope 回调，默认拒绝；没有 pg、连接池或 Repository | 增加独立 raw-pg 适配器与受控事务句柄，不导入旧运行时 |
| 旧 PG 只有合同/样例结构 | 基线及 0001–0003 增量、Prisma 和 R1.0 F02/F11 | 新领域独立建模；旧结构不是业务迁移完成证据 |
| 当前结构检查只比表名且读失败退出 0 | scripts/guardrails/check-data-architecture.mjs | 升级最终结构/权限检查与错误退出；不能用当前绿灯放行 |
| 平台允许 raw-pg | product_240 §2.4E 明确无须为检查引入 ORM | 新领域以 DDL 为唯一结构权威；保留旧合同 Prisma 生成源 |
| 实际 db-init 先 00/97/98，再 incr | db-init.yml；0001 增量已采用自包含 create→grant→lock | 沿用实际顺序；新增领域增量在对象建立后自行授权/列锁，不提前把新表写进 97/98 |
| 旧规范部分文字混用 org/tenant | product_240 §2.4A 与实际身份链/R1.0 有历史口径差异 | 按用户已确认的 required tenant/workspace/product、nullable org 实施；org 不替代 tenant，workspace 仍是订阅/工作范围主体 |

建议采用三个领域 schema：proposal、document、execution。它们按数据职责分开，仍在同一产品业务库；域内及跨这三个 schema 的普通关联建真 FK。保留 vx_provision、local_authz、local_usage 的原合同职责；不复制平台账号、租户、套餐、配额或计费账本，不直连平台控制面库。

## 3. 标识、范围与公共列

定义 S = (tenant_id, workspace_id, product_id)，三个 UUID 均 NOT NULL。租户来源是可信平台身份/绑定，product_id 是现有商业产品 UUID，不从品牌名、OIDC client 或旧 code 临时派生。org_id 是可空的已验证上下文，不参与 tenant 回退。

| 列类 | 拟议类型/规则 | 不变量 |
| --- | --- | --- |
| 内部 id / *_id | UUID，id 库端生成；外部系统引用不伪装成内部 UUID FK | 旧 prj_/ti_ 等标识留给 R4 映射，不直接强转 |
| 外部可视码 | 对外实体用 *_no BIGINT；唯一范围含 S，JSON 用十进制字符串 | 不做 FK；R1.2 不改变现有 URL/API |
| S / project_id / parent *_id | 创建时固定，FK 携带 S，必要时加 project_id/实体 id | 相同租户内不同项目也不能串联依据或章节 |
| revision / sequence / fence / 字数 | BIGINT 非负 CHECK；API 不用不安全 Number 承接 | 驱动 int8 保留 bigint/字符串；必须测试超过 2^53 |
| 时间 | TIMESTAMPTZ，DB 写入/比较服务时间 | 外部事件时间与本地 observed_at 分列，不拿客户时间决定租约 |
| 状态 | VARCHAR(32) + 明确 CHECK | 不用 PG ENUM；不能把 unknown_outcome 记成用户取消 |
| actor | actor_kind + actor_ref，requested_by_kind/ref 成对可空 | 真实用户/服务/自动策略分别留痕；不为审计强造本地账户 |
| 内容摘要 | 64 位小写十六进制 SHA-256 + 摘要格式版本 | 指纹不是权限，也不是发布签名 |

可变实体一般含 created_at、updated_at、deleted_at、revision；纯历史/日志省略 updated_at/软删并禁止运行时修改。不是给每张连接表机械添加无用列。公共列、专用列、可空性、默认值、CHECK、键、索引和可写列必须进入完整列清单，不能仅把下列表中的要点当作全部字段。

## 4. 物理模型目录与版本纪律

下列目录是本批覆盖清单，合计 50 张拟议领域表。所有表都有 S；id/父关联/创建时间按公共规则补全。字段清单在实施前由同一设计生成可核对的结构清单，每表有确定的列/权限，不允许运行时自动创建。

P = 可变头/状态，H = 不可变历史，L = 不可变关联/记录。表名、字段仍为提案，审批后锁定；任何删表或缩减覆盖必须列出业务归属和替代关系。R1.2 建结构及数据库不变量，不实现全部 Repository 业务动作。

## 5. proposal：项目、依据、编写与审核

| 表 | 类型 | 专用数据与关键约束 |
| --- | --- | --- |
| projects | P | project_no、name、current_main_source_version_id、basis_locked_at、status；主文件指向同项目来源版本；锁一旦产生不能清除 |
| compilation_versions | P | project_id、version_no、name、response_scope、current_basis_revision_id、current_outline_revision_id、status；唯一 (S, project_id, version_no) |
| sources | P | project_id、source_no、purpose、issuer/source_ref、current_source_version_id；一个项目至多一个 main 来源身份 |
| source_versions | H | project_id、source_id、file_version_id、revision_no、published_at、supersedes_source_version_id、sha256；原件内容不可改 |
| basis_revisions | H | project_id、compilation_version_id、revision_no、main_source_version_id、scope_fingerprint、created_by；同项目精确主文件 |
| basis_entries | L | basis_revision_id、source_version_id、adoption_role、effective_scope；同一依据版本/来源版本不重复，上传不等于采用 |
| source_units | H | project_id、source_version_id、parse_revision、unit_no、page/block/table_anchor、text_hash、text/受控正文引用；解析不可覆写原件 |
| requirements | P | project_id、compilation_version_id、requirement_no、current_revision_id、state；稳定需求身份 |
| requirement_revisions | H | requirement_id、revision_no、basis_revision_id、text、category、response_scope、input_fingerprint；不混入用户确认事实 |
| citations | L | project_id、requirement_revision_id、source_unit_id、quote、offset/span、quote_hash；精确解析版本与同项目引用 |
| outline_revisions | H | project_id、compilation_version_id、basis_revision_id、revision_no、input_fingerprint、coverage_summary |
| outline_nodes | H | outline_revision_id、parent_node_id、node_no、title、rank、section_spec；同 outline 父关联，防环由受控写入校验 |
| requirement_links | L | outline_node_id、requirement_revision_id、relation_kind；覆盖关系用真关联，不藏 UUID 数组 |
| chapters | P | project_id、compilation_version_id、chapter_no、current_revision_id、is_user_locked、status |
| chapter_revisions | H | chapter_id、revision_no、outline_node_id、artifact_id、input_fingerprint、origin、created_by；人工与 AI 来源分开 |
| review_runs | P | project_id、compilation_version_id、input_manifest_id、input_fingerprint、state、finished_at；一轮审查绑定精确稿 |
| findings | H | review_run_id、finding_no、category、severity、evidence_artifact_id、target_ref、description；发现事实不因处置而改写 |
| dispositions | H | finding_id、decision_event_id、action、basis_fingerprint、supersedes_disposition_id；处置不等于复核通过 |

## 6. document：资料、原格式文件与交付

| 表 | 类型 | 专用数据与关键约束 |
| --- | --- | --- |
| upload_intents | P | intent_no、purpose、expected_hash/size、expires_at、state、private_object_ref；只存元数据，R1.3 才执行上传 |
| file_objects | H | object_no、private storage locator、byte_size、sha256、mime_type、origin_kind；按 S 归属，不跨租户 hash 去重 |
| file_versions | H | file_object_id、revision_no、display_name、original_format、origin、created_by；完整不可变对象版本 |
| assets | P | asset_no、kind=knowledge/template/enterprise_material、current_version_id、status；本地资料，不预造 Karda 同步 |
| asset_versions | H | asset_id、revision_no、file_version_id、valid_from/until、metadata；模板例文不能自动当作企业事实 |
| office_sessions | P | session_no、file_version_id、mode、provider_session_ref、expires_at、expected_revision、state；无 cookie/JWT 明文 |
| save_receipts | H | office_session_id、provider_receipt_ref、payload_hash、saved_file_version_id；唯一 (S, session_id, receipt_ref)，回调重复不增版 |
| deliveries | P | project_id、compilation_version_id、delivery_no、input_manifest_id、input_fingerprint、status、current_manifest_id |
| delivery_manifests | H | delivery_id、revision_no、basis/模板/稿件引用、manifest_hash、review_revision；正式确认绑定这一版 |
| delivery_entries | L | delivery_manifest_id、file_version_id、format、byte_size、sha256；DOCX/PDF 分别列明 |
| formal_approvals | H | delivery_manifest_id、manifest_hash、authorization_id、actor、approval_kind、approved_at；不能确认后替换内容 |

## 7. execution：执行、授权与审计账本

| 表 | 类型 | 专用数据与关键约束 |
| --- | --- | --- |
| goals | P | project_id、compilation_version_id、goal_no、target、automation_policy_revision、authorization_id、state |
| runs | P | goal_id、run_no、parent_run_id、current_plan_revision_id、desired_state、observed_state、revision；重开留谱系 |
| plan_revisions | H | run_id、revision_no、input_manifest_id、plan_hash；任务图版本 |
| steps | P | run_id、plan_revision_id、step_no、kind、input_fingerprint、state、expected_artifact_contract、next_run_at；步骤身份与外呼分开 |
| step_dependencies | L | plan_revision_id、step_id、depends_on_step_id；同图 FK、自引用禁止，防环由图验证器处理 |
| attempts | P | step_id、attempt_no、input_fingerprint、dispatch_state、provider_request_ref、result_artifact_id、outcome、各类活动时间；一次真实外呼一条 |
| tool_calls | P | attempt_id、operation/能力版本、args_hash、effect_class、idempotency_semantics、provider_receipt_ref、state；不是模型 toolCallId 授权 |
| artifacts | H | project_id、run_id、step_id、kind、file_version_id/受限内联结果、sha256、schema_version；二选一内容承载并有边界 |
| input_manifests | H | project_id、manifest_no、schema_version、fingerprint、policy/skill/route 配置摘要；引用成员必须显式记录 |
| manifest_entries | L | input_manifest_id、entry_kind、各具体版本 FK/授权外部资源引用、content_hash；本地关系类型逐项 CHECK/FK，不用一个自由 UUID 冒充全类型 FK |
| checkpoints | H | step_id、artifact_id、input_fingerprint、verified_revision、applied_revision、fence；引用真实持久结果 |
| authorizations | P | authorization_no、subject_kind/ref、requested_by、goal/action/resource 范围、policy_revision、expires_at、revoked_at；无 bearer credential |
| human_requests | P | run_id、request_no、root_cause、input_fingerprint、affected_set_manifest_id、state；聚合问题且保留覆盖 |
| decision_events | H | human_request_id、actor、policy/authorization、choice、basis_fingerprint、command_receipt_id；人和自动采纳不同事实 |
| leases | P | step_id、owner_ref、fence、lease_until、heartbeat_at；每 step 一行，DB 时钟与 CAS |
| command_receipts | P | actor_kind/ref、operation、idempotency_key、request_hash、accepted_at、state、result_ref；同 S/主体/操作/键唯一 |
| execution_events | H | run_id、sequence、revision、kind、payload_schema、safe_payload、observed_at；唯一 (S, run_id, sequence) |
| outbox_entries | P | event_id、target_channel、state、attempt_count、next_attempt_at、published_at；业务同事务写，不当完成凭证 |
| projections | P | run_id、projection_kind、source_sequence、projection_schema、safe_snapshot；可重建，不能当业务权威 |
| dispatch_entries | P | step_id、next_run_at、pool_kind、claim_state；只有调度元信息，禁止正文、对象 locator 或长期授权 |
| budget_reservations | P | authorization_id、attempt_id、reserved_units、settled_receipt_ref、state；结果未知保留未结；仅产品调度预算，不是平台计费账 |

目录合计为 18 + 11 + 21 = 50。规模是按当前功能覆盖推导，不是建立 50 个服务；表族可以在锁定物理模型时调整，但不能遗漏其不变量。

## 8. 复合外键与完整性

实体 id 使用 UUID 主键，同时声明 UNIQUE(S, id)；需要验证同项目/版本/实体时另建对应候选键。每个 FK 包含这些范围列，索引前缀跟随查询/约束；不是只在 SELECT WHERE 写 tenant_id。

例如 citations 同时引用 requirement_revisions 和 source_units：两条 FK 都携带 S、project_id；需求修订另绑定 compilation_version_id。来源版本引用同项目 sources；basis_revisions 的 main_source_version_id 与项目主文件规则结合验证。章节头的 current_revision_id 必须引用同 chapter 的修订，不能指另一章。

当前头→历史修订和项目→主来源存在建表环；先建表再 ALTER ADD FK，必要处 DEFERRABLE INITIALLY DEFERRED，在同一事务结束检查完整性。不得为避环永久删 FK。跨平台库的 tenant/workspace/product/actor 引用不建虚假跨库 FK，记录可信绑定来源/修订并在入口验权。

普通 FK 默认 RESTRICT/NO ACTION；禁止项目删除自动级联抹掉原件、历史、已付费结果或审计。清理策略另行审批。外部原文/模板内容中的 ID、URL、路径不能变成可信关联。

## 9. 主文件、不可变历史与 JSONB

项目共用一个主文件；版本不能各自拥有可变 main_file 指针。任一版本首次有效需求确认（含有授权的策略化采纳）使项目 basis_locked_at 单调锁定，撤销/删版本不解锁。锁后更换主文件应新建项目；附件/澄清可以追加，是否采用与下游失效分别记录。

锁前替换主文件也不能改旧原件字节或历史依据：建立新 source_version，原子更新项目主指针，将依赖旧主文件的当前候选标为待重核。历史依据继续可审计，不能继续冒充当前有效依据。数据库触发器保护主指针与 sticky lock，业务控制器在 R3.1 实现采用/失效规则。

需求/目录/正文/文件/依据修订写新行，头指针由 CAS 更新；运行角色不能 UPDATE/DELETE 历史内容。JSONB 只承载有 schema 版本/尺寸上限的配置、快照、方法参数和扩展，不装平台 token/秘密，不用整个项目大 JSON 替代关联；可查询/引用/授权字段是实体列。审计、事件、日志不带原文大段、企业敏感材料或对象签名 URL。

## 10. 数据库角色与权限矩阵

| 角色/路径 | 允许 | 拒绝/阶段 |
| --- | --- | --- |
| 结构执行主体 | 隔离测试管理员或获批准 db-init 操作者，执行固定 DDL | 不给运行进程；不从应用启动自动迁移 |
| 领域 owner | 拟议 NOLOGIN 的 bidproposal_domain_owner，拥有三个新领域 | 运行账号不可 SET ROLE 到 owner；不改变旧生产 owner |
| bidproposal_svc | 新领域显式表/列许可，受 RLS；复用既有商业角色名 | 非 owner、非 superuser、NOBYPASSRLS、无 CREATE/TRUNCATE/REFERENCES/角色管理及全表 UPDATE |
| 调度领取路径 | R2.1 再设计只返回必要元数据的专用函数/角色 | R1.2 不授跨租户 SELECT，不用一个 BYPASSRLS Worker 跑全库 |
| 验收检查者 | 仅隔离库结构元数据/断言；运行角色正反例用独立连接验证 | 管理员跑绿不能代表服务角色隔离通过 |

新表以逐表 grant 建立许可；可变表只 GRANT UPDATE(具体白名单)，锚点 S/id/*_no/created_at/父关联不可改。历史/审计表不给 UPDATE/DELETE；默认运行路径不给业务硬删除。撤销 PUBLIC 的 schema CREATE/函数执行，检查继承角色/组授权没有隐性全表 UPDATE。

## 11. RLS 与可信事务上下文

三个领域全部业务表 ENABLE ROW LEVEL SECURITY 且 FORCE ROW LEVEL SECURITY。读写策略同时比较 S；UPDATE/INSERT 同时具备 USING/WITH CHECK 语义。Scope 缺失、空字符串或非法 UUID 不获得任何可见行/写许可；org 为空不拒绝合法个人租户。

运行事务先由应用 assertScope 验证授权/动作，再在同一专用连接 BEGIN 后使用参数化 set_config(name, value, true) 写入 jadera.tenant_id/workspace_id/product_id；true 表示事务局部。RLS 读取 current_setting(name, true)，空值视为无范围，绝不设默认租户。SQL 使用完整 schema 限定名和受控 search_path，不拼接标识符/客户值。

RLS 防御的是漏 WHERE、错误关联和普通应用缺陷。自定义 GUC 本身不是身份凭证；持有运行库凭据或能执行任意 SQL 的攻击者可以设置它。不能把这套机制宣称为抵抗已被攻破服务进程的认证隔离。凭据只给受信后端，入口验权、参数化、禁止任意 SQL/脚本同样必要。

R1.2 不创建绕过隔离的 SECURITY DEFINER 通用函数/owner view。若以后需要跨租户调度，必须专门审阅元数据表、执行权限、固定 search_path、返回列和审计；不能从这一设计默认推导授权。

## 12. 事务适配器与连接池

拟议 transaction(scope, action, work) 的 work 取得一个由适配器签发的事务句柄；Repository 不接触全局 pool/client，也不接受客户传入的 Scope/事务句柄。R1.1 的最小 TransactionContext 需要在 R1.2 中进行明确的契约细化，不悄悄把 Scope 序列化为权限。

顺序：验证 Scope/UUID边界与动作→领取连接→BEGIN→SET LOCAL 范围/超时/search_path→执行受控 Repository→检查修订/写业务与回执/事件→COMMIT→作废句柄→释放。异常必须 ROLLBACK；回滚/清理失败则销毁该连接，不能放回池。句柄过期/嵌套不同 Scope 拒绝。

池大小设为 1 的验收必须连续复用 A、B、无 Scope 的连接，并覆盖 SQL 错误、取消、回滚失败和连接中断；事务后没有 A 的残留范围。不得用每次新建连接掩盖池污染。连接、事务与空闲超时分开；模型/Office/网络 IO 永不占数据库事务。

## 13. 幂等、修订与并发

CommandReceipt 自然键 = (S, actor_kind, actor_ref, operation, idempotency_key)，并保存规范化请求 hash（含资源版本/expectedRevision）。同键同 hash 返回原接受/完成回执，同键不同 hash 冲突，不能重新执行。请求编号只用于关联，不充当授权或全球去重。

可变头更新 WHERE 带 S、id、expectedRevision，SET revision=revision+1；零行写入须区分当前范围内不存在/修订已变化，但不通过错误信息泄露其他范围对象。历史修订、头指针、决定、事件与 outbox 同事务提交。REPEATABLE/可串行化只用于确需的短事务；默认 READ COMMITTED 配行锁/CAS。

按固定顺序锁项目→版本→当前头，防止多版本需求确认与主文件替换竞态。死锁/序列化失败只对已回滚且无外部副作用的短数据库事务有界重试；不拿 SQL 重试包住 Atlas/Runos。FK/唯一约束错误不原样向用户暴露表名、值或跨租户存在性。

## 14. 为持久执行建立结构，不提前调度

R1.2 用数据库约束/夹具验证 Attempt 的派发状态、一个 Step 的当前 lease、fence 单调、事件 sequence 唯一、回执去重、预算预留及产物关联；真实任务状态机、领取循环、outbox 发送和超时恢复仍由 R2 实施。

prepared→dispatch_intent→receiving→result_durable→verified→applied 的事实分列/历史保留，未知派发结果不等于失败未执行。Worker heartbeat、模型 last_data_at、业务 last_commit_at 分开。late result 提交须比较当前 fence、输入指纹、期望修订；预算保留不是客户端收费账。

数据库建好授权记录不等于 OBO 永久有效；不存 cookie、Scope WeakSet、刷新令牌或 provider key。authorizations 的失效/撤销只能收窄旧授权；扩大范围应新建有来源的授权版本。后台真实身份续权仍在 R2.2，不允许 OBO 到期自动转 service。

## 15. DDL 顺序、幂等与兼容

冻结 00_baseline.sql；保留当前 db-init 的 00→97→98→有序 incr 实际清单。新领域建议以 0004 起的编号增量按依赖拆文件；具体编号在实施前检查未占用。每个新增结构增量依次完成 schema/表→约束与索引→RLS/触发器→逐表 grant→列锁，继承现有 0001 的自包含模式。

不要把尚未由增量建立的新表/列提前放入 97/98，否则新库初始化会先失败。补丁重放不能靠 IF NOT EXISTS 掩盖错误已有类型/缺约束，最终必须读取 catalog 校验。建表环用后置 FK，禁止关掉全库约束绕过。

验收两条路径：空库按实际全部顺序初始化；旧 0001–0003 结构/合成哨兵行升级。再重放新增量，确认结构等价、旧合同/样例数据和权限未被破坏。一个增量的失败不留下“已完成”版本回执；SQL 文件按声明的事务策略执行，runner 确认 ON_ERROR_STOP。

本批不执行生产 db-init，不改库名、商业角色名/密码、产品 code 或用户数据。现有 db-init verify 的 schema 列表不包含新领域；在 R4/R5 的生产计划中必须补齐正式核验，不能把当前 verify 当成新领域验收。DDL 代码可以审阅/合入，应用与结构生效仍走单独批准的生产计划。

## 16. 结构守卫与旧 Prisma 的共存

DDL 是唯一结构权威。旧合同/样例保留现有 Prisma；新 proposal/document/execution 使用 raw-pg，不引入第二套 ORM/migrations。检查器以全表目录逐项注明 raw-pg 所有者和原因，准确报告哪些 DDL 对象没有 Prisma 模型，禁止 schema 级笼统豁免。

推荐在临时 PG 按实际顺序应用 DDL，再读 pg_catalog/information_schema，验证表/列物理名、类型参数、NULL/default/identity、PK/unique/FK列序与动作、CHECK、部分索引、RLS策略、FORCE、owner、角色继承、表/列/sequence/function权限和触发器。

检查器不得在缺文件、漏增量、未知语法、连接/应用失败时退出 0。旧 ORM 声明仍需核对其物理映射与语义；新 raw-pg 清单对照 catalog 与 Repository 的列契约，不要求 Prisma 重复建模。结构清单是检查期望，不生成运行时补库代码。

守卫自身用变异反例证明会红：删列、改 nullable/type/default、删/改 FK、删部分 unique、删 FORCE、扩大 grant/恢复全表 UPDATE、前置列锁、遗漏增量、输入文件缺失、伪造角色。只检查当前仓库“全绿”不能验收守卫。

## 17. 隔离 PostgreSQL 验收环境

首选一次性 PostgreSQL16 独立实例/容器，明确测试用途，数据目录不挂项目/生产盘，监听仅 localhost 且端口由环境分配；没有可用容器时用明确授权的独立 PG16 测试实例。当前不假设 Docker、psql 或测试凭据已经可用。

测试入口使用独立 R12_TEST_DATABASE_URL/管理员测试入口，与 DATABASE_URL 完全分开。校验 host/库名标记、测试哨兵和产品夹具；远端目标必须显式白名单。硬拒生产/平台库名、环境变量回退和非测试库。只有在确认测试实例/独立库归本任务所有后才能清理；角色是实例级资源，不能在共享实例随意创建/删除固定名角色。

测试夹具使用合法合成 UUID：A个人租户 org=null、B企业租户、A另一 workspace、同 workspace 另一 product、同范围另一 project、普通用户/服务主体。不可使用真实标书、生产数据或模型额度。用真实运行角色独立连接测试；管理员仅初始化/元数据审查。

## 18. 验收用例矩阵

| ID | 操作/故障 | 必须观察到的结果 |
| --- | --- | --- |
| DB01 | 个人租户 org=null 的合法读写 | S 完整即可通过，不要求 org |
| DB02 | 同 tenant 跨 workspace；同 workspace 跨 product；跨 tenant | SELECT 0 行，写入被拒；API 不泄漏存在性 |
| DB03 | 无 Scope/空值/非法 UUID；伪造序列化 Scope | 入口拒绝或 RLS 拒绝，不得到默认范围 |
| DB04 | 漏写 WHERE 的 SELECT/UPDATE/DELETE | RLS 仍限制 S；历史删除/修改无权限 |
| DB05 | FK 引用另一范围或同范围另一项目的 source/chapter | FK/约束拒绝，关联不能串接 |
| DB06 | 创建合法父子、循环头引用 | 同一事务提交成功；无父/跨实体头指针失败 |
| DB07 | 修改 id/S/*_no/created_at/父关联；借继承角色扩大 UPDATE | 服务角色权限拒绝；catalog 能发现扩大授权 |
| DB08 | 修改原件、历史正文、引用、决定/事件；DELETE/TRUNCATE | 权限/触发器拒绝，旧证据保留 |
| DB09 | 源主文件锁定后替换/解锁；确认和替换并发 | 锁不可逆，一个一致结果，版本不能各用不同主文件 |
| DB10 | 附件上传/采用/新依据修订夹具 | 三种事实分开；旧依据不被覆盖 |
| DB11 | 两事务用同 expectedRevision 写头 | 只一个采纳，另一个修订冲突；历史/事件不半提交 |
| DB12 | 幂等键相同且请求相同/不同；响应丢失后重查 | 原回执复用；不同请求冲突；无第二次业务写 |
| DB13 | pool.max=1，A→B→无 Scope；含 SQL失败/取消 | 同连接复用无范围残留，不能只靠新连接通过 |
| DB14 | 回滚失败、连接中断、事务句柄外泄/过期 | 销毁坏连接；过期句柄拒绝，不回池污染 |
| DB15 | 非owner/NOBYPASSRLS运行账号，row_security 关闭或非法 SET ROLE | 不绕隔离；无 owner/DDL/TRUNCATE权限 |
| DB16 | 在每个复合 FK/唯一键/约束边界注入非法值 | 精确 SQLSTATE/事务回滚符合预期，公共错误已脱敏 |
| DB17 | 两 lease claim/旧 fence 写回夹具 | fence 单调且当前提交唯一；不冒称真实调度已实现 |
| DB18 | 相同事件 sequence/outbox/event重复记录 | 唯一约束与回执防重；同事务失败全回滚 |
| DB19 | 超过 2^53 的 revision/sequence/byte_size | 持久化与读回精确，JSON不损失精度 |
| DB20 | JSONB错误schema、超限内联、非法目标引用 | 校验拒绝；无任意 UUID/秘密进入日志 |
| DB21 | 空库初始化与旧结构升级 | 最终 catalog 等价，旧合成数据保持 |
| DB22 | 增量重放/中途故障/顺序错误 | 正常幂等；错误路径非零且无完成假象 |
| DB23 | 缺文件、漏增量、未支持声明、PG不可达 | 守卫与CI非零退出，不 skip 成功 |
| DB24 | 列type/null/default/identity语义变异 | 定位对象及来源，守卫失败 |
| DB25 | FK列序/动作、部分unique、CHECK变异 | 守卫失败；合法DDL独有对象明确列入检查 |
| DB26 | 关闭 FORCE/RLS、扩大表列/sequence/function grant | 实测与catalog断言失败，不因管理员成功放行 |
| DB27 | 运行产物依赖扫描、独立启动 | pg依赖可追溯；无RUYIN/SQLite/LibreOffice；未配置不接业务 |
| DB28 | CI无测试库、假连接、目标是生产或平台库 | 测试入口拒绝，必需数据库检查不能静默跳过 |
| DB29 | 输出错误、日志、trace和结构报告 | 无密码/token/SQL参数正文/对象签名URL；关联编号与错误码可用 |
| DB30 | 用户审核本批差异/证据/限制 | 结构、角色、测试证据可重现；不把本批说成整链或生产验收 |

## 19. 本批内部任务与可验收交付

| 顺序 | 任务 | 产物与小关口 |
| --- | --- | --- |
| A | 锁定物理模型与接口细节 | 50表逐列/键/写权限清单、FK依赖、raw-pg/旧ORM覆盖图；差异先记录 |
| B | 准备严格隔离测试入口 | 可核验PG16环境、测试目标保护、非owner连接、清理边界；无环境不宣称完成 |
| C | 编写新编号DDL增量及角色/RLS/列锁 | 按实际顺序初始化/升级/重放；完整catalog断言与旧结构不回归 |
| D | 实现事务适配器与必要验证 Repository | 固定Scope、参数化、连接池、修订/幂等基础；无真实业务调度/网络服务 |
| E | 升级守卫与并发/故障/权限反例 | DB01–DB29，变异证明确实会红；所有必需数据库验证不可skip |
| F | 审核交付、设计与回归收口 | 明确测试角色/版本/环境、实际表列清单、来源摘要、未验项；本地备份后交用户验收 |

A–F 是一个 R1.2 批次内的顺序工作包，不是并行开启 R2/R3。任何范围变化回到设计；完成 F 后停止，等待本批验收及 R1.3 审批。

## 20. 拟议文件与接口影响

| 位置 | 计划变更 | 约束 |
| --- | --- | --- |
| deploy/database/ddl/incr/0004 起 | 新领域结构、自包含授权/RLS/列锁；按依赖拆编号 | 当前仅计划，不创建SQL；不改冻结基线或提前引用新列 |
| agent-server/src/ports.ts 与 contracts | 明确受控事务句柄/必要存储类型，错误码映射 | 单独记录契约差异，保留默认不可用；不实现任务执行 |
| agent-server/src/persistence/ | 新pg事务/Scope映射/驱动精度/必要Repository基础 | 不从legacy app导入，不接受客户任意SQL |
| agent-server/package/workspace/lock | 经审查加入pg及类型依赖，pnpm生成锁 | 新增实际运行依赖须更新闭包守卫；不能保留“零依赖”旧结论冒充当前 |
| agent-server/scripts 与 test/ | PG目标保护、catalog/权限/故障用例、依赖闭包检查 | 守卫允许已审依赖不等于放开任意网络/动态执行；失配不得skip |
| scripts/guardrails/check-data-architecture.mjs 与回归 | 最终结构、旧ORM映射、新raw-pg逐项覆盖与失败纪律 | 不删旧检查、不全schema豁免、不引入运行时自动修库 |
| .github/workflows/ci.yml | 在现有上下文内增加明确的候选PG验证入口/临时测试服务 | 仍保留quality-gate/build/test-coverage/audit/gitleaks；不修改发布或生产db-init执行语义 |
| docs/30-design、40-implementation、70-workplan | 锁定设计、记录实际实现/证据/审批 | 原架构/桌面/R1.1历史证据保留 |

旧 portals/app 业务、根商业依赖迁移、生产 .env、db-init 执行、已有角色密码/政策、OSS/Office/AI 接线、RUYIN/桌面源码均不在本批实现范围。旧 ORM 如无新增模型则不扩写；对照器必须正确处理记名的 raw-pg 对象。

## 21. 放行要求与待确认选择

建议审批的核心选择：三个领域 schema；50表覆盖目录；raw-pg + DDL 唯一权威；完整 S/RLS/复合 FK/列锁；沿用实际 DDL 顺序的自包含增量；真实隔离PG16 + 30类用例；数据结构先完整、功能逐批实现。

实施入口尚需明确测试环境（新一次性本地实例，或明确授权的独立测试库）及可用工具。连接信息只通过环境/受控秘密注入；不要求用户把密码贴在聊天中，不从生产 DATABASE_URL 借用。实现时锁定 pg 精确版本、测试PG镜像/版本和预算/超时配置，不在设计稿凭空宣称已安装可用。

出口报告必须包括实际DDL清单/hash、catalog与权限矩阵、普通运行角色反例、池复用/并发故障证据、守卫变异报告、依赖与产物证明、旧结构/配置差异，以及尚未做的真实服务与线上验证。R1.1 用户验收和本批审批不是同一件事；用户可先评审本设计，实施不越过前置。

## 22. 来源与验证限制

实施落位：物理模型已锁定为[50表713列清单](assets/r12-physical-model-2026-12-06.json)，实际142复合FK、171 CHECK、150 RLS策略。54项单元测试和30组真实PG数据库用例通过；原规划DB30中的用户验收仍待用户。业务采用/覆盖核验、状态机/调度、供应商/Office/对象接线按后续批次实施。没有将R1.1系统性验收自动记为通过。

本设计依据：平台 product_240_repo-template §2.4E、data_platform_100_architecture §2.2.4/§3.2、product_110_sharing-isolation；本仓 R1.0 预检、R1.1 技术验收、AI执行80及实际 DDL/db-init/Prisma/Scope/ports。来源文件与SHA-256随规划归档。

规划交付时的历史记录（实施前）：平台工作副本有其他任务未提交修改，当时未改该仓；不将其环境/控制面重灌许可套用到已有用户数据的 Jadera。当时的验证仅覆盖设计链接、页面和归档，DB01–DB30仍为待实施要求，没有数据库测试/DDL执行或模型费用。后续获批的实际PG实施与验证以上述“实施落位”和[实施110](../40-implementation/110-cloud-data-r12.md)为准。

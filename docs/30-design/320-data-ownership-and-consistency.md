# Jadera 数据架构：归属、依赖、当前性与隔离

日期：2026-12-19。性质：现状核对与待评审的数据纠偏设计；未执行DDL或业务数据迁移。

后续实施：2026-12-22已在本地落实项目归属、版本/章节/成果约束、两条目录失效写路径与只读关联预检，见[设计340](340-proposal-data-foundation-hardening.md)和[开发验收370](../40-implementation/370-proposal-data-foundation.md)。下文79表为原盘点快照；本地新模型为80表/1250列，生产未应用0017，本文完整统一投影等目标并未全部交付。

[业务架构310](310-business-data-architecture-correction.md) · [分页面阅读](assets/jadera-architecture-correction-2026-12-19/data.html) · [完整结构快照](assets/jadera-architecture-correction-2026-12-19/catalog.json)

业务阅读先看[数据存放与项目权限简图330](330-data-map-and-project-access.md)。用户已收窄范围：项目级权限暂不深入开发，只准备创建人、所有人、开放等级和变更登记等必要字段合同。当前继续按工作区角色授权；租户隔离不等于项目级授权已经完备，复杂成员/邀请/细分策略不作为本期MVP门槛。

## 1. 数据底座的实际情况

基线为8d047a98dee87e1ab323d9e92472bf8c2ba84bc2。使用当前readDdlPlan原顺序，在独立临时PostgreSQL16中建库后，只读pg_catalog/pg_policies；未导入或修改生产业务数据。

| schema | 领域表数 | 实际职责 |
| --- | --- | --- |
| proposal | 43 | 项目、配置、来源/依据、要求/决定/基线、目录、正文/事实/校核、迁移历史 |
| document | 14 | 上传与文件、资料资产/派生、Office操作/回执、交付/清单/正式确认 |
| execution | 22 | 授权、目标/运行/计划、步骤/尝试、租约、调用/预算、检查点、事件/投影/幂等回执 |
| 合计 | 79 | 1225列、261外键；79张均开启RLS与FORCE RLS；实际表集合与当前物理模型一致 |

这些数量不含平台准入/用量等保留合同schema，也不是生产实时业务量。结构一致说明物理底座可复核，不能证明业务状态和流程正确。没有证据支持“表太多所以必须全部推倒”；应先解决一条数据在业务上由谁负责、哪个引用才代表当前有效。

## 2. 三种存储各负其责

| 存储 | 权威职责 | 不承担什么 |
| --- | --- | --- |
| PostgreSQL | 数据归属、业务修订与关系、当前指针、事实/决定/校核、任务/调用、权限与幂等回执 | 不用平台账号副本或客户端缓存充当租户权威 |
| 私有OSS | 原件、派生文件、大型不可变内容及成果字节；PG保存引用、hash和大小 | 文件存在不代表已上传确认、已采用、可用于事实或已正式批准 |
| Redis | 加密会话、短期协调、唤醒提示和加速 | 不作为标书内容、任务完成或唯一业务进度的真相来源 |

PG事务不能与OSS写入假装成一个原子事务：先prepare/upload/confirm并核验字节，再在业务事务内绑定；中途失败保留幂等回执和未绑定对象供原规则清理。Office回调沿用原保存回执，不覆盖旧字节。

## 3. 数据分层与完整关系

```mermaid
erDiagram
  PROJECT ||--|{ VERSION : contains
  PROJECT ||--|{ SOURCE : owns
  SOURCE ||--|{ SOURCE_VERSION : revisions
  SOURCE_VERSION }|--|| FILE_VERSION : exact_bytes
  VERSION ||--|{ BASIS_REVISION : snapshots
  BASIS_REVISION ||--|{ BASIS_ENTRY : adopts
  BASIS_ENTRY }|--|| SOURCE_VERSION : references
  SOURCE_VERSION ||--o{ SOURCE_UNIT : parsed
  VERSION ||--o{ REQUIREMENT : owns
  REQUIREMENT ||--|{ REQUIREMENT_REVISION : revisions
  REQUIREMENT_REVISION ||--|{ CITATION : evidence
  CITATION }|--|| SOURCE_UNIT : locates
  VERSION ||--o{ REQUIREMENT_BASELINE : seals
  REQUIREMENT_BASELINE ||--|{ BASELINE_MEMBER : exact_requirements
  BASELINE_MEMBER }|--|| REQUIREMENT_REVISION : references
  VERSION ||--o{ OUTLINE_REVISION : plans
  OUTLINE_REVISION ||--|{ OUTLINE_NODE : contains
  OUTLINE_NODE ||--o{ REQUIREMENT_LINK : covers
  REQUIREMENT_LINK }|--|| REQUIREMENT_REVISION : responds
  VERSION ||--o{ CHAPTER : manuscript
  CHAPTER ||--o{ CANDIDATE : alternatives
  CHAPTER ||--o{ CHAPTER_REVISION : saved_text
  CANDIDATE ||--o{ REVIEW : verified
  CANDIDATE ||--o{ ADOPTION : accepted
  VERSION ||--o{ DELIVERY : outputs
  DELIVERY ||--|{ DELIVERY_MANIFEST : freezes_input
  DELIVERY_MANIFEST ||--|{ DELIVERY_ENTRY : files
  DELIVERY_ENTRY }|--|| FILE_VERSION : exact_bytes
```

图为核心业务关系，简名对应现有表；省略了每条关系都必须携带的Scope和同项目约束。它没有声称每个概念都应新增一张表，所有现有79表及实际FK在结构快照中保留。

执行为旁侧的实现追踪：VERSION → execution.goals → runs → plan_revisions → steps → attempts/provider_calls/checkpoints。content_parent_run_id表示整版与阶段的技术归属；parent_run_id保留重启谱系。两者不能混用或据此创造多个用户目标。

## 4. 各类数据的唯一归属

| 业务数据 | 当前物理承载 | 应由谁写入、如何读取 |
| --- | --- | --- |
| 项目身份、唯一主文、永久锁 | projects、project_configuration_revisions、sources/source_versions | 项目服务。改主文在项目级影响全部未冻结版本；锁定只增不减 |
| 本版响应范围、投标主体、偏好 | compilation_versions、version_configuration_revisions | 版本配置服务；显示字段、事实字段、策略字段分别定义影响 |
| 本版采购依据 | basis_revisions/basis_entries/source_relations | 依据服务；来源精确到文件修订，上传不自动采用 |
| 原文及解析定位 | file_objects/file_versions、source_units、file_derivations | 文件/解析服务。解析是派生，不覆盖原件；方法版本纳入复用指纹 |
| 要求、适用性、引用 | requirements/requirement_revisions/citations/requirement_relations | 要求服务。原文可拆多个原子记录，共享精确引用 |
| 需求基线与必要决定 | requirement_baselines/baseline_members、tender_issues/tender_decision_revisions | 要求/决定服务。基线封存精确成员，决定绑定依据和影响范围 |
| 目录与响应覆盖 | outline_revisions/nodes/requirement_links/outline_lineage | 规划服务。展示改名保留业务身份；拆并留谱系，不能覆盖旧树 |
| 企业资料与可用事实 | assets/asset_versions/asset_bindings、writing_facts | 资料服务与事实服务。文件关联、事实证据、适用要求分别明确 |
| 当前正文、候选、采用 | chapters/chapter_revisions/writing_bindings/candidates/adoptions | 正文服务。当前稿唯一指针，候选无权自行推进当前指针 |
| 个人未采用草稿 | writing_drafts | 当前Actor写入；不混成共享版本的当前正文 |
| 校核与处置 | review_runs/writing_reviews/findings/writing_dispositions | 校核服务。规则、精确内容和依赖一致才有效；处置记录不抹掉原发现 |
| 成果与正式记录 | deliveries/delivery_manifests/delivery_entries/formal_approvals | 成果服务。校核、格式、批准分别表达；下载时验证精确文件 |
| 执行及账本 | execution中的既有表 | 执行服务；只报告运行事实，通过领域门禁提交业务结果 |
| 历史迁移 | migration_batches/migration_items | 只读历史与稳定映射；没有来源证据不伪造新执行或授权 |

配置JSON.files是输入/历史快照；basis_entries才表达采购依据采用；asset_bindings表达资料资产的上下文关系。目标是统一解析这些关系的服务合同，不能把三处都当“当前资料总表”。重复历史快照可以保留，当前权威必须唯一且可验证。

文件“由谁上传/拥有”“从哪里获得”“供什么用途”“是否可编辑”是不同维度。当前asset上传被标为internal，文档服务据此允许部分格式编辑；需要补业务用途裁定，不能把internal直接等同于可编辑。主文、附件、澄清及作为依据的证明原件只读；用户主动创建的内部工作稿和模板工作副本可编辑为新修订，原始字节永不覆盖。Office浏览/编辑模式由该合同决定，不因接入Office自动开放所有资料编辑。

## 5. 当前引用与指纹合同

“当前”不是ORDER BY updated_at后随便取一条。每类对象有自己的已提交指针，应用服务核对它们共同构成一个自洽版本视图：

| 引用 | 当前真实位置 | 纠偏规则 |
| --- | --- | --- |
| 项目主文件 | projects.current_main_source_version_id | 唯一采购主文件权威；basis快照不得引用另一项目或绕过永久锁 |
| 本版配置/依据 | compilation_versions.current_configuration_revision_id / current_basis_revision_id | 变化时生成新修订，不覆盖原快照 |
| 需求基线 | tender_workflows.baseline_id | 读取须与analysis/basis及成员集合一致；不是“有baseline_id就完成” |
| 目录 | compilation_versions.current_outline_revision_id及tender_workflows.outline_revision_id | 定义前者为版本公开指针，后者为兼容镜像；同事务维护并校验一致，不能各选各的 |
| 当前正文 | chapters.current_revision_id | 由正文采用/人工保存事务推进，旧稿不可变；引用旧候选不改变此指针 |
| 当前有效校核 | review target_hash及精确修订依赖 | 根据当前内容和方法版本选择匹配结果，不能只取最近一条或历史completed |
| 当前可用成果 | deliveries.current_manifest_id、manifest/input依赖 | 读时核对当前依赖及文件；过期稿可历史下载，但不列为当前完成 |
| 当前执行 | 统一版本控制绑定的Run/计划修订 | 不从最近的任意阶段Run推导业务阶段，不因当前用户不同而把共享成果归零 |

投影返回revisionVector：配置、依据、基线、目录、各当前章修订、校核/规则、成果清单、执行计划与事件序列。PG事实需要一致的只读快照或前后修订校验；当前默认READ COMMITTED下，放进一个事务不自动保证多次查询看到同一快照。外部字节按不可变hash读取；跨事务拼装必须在前后核对向量，不一致则重读。初期可用现有表查询生成，不先新增一套状态表或缓存账本。

同一成果存在多种指纹时必须有类型与用途：依据指纹、规划指纹、单元输入指纹、稿件集合指纹、格式输入指纹、文件字节hash。不能用一个很宽的“所有配置JSON哈希”让改负责人重写全文，也不能用一个很窄的范围哈希漏掉真正影响正文的事实变化。字节相同不表示业务依据相同。

## 6. 状态字段的角色

当前至少有版本生命周期、要求状态、章节状态、writing_workflows状态、Run/Step状态、交付状态。它们不应同步成同一个status：版本archived表示不可修改，Run succeeded表示该计划执行结束，章节adopted表示有采用稿，delivery ready表示该份产物满足其登记条件。

纠偏后：生命周期由实体保存，执行状态由引擎保存，成果有效性由精确依赖判断，界面摘要由统一投影生成。保留历史字段作兼容，逐步停止把冗余status当作相互覆盖的流程控制器。不能为了“统一”再新增一张同时复制所有状态的主表。

## 7. 事务、一致性与恢复

一次业务命令应包含：可信Scope、Actor及权限 → 校验幂等回执 → 锁定规定的业务头/执行记录 → 核对预期修订和依赖 → 写新修订/关系/决定 → 推进合法指针 → 记录变更及持久唤醒意图 → 提交。外部模型、解析、Office和OSS网络调用不能占用长数据库事务。

worker处理：领取步骤与fence → 在原累计授权内登记调用 → 提交后调用外部能力 → 持久保存完整结果与权威回执 → 短事务复查Scope、指纹、fence与当前稿 → 校核/采用并提交检查点。失败重试必须区分未发送、已知失败、已知成功和未知结果。

已有代码存在经过死锁回归保护的锁顺序。统一应用服务时应先整理所有写路径的锁图，用实际PG并发测试证明一致；不能把一个项目/Run锁顺序口号直接替换到所有方法。新增应用层不应扩展事务范围去等待模型。

暂停只影响未开始和可中断工作；已发送调用须记录迟到结果。取消不抹掉调用费用与旧稿。恢复同版工作保持原累计预算；已知结果按原方法和输入有效复用。未知结果未核对前禁止自动重发。委托过期、显式撤权和页面退出分别处理，不把授权缺口伪装成取消或完成。

## 8. 租户、工作区、产品与个人隔离

定义S=(tenant_id,workspace_id,product_id)，三者为可信平台验证得到的UUID，均NOT NULL。org_id可空且不能作为租户回退。浏览器、URL、模型输出和普通JSON不能签发Scope。

隔离必须贯穿：PG每事务SET LOCAL作用域、强制RLS、非superuser且无BYPASSRLS的jadera_svc、携带完整S的FK/唯一键、同项目/版本约束、OSS分区、缓存键、调用上下文、日志与导出。对象路径当前包含S和文件版本ID，并采用private及禁止覆盖；文件访问仍须验证项目/版本关系，知道文件UUID不构成权限。

共享业务事实在S/项目/版本内读取；个人草稿、创建草稿及相应回执按Actor隔离。执行授权属于特定主体，不能因“同工作区成员能看见”就允许使用原人的委托。投影应分sharedFacts与actorActions，避免把Actor过滤误用为版本是否存在任务的判断。本期保留工作区授权，只准备项目创建人、所有人和开放等级等扩展；现有负责人ownerId不得自动等同于权限所有人。

6类模型带有Actor相关隔离元数据，其中某些绑定只在草稿上下文按Actor约束；具体以实际pg_policy为准，不能把整张资料资产表都当作纯个人表。本次系统目录核对不等于重新验过所有缓存/导出/模型上下文攻击路径；现有隔离测试保留并随写路径调整重跑。

## 9. 现状中的冗余与技术耦合

| 问题 | 处理建议 | 本次不能做什么 |
| --- | --- | --- |
| 版本配置、依据、资料绑定都含文件信息 | 指定各自语义，应用层输出统一关系；停止新逻辑任意扫描所有JSON猜关联 | 批量清空历史files或只保留某一路 |
| 目录公开指针与workflow指针并存 | 同事务维护兼容镜像、读时一致性校验 | 直接删字段或改历史引用 |
| 正文/人工稿引用execution.artifacts，人工保存查已有Run/Step | 先提供领域内容存取适配，明确稿件身份不随运行结束消失；若需新内容表再做增量设计 | 清理执行历史导致业务稿件失联 |
| tender_decisions/decision_revisions及dispositions/writing_dispositions并存 | 查明各写入/读取与历史约束，给出维护者与兼容清单 | 仅凭名字相似判定重复并删表 |
| 有些关系在JSON数组中 | 可变关键关系优先已有真关联；JSON用于有版本的受验证配置/快照 | 用JSON中的UUID绕过FK或一次性迁完所有JSON |
| stageFacts按存在性生成 | 改为业务投影的有效/完整/校核维度 | 把“已有MD”作为版本ready的唯一依据 |

## 10. 变更依赖与成本

依赖链为：采购来源/范围 → 要求修订/基线 → 目录覆盖 → 单元输入/候选 → 采用稿与校核 → 成果清单/文件。企业事实与决定在相关要求/单元处接入。展示元信息、内容策略和输出格式具有不同依赖，不应触发同等范围的失效。

统一依赖声明需列出：业务字段、依赖对象、实际注册步骤kind、有效性谓词、可复用范围与重算动作。相同声明用于预览、落盘、调度、页面和测试。运行时仍保留采用前指纹校验，形成提前标记与最终防线的两层保护。

成本由原provider_calls、authorizations、budget_reservations追踪。Atlas是模型用量权威；Runos计量/计费由平台负责，产品协调而不要求客户另订底层服务。不是重新创建一个goal就获得新额度；任何允许新增调用的动作应标明是否产生费用并受原批准上限约束。

## 11. 数据整改方法与验收

第一步只改服务归属/查询/动作，不动历史DDL：补唯一归属表、指纹合同、当前指针校验、共享投影、全量实际kind依赖映射。第二步再依据真实需要提出增量字段/关系与回填设计。每项增量须有完整模型、DDL、列权限、S-FK/RLS、幂等回填和迁移前后对账；不改旧迁移字节，不重置业务库。

读模型替换采用“旧/新只读对照 → 差异归因 → 单一写命令委派 → 去除旧裁定”的顺序；同一时点只保留一个业务决策者。对照期间禁止双写两套独立业务状态。需要短暂维护时按具体数据包和回退方案执行，而不是边改边让用户试。

验收必须包括：新建回包丢失不重复；上传与采用可区分；主文件锁不可绕过；改名不重算内容；改范围只使真正依赖过期；补事实继续原工作；人工稿不被AI覆盖；旧校核不能批准新稿；未知结果不重发；跨S/跨项目/个人草稿隔离；下载文件与精确成果清单一致。元数据完整、流程连续、交互可理解和真实平台回执需要同时满足。

## 12. 本次交付界限

业务架构310和本文为待评审纠偏合同，现有物理清单为事实快照，HTML仅为可长期阅读的设计。没有新增业务表、迁移数据、修改能力服务或发布生产。数据安全基础保留，业务控制与当前性问题仍须落实代码并按完整旅程验收。

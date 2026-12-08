当前实施记录（2026-12-08）：用户已批准A–H，独立云端代码、PG/浏览器和Linux standalone开发验收完成；完整CI48015588673/Sonar通过。实际接口/证据和边界见[实施160](../40-implementation/160-cloud-project-version-source-r31.md)。下方规划阶段的审批措辞保留为历史，不能据此重复要求内部授权。

# R3.1 项目、版本与招标依据：详细设计

日期：2026-12-08（Asia/Shanghai）。状态：用户批准规划R3.1，尚未批准本批实施。前序R1、R2.1/R2.2已实施；R2最终CI通过。用户新决定：开发验收由代理逐批执行、保留证据，用户验收统一放到上线阶段；需要登录时由用户协助。这不等于提前批准生产切换，也不等于替用户作出标书业务签署决定。

实施登记：用户已随后批准R3.1 A–H整体实施。A锁定同仓独立portals/cloud（Next15.5.29、React19.2.7、DS15.11.0）及六表配置增量0008；私有draft/receipt增加actor事务RLS；Node后端仍只有pg/ali-oss，网页RP凭据使用受控加密session vault端口，不写业务表。原文“待批准”为规划历史；按计划480进入开发与自主验收，不改生产入口。

承接[架构70](70-cloud-rebuild-architecture.md)、[产品边界120](120-product-repository-boundaries.md)、[能力130](130-cloud-capability-integration-r22.md)、[执行110](110-cloud-execution-r21.md)与[R1数据90](90-cloud-data-isolation.md)。任务和验收见[480](../70-workplan/480-cloud-project-version-source-r31-plan.md)。本设计保留原架构报告、旧桌面代码、前序DDL/模型和历史记录。

## 1. 目标、交付与后续出口

提供独立云端的标书创建/编辑、首版与后续版本配置、招标原件登记/只读访问和版本采用管理。端到端出口是：真实浏览器 → C1会话/可信Scope → 领域命令 → 原PostgreSQL/私有OSS → 概览与版本读取。浏览器关闭重开能恢复草稿，重复提交不多建项目，任何版本不能绕过项目唯一主文件。

R3.1完成可操作的基础业务页面及对应领域接口；R3.2接入同一文件入口的ONLYOFFICE/PDF/MD/图片阅读能力；R3.3把解读/需求确认/规划接到同一依据及执行链。R3.1不能把旧宿主页面能用，或仅有数据库表，作为新云端业务交付。

| 接收的前序能力 | 本批增量 | 交给后续的稳定出口 |
| --- | --- | --- |
| R1可信Scope、PG事务、RLS、固定SQL | 领域命令、私有草稿、项目与配置修订 | 项目/版本/依据精确revision和权限检查 |
| R1 FileService、私有OSS、不可变文件版本 | 把已确认上传关联到私有草稿或项目来源，增加关系授权读入口 | sourceVersion/fileVersion/hash与只读标记，供R3.2阅读 |
| R2命令、Run/Step、Checkpoint、outbox与投影 | 依据变更影响清单及同事务有效性闸门 | R3.3在dispatch和adopt前检查同一领域指纹 |
| R2平台身份、Atlas/Runos | 每请求复验Scope；保留小瑜的结构化命令入口 | AI与人工调用相同领域服务，不获得额外修改权限 |
| 已认可创建/编辑UI与DS | 提取纯表单/视图和校验行为，替换旧宿主数据适配 | 单一创建/编辑组件、统一宽度/间距/路由 |

## 2. 已核查代码事实及取舍

基线：本地51ce017。R2最终审查头部7b8c0f85通过CI47987602860。来源清单随本计划归档，源码快照不等于生产已运行该实现。

| 实际位置 | 当前事实 | R3.1处理 |
| --- | --- | --- |
| agent-server/src/persistence/projects.ts | 只有基础project create/read/rename及改名幂等 | 保留原回归，新增完整领域命令，不能把rename当项目配置完成 |
| agent-server/src/files/service.ts | 上传prepare/upload/confirm及范围内文件read；确认前锁含上传者 | 复用字节/hash流程；对浏览器公开读取增加草稿/项目关系授权，不能裸暴露scope内任意fileId |
| 0004与R2.2最终模型 | projects/sources/source_versions/basis已有；主文件锁触发器及唯一主来源已存在 | 复用原表和DB09/10；补完整配置、私有草稿、创建回执和来源关系，不改冻结0004–0007 |
| execution.command_receipts | project_id为必需；当前首建之前没有project | 不造虚拟项目占位；首建使用独立的领域创建回执，并在成功后关联真实项目 |
| portals/app/app/workbench/proposal-page.tsx | 旧页面controller调用/api/workbench | 结构和交互可参考，不能原样接入旧host |
| portals/packages/shared/src/presentation/proposal-setup.tsx、proposal-overview.tsx | 已有可复用页面；共享包还依赖旧workbench | 审计纯UI闭包后移入云端UI层；不能为复用组件引入整个共享/旧宿主依赖图 |
| portals/app/package.json、api/workbench路由 | 仍有RUYIN运行依赖；不是独立云端候选 | 旧代码保留，云端候选独立构建，不把旧依赖带入新发布图 |

UI候选建议为同仓portals/cloud，采用现有Next App Router、React与Vxture DS版本策略，独立package/lock/构建入口；不是新产品、仓库或worktree。纯UI复用在该候选内抽取，后续统一整理，不运行另一套业务模型。实施A先锁定文件布局和最小依赖清单；必要守卫演进与实际闭包同时提交，不能为放行关闭现有边界检查。

## 3. 领域归属与配置

| 对象 | 归属/权威字段 | 规则 |
| --- | --- | --- |
| 项目 | 名称、业务编号、简称、招标编号、客户、代理机构、项目负责人、截止时间/时区、简介；项目主文件及锁 | 项目名和业务编号各自只有一个权威字段；业务编号不是数据库UUID或全局identity |
| 编制版本 | 名称、版本负责人、投标主体/授权代表、响应标包/范围、篇幅质量、资料采用、文件名称/排版配置 | 投标主体和授权代表属于版本；同一项目不同版本共享主文件 |
| 项目配置修订 | 不可变共享配置；actor/time/revision | 修改新增修订；旧版冻结快照和旧成果不回写 |
| 版本配置修订 | 不可变版本设置、项目配置引用与必要快照、采用依据revision | 版本保存不修改项目；编辑时可显示项目已更新，采用新的共享快照须显式保存 |
| 外部来源 | main/attachment/clarification、发布者/来源/发布时间及原件关系 | 原始文件名、字节、hash不可变；未知日期保持未知，不伪造发布日期 |
| 企业资料/知识/模板 | 精确文件/资源版本pin | 与招标依据分组；模板例文不是企业事实。Karda未接入，不伪造远端资料库能力 |
| 私有草稿 | tenant/workspace/product/actor、流程位置、未完成字段、已确认文件引用 | 不存base64和token、不生成业务项目、不进入公共列表、不启动AI |

保留五个页面位置：项目信息页，以及版本配置的版本设置、本版材料、成果格式、配置摘要。项目创建和编辑共用一份表单定义；首版/新版本/编辑版本共用四个配置面板、校验器和摘要。不再另做项目设置页面。

## 4. 创建、私有草稿与并发

1. 用户进入创建页，从服务端读取本人的草稿及revision；空字段可保存。草稿保存是显式写入，页面GET不写数据库。离页前有未保存内容时保留值并提示；失败不得清空表单或误跳下一页。
2. 上传沿用R1 prepare/upload/confirm。草稿只保存确认后的FileVersion引用；服务端验证上传者或已有合法资源关系。普通用户不能把同workspace其他人的私有上传UUID绑定为自己的材料。
3. 从项目信息进入首版只更新草稿。最终创建在服务端校验完整字段、主原件、关联来源及pin、负责人可用性、业务编号唯一和当前权益。
4. 原子事务：锁定创建回执 → 验证草稿及revision/文件引用 → 插入项目/首版/配置修订/主来源/SourceVersion/Basis及采用项 → 记录领域变更 → 将草稿标为已提交 → 回执成功。OSS上传在事务前完成，外呼不放进DB事务；未绑定的确认文件按保留清单清理，不删除共享/历史原件。
5. 首建回执键包含Scope、actor、operation、idempotencyKey；requestHash绑定规范化完整payload和精确引用。丢失提交响应后同键同payload返回同项目/首版；同键改payload拒绝。回执失败事务不留下可见半项目；允许重试，不用原用户创建一堆占位记录。
6. 草稿、项目、版本、采用集合分别有revision。过旧CAS返回中文冲突及当前revision，保留本地输入；相同idempotencyKey重放不重复分配编号。公开版本序号按项目锁分配V01/V02，不能直接展示现有全局version_no。
7. 截止时间保存确定时区/UTC瞬间；日期型来源发布信息不补虚构精确时间。当前成员目录来自可信身份/工作区来源，不能只接受浏览器传ownerId。

### 私有性与文件访问

私有草稿和首建回执增加actor级RLS；事务上下文从已签发Scope设置actor GUC，不能由请求体选择。所有池复用测试同时覆盖tenant/workspace/product/actor。项目是否可见仍以工作区成员和产品对象权限求值。

公开文件入口必须带draft/project/version/source上下文并通过关系授权；内部FileService只负责原字节/hash，不能拿“已通过file.read”替代私有草稿归属。文件HTTP返回不暴露OSS key/永久签名URL或内部locator；过期会话/权限变化后重新读取仍被拒绝。R1内部artifact读端口不直接提供给浏览器。

## 5. 主文件、补充材料与采用规则

| 动作 | 未出现任何有效需求确认 | 任一版本曾有效确认需求 | 已正式交付版本 |
| --- | --- | --- | --- |
| 更换主招标文件 | 可：追加同一main来源的新SourceVersion，项目锁内切换主引用，所有可写版本采用指向同一当前主文件，产生影响清单 | 拒绝；新建标书项目，不能用新版本或撤销确认解锁 | 拒绝 |
| 增加招标附件/澄清 | 可登记新原件与关系；上传不等于各版采用 | 可登记；选择受影响版本，采用前显示影响 | 项目可追加，但历史交付版采用不变，另建版本处理 |
| 更正附件/澄清 | 新原件和supersedes/amends关系，旧版本保留 | 同左，采用变化需核对影响 | 历史只读，走新版本 |
| 补充企业资料/模板 | 作为内部/引用资源，精确pin | 可补充；只影响实际使用的需求/章节/排版 | 既有交付不变 |
| 新建编制版本 | 继承项目当前主文件，独立范围和配置 | 同一锁定主文件，不能重新上传另一主文件 | 可从历史配置复制，新版不继承已确认状态 |

主文件替换时保留旧BasisRevision以解释历史，但它只作历史记录；现行版本输入必须引用项目当前主文件。运行中的旧输入计划撤销采纳资格，不删除已付费结果。主文件替换与首次有效确认竞争同一项目锁：只允许一个先成功，另一方重新读取，不能出现“已确认又换主文件”。

项目主锁是单调历史事实。R3.1提供confirmRequirements内部事务闸门及反例，只有R3.3校验通过的精确需求修订才能调用；本批不做“空需求一键确认”或临时公开后门。撤销确认、版本回退/归档/删除都不能把basis_locked_at清空。

新版本只复制配置和显式选择的来源/资源pin，不复制Run、当前租约、未解决决策、成功状态或正文自动采纳权。归档项目禁止新的配置/采用写入；历史原件不可物理删除。

## 6. 影响清单、有效性与原执行链

change-preview是只读规则求值，返回changeHash、project/version/basis/config revision向量、涉及版本、将失效的依赖和可保留结果。commit必须绑定同一指纹与向量，预览后别人改过数据则拒绝，不能自动扩大影响。

| 变更 | 最小影响 | 保留 |
| --- | --- | --- |
| 项目简称/负责人等显示信息 | 概览/后续新快照；仅使用该字段的输出设置变化再影响成果 | 已冻结旧配置、原文解读、无关章节 |
| 当前主文件纠正 | 全部现行版本依据；基于旧依据的解读/需求/规划/正文及审核交付当前有效性 | 旧原件、结果、费用回执和历史成果可追溯 |
| 附件仅上传 | 更新项目来源清单，不改任何版本Basis | 当前自动任务和成果 |
| 单版采用澄清/改标包 | 该版依据指纹及其依赖；MVP无法证明更细粒度时使该版依据相关链失效 | 其他版本、未被该范围引用的材料；不伪装已完成语义级影响分析 |
| 更改排版模板/页眉页脚 | 该版渲染与导出当前有效性 | 需求和正文内容 |
| 企业证据更新 | 实际引用的候选/章节、对应审核与输出 | 未引用该证据的章节 |

领域变更、当前配置/Basis指针、必要stale标记及change_event在同一PG事务。执行内核新增可注入的领域输入检查：dispatch前与结果采纳事务内对照原InputManifest指纹。依据变了，旧fence/旧输入结果不得采纳；在途外呼保持原账本unknown/已完成事实，不以本地abort宣称供应商未计费。

复用原replan、Checkpoint、outbox和统一Projection；需事务内协作时抽取接受TransactionContext的内部方法，不嵌套启动第二事务，不新建任务系统。没有Run的项目变更由领域change_events保留；读取概览不能为了刷新状态启动Run。R3.3才创建真实领域步骤和能力任务，R3.1用确定性Provider验证联动。

## 7. PostgreSQL必要增量与权限

本批拟追加0008_jadera_project_configuration.sql及独立R3.1最终模型；当前仅设计，不执行DDL。实施A先核定列/FK/策略/权限后生成增量，新增数量按实际模型记录，不拿固定表数作为验收。

| 拟议对象 | 作用及约束 |
| --- | --- |
| proposal.setup_drafts | actor私有、schema_version、bounded配置JSON、文件引用、流程位置、revision/status；不带凭据/字节；RLS加actor |
| proposal.setup_command_receipts | 首建前幂等；project_id可空，成功后必须有项目/版本，Scope+actor+operation+key唯一；历史回执不被覆盖成别的payload |
| proposal.project_configuration_revisions | 共享配置不可变修订；项目名/业务编号仍在projects，修订保存审计快照，避免双权威 |
| proposal.version_configuration_revisions | 版本设置、项目配置快照/精确资源pin；不可变；name/response_scope仍沿原权威列同步事务更新 |
| proposal.source_relations | 同项目来源修订间的supplements/amends/supersedes关系，禁止自环/循环/跨项目/跨租户 |
| proposal.change_events | 命令与影响清单的不可变审计，记录主体/策略/关联revision；不存供应商思考或替代execution_events |
| projects/compilation_versions增列 | 配置当前指针、项目业务编号和按项目显示版本号；复合FK/唯一性/CAS及最小列grant |

项目JSON只存配置，不藏原件字节、任意SQL、角色权限或任务状态。沿用普通服务角色、FORCE RLS、复合Scope/project FK、历史行append-only及范围内最小列权限。旧0004–0007和R1/R2.1/R2.2模型摘要不变；初始化、逐级升级和重复重放均验。Schema变异测试必须能发现撤销actor策略/主文件锁/FK/版本唯一约束的变化。

## 8. 应用接口、云端UI及兼容

以下为候选产品路径，实施A锁定后记录版本；生产端口只从平台注册取得，浏览器只用同源路径。

| 接口/入口 | 行为 |
| --- | --- |
| GET/PUT /api/jadera/setup-draft | 本人草稿读取/CAS保存；GET无写副作用 |
| POST /api/jadera/projects | 原子项目+V01创建，显式最终提交；回执可重放 |
| GET /api/jadera/projects、/{id}/overview | 分页项目与版本/来源聚合，读失败保留前次数据并标延迟 |
| POST /api/jadera/projects/{id}/changes/preview、/commit（kind=project） | 共享配置变更，与主文件/采用使用同一影响和CAS协议 |
| POST /api/jadera/projects/{id}/versions | 同主文件的新版本，按项目分配公开版本号 |
| GET /api/jadera/projects/{id}/overview；changes preview/commit（kind=version） | 读取独立版本配置、范围和快照，按精确revision向量更新 |
| POST /api/jadera/projects/{id}/sources | 已确认文件登记为来源及关系，不自动采用 |
| POST /api/jadera/projects/{id}/changes/preview、/commit | 主文件切换/采用/配置影响的只读预览与CAS提交 |
| GET /api/jadera/files/{fileVersionId}?projectId=...或draftKey=... | 关系授权后原件下载/元信息；文件格式阅读器由R3.2完善 |

Mutation envelope固定schemaVersion、requestId、idempotencyKey、expectedRevision/payload，必要时加精确向量；Scope/tenant/actor从可信会话取得，拒绝请求自报。ID不可访问与不存在统一不泄露，冲突/锁定/缺材料均中文。错误响应无SQL、OSS locator、token和堆栈。

Next同源BFF调用可信server-only装配，不直接写SQL或持有全局当前用户。云端UI只依赖独立agent-server构建产物与经审计的纯UI/平台C1协议，不能源码跨仓导入平台或RUYIN。认证复用现有商用client，不新注册订阅；C1授权码/PKCE/state/nonce、服务端会话、HttpOnly安全cookie、CSRF/origin和CSP均按正式RP契约。实施A核定发布的RP依赖；开发回调只在显式本地配置，不能改生产配置来迁就测试。

页面保持正常Next路由与DOM，不用整页iframe承载旧工作台。旧hash入口只做受控映射，不挂载宿主。下载采用关系授权入口；R3.1显示文件名/用途/来源/采用情况/可读状态，提供真实原件下载。尚未接R3.2的格式阅读器不得用另一套临时文本预览冒充设计完成；仅对有效已接能力显示浏览入口，其余明确状态。

## 9. 界面一致性与小瑜

沿用已认可的DS、宽度、标题独立于card、三列布局规则及48px单行工作头。创建和编辑逐页对照：项目页/四版本面板共五位置，标题/间距/表单列/底部操作一致；模板选择占两列；项目名称/文件名称示意顺序正确；材料主操作用主按钮；来源/版本列表首尾64px居中，首列序号/选择复合控件，整行hover/focus，重要链接不用下划线。

小瑜展开/收起跨页面保持，全局导航可收起。项目概览顺序为项目摘要、招标文件、编制版本，不堆叠重复卡片标题；状态和数目来自实际记录，负责人显示label/avatar/name，短标签不挤压标题。

AI建议与确定性领域命令分离。R3.1实现可复用的建议/命令数据协议和已有表单交互；有依据、低风险字段可由获授权策略填入可核对建议，主文件替换、采用变更和最终创建必须走同一CAS/影响规则。没有真实模型能力时不显示假“正在分析”或无效AI按钮；真实招标解读与自主流程在R3.3接入。人工主要补事实、材料和实质决策，不能把内部对账错误批量丢给用户处理。

## 10. 开发验收、费用和本批停止点

代理负责本批单元/真实PG/对象HTTP/浏览器开发验收和必要登录后走查，记录问题并修复。需要用户只完成正常登录，不要求提供密码/token，不从浏览器会话存储提取凭据。逐批用户验收等待已取消；上线前统一用户验收与发布审批仍保留。

R3.1可全部使用合成配置、已确认合成文件、签名身份协议fixture和确定性Provider，不需要额外付费AI。前轮真实Atlas/Runos回执复用；不重跑秦岭项目。用户小DOCX及其详细评分表20/50/30测试决定留R3.3整链，不扩成通用业务政策。

开发出口为计划480的J31-01–30逐项证据、前序DB30/F24/EX30与R2能力回归、独立云端UI完整构建闭包和浏览器矩阵、更新多页设计/实际实施记录/PR及独立备份。不得把“页面打开了”代替来源授权、原子创建和失效竞态验证。R3.1开发验收后汇报，下一项是R3.2详细规划；当前规划本身不执行R3.1或生产变更。


实施差异：草稿弃用为POST /api/jadera/setup-draft/abandon；原件上传沿用prepare→流式PUT→confirm。配置变更统一走preview/commit，没有另开绕过影响审查的PATCH路径。模板配置角色与R1内部asset存储分类分离。可信负责人BFF当前只暴露已验证当前账户，完整团队目录和真实撤权为发布前集成待验，不猜平台接口。Windows生产编译/next start与Linux实际standalone分别留证。

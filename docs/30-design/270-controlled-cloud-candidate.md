# 独立云端候选目标与受控初始化

## 2026-12-15 导入后运行时升级

隔离预置已由 production 门禁后的49514216891完成，独立回读为2正常／5历史容器、3735记录／51引用／33保全对象，C3为2／2／6，runs0。原301e56b候选与原计划保留；后续最新修复必须进入独立运行时，不能把新控制脚本合并误报成旧容器已升级。

db-init 增加 `stage-candidate-runtime` 固定动作，以准确源码检查、原导入计划hash及服务器实际导入回执SHA256绑定新镜像和运行修订。只创建固定隔离容器 `jadera-candidate-release-app`，沿用既有候选PG／Redis／OSS与只读0600配置，不改原候选或源端、不改DDL、不开放端口、不启worker。操作前核对源容器ID、原导入回执、候选DB标签／挂载和真实计数；先写0700目录内0600意图，再拉取精确镜像／核对GIT_SHA并创建。重试只接受相同意图与同容器配置；漂移或未知效果拒绝，不删除重建。最终实际health／ready200后才写阶段回执，单列AI配置缺项，`normalUserVerified=false`、`publicRouteChanged=false`、`productionReady=false`。此步骤不替代后续最终停写源复核、正式配置、登录、单一writer和切流执行器。

## 2026-12-15 本轮 Markdown 上线范围

承接用户“全流程构建和验证，文档可以先用md”的现有授权，本轮发布范围显式为 `markdown-mvp`，不再把 Office 与 DOCX／PDF 正式交付当作 Markdown 版本的先决条件。范围必须写入受控切换证据并使用固定策略修订 `2026-12-15-markdown-mvp`；缺省仍按完整正式交付验收，未知范围或策略拒绝。Markdown 范围必须有同一候选修订、实际下载和回读摘要、非空文件及业务流程验收回执，不能只凭页面显示可下载。评估结果明确 `formalDeliveryReady=false` 与 Office／正式交付待验，不暗示其已通过。

该范围调整只影响成果能力门禁，不放宽准确 CI／镜像、原始数据和全部引用、可信租户映射、正常用户身份、最终停写快照、唯一 writer、恢复与新数据保护。评估工具仍为离线检查，不执行生产切换；实际执行继续经过 production reviewer。真实 AI 配置与后台 worker 可用性仍必须在正式激活前单独核对，技术 ready200 不能代替。

## 完成状态与可操作修订一致性

导入包PR的浏览器另失败于解读完成后“撤销关系”：截图为REVISION_CONFLICT，尚未进入多材料用例，无40P01证据，不能归为已修死锁。解读read先读取业务workflow，后读取execution；后台可能在两次读取之间提交最终规划，因此出现“execution已完成＋旧workflow revision”的撕裂快照。完成或待人工的快照返回前重新读取业务视图，并核对仍为同一run；若run已变化拒绝该次读取并保留客户端旧快照。保持命令CAS和未知结果不重发，不以放宽关系断言／超时绕过。用实际PG在两次读取之间强制提交业务修订，验证返回完成态携带当前可操作修订，再跑原撤销／归组浏览器验收。

同一回归另复现规划保存后立即重新编辑使用旧目录：前端mutate在POST成功后只发起异步读取便清除busy／关闭编辑器，新编辑会把旧props固化为本地节点。成功保存等待该次读取完成再释放操作态；失败时保留编辑器和原命令，后台刷新不能阻止用户显式重试同一未知意图。新增浏览器有意扣住成功保存后的GET，断言保存按钮仍存在且disabled，释放后再编辑／合并；原丢回包用例继续验证可重试。保持输入和原CAS，不延长断言时间。

## 受保护的候选业务导入包

承接原R4.2而非新增批次。将现有preserve／canonical／C3工具组合为独立离线操作器；只在db-init的production门禁之后执行，不新增HTTP迁移入口，不把测试identity port用于生产。操作器从受控计划核对原已验签Scope回执和产品回执的准确SHA256，再为唯一原租户／工作区／产品签发仅限迁移与文件读取写入的短期服务Scope。计划绑定原namespace、原owner、源业务指纹／导出摘要、C3摘要、runtime SHA及镜像digest，不推断未知租户／owner。

操作器使用独立候选的jadera_svc连接做业务导入和RLS验证；仅原C3三表保全由候选PG受控管理员连接在显式事务内执行。依赖随准确CI包从已安装的agent-server生产闭包携带，不在宿主临时联网安装，也不将旧解码器放入云端镜像。受控原导出／证明／计划分别为私有文件，公开日志只含计数／摘要；复用现有OSS私有不可覆盖写、逐个原件回读hash、幂等确定ID和按项目提交回执。

导入先恢复原件与完整归档，再导入C3及规范项目／历史结果，最后核对所有文件引用、历史任务不执行、候选execution.runs仍0。运行环境、来源或任一原记录变化即停，不清空、不覆盖、不重置已有候选；未知效果只核对原回执重放。此阶段为隔离预置，不切路由、不启worker，源端可继续服务，因此receipt明确finalFencedSnapshot=false。正式切流前必须停源写入后复核原完整数据指纹及C3三表摘要完全一致；存在增量须先保全并形成新计划，不跳过差异。

## 2026-12-15 主干真实浏览器并发阻塞修正

PR105准确检查通过并已合并99f60a7；主干自身CI49494840522在多材料自动承接时失败，保留独立artifact。该次明确出现PG40P01，事实保存反馈失败且父子流程停在needs_input；不得以PR通过或重跑通过忽略主干失败。先用同一DDL和实际SQL注册表在隔离PG强制交错事实保存／执行控制，核对延迟外键的KEY SHARE与项目／版本FOR UPDATE是否构成锁环。若证实，仅将不改主键／隔离键的父行控制锁改为FOR NO KEY UPDATE：继续串行化修改，同时允许合法子记录FK校验，不改DDL／RLS／CAS／事务边界，也不自动重发AI或未知请求。新增实际并发回归及原浏览器断言，准确主干通过后才继续切流；不延长用例超时冒称修复。

## 2026-12-15 候选就绪与旧准入空引用保留

用户批准后的run49487237566实际成功。独立服务器复核ready200，配置／PG／Redis／OSS均ready；79张业务表全部FORCE RLS，目标projects／runs为0，源容器ID及运行状态保持。原计划、301e56b镜像、0600配置及独立PG实例均未变化。此结果仅关闭候选技术准备，不代表数据迁移、真实持票或切流完成。

只读导出发现两条原C3 app_instance的tenant_id均为null，分别为已开通和已撤销工作区；baseline明确将该列定义为可空汇总引用，workspace_id才是平台隔离引用。迁移映射必须按原工作区逐条显式列出原tenantId（允许明确null），并严格比较源值；缺失、非法UUID或与源不符仍拒绝。不得用业务Scope的tenantId回填旧字段，不得丢弃已撤销工作区。只改product_code为jadera，保留所有原ID、生命周期、时间、投递历史和顺序水位。

该映射只是受控迁移的源值校验，不产生准入或业务权限。原业务数据继续单独使用已验签的平台Scope及原产品UUID映射；未知租户不得进入业务表。保留null不修改运行时、schema、列锁或角色授权。验收包含实际原始导出预检、隔离PG精确导入与重放、已撤销工作区与顺序水位保留，以及签名后续事件不会修改原可空引用。正式业务导入仍等待新鲜停写快照、完整回执和受保护切换包。

同一真实导出演练另复现时间戳重放误拒绝：首次INSERT保留原timestamptz，但Node驱动读取Date会归一化时区格式并截断微秒，不能用其JSON字节摘要对比原始导出。重放应在PostgreSQL内把受控计划转换为该表原生记录类型，按完整字段双向集合差比较；JS不重写原时间值。行数／任一实际字段变化仍拒绝，目标非空且不同不覆盖。补充带微秒和等价时区表达的实际PG用例，并核验相差1微秒也会拒绝。源归档及计划仍保存原字节／摘要，不把类型相等冒称原字符串相同。

## 2026-12-15 审批后执行与对象探针恢复

run49224370307已审批并执行：独立PG／Redis／app创建成功，全部19个DDL文件（baseline／服务角色／列锁及0001–0016）均applied；旧writer继续运行。末尾对象探针返回通用CANDIDATE_OPERATION_UNCONFIRMED。只读实查PG／Redis／配置ready，OSS SDK加载和HEAD可达，技术key不存在（404），因此不能标记整个候选ready或已上线。

探针应复用FileService已真实验收的OSS协议：x-oss-forbid-overwrite=true、x-oss-object-acl=private，替换未验证的If-None-Match写入条件。原HEAD缺失时才写，存在或并发409均回读并严格核对尺寸／SHA256，不覆盖不一致对象。新增独立可测试探针及分阶段安全回执，仅报告stage／HTTP状态／受限provider code，不包含异常正文、地址、请求头或配置。此为对象写请求协议修正；当前未取得旧写失败的provider code，不能把推测冒称已确认根因。

恢复保持原计划／301e56b镜像／配置／对象key；已有app只verify全部DDL，禁止重放schema或删除候选资源。执行仍走修复源码通过准确CI后的production保护初始化流程，不从SSH手工写探针。新旧回执保留；原数据、路由、付费预算不变。

## 2026-12-14 已批准执行失败后的原计划恢复

恢复CI另发现一次多材料事实确认后的自动承接停滞；本地隔离PG并发复现与14场景浏览器均通过，当前不能将其归因为单纯超时或宣称解决。浏览器失败回执补充合成项目的父子Runs／Steps／Attempts／调用状态与Redis唤醒计数，不收集令牌或正文；不放宽原断言／超时。该问题保留在原R4.2真实候选验收出口，初始化修复不等于全流程业务通过。

初始化49203109576已由用户审批并实际执行。只读实查确认镜像、0600计划与配置存在，候选网络和三个容器均不存在，源三个容器仍运行。Docker网络缺失返回`network jadera-candidate-net not found`，旧脚本仅识别`No such`，因而在创建网络前误拒绝。修复按资源类型和准确资源名识别缺失；权限、daemon、其他资源缺失及混合错误仍拒绝，错误正文不进入公开回执。

恢复必须保留已批准的301e56b运行时镜像、原计划hash和配置，不删除计划或生成新凭据。db-init明确区分执行脚本的expected_sha与candidate_revision；后者默认同SHA，恢复时可指定已检查的祖先运行时SHA。两个SHA都必须通过原必需检查，运行时必须为执行源码祖先，deploy/database整棵树必须完全相同，镜像内GIT_SHA仍严格匹配candidate_revision。这样修复初始化控制脚本而不变更已批准运行时或DDL。所有写入仍经过原production reviewer流程，不从SSH手工补做。

2026-12-14（Asia/Shanghai）。承接设计200／250、实施330、平台796完成回执；登记于计划550原C42-01–08和C65-10–12，不新增业务批次。当前79表1225列、0004–0016、历史原件／已付费回执／独立桌面恢复保持。

## 固定边界

源仍为jadera-app／jadera-db／jadera-redis与原data目录；候选固定为jadera-candidate-app／jadera-candidate-db／jadera-candidate-redis，独立网络jadera-candidate-net，目录/srv/md0/jadera/candidate。PostgreSQL全局角色属于实例，必须独立实例，不能只在旧实例加新库。源容器ID／数据卷／环境指纹与候选receipt分别保存，目标不能引用原数据卷。prepare时不改源容器、现网路由或上游。

## 受保护执行顺序

镜像按固定SHA构建和registry digest锁定；手动分支构建不得把含斜杠的分支名当镜像tag。唯一db-init流程增加prepare-candidate动作，保留production reviewer／准确expected_sha／全量检查与互斥。候选初始化前固定原宿主镜像ID、新目标路径及原受控凭据位置；脚本仅接受固定目标，不接收任意shell或SQL。

宿主脚本先验证源和计划，创建仅候选0700根／0600配置，再准确创建隔离network／PG／Redis；每个资源有候选来源标签和原计划hash，重复执行先观察实际资源、漂移拒绝、未知进程效果不盲清理。无schema时的DB创建只在受保护db-init中执行。apply.sh增加固定candidate目标，校验容器标签／数据路径以及源与目标PG system_identifier不相等；仍使用原不可变DDL、checksum／started/applied回执。不能只因目标库名正确便执行。

候选会话key及PG新凭据仅用于新资源，原OIDC／webhook／OSS密钥留受控文件和内存，不进镜像／命令行／日志。OSS候选前缀使用stable/files/candidate-<planhash>/，不改RAM权限。预检对象只为技术依赖，不能凭它宣称客户业务已迁移；原租户／工作区仍必须可信Scope。无凭据就绪不得200。

候选app只从精确digest运行，非root、只读、丢弃capability、no-new-privileges、资源限制，无公开端口，默认不启AIworker。正式登录和Documents取件／保存必须承载在已登记的HTTPS来源；仅loopback探针／fixture不算真实持票或Office通过。公网入口／切流继续原受保护门禁。

## 验证与证据

实现应验证：同SHA构建可合法发布候选tag；误指源容器／卷／实例拒绝；源writer运行不妨碍独立候选初始化，但源目标相同时拒绝；新实例显式DDL全部79表及RLS／最小权限通过；重放不重建角色／凭据，未知或漂移停下；无秘密输出。当前环境仅允许免费鉴权／原生合成文件边界，模型／解析／收费转换0；真实文件交付及AC05/AC19保留。

## 已实现的内网接入约束

只读源环境确认平台admission为100.100.197.42:8080，Atlas为100.76.219.48:3100，Runos为同主机:3120，均Tailscale加密网络。新capabilityConfiguration与既有平台配置采用同样的显式主机绑定，精确检查CGNAT地址范围／固定服务端口／无userinfo／path／query；HTTPS不需mesh绑定。不会将私网字符串自动可信或放宽通用HttpPort。候选默认关闭worker，未有成本策略和正常用户授权不会调用AI；ready验证PG／Redis／OSS，不等于能力已持票通过。

服务器另确认cloud.env／db.env与排序后的configuration日志值相同、字节顺序不同。新增实际回归先复现CANDIDATE_ENVIRONMENT_DRIFT，修复后16项全通过；重试按唯一键／准确值比较，不改原文件字节，重复键、缺项、多项、非法行、真实值变化仍拒绝。before／after日志保存在恢复证据目录。

# R4–R5 迁移、发布与恢复详细设计

## 2026-12-14 上游合同已接续

平台#796已完成Atlas12／Runos879条活动授权的同主体改码，产品独立只读逐字段与审计复核通过。发布顺序不再包含由产品直接改Atlas的动作，改为核对平台已提交计划／回执与当前授权无漂移，再进行新候选真实持票接入。历史调用和计量保持发生时身份。长期证据见[上游验收](assets/r42-release-2026-12-13/upstream-verification-2026-12-14.json)。本节取代下文“Atlas仍待平台修正”的历史前提，不改变本产品尚待真实部署／数据迁移／切换验收的状态。

## 当前生效交接：平台已完成最终jadera身份（2026-12-13）

Jadera issue101于07:43:29Z追加正式回执，已取代PR794保留旧client的方案：product_code、OIDC client_id／aud、5活动套餐码及33列活动配置均为jadera，原product UUID与client行UUID／密钥hash保持；旧client已不存在，23条有效旧刷新票撤销，30条退出投递完成。审计90c42170-5b10-47b9-afb6-0c8aa5fb04dd。该平台操作未修改本产品或Atlas。

本产品当前候选已改为最终jadera单一路径，撤掉临时非默认client绑定，不接受alias／旧client／身份绑定覆盖。原产品UUID继续固定，普通权限仍由平台签名／当前会话／C2决定。以下早先“保留原client／等待client能力”的记录仅说明本轮平台交接变化，已失效，不能作为当前实施前置。

只读实查产品仍为v0.3.37／6a525673旧镜像，OIDC_CLIENT_ID及2实例／2序号水位1、2仍旧码，6投递回执保留。Atlas12条旧活动绑定待本产品接入窗口协同，不因平台已完成就冒称产品已升级。当前最终剩余是Atlas活动授权、新鲜业务及C3迁移、受控产品配置／独立候选和真实切换；平台最终OIDC改名本身不再是等待项。


## R4.2 平台退出通知承接设计（2026-12-13）

按平台 identity/080 §2.7、core/oidc-rp 的验签合同及 auth-bff 的实际120秒签发接收固定表单端点 `/auth/backchannel-logout`，不以浏览器同源头代替服务端验签。RS256/JWKS、issuer、aud=jadera、exp/iat/jti、sid、退出event、禁止nonce全部核对。登录将平台sid与加密RP会话绑定，Redis原子维护sid反向索引和撤销标记；撤销删除该sid全部RP会话，并阻止并行callback／refresh复活。其它设备sid保持。所有前台／后台reference解析都检查撤销，旧无sid会话要求重登；重复通知幂等。无新增业务表、无令牌日志；本地签名HTTP／实际编译BFF验证，CI使用真实Redis补齐原子脚本验证。

补充已复现刷新竞争：两个真实HTTP请求在同一次平台refresh挂起时，第二个请求立即503。Redis锁竞争应等待原owner完成后重读加密快照，不另发refresh；等待有界30秒，锁仍60秒，未取得owner不执行请求，退出删除／CAS继续约束。普通vault.locked默认仍立即拒绝，只有凭据旋转显式等待。先保存失败回执，再验证成功、只刷新1次及退出时两个请求均失效。

## 当前R4.2设计补充（2026-12-13）

沿原C42-01–08承接R4.1。平台最终product_code、OIDC client_id／aud均jadera，原产品UUID、client行UUID和凭据不变；商业码与协议aud分别核验，配置只接受最终jadera，临时受控兼容绑定已撤掉。不从client推导角色／存储，不提供旧身份alias。

C3原开通记录通过固定源离线工具迁到已有三表，保留UUID／状态／时间／last_seq／投递去重；Atlas固定12条活动绑定只改product_code，保留endpoint／application／权限／有效期／ID，非活动历史原样。事务、源／目标指纹、计划hash和准确重放保证不覆盖后续人工修改，不重投事件／计量或模型调用。

切换顺序为停写、最终新鲜源与导入、身份、候选、路由、唯一启写、在线核验。持久pending／unknown回执须按实际效果reconcile，不自动重发。动作前重新核对准确前置，观察过期和配置／来源漂移停止。回退必须同时核对新身份可用性与PG／文件delta；即使没有新写入，也不能启用已失去旧client的旧硬编码镜像。有新写入先保全，绝不备份覆盖或双写。固定生产执行包和真实适配器仍待现有受保护发布流程，不把本地adapter当成线上部署能力。

以下旧日期段落是演进记录，涉及保留旧client／商业码或未完成R4.1的描述已被本节及实施320／330取代；原架构和历史DDL原字节保留。

2026-12-10 在用身份统一补充：见[计划570](../70-workplan/570-jadera-active-identity-migration.md)。新目标统一jadera，新增0013与独立部署入口；77表/1184列及0004–0012原字节保持。线上尚未迁移，平台同UUID改码、正式Office/转换和业务迁移门禁继续保留。

2026-12-10（Asia/Shanghai）。用户已授权持续推进R4–R5。执行登记见[计划550](../70-workplan/550-cloud-migration-release-r4-r5-plan.md)。承接[设计190](190-cloud-layout-delivery-r35.md)和[实施200](../40-implementation/200-cloud-layout-delivery-r35.md)，保留原两份架构和桌面。

## 1. 数据迁移边界

旧系统加密数据库和文件只能由离线导出工具读取；新运行时只接收规范化、完整Scope、hash/大小、来源版本和显式id映射，不依赖旧RUYIN或SQLite。解密密钥留旧受控环境，导出包不包含密钥/会话令牌。源快照使用数据库一致性backup，文件以不可变hash核对；目录扫描不是备份。

旧命名空间仅含org/workspace派生hash，不提供可信tenant。必须由当前平台归属和原命名空间重算一致后确定tenant/workspace/product。归属不明、主文件冲突、跨版本原主文件不一致都进入隔离；不默认选一份、不把业务内容挂到任意默认租户。

旧业务节点、资料、原件、配置和历史可以保留为来源记录，但旧任务的running/unknown、已付费响应和正式审批不能直接伪造成新Goal的当前可执行权限。迁移保留原状态与证据，重新执行须新用户授权；不重发未知模型调用。正式成果原字节保留，新系统核验未通过不继承已正式状态。

## 2. 独立产物和部署

新增独立cloud Dockerfile，分别安装agent-server和cloud的冻结依赖，构建agent dist及Next standalone，只复制其追踪闭包。runner无旧runtime/SQLite/LibreOffice、无打包令牌/管理员连接串，非root启动，不在entrypoint应用DDL。对外端口沿既有4070，切换前候选仅内部隔离网络，不能抢占生产端口。

健康接口只证进程存活并报告构建来源；就绪接口实际验证受控必需配置与PG最小权限/模型、Redis、OSS依赖，未配置不能200假就绪。Office/转换状态单列，不因健康就宣称业务全链可用。应用登录、C2/C3及产品商业id仍为原bidproposal，不新建产品身份。

## 3. 切换与回退

切换清单固定源/目的source/image digest、数据库/对象前缀、迁移manifest、时间和授权。先验证不可变备份与隔离恢复，再确认在途任务并停旧写入；导入核对通过后才启新写入和切流。所有DDL走独立db-init保护链，所有发布走精确检查的正式tag和production保护；不绕开reviewer。

回退分“尚无新写入”和“已有新写入”两种。前者恢复旧路由/镜像，保留新库和导入证据；后者先停新写入并导出delta，不能用旧备份覆盖新数据或将两个系统同时放开写入。回退记录和旧目标可恢复性是发布前必须证明的条件。

## 4. 外部关口

本轮Office公网入口已200，仍需真实OBO产品登记、浏览/编辑/保存/续租/权限验证。平台正式转换/查询API尚需核实；SDK有未注册水印的事实保持，R35额度6/6不重置。缺真实转换时可以完成迁移工具和候选，但正式PDF与全链上线不得标通过。AC05/AC19保留原归属。

详细source/export/schema、导入映射、部署文件与实际验收结果随实施追加；任何材料/权限冲突先产生具体可审报告，不以猜测或暂时跳过客户数据完成上线。

## 5. 当前实施与分页面

真实源导出和58份密文隔离恢复通过；25原件、2044文档及73终态任务均保留。私有PG/FileService保全已通过中断恢复和Scope反例；计划同时锁定原密文指纹、完整规范化导出hash和显式ID映射。业务规范化导入及新界面历史只读入口尚未完成，保全阶段不算业务迁移。

独立Linux镜像构建/启动与依赖闭包通过；配置缺失/无效时就绪503，实际PG列/RLS漂移拒绝。流式worker首包计时边界及持久化背压已修复。切换检查器只读取固定的operator-owned `out/cloud-release/active.json`（`node deploy/cloud/cutover.mjs --check`），不执行Docker/SQL或路由修改；证据缺失时不生成切换动作。有新写入的回退必须保全delta，不能恢复覆盖。

当前证据及剩余关口见[实施210](../40-implementation/210-cloud-migration-release-r4-r5.md)、[R4.1迁移](assets/jadera-cloud-rebuild-2026-12-02/design/migration-r41.html)、[R4.2镜像与切换](assets/jadera-cloud-rebuild-2026-12-02/design/release-r42.html)和[R4–R5验收](assets/jadera-cloud-rebuild-2026-12-02/design/acceptance-r5.html)。两份原架构及前序设计保留。剩余3总批次/6子批次；未发布，产品UUID/规范化迁移/候选Office/正式转换关口均未隐藏。

## 6. R4.2 配置核对发现的C3承接项

独立BFF须保留既有`POST /api/webhooks/vxture`，不能切流后丢失订阅投递。沿既有平台合同验证原始字节的`t=整数秒,v1=HMAC-SHA256`，允许当前/下一密钥轮转，时间窗口±300秒。只接受完整workspace/tenant UUID、固定application=bidproposal及合法事件id/seq/投递头；64KiB有界读取，验签前不解析或访问PG。

使用既有`vx_provision.app_instance/webhook_delivery/provision_seq`和已有bidproposal_svc列级权限，无新增DDL。每个delivery和workspace/product分别加事务锁，去重、seq水位、生命周期状态及投递记录同事务提交；失败返回可重试5xx。取消订阅仅记deprovisioned，不删除标书/文件。未知事件只留ignored回执。C2仍实时核验，不把C3状态当作用户权限授权，也不从事件重建旧任务或向模型派发。

配置新增受控`JADERA_CLOUD_PROVISION_WEBHOOK_SECRET`和可选`_NEXT`，由现有产品密钥映射，不输出或重置凭据。缺配置就绪失败。需用实际隔离PG验证签名、重复/并发、乱序、首seq0、失败回滚及不同workspace；真实生产投递仍列为上线前关口。

## 7. 2026-12-13 R4.1规范导入实施设计

用户批准更新后的计划560 A–H。计划660开发关闭，650继续后置；固定2026-12-10源副本仅导入隔离目标。新增最小0016：proposal.migration_batches（源包／映射／导入器／Scope、操作者及完成状态）和proposal.migration_items（不可变逐项定位／hash、分类／处置、具体project/version/file引用、只读显示正文／摘要和私有主体）。批次状态P、逐项历史H，完整Scope唯一键及领域／批次FK、FORCE RLS、最小列权限／不可变触发与物理模型同步。原0004–0015保持。

原始完整导出与密文恢复包仅FileService私有保全，不下发浏览器；历史记录只暴露有界安全投影，内部调用输入／推理／凭据不展示。未知旧私有主体隔离；可信映射的私有稿仍按原用户RLS，不把当前导入者当原作者。原任务与结果保留只读状态，导入不造Goal／Call、授权或正式审批。

2个来源完整项目通过确定性ID写原project/version/config/source/basis与受控资料；不满足当前严格执行契约的旧解析／需求／目录／正文保留可读历史和准确兼容说明，不制造虚假成功run填外键。所有源项有明确目标或保留原因；正常overview可进入旧正文／依据／任务记录，不只建空壳。7项目均可发现，缺登记5项目不猜主文件。

导入器仅可信后端／离线操作者可调用，HTTP没有导入／执行入口。历史读取沿project.read、原FileService和当前用户Scope；项目或资料上下文提供有界分页／类型筛选／正文和原件下载，复用DS／48px上下文和现有阅读器。文件下载通过迁移关联授权，不能用Scope内任意文件ID直接读取原整包。

幂等键固定源、映射、导入器与目标；逐项目短事务，上传字节确认后提交引用和逐项回执；已提交回包丢失重放读同回执。人工改动后拒绝覆盖；每个项目和文件都核对源hash／目标语义。第二空目标完整恢复对账，真实源／错误Scope／未知／并发反例及正常页面核验后再关闭R4.1。

2026-12-13实施补充：见[实施320](../40-implementation/320-cloud-canonical-migration-r41.md)及[永久实屏](assets/r41-migration-2026-12-13/index.html)。7个项目容器按已知版本关系保守归为6组记录（未登记容器独立保留）；2可规范导入，5缺项只读。14资料17修订、44文件引用均保留；3728条源项在第二空目标对账一致。旧主文件是同一main source的历史source_versions，不能建立第二个main source。版本配置使用当前服务的{version,files}并关联basis；旧执行内容缺信任证明仅作历史，不制造成功run。当前0016目标79表1225列，原77表1185列与0004–0015保持。准确CI／最终备份仍待本轮收口，不预先宣称上线。

R4.1本轮开发关批：准确候选CI49078717748全部11项通过，独立备份已核对。实施320第6节为当前回执；当前剩余3大类／5子批次，650／AC05／AC19及正式Office／转换／新鲜切换门禁保留。原架构及此前状态作为历史保留。

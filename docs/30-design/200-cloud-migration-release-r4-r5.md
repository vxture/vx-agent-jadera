# R4–R5 迁移、发布与恢复详细设计

## 当前R4.2设计补充（2026-12-13）

用户已要求继续实施，允许同窗短时维护并最终退出旧在用标识。R4.1已交付的3728条固定源／2目标恢复／历史页面直接承接。本轮沿原C42-01–08，不开新产品批次。平台PR794的正式合同是商业productCode=jadera、原product UUID、协议client_id／aud及凭据保持；最终协议身份退出仍需平台提供相应受控能力，不能将商用改码工具误报为全身份改名工具。

运行配置将商业码固定jadera、协议客户端显式注入；非默认协议客户端必须提供产品UUID／客户端／商业码的受控配置绑定。该绑定只是部署约束，不提供用户权限；真正授权仍需平台验签、实时会话、act.sub=jadera、C2工作区／权益、Documents完整产品与client声明。无自动旧码回退，不从协议client推导DB角色／存储命名空间／商业订阅。切换client后建立独立会话族，旧cookie不跨客户端复活。

原开通记录与水位通过仅后端的固定源导入工具迁到已有vx_provision三表，不新增业务表；保留原UUID／状态／时间／last_seq／投递去重事实，只将活动商业键映射jadera，不改历史事件body。事务／源与目标固定指纹／重放准确对账，目标有人为变更则停止。未知旧计量或pending observation保全等待明确确认，不能清零重报新池。

切换使用操作员持久回执：固定计划、停写、最终源与迁移、同UUID平台／Atlas身份核对、候选就绪、路由、唯一候选写入、在线核验。每步重新观察真实状态；动作前落pending，回包丢失转unknown，只允许通过当前事实核对，不自动重复动作。最终写入后回退先导出／校验delta并保持双方停写；没有delta确认不得启旧写入。工具不提供通用shell／SQL执行入口，生产适配必须另经受保护具体执行包，开发用真实隔离PG和HTTP路由演练。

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

# R4–R5 迁移、发布与恢复详细设计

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

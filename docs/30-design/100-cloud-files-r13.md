# R1.3 私有对象存储与基础文件访问

日期：2026-12-06（Asia/Shanghai）。用户已批准R1.3与R1整批收口。
当前状态：本地实现/真实PG与HTTP协议测试、9项真实OSS链路、8项worker02 stable验收均已通过，清理错误0。专用身份、最小策略、凭据和worker02配置已建立，临时验收权限已回收并实测403；stable存储底座可用。业务接线/整批用户验收仍按后续关口执行；最新范围见[450第6节](../70-workplan/450-cloud-oss-access-approval.md#6-后续授权stable对象存储可用)。
此状态不等于R1整批验收或上线通过。任务：[440](../70-workplan/440-cloud-files-r13-plan.md)。

## 1. 产品和依赖边界

Jadera云端独立运行。R1.3只依赖PG和阿里云私有OSS，不导入RUYIN、SQLite或LibreOffice。
官方ali-oss6.23.0启用authorizationV4/HTTPS，pg8.23.1保持；独立候选锁和精确107包闭包受守卫检查。
默认main不读取生产环境、不自动装配适配器、不监听HTTP、不启动任务。真实身份及撤权接入属R2.2。
现有Web/根依赖/桌面历史保持，R3再接入已确认的业务页面和ONLYOFFICE。

## 2. 范围和对象键

所有操作使用进程签发的Scope，S=(tenantId,workspaceId,productId)，个人org可空。
对象键由受控根前缀、规范化S、upload UUID和original拼接，不接收请求提供的bucket/key/URL。
同内容在不同租户也独立建对象。不使用内容hash跨租户去重，不向浏览器传永久密钥。
服务端显式配置region/bucket/根前缀/凭据；HTTPS endpoint由SDK按region产生，无任意远端URL。
测试低层client注入仅为受信后端组合缝，不是HTTP参数。文件可读性以PG版本事实为准。

## 3. 上传、确认与不可变版本

1. prepare：先写upload_intents，固定调用主体、名称、MIME、用途、来源、期望字节/摘要、对象键和15分钟期限。UUID作为请求幂等键；改变原请求内容拒绝。
2. upload：限制单文件64MiB，按输入流计算长度和SHA256。不符则不PUT。SDK PUT携带private ACL与forbid-overwrite，拒绝覆盖。
3. verify：从OSS重新读取真实字节，全量验证长度与摘要。ETag不作SHA256。上传丢回应/409可读回核实，不盲目另建对象。
4. confirm：网络核实在事务外；短PG事务锁定同一intent，重查状态/期限，原子建立file_objects、file_versions并标confirmed。
5. replay：同intent只产生一个稳定版本UUID；并发确认和回应丢失可重放。事务失败回滚全部元数据，保留uploaded供恢复。

原件不可修改；后续编辑必须另建版本。上传成功不是项目采纳，也不是业务依据锁定。
本批不实现Office回调、自动分析或R3的主文件替换政策UI。

## 4. PG增量

保留0004和R1.2物理清单原样；新增0005。
upload_intents新增5个不可变元数据列；file_versions新增不可变upload_intent_id。
新增S+intent FK和唯一键，显式约束确认来源，不把关系藏入JSON。
当前50表719列143 FK、172 CHECK、150 RLS策略。历史元数据可全空兼容原结构；新服务一律填全。
已有逐列UPDATE及protect_row继续保护新列，运行角色不能改。旧合同/Prisma不变。
document.protect_upload以invoker/fixed search_path执行，保护终态和确认回执；新增函数不向PUBLIC开放。
结构守卫核对全部增量的最终catalog和函数正文，不仅检查最后一份DDL。

## 5. 原件读取和下载

read通过PG解析当前S内且intent已confirmed的file_version，取得真实对象引用。
跨租户/工作区/产品、未确认、无效版本都先拒绝，不先请求OSS探测存在性。
下载返回原始字节、名称、MIME、尺寸与摘要；完整校验后交付。
默认attachment、UTF-8 filename、nosniff和private/no-store。HTML/Office不强制转换为PDF。
浏览器阅读器/Office视图由R3接入；R1没有新建重复业务页面。
代理读取有64MiB上限及30秒无数据超时。尚不含multipart/直传、断点续传或HTTP Range。

## 6. 孤儿与故障边界

cleanup使用file.cleanup权限；同S内锁intent，确认文件立即排除。
只有已过期/已封闭intent可永久标abandoned，再在事务外删除独占对象。
删除失败保留封闭记录供重试；不会恢复成可确认状态。
清理过程中仍在途的PUT可能晚到，因此abandoned记录不删除，后续清理可再次删同一对象。
R1提供单记录、可重入清理原语；自动扫描调度/持续重试属R2，不能把它说成已运行的后台服务。
跨网络与PG无分布式事务；采取先记录意图、字节验证、原子确认、封闭补偿。

## 7. 验证与整批出口

59项单元测试；R1.2的30组PG回归；R1.3的24组真实PG+官方SDK本地HTTP协议测试。
包括V4头/私有ACL/禁止覆盖、摘要/长度、并发确认、丢回应、隔离、错误脱敏、回滚、清理竞争和晚到PUT。
本地HTTP协议测试不替代真实OSS。真实验证脚本只从stdin接收受控配置，使用r13-acceptance随机前缀。
它覆盖真实上传/HEAD/原件下载、匿名拒绝、幂等、跨范围和孤儿删除，并清理所有本次合成对象。
首次连接超时是历史记录。用户报告网络恢复后，已通过严格host key校验，以stone成功SSH到100.76.219.48:22；原口令助手旧路径由任务临时包装处理，未修改凭据。
只读核对Jadera的/srv/md0/bidproposal/etc/.env与bidproposal-app容器环境，均无OSS配置项；尚未取得现有OSS访问配置位置，真实OSS仍未执行。
下一步只需已有RAM/STS/配置位置，不要求聊天发送密钥，不创建或扩大权限。未通过前R1保留“真实OSS待验”关口。
R1.1/R1.2用户验收仍待用户；远端CI、Linux/Node22和生产发布另行验证。

## 8. 控制台核查与新增审批

用户已登录OSS并授权检查，明确新增须其审批。现场确认原桶北京/标准LRS/私有/BPA开启，无Bucket Policy或CORS，桶版本未开、默认SSE未设。RAM未发现Jadera专用身份或自定义策略，现有通用程序账号为账号级PowerUserAccess。
已准备仅覆盖r13-acceptance前缀三项对象操作的审批方案：[450](../70-workplan/450-cloud-oss-access-approval.md)。未新建用户/密钥/策略或改桶；正式运行身份及桶级硬化另行处理。

## 9. stable存储授权补充

用户后续已授权专用身份配置并要求stable可用，覆盖上节原“待审批”状态。正式身份`jadera-oss-stable`无控制台登录，正式策略只允许`stable/files/*`的GetObject/PutObject/DeleteObject；验收前缀权限单独临时附加，清理后移除。
对象键和应用隔离不变：正式根前缀后为S与upload UUID及`original`。服务身份拥有产品范围的对象权限，不替代PG和Scope的租户授权。
本人验证后专用用户创建完成；真实OSS链路完成9项检查、清理错误0。worker02正式配置已安全写入600文件，隔离Linux/Node22运行时检查通过。临时策略已回收；worker02正式SDK实测验收前缀、无关前缀与列举权限均403，正式前缀上传/HEAD/原字节与SHA256/禁止覆盖/匿名403及清理8项验收全部通过，stable存储底座可用。
配置位置`/srv/md0/jadera/etc/oss-stable.json`，owner stone、600、父目录700。未来进程组合根以只读secret挂载注入，不能放进前端环境或用生产请求指定远端键。当前旧Web应用仍保留原接线，不把存储验收扩写为新业务服务已部署。
原只读核查证据保留，新实施状态见[stable记录](../40-implementation/assets/r13-oss-stable-setup-2026-12-06.json)。桶配置不变；R2业务接线及生产迁移边界仍保留。

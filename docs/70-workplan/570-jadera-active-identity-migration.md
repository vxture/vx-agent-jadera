# Jadera 在用名称统一与部署身份迁移

2026-12-10（Asia/Shanghai）。用户明确要求彻底消除在用旧名称。此要求承接R4–R5授权，并覆盖此前“商业旧键暂留”的约定；目标名称统一为jadera，保留同一产品/订阅/业务归属，不能另建产品代替改名。现有标书、凭据、已付费响应和可恢复旧桌面不丢失。

## 1. worker02实际盘点

本轮只读实时核对：正式root仍`/srv/md0/bidproposal`，容器`bidproposal-app/db/redis`、网络`bidproposal-net`，数据库`vxturebiz_bidproposal_prod`和角色`bidproposal_svc`；旧镜像仍`ghcr.io/vxture/bidproposal-app:sha-820f543`。`/srv/md0/jadera`只有acceptance及etc/oss-stable.json。`jadera-office-validation`仍从旧root挂载，不算目录迁移完成。发布build.yml仍选择`portals/app/Dockerfile`。

## 2. 唯一目标

| 对象 | 目标 |
| --- | --- |
| 产品代码、OIDC客户代码、C2/C3/Atlas/Runos主体 | jadera；保留已有产品UUID、订阅、订单、工作区和计量历史，核对关联迁移 |
| 正式root、部署及私有配置 | /srv/md0/jadera、deploy/、etc/.env；独立云端配置使用JADERA_CLOUD_* |
| 镜像与运行应用 | ghcr.io/vxture/jadera-app；portals/cloud/Dockerfile；jadera-app |
| 数据库、Redis、Compose及网络 | vxturebiz_jadera_prod、jadera-db、jadera-redis、jadera及jadera-net |
| PostgreSQL角色 | jadera_svc、jadera_domain_owner；保持角色OID/密码/授权边界，不能授予owner权限代替迁移 |
| Office服务与目录 | 平台独立服务，目标入口office.vxture.com。引擎/容器/持久目录不属于Jadera；平台核定独立root，不能迁到/srv/md0/jadera下 |
| CSS、测试身份、健康/审计及当前配置示例 | jadera；新运行时拒绝旧客户端/旧productCode回退 |

旧名字仅允许存在于明确的历史恢复输入、不可变DDL/架构/已验付费证据，以及解释旧→新映射的受控迁移工具。它们不参与新默认运行/发布路径。不能改写旧文件内容、旧id、HMAC派生路径或hash以求文本零命中；旧在线目录应在停写切换并验证后退出在用引用，转为独立恢复副本，最终在用链无旧名称。

## 3. 实施与退出

A 固定实时目录/容器/挂载/角色和发布链盘点；保留源码、原始数据库/文件及凭据受控副本。B 新运行时、测试、配置、Compose、镜像和发布入口统一jadera；发布必须选独立云端镜像，不借改目录继续发布旧runtime。C 通过新增增量迁移重命名数据库角色并核验RLS/所有权/密码不变；0004–0012原字节保留。DDL重放不能重新创建已退役旧角色。D 同一平台产品UUID改代码/OIDC及关联授权、Office登记和回调；客户登录态不代替运营登记权限，不复制订阅或重置凭据。

E 受控准备新的jadera目录与配置；产品绝对路径、DB URL、Redis URL、备份/运维及GitHub DEPLOY_DIR联动核对。Office引擎另由平台受管迁移，Jadera只核对服务接入和资源授权。F 候选隔离环境真实验证登录/C2/C3、文件与租户隔离、Office、任务及恢复，严格拒绝旧名配置。G 生产在既有发布保护下停旧写入、保持唯一写入者、迁移最终快照和产品路径/容器/数据，再切流。已有新写入的回退先保全delta。H 对实际运行进程、挂载、容器、数据库角色、部署文件、平台主体做最终旧名扫描；任何未迁移项明确失败，不能仅改显示名标完成。

跨平台真实登记与生产门禁没满足时，本仓实现可先验证，但不得声称worker02已完成改名。需要运营登录时只要求正常登录，不向用户索取密钥。默认新增AI/解析/转换0，旧额度不重置；本任务属于R4.1/R4.2/R5的承接，不新增总批次。

## 4. 已落实的实现与中断边界

新默认dev/build/start和正式镜像构建入口均选择agent-server + portals/cloud。独立源码、CSS、OIDC/C2/C3主体、DB连接角色、Compose、回退、Office验证路径和配置示例统一jadera。旧源码只参与明确的恢复回归，不进入正式镜像。当前名称守卫扫描在用源码及部署定义，CI必须执行；历史生成器仍对不可变DDL逐字节验算。

0013只在新的受保护DDL入口执行，不在启动时执行。角色用ALTER ROLE保留OID、SCRAM密码、所有权、RLS和授权；用户名绑定的MD5密码拒绝自动改名。平台开通记录的原ID、停用状态、时间和C3序号水位一并保留；同一工作区同时存在新旧主体时整体回滚，禁止自行合并。原业务77表/1184列不变，0004–0012保持原字节。

DDL执行器在应用原文件之前记录started，成功后记applied；只有hash相同且applied才允许跳过。中断或校验值变化都停止，不自动重放。宿主flock防并发；运行中写入者阻止DDL。已有业务schema且无审核过的迁移收据时拒绝执行，不能用新建journal冒充旧库已被验过。部署前必须补齐原库逐文件checksum采用证明或使用已完整核验的新目标库；当前没有擅自采用真实库。journal仅管理员可访问。

## 5. 平台侧改名必须走受控迁移

只读源码核对发现：平台`bff/opera-bff/src/routers/product-catalog.router.ts`的updateProductTx明确对非draft改码返回`CATALOG_CODE_LOCKED`；`oidc-client.router.ts`的patchProductClientTx更新白名单没有client_id。因此普通运营登录/编辑不能完成本次正式产品改名，也不能把产品状态改回草稿绕过门禁。

平台协同实施必须先只读解析现有产品UUID及客户client行UUID，核对没有另一jadera产品/客户端冲突；以同一事务/审核迁移保持产品UUID、client行UUID、订阅/订单/席位/工作区、client secret hash和webhook密钥，联动产品代码、OIDC代码、资源授权、Office登记、回调与计量路由。应显式盘点产品代码/client_id的数据库引用与Redis键；已签发旧aud令牌需要失效或自然收口后重新登录，不能让新运行时兼容旧身份继续写入。原始审计和付费记录只保留历史，不改写签名或body。

这是需要平台自己的受保护变更路径完成的能力，不能在产品仓用SSH直接改平台表来绕过。当前只形成具体依赖与验收条件，没有新增产品、修改平台、轮换凭据或更改生产。产品UUID尚未从权威登记读取，配置明确为null，不以测试UUID替代。

## 6. 当前真实结果与退出条件

本地实际PG16验证覆盖角色/密码/全表数据/RLS、C3原记录与水位、旧客户端/产品代码拒绝，以及DDL新装、重复执行、checksum变化、中断收据、运行中写入者、无采用证明旧库拒绝。Windows仅flock原语由测试替身提供，CI Linux使用真实flock；SQL与权限均真实执行。

worker02只读验收明确失败：3个旧容器仍运行，3个目标容器尚无，Office有5处旧挂载/工作目录引用，目标Compose与私有env尚无，共13项失败。证据在忽略目录`out/r4-evidence/host-identity-acceptance.json`。这不是完成改名；不因源码守卫通过修改productionIdentityMigrated。

生产退出条件仍是：同UUID平台改码完成，候选业务导入/Office/正式转换和订阅全链门禁通过，备份恢复及唯一写入者核验完成，现有production reviewer批准，然后停写切流、迁移产品DB名/路径/容器；平台Office引擎独立迁移并核验接入，最后以实际宿主与平台登记复核0项在用旧名称。总进度仍3个大批次/6个子批次未闭合：R3.2、R3.5、R4.1、R4.2、R5.1、R5.2。

## 7. Office归属修正（2026-12-10）

后续用户决定及执行包见[计划580](580-platform-office-l1-execution-plan.md)：Office是L1第三方共享服务，对所有受信平台产品默认不限额开放；Office接入不再以逐产品profile、用户OBO、商业开通或Jadera商业代码改名为目标前置。本节后文按上一时点保留，冲突处以计划580为准；服务器尚未迁移。

前版把验证实例从旧产品root移到新产品root，仍然把共享能力归到单个智能体，这个设计错误在本节明确修正。实际jadera-office-validation虽有独立容器/网络，但宿主Compose、数据、日志、lib和受控配置挂在/srv/md0/bidproposal/onlyoffice-validation，产品清理会影响引擎。不能只把bidproposal改成jadera后延续此依赖。

Office由平台拥有独立部署根、容器/网络、JWT密钥、引擎缓存/工作目录、日志、升级和备份。正式根路径由平台现有部署规范核定，当前未知即null，不在产品仓猜一个路径实施搬迁。产品目录仅保留Jadera应用/数据库/Redis和产品配置；业务原件/修订/成果继续归产品PG与私有OSS，不能把Office引擎缓存当作业务唯一存储。

Jadera只按平台Office合同以用户OBO创建/读取/续租会话，授权取件并接收保存事实；不部署引擎、不持有fleet JWT密钥、不从本仓自动创建另一实例。旧验证Compose保留为迁移证据；本仓工作流移除deploy入口，检查脚本只读宿主元数据，不再读取DS密钥或自签预览JWT。

真实迁移必须核对共享消费者及当前编辑会话，保留原JWT、数据/缓存、字体、override与配置挂载，按平台受保护流程切换后验证TLS/WebSocket、回调、view/edit/save/续租；产品发布/回退不再控制Office服务。此次修正未移动服务器目录、重启容器或修改平台配置。

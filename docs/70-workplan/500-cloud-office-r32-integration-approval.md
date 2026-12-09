# R3.2 真实 Office 接入审批与平台能力缺口

日期：2026-12-08（Asia/Shanghai）。状态：具体联调方案，尚未执行平台发布、登记或路由变更。承接[设计150](../30-design/150-cloud-file-workspace-r32.md)、[计划490](490-cloud-file-workspace-r32-plan.md)、[实施170](../40-implementation/170-cloud-file-workspace-r32.md)。

## 1. 已查明事实

平台main为67a882812b3878017d63424ff24d9dcce1027635；相对91bb731c仅增加AI05诊断，Office源码不变。[issue756](https://github.com/vxture-platform/vxture-platform/issues/756)的未部署评论不再作为当前部署结论：本轮只读实测session路径401 office_token_invalid，随机不存在路径404，Office路由实际存在。PR777完整迁移/续租、实际部署SHA和原产品profile仍未核实。session router只有create/read/renew/callback，正式转换/force-save合同仍缺失。无付费模型调用。

现有jadera-office-validation容器健康、原生JWT已开启且密钥已配置；保留原密钥与挂载。内网healthcheck和api.js均200，正式https://office.vxture.com对应路径均404，故障已定位到公开入口链路。早期office.ruyin.work返回边缘403且已被正式域名取代，不再把它作为目标。只读证据见[收尾记录](../30-design/assets/r32-office-closeout-2026-12-08.json)；未导出任何密钥或客户数据。

本仓已完成会话协议适配、Office OBO、共享编辑租约、平台事件取件、OOXML核验、R2 Worker恢复和文件CAS。故障fixture与真正ONLYOFFICE分别计证；尚未把任何真实Office用例标记通过。

## 2. 建议批准的变更包

以下顺序不能颠倒。登记使用管理面，不在Jadera里自签原生JWT，不复制Document Server密钥。

| 顺序 | 精确目标与操作 | 校验与回退 |
| --- | --- | --- |
| 1 | 由平台既有运维流程核对实际部署SHA、Office启用配置及正式TLS入口office.vxture.com；按issue755原批准拓扑修复其既有vhost到现有ONLYOFFICE，保留密钥/挂载，不另选端口或新建服务 | 先保存原路由/config指纹；healthcheck及api.js必须200，WebSocket与callback继续限定正式origin。回退原路由并校验旧Jadera业务地址；只有确证缺少所需版本时才另走平台发布审批，不能因旧评论直接重发平台 |
| 2 | 在Opera已有产品目录定位商业代码`bidproposal`对应的原产品UUID；使用现有customer confidential client`bidproposal`、渠道`stable`，不新建另一个Jadera商业身份 | GET `/api/products/{原UUID}/office/stable`记录原revision与registeredDomain；主体验证仍为`usr_<uuid>` customer OBO，aud=office，scope严格tool:office |
| 3 | 用户批准后通过带step-up的PUT同路径登记`enabled=true`，`downloadDomain`严格采用上述已登记域名；当前Jadera公开地址为`jadera.ruyin.work`，以管理面实际返回为准 | 请求带读取到的revision，CAS防覆盖。回退PUT enabled=false并使用新revision；不删除审计，不改产品UUID、套餐或席位 |
| 4 | 按端口登记表在已有批准节点启动独立云端验收候选与隔离PG/Redis，只使用合成文件；不接旧Web业务库 | 使用本批0009空库/升级测试过的DDL。生产0009、旧数据迁移和业务切流仍归R4/R5，不能在本关口偷做 |
| 5 | 需要Document Server从公网抓取合成文件时，在同一已登记域名下增加限定路径`/r32-acceptance/api/jadera/editor-content/`到候选同名入口的临时受控转发（仅移除`/r32-acceptance`前缀） | 候选`JADERA_CLOUD_OFFICE_FETCH_BASE=https://jadera.ruyin.work/r32-acceptance`，按管理面实际域名替换；仅窄用途opaque grant，不放开其他文件API，不转发RP cookie，不改变现有业务首页/项目路由；日志清除grant路径，验收后撤回。具体节点/端口从现有注册表读取，未批准前不占用、不改路由 |
| 6 | 候选配置平台Document Server实际origin及平台callback origin，开启`JADERA_CLOUD_OFFICE_WORKER_ENABLED=true` | public origin只入CSP；凭据留原加密vault，DS key仅在平台。首次可不开Worker，先只读view；随后开启收件测试。关闭开关停止宿主唤醒，PG任务事实保留 |

需要核实平台实际部署、恢复既有Office入口并确认原产品profile；仅缺失或停用时才申请相应登记变更，不预先创建另一套。无需用户提供API协议、AccessKey或密码。用户只在需要时通过正常登录/step-up协助。原产品UUID、registeredDomain和部署版本必须先从受控管理面读取入证；若与当前记录不符，停止该项，更新具体差异后再实施。

## 3. 有界真实验收

合成小DOCX/XLSX/PPTX各浏览一次；DOCX中文/表格编辑一次，结束编辑后等平台status2，下载字节→OOXML/hash→新fileVersion/assetVersion→重新打开；旧原件和旧采用pin不变。复用同一会话越过旧5分钟入场期，按返回lease/deadline续租；虚拟时钟覆盖8小时边界，真实长编辑仅确认续租，不空耗8小时。

Document Server无RP cookie实际抓取、WebSocket/TLS、view/edit缓存隔离、错误主体/跨Scope、退出/撤权后的新抓取与续租、两个Worker竞争及杀进程重启都留证。仅原生引擎成功加载和实际新字节保存才通过J32-17/24/35。status6只保存检查点，不移动编辑基线；不支持的保存行为明确报告。

## 4. 转换契约补齐请求（待授权协调）

需要平台提供经过管理面登记与原用户OBO授权的DOCX→PDF能力，包括：精确入口/输入枚举、不可变输入版本与hash、固定来源抓取、幂等请求、执行/查询状态、超时未知结果、受信下载域/路径和临时URL保留期、输出hash/引擎版本、费用及审计语义。当前session API没有该合同；不能直接使用Document Server fleet key、借旧LibreOffice或猜一个`/convert`路径。

还需核定status2/6事件的临时URL实际保留时间、64事件上限/排序及是否需要消费确认。以上为书面可审需求，本轮未给平台发送issue/comment或其他消息。没有补齐前J32-29/30保持未通过，`file_derivations`只是已建数据承接，不宣称转换功能已可用。

### 正式契约核对清单

以下是平台待补齐/确认的语义要求，不声明平台已有转换入口，也不在Jadera创建第二套平台合同。

| 主题 | 必须核定内容 | 产品侧验收方式 |
| --- | --- | --- |
| 保存事件完整性 | 稳定eventId、重复内容规则、引擎终态/顺序依据、64窗口截断与丢失检测、是否消费确认 | 可辨完整事件集合；多个终态或丢失未知时不选择赢家、不自动移动asset指针 |
| 临时保存文件 | 允许origin/路径、重定向策略、从何时起计的保留时间/最小有效期、过期后是否可重新取件 | 真实URL有界取件；404/410明确失败，已确认候选仍可恢复，无限重试不能弥补合同缺失 |
| 转换授权与范围 | 原产品×stable登记、精确原用户OBO受众/动作、tenant/workspace/member/seat及输入资源ACL | 错主体/产品/工作区/权限拒绝，禁止自签Document Server JWT或借其他能力票据 |
| 转换请求 | 正式入口、允许输入/输出枚举、不可变输入版本/hash、精确取件来源、幂等键与同键改载荷语义 | 相同请求只建一项逻辑操作；不同载荷冲突，不接收模型自报URL或脚本 |
| 转换生命周期 | 执行/查询标识、状态/终态、取消/超时/连接中断、已发请求的未知结果与恢复边界 | 未知结果先查询，缺查询不能盲发第二次；映射到既有R2状态而非浏览器内存任务 |
| 转换输出与审计 | 受信下载域/路径与有效期、输出类型/大小/hash、引擎版本、回执/审计和费用事实 | 全量字节核验后建立fileVersion/derivation，输出继承原Scope/ACL，原Office与旧采用不变 |

[收尾台账](../30-design/assets/r32-closeout-ledger-2026-12-08.json)关联12项外部/部分验收。平台main67a88281仍无正式转换合同；本次只形成可审需求，没有发送issue/comment或跨仓改码。

## 5. 本次审批边界与总路线

用户决定（2026-12-08）：暂不改生产配置，保留待处理。本方案保持未执行；后续“继续R3.2收尾”仅推进现有授权内的本仓事项，不自动解除此决定。本次不再请求相同审批，也不新建产品、登记、安全权限或入口。

建议批准“按平台既有流程恢复office.vxture.com入口，核验原bidproposal产品stable Office登记，仅在缺失/停用时按CAS启用，并进行限定合成文件联调”。临时路径/节点/端口在执行前由现有注册事实补齐；不批准通用匿名下载、密钥下发、真实项目写入或云端业务切流。平台转换补齐涉及另一个产品仓库，需要单独授权协调。

R0/R1完成、R1用户已验收；R2开发/CI通过，AC05真实用户撤权/团队目录、AC19技能信任仍保留；R3.1通过。R3.2本仓开发验证收口，真实Office/转换待上述关口。当前仍为3个总批次/8个子批次：R3.2–R3.5、R4.1–4.2、R5.1–5.2。未完成F不减少计数，D桌面端独立保留。

## 6. 2026-12-09只读复核与平台新承接

平台main推进至bceef8f0b91f124183750e17de7a168db00c7eb8，新增PR783与PR784。Office session router/service/repository与此前67a88281协议源码相同，产品create/read/renew无需另造参数。PR783已提供受管的office.vxture.com传输配置：编辑器资源/WebSocket进入既有Document Server，只有原生签名callback转平台，create/read/renew保留S2S入口，Cookie/Authorization不向DS透传。后续解除暂缓时使用该平台受管配置及其环境审计，不在Jadera复制一套vhost或自行选择端口。

PR784的Jan12跟进迁移仅移除profile_revision历史回填默认值；平台service已显式写入登记代次。应由平台既有流程核验Jan11→Jan12计划、实际迁移/部署SHA后再登记，产品不得替平台补默认值或执行平台DDL。源码存在不表示生产已执行：本日公网healthcheck和api.js仍404，原bidproposal×stable登记未核验，原生引擎仍未验收。

正式转换/force-save接口与保存事件窗口/临时URL保证仍缺；既有第4节清单保持。此复核没有改平台仓库、生产入口/环境/登记/权限，没有发送消息或付费调用。2026-12-08用户暂缓决定仍有效；资料及确切来源见[平台复核](../30-design/assets/r32-platform-recheck-2026-12-09.json)。

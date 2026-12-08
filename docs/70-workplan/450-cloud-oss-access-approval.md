# R1.3 OSS只读配置核查与最小访问审批

日期：2026-12-06（Asia/Shanghai）。用户明确授权检查已登录的阿里云OSS，并要求“如果需要新增，需要我的审批”。
当前状态：专用用户、最小策略、凭据和worker02正式配置已完成；真实OSS+隔离PG链路及worker02 stable最终验收均通过，临时权限已回收。下文第1–5节保留原检查与提案；当前交付以第6节为准。stable对象存储底座可用，业务应用接线按后续重建批次推进。

## 1. 已核对事实

| 检查项 | 现场结果 | 对R1.3的含义 |
| --- | --- | --- |
| 桶 | agent-jadera-stable，华北2北京，标准/本地冗余 | 与已实现适配器region/bucket一致，无需新桶 |
| 原件访问 | ACL私有，阻止公共访问已开启 | 保持；服务器鉴权访问原件 |
| 数据 | 文件列表为空；概览显示0文件、0Byte，统计存在延迟 | 不据统计宣称全业务数据已迁移 |
| Bucket Policy | 列表没有数据 | 无需靠公开桶或临时公共读完成测试 |
| 版本控制 | 未开通 | 保持当前状态；官方PutObject文档说明开启/暂停桶版本控制后forbid-overwrite无效，不能随手开启替代应用不可变版本 |
| 默认服务器端加密 | 无 | 已记录；生产硬化时单独提议SSE-OSS，当前审批不改桶配置 |
| TLS版本限制 | 未设置、全部允许 | SDK已使用HTTPS；最低TLS限制属独立配置变更，当前不修改 |
| CORS | 无规则 | 本批服务器代理上传/下载，不需要浏览器直传CORS |
| 程序用户 | 5个已有用户，无Jadera专用身份 | 不把已登录的主账号浏览器权限当成服务端凭据 |
| 通用程序账号 | power-application-user有账号级PowerUserAccess | 无该账号密钥位置证据，且权限覆盖全账号，不将其接入此测试 |
| 角色/策略 | jadera名称角色搜索无数据；3个自定义策略用途分别为验证码、RUYIN下载发布、DNS | 未发现已有可直接使用的Jadera专用最小策略 |
| worker02身份 | SSH已可用；元数据region/instance/role名称端点不可达。当前阿里云账号ECS仅看到vx-worker-01 | 未证明worker02可绑定ECS实例角色，不能把worker01角色拿来替代 |

浏览器只读核对Bucket概览、权限、加密、CORS、RAM用户/角色/策略；未读取或导出AccessKey。
worker02只读探测元数据角色名称，未请求任何角色凭据正文。元数据不可达不等于证明该主机没有角色。
机器记录：[控制台核查](../40-implementation/assets/r13-oss-console-inspection-2026-12-06.json)。

## 2. 本次建议审批的唯一新增范围

| 对象 | 拟新增内容 |
| --- | --- |
| RAM程序用户 | jadera-oss-r13-test；用途为一次性R1.3真实OSS验收；控制台登录关闭，不加入现有用户组 |
| 自定义RAM策略 | JaderaOssR13Acceptance；只附加到上述测试用户 |
| 资源 | acs:oss:*:*:agent-jadera-stable/r13-acceptance/* |
| 动作 | oss:GetObject（包含HEAD所需读取）、oss:PutObject、oss:DeleteObject |
| 使用位置 | 仅受控服务端验证进程，通过stdin/受控注入提供既有适配器所需凭据；不进入Git、聊天、浏览器前端或证据 |
| 验证结束 | 清理本次随机前缀内合成对象，保留字节/权限/恢复验证报告；停止使用测试凭据，停用/回收凭据按受控管理流程处理 |

可直接审阅的精确策略：[RAM策略JSON](../30-design/assets/r13-oss-test-policy-2026-12-06.json)。
该策略没有桶级管理、列举所有桶、修改ACL/Policy/CORS/加密配置、其他桶或生产文件前缀权限。
这次授权覆盖的是测试前缀对象读写和删除；任何正式运行前缀或生产接线须另行审批。
本次不建议新增第二个桶、不用主账号或通用全权限账号运行验证、不创建KMS资源。

## 3. 凭据与实施顺序

1. 用户批准上述精确身份/策略后，创建专用用户和策略并附加；检查实际已授权内容与JSON一致。
2. 如果使用AccessKey，创建/保管凭据环节由用户在控制台接管；不要求把凭据粘贴到聊天，不打印凭据或截图存档。
3. 把凭据注入受控测试进程：验证程序只接受stdin配置，不借生产数据库，不保存到仓库。长期身份/轮换和正式运行接线另作设计。
4. 只在随机r13-acceptance前缀执行现有真实OSS+本地合成PG链路；校验实际字节/摘要、匿名拒绝、幂等、跨范围和清理。
5. 确认所有本次合成对象清理，记录原始请求关联和测试结果，更新R1整批出口。测试成功不自动代表用户验收、迁移或上线批准。

当前停在步骤1之前。没有使用主账号浏览器会话生成临时凭据或执行已暂停的真实测试。

## 4. 当前保留配置

ACL私有、阻止公共访问、标准/本地冗余、桶版本控制关闭、无CORS继续保持。
默认SSE-OSS与TLS1.2+等桶级硬化另行给出具体变更，不混入本次测试身份审批。
现有R1.3本地59单元/30数据/24文件组通过的证据保留；本次只新增检查和审批材料，不重跑未变更的软件测试。

## 5. 官方依据

- [基于RAM Policy控制OSS的访问权限](https://help.aliyun.com/zh/oss/user-guide/access-control-base-on-ram-policy)：SDK访问与控制台所需权限不同；对象前缀Resource可精确授权，不需为SDK测试附带ListBuckets/GetBucketInfo。
- [PutObject](https://help.aliyun.com/zh/oss/developer-reference/putobject)：权限要求为oss:PutObject；本次不使用tagging/KMS，不需对应附加权限；支持指定private对象ACL和禁止覆盖头。桶版本开启/暂停时，禁止覆盖头无效。

## 6. 后续授权：stable对象存储可用

用户后续明确授权：“同意，授权你来配置用户，测试作为过程，最终需要stable环境可用。”该授权覆盖专用身份、对象权限及受控服务端配置，不再将一次性测试账号作为最终交付。

| 对象 | 最终目标 / 实际状态 |
| --- | --- |
| 服务身份 | `jadera-oss-stable`，显示名称“Jadera stable 对象存储服务”；无控制台登录，不加入通用权限组。本人验证后已确认创建成功 |
| 正式策略 | `JaderaOssStableObjects`；GetObject / PutObject / DeleteObject仅覆盖`agent-jadera-stable/stable/files/*`；[精确JSON](../30-design/assets/r13-oss-stable-policy-2026-12-06.json)已创建并附加 |
| 验收权限 | `JaderaOssR13Acceptance`只覆盖`r13-acceptance/*`。真实验收通过、对象清理完成；本人验证后已解绑，worker02实测该前缀HEAD返回403 |
| 服务配置 | worker02：`/srv/md0/jadera/etc/oss-stable.json`，owner stone / 600，父目录700。桶`agent-jadera-stable`、region`oss-cn-beijing`、正式根前缀`stable/files/`。配置与专用凭据已注入，不进入Git/聊天/前端或验证证据 |
| 桶设置 | 保持私有/BPA开启；不增加CORS或改ACL、版本控制、桶策略、加密、TLS配置 |
| 真实链路验收 | 现有脚本在随机验收前缀检查实际字节、HEAD、匿名拒绝、PG确认幂等、跨租户拒绝、孤儿清理；完成后再从worker02验证正式配置可访问正式前缀中的独立合成对象，并清理它们 |
| 最终交付条件 | 用户/策略/凭据确实生效、真实OSS链路通过、worker02正式配置可用、测试授权回收、证据与详细设计更新。单独创建用户或本地测试通过不代表stable可用 |

正式对象键为`stable/files/{tenantId}/{workspaceId}/{productId}/{uploadId}/original`，沿用已实现的服务端Scope校验和PG权限检查。专用服务身份覆盖产品租户空间，不能替代应用对各租户的隔离。无ListBuckets/ListObjects、桶配置或其他桶权限。

当前无存储配置阻塞。第二次本人验证后，控制台只保留`JaderaOssStableObjects`；worker02正式SDK实测验收前缀、无关前缀与列举均403，证明回收已生效。正式前缀真实上传/HEAD/读取/SHA256/禁止覆盖/匿名拒绝与合成对象清理全部通过。

本轮明确扩展的是stable对象存储接入。R1候选默认进程仍不自动装配生产依赖；身份、业务路由、任务调度及生产数据迁移仍按原后续批次执行，不把存储可用解释为新架构整体上线。

### stable验收实施登记

本人验证后已确认用户创建完成；两个自定义策略创建并附加均成功，专用AccessKey已生成。凭据通过控制台CSV下载进入受控进程，模型输出不含凭据值；本机备份采用当前Windows用户DPAPI加密，访问ACL仅本人。
真实OSS+隔离PG链路已通过，9项检查、匿名403、cleanupErrors=0，证据先保留于ignored out/r13-evidence/real-oss.json。
下一步实施显式`verify-oss-stable.mjs`入口，凭据只从stdin接收，严格固定bucket/region/正式前缀；验证随机合成对象真实字节、私有不可覆盖、清理、桶列举拒绝、其他前缀拒绝以及验收权限已回收。
该工具使用现有候选Scope/OSS模块和官方SDK，未添加运行时依赖，不提供业务路由或自动调度。worker02使用现有本机镜像的Node22运行隔离容器，无生产环境变量、无数据库挂载、只读程序和600配置挂载；不修改运行中的Web容器。
服务配置目标位置`/srv/md0/jadera/etc/oss-stable.json`，仅存储配置及专用凭据，权限600、目录700；通过严格host key SSH的stdin原子写入，不把密钥放在命令参数或终端输出。

worker02配置实际写入及600权限已核实；本机CSV明文下载已删除，保留DPAPI加密备份。验证运行时已传至`/srv/md0/jadera/acceptance/r13-20261206/runtime`；Linux/Node22.23.5在无网络隔离容器中完成语法与OSS/Scope依赖加载。随后只读挂载专用OSS配置，以无额外能力、无PG/旧业务数据挂载的临时容器完成最终联网验收。生产容器未重启。

最终证据：[9项真实文件链路](../40-implementation/assets/r13-real-oss-2026-12-06.json)、[8项worker02 stable验收](../40-implementation/assets/r13-stable-oss-worker02-2026-12-06.json)、[配置与授权终态](../40-implementation/assets/r13-oss-stable-setup-2026-12-06.json)。两次清理错误均0，付费AI调用0，生产PG操作0。正式配置不是旧Web应用已经改用OSS的证据；后续业务接线须使用此受控配置，不能回到桌面目录或SQLite。

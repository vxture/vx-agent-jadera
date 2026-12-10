# Jadera 部署目录隔离与共享 Office 承接

2026-12-10（Asia/Shanghai）。最新用户要求先修正 Jadera 部署目录，彻底与 Office、RUYIN 的部署归属分开，完成后对接所有产品共享的 Office。承接计划570、580及既有R4–R5授权，不新增总批次。

## 1. 已完成与现场事实

Office独立迁移已实际完成：平台PR791合入c4aad782，人工production审批run48491005288通过，prepare/apply/verify均成功。活动根/srv/md0/office，容器office-documentserver，网络office-net；原镜像、JWT、监听、字体及资源限制保留。公网healthcheck与editor API均200。旧Office容器停止、旧目录仅作恢复。计划580中的“待审批、服务器写入0”是此前时点，已被本记录取代。

Jadera仍在/srv/md0/bidproposal，三个旧容器与网络、原11表PG和加密workbench仍在用。目标/srv/md0/jadera已有acceptance及etc/oss-stable.json，必须保留。只读任务盘点73条均终态，无进行中任务；维护前再次检查。

## 2. 本次有界迁移

| 项目 | 操作与验收 |
| --- | --- |
| 部署目录 | /srv/md0/jadera/deploy；私有配置etc；PG、Redis、workbench均在data下；保留目标既有文件 |
| 运行归属 | jadera-app/db/redis，独立jadera-net；活动挂载无旧产品root、Office或RUYIN路径 |
| 业务连续 | 精确复用当前三个镜像及业务参数；只调整内部DB/Redis主机名；不升级业务、重跑AI、变更产品UUID/OIDC/DB角色或加密派生相对路径 |
| 安全备份 | 原始配置/inspect留宿主私有备份；PG逻辑备份并真实恢复到临时隔离PG核对表行；应用先停、Redis持久化、PG正常停，再复制并逐文件校验；保留停止的原容器 |
| 唯一写入 | flock与阶段收据；启动顺序PG、Redis、app；旧容器禁自动重启；核对无共享data写入者 |
| 回退 | 停止新app及存储，将新data校验同步回原路径，确认保全delta后才重启旧容器；不能回放旧快照覆盖新增业务 |
| 共享Office | 维护前后核对Office容器ID/镜像/挂载/入口一致；Jadera维护不控制Office生命周期 |

此阶段是部署目录隔离，不是独立云端业务切换。当前镜像内部仍含旧运行库；完整移除RUYIN/SQLite依赖由计划550/560中的独立云端镜像、业务导入、身份和回退验收完成，不能把改目录称为全部完成。原始桌面、不可变DDL和已付费检查点保留。

## 3. 发布和验证

维护脚本、故障/恢复测试及生产人工审批工作流形成单独最小PR，基于当前正式main，不合并未收口PR97。五项组织检查及专项测试通过后合入，dispatch绑定准确main SHA、脚本SHA及现场指纹。遵守现有production required reviewer；不自审、不借SSH绕过。

维护验收包括原镜像/凭据/端口不变、PG恢复行数一致、原文件hash一致、任务仍可读且未重启、唯一写入者、容器健康、公网登录页及Office入口。真实用户操作仅在正常登录后只读检查，付费AI/解析/转换新增0。GitHub部署变量和后续发布入口必须核对，防止下一次发布写回旧目录；完整新云端切换仍执行原门禁。

## 4. 下一步Office适配

目录迁移实际通过后，基于最新平台main的POST /platform/office/sessions及POST callback合同适配独立agent-server。平台已删除Office套餐/席位/profile和旧read/renew；保留customer OBO来源保护，以当前源码为准，不重新发明授权策略。产品负责文件ACL、租户隔离、只读原件、CAS修订、保存幂等和持久恢复；共享服务不归Jadera、不在产品内安装引擎或持有其JWT密钥。

先补本地合同与重放测试，明确签名保存投递/产品持久回执，再做批准范围内的真实联调。沿用旧预算：新增Atlas/Runos/解析/转换0，不因接口适配重置额度。剩余仍3个大批次/6个子批次：R3.2、R3.5、R4.1、R4.2、R5.1、R5.2；此处完成不自动关闭它们。

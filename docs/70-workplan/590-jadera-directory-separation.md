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

## 5. 执行准备验收

PR99已合入main 5446ad948c5157d10773bbbe14f7056710aae810。准确候选756c449的完整CI48496777358、浏览器交互/下载回归、Sonar、安全扫描均通过；21项Linux故障/恢复测试及真实PG隔离恢复通过，原行数不变而内容变化也能识别。宿主Compose只读解析12项匹配，Jadera与共享Office入口均200。付费AI/解析/转换新增0。

维护run48497615188已在准确main再次通过专项及真实PG恢复测试，目前等待production人工批准。现场指纹d6f6c579708ea023e951f0fc002c231dcd06976ea166bed806dabf1b810f3bda；脚本SHA256为0cecee1ed089acc1b9b4c914cc1a55b1a9ccce8ab2e3a3f0daf9c89251e4bf44。Jadera本轮服务器写入0，源容器未停止、目标数据未迁入，不能标迁移完成。合入后的main完整CI还会再次执行；受控执行器要求五项准确main检查均成功及人工审批收据有效，才允许prepare/apply/verify。

忽略目录out/jadera-directory/execution-handoff.json保存准确执行入口及恢复操作。批准后执行器先核对run/reviewer/准确脚本hash，再在宿主执行；成功后同步现有DEPLOY_DIR秘密作用域的非凭据路径值。失败依据私有phase恢复，保全delta后才恢复原writer。没有自审production，没有发布独立云端业务镜像，Office适配仍是目录验收后的下一项。

## 6. 生产目录迁移已实际完成

owner stonesmoker已批准run48497615188；准确main完整CI48497583253、Sonar、维护专项均成功。已执行审批绑定脚本的prepare、apply、verify，不是只完成PR或配置准备。

活动根/srv/md0/jadera；jadera-app、jadera-db、jadera-redis均运行于jadera-net，三个持久挂载分别为data/workbench、data/db、data/redis，Compose位于deploy/docker-compose.yml。全部活动容器的旧产品root挂载扫描0项。production作用域现有DEPLOY_DIR已同步/srv/md0/jadera/deploy，迁移标记阻止未经云端切换验收的新镜像发布。旧容器已停止并禁自动重启，保留为jadera-recovery-*，旧目录只作恢复，不删除。

真实PG逻辑备份恢复核对11表/10行及全部行内容hash；停写后的PG1336个、Redis6个、workbench126个文件/目录对象复制校验一致。8个加密资料库可读，73条任务仍为66完成、4失败、3取消，无活跃任务、无重算。原应用/PG/Redis镜像、密钥和业务身份保留，只有DB/Redis内部主机名调整。

Office原容器ID、镜像及挂载指纹不变，仍独立于/srv/md0/office。迁移后Jadera内部首页/health均200，公网/api/health为200，首页307跳正常登录。Cloudflare探测出现个别连接建立前超时，两个公网IPv4的首页均取得307；该网络波动单独记入证据，不误报应用错误，也未改DNS/入口。Office公网health及editor API均200。本次未执行登录后业务编辑、AI、解析或转换。

执行收据、挂载清单、入口探测及部署路径收据位于out/jadera-directory，另有D盘独立副本。目录隔离已完成；独立云端运行库替换、商业身份迁移、历史业务导入以及共享Office新合同保存联调仍按既有主线验收，不因改目录而计作完成。下一步实施边界详见[计划600](600-jadera-shared-office-adaptation.md)。

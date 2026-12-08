# R1.3 文件基础及R1整合验证

日期：2026-12-06（Asia/Shanghai）。用户批准“继续推进R1.3，整体完成R1批次”。
实施基线5b77adaa5889db9e5513e7b7f2d5980f84fa83e5，分支codex/jadera-r13-object-foundation。
沿用现有检出；无新worktree，无主检出/桌面备份/生产配置改动。
状态：本地实施和整合测试、真实OSS+隔离PG链路、worker02 stable最终验收均通过。专用身份、最小策略、凭据及worker02 stable配置已建立，临时验收权限已回收并实测拒绝。用户已明确R1整批验收通过，见[验收130](130-cloud-foundation-r1-acceptance.md)；R2.1仅规划待审批。

## 1. 交付

| 板块 | 已实施 |
| --- | --- |
| OSS适配器 | 官方SDK6.23.0，V4/HTTPS、固定S对象键、私有不可覆盖PUT、GET流、HEAD、DELETE；逐操作Scope校验 |
| 上传和PG | prepare/upload/confirm；64MiB有界字节校验、15分钟intent；确认先验真实字节、后短事务锁定，版本事实原子落库 |
| 不可变版本 | 稳定intent/版本关联；上传不等于确认；无跨租户去重；重复/并发确认只一个版本 |
| 原件下载 | PG范围校验先于OSS，原始字节与摘要核对、安全下载名、nosniff/no-store |
| 孤儿 | 封闭过期intent后删除；确认不删除；失败/晚到PUT支持后续幂等清理；本批不启动扫描调度 |
| SQL/守卫 | 新0005与单独R1.3模型；50表719列143FK/172CHECK；保留0004/R1.2模型/旧ORM；守卫检查最终叠加catalog |
| 上传终态 | 新invoker触发器拒绝终态重开和无版本回执确认；函数固定search_path、无PUBLIC执行权限 |
| 构建和CI | 独立锁/107包审查闭包；候选数据库套件顺序运行30+24组；CI保留两套证据，五个必需上下文名称不变 |
| 真实验证入口 | verify-oss-live.mjs从stdin接收配置、随机测试前缀、真实字节/匿名拒绝/幂等/清理；未执行成功不标完成 |

详细设计：[100](../30-design/100-cloud-files-r13.md)，任务：[440](../70-workplan/440-cloud-files-r13-plan.md)。
当前物理模型：[R1.3 model](../30-design/assets/r13-physical-model-2026-12-06.json)。

## 2. 验证结果与边界

Windows Node24.20、pnpm10.30.3、官方便携PG16.11。本次两个独占临时实例按顺序启动/清理，无系统服务。
59项单元测试通过；30组数据回归及24组文件验收通过（Node含父容器报告56项），无skip。
所有50表继续完成跨范围反例，143个FK逐项反例；实际普通服务角色、故障连接和catalog变异保留。
官方SDK在本地HTTP服务中实际编码V4请求，测试确认private ACL与forbid-overwrite头、原字节和错误路径。
本地fixture没有云端签名认证权威，因此不能据此宣称真实OSS已通过。
冻结offline安装/type-check/build、pnpm audit无已知漏洞；远端OSV/CI未运行。
无模型请求、付费AI或实际标书处理；默认main的ready=false/scheduler=disabled符合未接线边界。

## 3. 实施中修正

测试身份fixture原固定请求project.read，文件权限测试被正确拒绝；改为按该合成grant的首项动作签发。
真实DDL新增0005后，原固定7份DDL用例更新为8份；R1.2字段/FK检查转为按当前审查模型计数。
SDK HEAD类型声明将header视作空对象，读取前显式缩窄到unknown字典并验证长度格式/安全整数。
新metadata与receipt列不扩写旧0004，避免改写已经交付的物理合同和R1.2证据。

## 4. 唯一当前外部阻塞

首次按既有部署文档/known_hosts连接worker02超时。用户报告网络恢复后，已以stone成功连接100.76.219.48:22。
原口令助手引用旧路径；以任务临时包装调用同一口令文件，未修改原助手/密钥/凭据。
只读核对/srv/md0/bidproposal/etc/.env和bidproposal-app容器环境，均无OSS配置项。已请求现有RAM/STS或配置管理位置，仅请求位置。
没有输出密钥值，没有生产PG访问、服务重启、配置修改或bucket策略改动；真实OSS合成前缀测试仍未开始。
复核证据：[SSH及配置入口](assets/r13-access-recheck-2026-12-06.json)。

## 5. R1整批台账

| 子批次 | 技术状态 | 验收 |
| --- | --- | --- |
| R1.0 核定 | 已完成 | 原委托走查通过 |
| R1.1 独立骨架 | 原技术走查通过，本次构建/启停继续回归 | 用户整批验收通过 |
| R1.2 PG和隔离 | 原本地交付保留，本次新模型叠加回归通过 | 用户整批验收通过 |
| R1.3 文件基础 | 本地/真实OSS/worker02 stable验收通过；临时权限回收完成 | 用户整批验收通过 |
| R1 整体 | 技术底座交付齐备，真实存储出口已关闭 | 用户验收通过；业务接线/迁移/发布另行推进 |

不启动R2或生产迁移/发布。所有原架构、桌面、R1.1/R1.2历史证据继续保留。

## 6. 连接重试结果

2026-12-06用户报告内外网恢复并要求重试。SSH连接和认证已通过；阻塞从网络不可达到现有OSS配置位置未确认，不能继续按旧原因汇报。已完成所有不依赖该配置的本地工作，无需重新批准R1.3。

## 7. 阿里云已登录控制台检查

北京桶agent-jadera-stable已确认：私有/BPA开启、标准LRS，文件列表为空；Bucket Policy和CORS无数据，桶版本关闭、默认SSE无、TLS未额外限制。
未找到Jadera专用程序身份；通用账号有PowerUserAccess。只读检查及具体新增方案：[450审批](../70-workplan/450-cloud-oss-access-approval.md)，[现场证据](assets/r13-oss-console-inspection-2026-12-06.json)。
用户本条要求新增须审批，因此停在新建测试用户/策略之前；不使用主账号浏览器权限代替SDK服务端身份。现有代码和测试未变更，不重复运行软件套件。

## 8. stable配置授权与当前进度

用户后续批准配置用户，并明确测试是过程，最终需要stable可用。按[450第6节](../70-workplan/450-cloud-oss-access-approval.md#6-后续授权stable对象存储可用)调整最终交付目标：`jadera-oss-stable`正式服务身份、`stable/files/`正式前缀、独立临时验收策略、worker02受控配置及真实验证。
已在控制台填写并提交用户创建，无控制台登录、未请求同时生成AccessKey。阿里云随后弹出手机号/扫脸本人验证；不能确认用户创建成功。没有创建/附加策略，没有生成或读取密钥，没有安装服务端配置、运行真实OSS或重启服务。
正式最小策略JSON与[本次状态证据](assets/r13-oss-stable-setup-2026-12-06.json)已保存。需本人完成验证，核实用户状态后继续原授权，不重新要求批准同一配置范围。

后续用户回复“已验证”，已确认创建完成；正式/验收两项自定义策略绑定成功。AccessKey生成后由受控进程消费CSV，敏感值未打印。本机备份经DPAPI加密、ACL仅本人，原CSV下载已删除；worker02`/srv/md0/jadera/etc/oss-stable.json`以600写入，父目录700。未改生产Web容器或重启。
真实OSS脚本已通过9项检查：V4私有上传、HEAD、禁止覆盖重试、PG确认幂等、精确字节与SHA256、跨租户先拒绝、匿名403、确认原件不清理、孤儿删除幂等；所有合成对象已删除，cleanupErrors=0。证据：[真实OSS](assets/r13-real-oss-2026-12-06.json)。
新增显式`verify-oss-stable.mjs`，验证正式前缀字节与禁止覆盖、匿名拒绝、清理以及验收前缀/其他前缀/列举权限拒绝。第二次本人验证后已确认控制台只保留正式策略，worker02隔离Linux/Node22.23.5容器完成8项联网最终验收，status=passed、cleanupErrors=0。证据：[worker02正式验收](assets/r13-stable-oss-worker02-2026-12-06.json)。
stable对象存储配置可用，后续组合根可读取受控配置；当前旧Web应用未切换，生产数据库未操作，生产服务未重启，无模型调用。测试入口接受显式stdin，不提供自动生产任务。远端CI/完整Linux业务回归仍未执行。

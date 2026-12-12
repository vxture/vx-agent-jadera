# R1.2 PostgreSQL 数据底座与隔离：实施及验证

日期：2026-12-06（Asia/Shanghai）。基线：770460a25118b869533d21da43bc74081a856aad。
工作分支：codex/jadera-r12-data-foundation，沿用既有明确检出。
用户明确批准“实施 R1.2：PostgreSQL 模型与租户隔离”。
状态：本地实施与验证完成，待用户验收；R1.1 用户系统性验收仍保持待办。
没有发布或生产数据操作；R1.3/R2/R3 未开始。

## 1. 实际交付

| 范围 | 已实施 | 明确边界 |
| --- | --- | --- |
| 物理模型 | proposal/document/execution 三领域，50表、713列、142复合FK、171 CHECK、150 RLS策略 | 不复制平台身份/订阅/配额；外部平台引用无虚假跨库FK |
| 结构增量 | 0004_jadera_data_foundation.sql，自包含创建/约束/索引/RLS/授权/列锁 | 00/97/98及旧增量未改，未执行生产db-init |
| 引用与权限 | S=(tenant,workspace,product)、同项目/版本/实体候选键；FORCE RLS、非owner运行角色、逐列UPDATE、历史拒绝改删 | RLS防遗漏过滤；GUC不是认证机制，可信服务/SQL边界仍必要 |
| 数据库不变量 | 不可变历史/锚点、主文件sticky lock、fence不可回退、撤权不可恢复；完整头指针/引用约束 | 需求覆盖、业务采纳、图防环、调度与续权策略仍由后续控制器实现 |
| 事务适配器 | 显式pg配置，UUID/Scope与动作校验、SET LOCAL、受控句柄、短事务、连接池复用、坏连接销毁、错误脱敏 | 不从默认进程读取连接并自动接线；不执行外部网络任务 |
| Repository基础 | 参数化项目创建/读取/重命名；expectedRevision CAS；主体/操作/键/请求hash绑定的命令回执 | 用于验证通用持久原语，不替换现有Web/API或完整项目业务 |
| 结构守卫 | 实际catalog检查列/类型/default/identity、键/FK/CHECK/索引、策略/角色/权限/触发器及函数正文 | 根静态检查只报告所有权目录；真实PG套件为必需验证 |
| 旧ORM | 11个模型、67列物理映射/类型/可空/default/主键/unique/声明索引对照 | 旧客户端保持不变；新50表逐项登记raw-pg，不为此引入ORM |
| CI/依赖 | 增加独立候选构建、PG16临时服务及数据库测试；audit与每日watcher覆盖候选锁 | 五个required context名字保留；未推送，远端CI/Linux实际执行未宣称通过 |

物理字段/键/权限清单：[r12-physical-model](../30-design/assets/r12-physical-model-2026-12-06.json)。
机器证据：[R1.2 verification](assets/r12-data-foundation-verification-2026-12-06.json)。
页面：[R1.2 实施与验证](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/data-implementation-r12.html)。
原规划：[430](../70-workplan/430-cloud-data-r12-plan.md)、[90](../30-design/90-cloud-data-isolation.md)。

## 2. 文件与接口变化

- agent-server/src/persistence/postgres.ts：受信组合根显式提供连接，运行时检查非特权bidproposal_svc；事务局部范围、数据库超时、COMMIT结果核实、失败回滚/连接销毁。
- session.ts：进程内WeakMap绑定事务句柄与PoolClient；Repository只能调用预登记语句，结束/复制/错误动作上下文拒绝。没有请求可传入的任意SQL接口。
- projects.ts：参数化示例持久原语，int8以十进制字符串读写，命令在await前分离快照，同幂等键不同请求hash拒绝。
- errors.ts：增加固定中文PERSISTENCE_FAILED与TRANSACTION_INVALID，不原样输出SQL错误、密码或表/参数内容；不暗示外部付费操作可自动重试。
- scripts与test-support：物理目录、DDL顺序、真实catalog/旧ORM检查；真实隔离PG启动/目标保护、合成全表夹具、30组SQL验收和故障注入。
- scripts/guardrails/check-data-architecture.mjs：保留原导出供旧测试使用；缺文件不再skip成功，新raw-pg表逐项对照。真实语义验证由CI必需PG套件完成。
- agent-server/scripts/generate-data-ddl.py：开发期确定性重现与--check；--write须明确指定。最终SQL经审查仍是执行权威，运行入口不调用生成器或迁移。

既有PersistencePort/TransactionContext的接口形状保留；事务上下文的可用性通过进程内签发/作废控制。新后台接口不是wire API，没有改现有服务路由。

## 3. 实际测试环境

Windows、Node24.20.0、pnpm10.30.3、PostgreSQL16.11。使用EDB官方Windows二进制ZIP，在任务ignored目录解压，SHA-256与下载来源保存在独立证据。测试每次创建独占OS临时数据目录、随机密码和loopback临时端口，不安装系统服务。

使用r12_admin初始化独立测试实例，新建jadera_r12_test_*数据库；实际隔离/写入反例使用独立bidproposal_svc连接。实例/数据库正常关闭清理，最终检查没有该测试PostgreSQL进程。测试使用合成UUID与文本，未读取真实标书或生产连接。

CI配置用独占postgres:16.11-alpine临时服务。外部测试入口须明确R12_TEST_ADMIN_URL、R12_TEST_INSTANCE_OWNED=true，校验loopback/端口/用户/测试库名，避免固定测试角色影响共享实例。无入口则失败，不借DATABASE_URL或静默跳过。

## 4. 已运行的验证

| 验证 | 结果 |
| --- | --- |
| 独立冻结offline安装、严格type-check和build | 通过；9 JS + 9声明，pg为唯一直接运行依赖 |
| 候选单元/边界/守卫/产物测试 | 54通过，0失败/取消/跳过 |
| 实际PG16数据库套件 | DB01–DB30全部通过，Node报告31项（含1个父容器），0失败/取消/跳过 |
| 初建/升级/重放 | 按实际00→97→98→0001–0004顺序；空库与旧结构升级的约束语义一致；旧合成合同记录保留 |
| 隔离与不可变 | 50表逐表覆盖3种单独范围变化，共150次跨范围读取/150次非法插入；50表缺范围读取/漏WHERE读取/硬删除拒绝、全部可变表漏WHERE更新受RLS；个人org=null、项目FK、历史/锚点/主文件锁通过 |
| 逐FK反例 | 从实际catalog取出全部142个FK定义，在回滚隔离schema中逐项检验合法/空引用与完整非空非法引用，要求命中指定FK；运行角色与多约束组合另行实测 |
| 并发/恢复基础 | 两真实连接同修订只一个提交；同请求回执重放、异请求冲突；pool.max=1范围切换、SQL回滚和已结束句柄拒绝 |
| 真实断连 | 管理员终止测试backend，适配器拒绝当前操作并销毁坏连接，后续新连接正常；回滚失败另有受控注入 |
| 精度与日志 | 超2^53修订精确读写；JSON内容尺寸/类型/引用分支校验；输出不含SQL敏感细节或测试密码 |
| 守卫变异 | 列type/null/default/identity、FK/CHECK/索引、RLS/FORCE、角色/列/表/函数/sequence授权与函数正文变异均拒绝 |
| 旧ORM | 11模型/67列，映射、数据库默认、唯一键与声明索引实际对照；关系字段排除与未知语法失败测试 |
| 依赖咨询 | 本轮pnpm audit 0已知漏洞；不替代未来远端OSV required audit |

当前334个索引含主键/候选唯一键与FK/读取索引。已移除76个可被现有唯一键前缀覆盖的重复索引；保留约束必要候选键。性能阈值、真实业务数据规模与负载应在后续实际查询批次测量，不用空库测试宣称容量。

完整测试日志、便携运行时来源/摘要、静态验证和Git/独立备份随证据保存；不提交二进制、测试数据库或依赖目录。

## 5. 实施中修正与证据限制

首次PG测试夹具的祖先外键值未同步，实际FK拒绝后修正夹具，未放松约束。Windows pg_ctl子进程管道及清理顺序曾导致测试关闭问题，改为独立日志/关闭连接后停库；最终完整测试重新通过。一次新增输入缺失反例匹配了错误的具体消息，修正测试匹配范围后重跑通过。逐FK测试曾被主文件唯一性及关联CHECK提前拦截，改为使用事务内独立schema复制列/CHECK并逐项加载实际FK定义，保留真实运行角色的组合测试；不把命中其他约束当作该FK通过。

依赖闭包守卫适配pg的package exports，并精确锁定18个实际构建/类型/运行包；不是把外部依赖检查改成任意通行。默认main仍可在无node_modules时空闲启停；实际存储适配器需要已安装的审查依赖。

本地未执行Node22/Linux/Docker镜像或GitHub远端CI。CI定义已接线、required context与SCA一致性已本地检查，不将配置存在说成远端通过。真实平台身份撤权、OSS、Atlas/Runos、Office及业务六环节仍是后续验收。原规划DB30的用户验收部分仍待用户，数据库套件同名用例只验证最终catalog，不伪造用户已验收。

## 6. 审批与下一步

A–F本地实施/证据收口完成，交用户系统性验收；R1.1的用户验收状态不变。无push/PR/合并/tag/db-init/服务切换/生产数据操作或模型费用。
下一建议为R1.3对象存储与文件访问的详细计划及明确测试bucket/prefix，不自动实施。

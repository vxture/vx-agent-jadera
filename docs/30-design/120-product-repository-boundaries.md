# RUYIN 与 Jadera：独立产品、项目和仓库边界

日期：2026-12-08（Asia/Shanghai）。用户再次明确：“ruyin和jadera，是两个产品、两个项目、两个仓库”。本条细化既有架构70中的边界，修正活动入口与检查，不启动R2.2或生产迁移。

## 1. 唯一身份

| 项目 | Jadera | RUYIN |
| --- | --- | --- |
| 产品定位 | 独立标书智能体，当前重建独立云端服务 | 独立桌面Harness，承载多个智能体和产品包 |
| GitHub | vxture/vx-agent-jadera，id1358124765 | vxture/vxture-ruyin，id1256016800 |
| 主目录 | D:/MyWebSite/vxtureagents/vx-agent-jadera | D:/MyWebSite/vxture/vxture-ruyin |
| 本聊天授权的工作副本 | C:/Users/stonesomker/.codex/worktrees/bid-shared-runtime/vxture-ruyin | 无；该名字相似的目录实际属于Jadera |
| 当前目标代码 | agent-server独立候选 | RUYIN仓库的apps/packages |
| 发布 | Jadera服务镜像与受保护生产发布 | RUYIN安装器、更新源和产品包分发 |
| 数据与后台 | 自有PostgreSQL、私有OSS、持久任务和租户隔离 | 自有宿主运行环境，不充当Jadera云端数据库/调度器 |

Git远端、Git顶层和包元数据共同核定当前仓库。目录叶子名、聊天所在默认目录或其他项目的AGENTS文件不能把Jadera操作导向RUYIN。每次命令使用明确工作目录。
平台仓库为D:/MyWebSite/vxture/vxture-platform，提供组织规范与既有公共服务；它也不是这两个产品的主检出。

## 2. 运行与商业边界

Jadera通过Vxture订阅和身份体系获得产品能力，通过Atlas/Runos消费AI与工具；后续Karda另批接入。Jadera业务规则、用户数据、任务状态和产物由Jadera拥有。云端独立构建和运行不依赖RUYIN包、源码、daemon、Bridge或SQLite。
Jadera未来桌面客户端仍属于Jadera这一产品，沿用其产品身份、订阅与业务验收，单独适配和发布；RUYIN作为可选独立宿主不因此变成Jadera的另一名称、同一项目或云端运行时。
现有bidproposal身份键在受控迁移前仍表示Jadera这一既有商业产品，不表示RUYIN。jadera.ruyin.work是服务域名，不能据域名归属推导产品合并。

## 3. 现有代码的事实与处理

agent-server是R1/R2.1交付的独立候选，只有pg与ali-oss两个运行依赖，现有源码/编译产物和完整依赖闭包的守卫拒绝RUYIN、SQLite及LibreOffice。默认调度仍未接生产。
portals/app、portals/packages/workbench和portals/desktop保留旧部署/桌面实现，其中仍存在RUYIN包依赖。它们是有备份、有迁移任务的历史实现，不能写成独立云端目标已经全部切换。
本次不删除这些已调通的桌面基线，也不修改用户主检出中的未提交代码。后续按R2.2/R3/R4/R5分别接真实能力、迁业务、移数据和上线，依照原审批出口完成验收后切换。旧依赖的实际清单见[边界修正核验](../60-operations/20-product-repository-boundaries.md)。

## 4. 本次修正与验证

当前AGENTS、CLAUDE、README、产品定义和工程入口以本边界为准；旧W/Q批次、ADR及冻结架构/数据证据保留历史解释，不用全仓替换篡改历史。
新增lint:product-boundary核对项目身份、明确入口和独立候选的源文件/依赖。--local额外核对本检出origin；CI读取当前仓库代码，不从另一个项目拉取运行时。
Jadera main保护使用本仓已有main-ruleset.json补齐：五项检查、必须PR、线性历史、禁止删除/强推、无bypass。只对id1358124765的Jadera应用；RUYIN仓库及其现有修改不在写入范围。

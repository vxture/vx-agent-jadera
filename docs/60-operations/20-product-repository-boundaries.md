# 独立产品边界与Jadera仓库保护修正

日期：2026-12-08（Asia/Shanghai）。用户要求继续修正，并明确RUYIN和Jadera是两个产品、两个项目、两个仓库。

## 1. 本次结果

| 检查/修正 | 实际结果 |
| --- | --- |
| 产品与Git身份 | Jadera为vxture/vx-agent-jadera（id1358124765）；RUYIN为vxture/vxture-ruyin（id1256016800），主目录不同 |
| 当前工作副本 | 继续使用原Jadera工作副本；历史目录名vxture-ruyin不改变其Git远端与产品归属 |
| 活动说明入口 | AGENTS、CLAUDE、README、产品定义、工程说明和当前设计/批次状态已纠正 |
| 独立候选 | agent-server的18份TS源码不含RUYIN/SQLite/LibreOffice引用；pg、ali-oss两个运行依赖，完整已安装闭包和18个JS/36个产物守卫通过 |
| 遗留依赖 | portals/app仍有5项RUYIN包依赖，portals/desktop有1项；保留为迁移输入并明确列出，未伪称生产已解耦 |
| 自动检查 | lint:product-boundary及CI静态步骤已增加；--local校验Git顶层和Jadera origin |
| Jadera main远端保护 | main-protection规则28979274已应用且enforcement=active；分支实际规则API回读确认 |
| RUYIN仓库 | 只读核定身份和修改状态，没有写入其代码、Git配置或GitHub设置 |

## 2. 已补齐的真实保护

直接使用Jadera本仓[main-ruleset.json](../50-deployment/rebuild/main-ruleset.json)，仅对Jadera仓库应用。必需quality-gate/build/test-coverage/audit/gitleaks，必须PR、只允许squash、线性历史、禁止删除和强推、bypass为空。GitHub返回的额外默认字段单独保留，所有请求中的规则参数与实际回读相符。
验收读取repos/vxture/vx-agent-jadera/rules/branches/main，确认5类规则已解析到main；不以“本地JSON存在”代替远端生效。没有通过向main直推或删分支制造验证，没有触发部署。
production Environment原有required_reviewers与branch_policy仍由原设置控制，本次没有改变。

## 3. 代码与迁移范围

本次只修正项目入口、说明、静态边界和仓库保护。新云端候选已独立，旧Web生产链仍依赖宿主包；迁业务、清理旧依赖、真实AI/Office接入与生产切换属于已登记的后续批次。原桌面已调通代码、未提交修改及独立备份保留。
Jadera未来桌面客户端仍属于Jadera产品及其订阅，RUYIN只作为可独立演进的宿主。不能把“有桌面客户端”改写成两个产品共用一套仓库、云端运行时或业务数据库。

## 4. 验证与证据

- [当前独立边界及遗留依赖清单](assets/product-boundary-2026-12-08.json)。
- [Jadera远端保护与实际分支规则](assets/jadera-main-protection-2026-12-08.json)。
- [详细设计120](../30-design/120-product-repository-boundaries.md)。
- [守卫反例](assets/product-boundary-negative-probes-2026-12-08.json)：隔离副本中将仓库元数据指向RUYIN、加入宿主依赖、加入宿主import、混写产品入口均实际拒绝；恢复后正例通过。
- 根目录运行pnpm lint:product-boundary -- --local、pnpm lint:repository及既有静态守卫。
- agent-server既有产物/依赖闭包守卫通过；没有修改执行内核，不重复运行付费AI或数据库压力验证。

R1仍为用户验收通过，R2.1本地交付待用户验收，R2.2未开始。本次远端写入仅为Jadera GitHub分支保护；没有生产业务配置、数据、服务或部署操作。源码/文档尚未推送。

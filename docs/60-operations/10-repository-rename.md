# Jadera 仓库改名核验

日期：2026-12-08（Asia/Shanghai）。用户已将本机主检出和GitHub仓库改名为vx-agent-jadera，本条记录对应配置与链接修正。

## 1. 当前身份与本机路径

| 对象 | 已确认值 |
| --- | --- |
| GitHub | [vxture/vx-agent-jadera](https://github.com/vxture/vx-agent-jadera)，repository id为1358124765 |
| 主检出 | D:/MyWebSite/vxtureagents/vx-agent-jadera |
| 当前云端重建工作副本 | C:/Users/stonesomker/.codex/worktrees/bid-shared-runtime/vxture-ruyin |
| 两个检出的origin | https://github.com/vxture/vx-agent-jadera.git |
| 本次修正分支 | codex/jadera-repository-rename，从R2.1交付3e636a1继续 |

主检出保留原分支和既有未提交修改。本次仅修正其Git远端配置，仓库文件在当前工作副本交付。工作副本目录的历史名字仍有效，没有搬移或另建检出；两个Git检出的工作树元数据均能正常解析。
GitHub旧仓库请求会解析到同一个repository id，新地址的HEAD/main读取正常。

## 2. 已修正

- 根package名称和repository/bugs/homepage元数据、gitleaks显示名称、仓库工作约定和文档入口。
- README与复制仓库说明中的clone地址。
- 23份文档与设计页面中的100处GitHub地址；PR、发布和源码引用继续保留原编号、tag与提交。
- AI协作页的12条本机独有提交源码引用，改为[可直接浏览的原始快照](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/source-snapshot-r11.html)。GitHub没有d867b72提交，快照按本机Git对象导出，逐份保留SHA256及原commit。
- 设计归档manifest的当前仓库、路径和交付指针，以及全部归档文件摘要和1354条HTML链接/锚点核验。
- 新增lint:repository，并接入现有static-checks检查；根package元数据、活动链接与归档hash有自动检查。

现有GitHub工作流通过GITHUB_REPOSITORY或context.repo取得仓库身份，没有旧仓库名硬编码。既有CI任务名称保持原值。仓库Actions处于启用状态；生产Environment仍保留required_reviewers与branch_policy。

## 3. 历史证据与业务标识

两份原始架构HTML、原始保护manifest和两份R1.0盘点JSON共5份冻结证据逐字节核对3e636a1不变；其中旧名字表示采集时状态。ADR按追加补记记录当前仓库名。原桌面备份、R1/R2.1交付证据及独立备份保留。

现有bidproposal产品ID、订阅、OIDC client、数据库/角色、包作用域和镜像标识属于独立迁移。本次仓库改名没有迁移这些服务身份，也没有执行生产DDL、构建或发布。

## 4. 验证和额外发现

核验明细：[改名证据JSON](assets/repository-rename-2026-12-08.json)。
本次使用GitHub API、ls-remote、本地静态守卫、归档hash/链接检查及源码快照浏览。没有重新运行R2.1数据库/Worker或付费AI测试；本次修改不涉及执行内核。

首次核验时GitHub返回rulesets为空，main经典分支保护返回404 Branch not protected。当时远端没有强制执行仓库文件声明的五项检查。无法从该状态判定何时发生，也不将其归因于改名；该轮没有改动远端权限或保护规则。用户随后要求继续修正，已按既有规则补齐，当前状态见[后续修正20](20-product-repository-boundaries.md)。

本轮源码/文档修正为本地提交，远端代码尚未同步。R2.1仍待用户验收，R2.2未开始。

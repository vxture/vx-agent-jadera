# R3.1 云端项目、版本与招标依据实施记录

日期：2026-12-08（Asia/Shanghai）。用户明确批准 R3.1 A–H 整体实施。基线 a822541，工作分支 codex/r31-project-configuration。当前A–H开发验收完成；完整CI48015588673和Sonar通过；最终交付记录另随PR复验。未合并、发布或切换生产。

## 1. 产品边界及前序承接

本批只实现 Jadera 云端产品。工作目录仍为用户指定的历史路径 `C:/Users/stonesomker/.codex/worktrees/bid-shared-runtime/vxture-ruyin`，Git remote 是 `vxture/vx-agent-jadera`；没有修改 RUYIN 独立仓库。

新浏览器候选位于 `portals/cloud`，独立 package、pnpm workspace 和锁文件；独立后端位于 `agent-server`。不依赖 RUYIN 包、Bridge、local-host、Electron 或 SQLite。既有桌面与旧 Web 代码继续作为保全/迁移输入，未删除。DS 的通用 workbench.css 是设计系统样式入口，不是桌面运行时。

业务仍通过 R1 的可信 Scope、普通 PostgreSQL 服务角色、RLS 和官方 OSS SDK；配置变更通过 R2 的 Run/Step、事件、outbox 和投影标记旧结果失效，不另建任务权威。真实 Atlas/Runos 的前序证据保留，本批没有新增付费调用。

## 2. A–H 实际落位

| 包 | 实施与验证 | 后序出口 |
| --- | --- | --- |
| A | 新独立 Next 15.5.29 / React 19.2.7 / DS 15.11.0 候选；固定领域 SQL/API；0008 增量及最终 57 表 / 851 列模型 | 原 0004–0007 与旧模型不变 |
| B | actor 私有草稿、CAS、弃用/已提交终态、同键创建回执；项目/V01/配置/主依据一次事务 | 两个真实子进程同键仅建一次；响应丢失重放同 ID |
| C | 项目与四个版本面板共享创建/编辑组件；不可变修订、公开 V01/V02、负责人校验、快照保留 | 新版不复制 Run；版本不能改项目字段 |
| D | 只读原件、主文件替换历史、确认永久锁、来源关联、上传与采用分开、关系授权下载 | 同一项目所有版本同主文件；R3.2 接阅读器 |
| E | preview/commit 精确 revision 向量与 hash；格式/依据最小失效；Worker dispatch/query/adopt 输入闸门 | 已返回结果和费用证据保留，旧输入不采纳 |
| F | 正规授权码/PKCE/state/nonce、服务端加密 Redis 会话、同源 BFF、独立云端页面 | 生产入口未切换；无整页 iframe |
| G | 原 PG/文件/执行/能力回归、本批 PG/多进程和真实浏览器联测、三档布局及下载 hash | Linux standalone、真实Redis、全部CI与Sonar已通过 |
| H | 本记录、设计140/计划480、多页 HTML、指纹、PR97 与独立备份 | 设计/逐项证据与独立备份交付；用户验收仍在上线阶段 |

模板在配置中为 template，用原 R1 FileService 的 internal/asset 存储分类保存，不修改前序冻结枚举或伪造另一条上传路径。只有 DOCX 文件版本可选为排版模板。本批验证上传/关联/下载；格式阅读与 ONLYOFFICE 在 R3.2。

## 3. 认证与可信负责人范围

RP 会话只给浏览器随机 HttpOnly/SameSite cookie。访问和刷新令牌用 AES-256-GCM 加密后放 Redis，AAD 绑定存储位置；登录 state 一次性取走，刷新分布式锁和密文 CAS 保证退出后不会被并发请求复活。授权回跳使用配置的公共 origin，避免反向代理内部地址导致 cookie 丢失。

每个请求核验签名、中央会话、OBO 受众/act/组织/工作区/tool scope 和当前权益。账户/角色快照最长30秒后经 IdP refresh 重取；这是有界刷新窗口，不宣称瞬时成员撤权。身份服务/JWKS 的503或传输故障保留为服务故障，不清除 RP 会话。Mutation 有 origin/CSRF、JSON体积和协议校验，外部响应不含令牌、对象定位或 SQL。

领域负责人接口支持可信成员目录。本批 BFF 仅开放已验证当前账户的负责人选择，不虚构平台未发布的跨产品成员列表 API。历史已分配负责人保留，不显示成“未分配”；新版本仅重新验证本版负责人。团队全员目录/真实移除成员演练仍是发布前集成待验项，和 R2 AC05 一起跟踪；不得将协议 fixture 等同于真实团队撤权完成。

## 4. 开发验收证据

本地：75 单元；DB30 + F24（node:test 56 含父项）；EX30（32 含父项/catalog）；R2 能力故障17组（18 含父项）；本批23个编号领域组及1个模板关联补充用例（25 含父项）；加密会话并发测试；真实生产编译的 Next/Edge 浏览器。

浏览器通过正规签名 OIDC fixture → 同源 BFF → 真实 PG16 → 官方 OSS SDK HTTP fixture，操作创建项目、首版四面板、项目编辑、新版本、版本编辑、来源追加/采用、历史路由与页面刷新。核对数据库无意外 Run、实际原件下载 SHA-256、614/1046/1655px、48px header、无重要链接下划线和控制台错误。测试身份从正常授权码获得，没有测试登录端点或租户调试头。

| 验收编号 | 证据及结论 |
| --- | --- |
| J31-01 | 独立冻结安装/生产编译、source/lock/NFT 边界守卫本地通过；Windows 无 symlink 权限，使用 next start；Linux CI 已构建并启动实际 standalone，通过完整流程及真实Redis |
| J31-02–08 | r31-projects：actor/Scope 隔离、私有上传、草稿CAS/终态、原子首建、两进程幂等、事务故障回滚通过 |
| J31-09–13 | 共用字段/成员/时区校验、配置快照、版本序号、跨项目文件反例、主文件替换全版一致通过 |
| J31-14–19 | 两独立进程主文件替换/有效需求确认竞争；永久锁、原件不可变、追加不采用、关系循环、完整manifest/正式批准只读通过 |
| J31-20–22 | 预览无写、过期向量拒绝、格式与单版影响隔离、实际Worker旧输入结果不采纳且保留产物通过 |
| J31-23–24 | 签名/nonce/一次性state、撤权/无权益/503、CSRF、刷新与退出竞态、私有/项目文件授权及实际下载hash通过；真实外部成员撤权仍保留 |
| J31-25–27 | 五配置位置共用、真实路由与刷新、重复提交、来源采用回显、导航/小瑜持续、键盘与三档布局通过 |
| J31-28 | 初始化/增量/重放/catalog、actor策略/主文件锁等变异核对通过；前序完整DB检查保留 |
| J31-29 | 本地前序回归通过；远端五必需检查、Sonar与Linux浏览器均通过，见CI48015588673 |
| J31-30 | 代理走查问题已修复；长期设计/安全证据已登记；CI/源码指纹已记录，新独立Git/source/design/evidence备份及SHA清单交付 |

原始本地结果在 `out/r31-evidence/`，CI 上传独立证据；长期安全摘要另存 `docs/30-design/assets/r31-development-2026-12-08.json`。不提交会话、运行库、构建目录或原始私有凭据。

## 5. 走查发现、修正与复测

| 问题 | 修正和反例 |
| --- | --- |
| 新候选被根旧依赖图发现 | 根 workspace 排除 portals/cloud，候选独立冻结锁；锁/源码/部署 trace 禁止旧依赖 |
| DS 间接依赖使用 Next15 内置 React 未提供的 Activity | 固定 react-resizable-panels4.12.3，与原验证过的 DS 闭包一致；生产编译复测 |
| Windows standalone 无 symlink 权限/绝对 trace glob 无效 | 相对 trace，Linux CI 负责实际 standalone，Windows 用同一生产编译 next start；不修改系统权限 |
| 配置输入核对反向取锁 | Worker 已持 Run 时不再反向锁项目；领域 project→Run 保序，保留原 EX27 权限反例 |
| 项目写事务可访问过宽执行 SQL | 只开放失效/事件投影所需固定语句；禁止 exLockRun、启动、授权和外部调用路径 |
| 刷新与退出可复活会话 | Redis 密文比较替换；真实 HTTP 刷新响应屏障下退出，待完成请求401，session不重建 |
| 主文件切换后版本配置仍留旧主文件 | 追加版本配置修订并更新全版Basis，旧修订和原件继续保留 |
| 新版材料归属/模板上传分类不足 | 同项目关系或本人未绑定文件；拒绝他项目材料；template复用internal/asset；版本模板关联/下载补充测试 |
| 回跳 origin、草稿 revision、采用选中回显、重复live播报 | 配置公共origin，直接使用保存回执revision，刷新采用状态，保留唯一live播报；浏览器复测 |
| 新样式token未沿用产品命名空间 | 使用现有商用代码的 --bidproposal-cloud-* 命名空间，通过原DS防碰撞守卫；不改变身份/订阅产品代码 |
| 新候选单独锁解析出旧 PostCSS / 设计归档指纹未同步 | 在独立锁固定安全 PostCSS8.5.34；更新可变设计页归档manifest，冻结原架构hash保持不变 |
| ubuntu-latest升级导致旧版Playwright不能安装 | 与已验证浏览器任务一致固定ubuntu24.04，未跳过浏览器或降级测试 |
| 小屏截图捕捉导航过渡中间帧 | 完成CSS过渡后量测真实几何，分别保存小瑜展开和正文视图；序号/选择复合控件与整行focus |

## 6. 发布边界与剩余路线

没有生产 DDL、业务数据写入、RP配置、OSS授权、服务重启、路由切换、付费模型或真实项目执行。本批不提供尚未接入的阅读器、AI解读或DOCX/PDF成品假按钮。

R3.1开发验收完成。当前剩余 **3个总批次 / 8个子批次**：R3.2 文件/ONLYOFFICE；R3.3 解读/需求/策划；R3.4 编写/审查；R3.5 导出/全链；R4.1 迁移恢复、R4.2 切换回滚；R5.1 发布候选、R5.2 审批上线和在线验收。D桌面端另列。下一项先规划R3.2；不自动实施后序或发布。


CI收口记录：首轮修正独立锁PostCSS、设计manifest和CSS命名空间；第二轮固定受支持的Ubuntu24.04并修正排序比较；第三轮旧Web F3出现后台revision竞争，保留旧业务代码，复验后原测试通过。新Linux standalone完整交互已到会话并发验收；测试必须等历史导航请求结束后再建立刷新/退出屏障，继续用真实Redis复验，不放宽401断言。


## 7. 最终交付登记

完整代码CI：[48015588673](https://github.com/vxture/vx-agent-jadera/actions/runs/48015588673)，远端代码c6a2910，tree07e8a0575de830e03eca8043331f9aa0bb9e9a14，五必需检查、原浏览器交付、Linux新云端standalone和Sonar全部通过。最终交付登记及额外并发/失败保留验收随[草稿PR97](https://github.com/vxture/vx-agent-jadera/pull/97)继续复验，当前状态以PR checks为准。没有合并、tag或发布。

安全摘要记录在r31-development-2026-12-08.json；原始CI证据已下载并进入独立备份。备份位置：`D:/MyWebSite/backups/jadera/2026-12-02-desktop-preservation-154546/r31-cloud-2026-12-08-final`，包含完整Git bundle、跟踪源码/设计ZIP、安全证据ZIP及SHA-256清单，bundle校验在生成时执行。临时PG/浏览器服务已停止；一个旧测试临时目录的删除被工具策略拒绝，未绕过，目录保留且无运行进程。

真实用户撤权/完整团队目录与外部技能信任仍按AC05/AC19保留。旧Web F3后台revision竞争曾在一次CI出现，未经改变旧业务代码的复验通过；R4迁移回放继续跟踪，不将偶发问题宣称已修复。下一项先规划R3.2，未自动批准后序实施。

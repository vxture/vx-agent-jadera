# R1 云端基础整批用户验收

日期：2026-12-06（Asia/Shanghai）。用户明确确认：“R1 通过，继续规划下一批次”。
验收基线：本地提交`911164d4d801f0af244dfc737b53b53cf0a986b8`。

| 子批次 | 已交付内容 | 验收状态 |
| --- | --- | --- |
| R1.0 | 现状核定、云端独立边界、桌面与原架构保护 | 通过 |
| R1.1 | 独立agent-server骨架、可信Scope、依赖与进程边界 | 通过 |
| R1.2 | PostgreSQL完整模型、RLS/复合FK/列权限、受控事务 | 通过 |
| R1.3 | 私有OSS、不可变文件、上传确认、原件下载、孤儿清理和stable配置 | 通过 |
| R1整体 | 独立云端数据和文件底座 | 用户整批验收通过 |

既有证据：59项本地单元测试、30组数据回归、24组文件验收；真实OSS+隔离PG9项检查、worker02 Linux/Node22 stable8项检查通过。临时验收授权已回收，所有合成对象清理错误0。本条用户验收没有重新运行软件/云端测试。

- [实际交付与验证边界](120-cloud-files-r13.md)
- [真实OSS](assets/r13-real-oss-2026-12-06.json)、[worker02 stable](assets/r13-stable-oss-worker02-2026-12-06.json)
- [正式配置和最小权限](../70-workplan/450-cloud-oss-access-approval.md#6-后续授权stable对象存储可用)
- [本次用户验收记录JSON](assets/r1-owner-acceptance-2026-12-06.json)

用户本条授权继续规划R2.1，尚未批准R2.1代码、DDL、后台执行或真实AI调用。R1验收也不代表旧Web已切换新架构、完整业务链已通过或生产迁移/发布已批准。
下一批具体提案：[460 R2.1任务计划](../70-workplan/460-cloud-execution-r21-plan.md)、[110持久执行设计](../30-design/110-cloud-execution-r21.md)。

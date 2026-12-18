# Jadera 最小 Markdown 编制主线

日期：2026-12-18（Asia/Shanghai）。承接用户“按最小逻辑跑通，过多分支先忽略或收起”的实施要求及[架构300](../30-design/300-jadera-business-process-architecture.md#151-2026-12-18-用户批准的最小实施范围)。本轮在同一独立Jadera云端工作副本实施，没有DDL、生产配置、平台修改或真实模型调用。

## 1. 本轮实际范围

复用既有 `JADERA_CLOUD_DELIVERY_PROFILE=markdown-mvp`，不增加新的环境开关或任务引擎。bootstrap增加公开布尔字段minimalWorkflow，客户端据此使用最小交互；其他profile保留原六环节入口。最小模式收敛为：

主文件上传/单页创建 → 解读与规划 → 正文编写与校核 → Markdown内容成果浏览/下载。

- 创建/新版本不再要求走五步向导；可选项目字段、企业资料折叠，模板/页眉页脚/正式格式先收起。
- 新建且无已存草稿时，使用10页、标准质量的内容偏好；保留已有草稿/版本原值，不伪称MD具有实际分页。
- 创建回执包含projectId/versionId，成功后直接进入该版解读页，不先停在概览要求另找入口。
- 三个视图共享原content整版控制器；阶段独立启动/恢复/重启不进入最小模式，暂停/继续/技术恢复仍走原控制。
- 解读页集中显示当前依据、要求与必要决定、自动形成的目录；需求关系编辑、手工目录规划、历史展开暂时收起。
- 正文保留保存、引用、校核发现、候选、修订、人工保护；质量核验在同页辅助区处理，避免路由回转。
- 原requirements/planning映射到analysis、review映射到writing、layout映射到export；查询参数保留，不生成新业务目标。
- 原文件阅读器和下载沿用。已有正文可显式更新Markdown内容稿，此操作只组装已采用内容，不重新调用模型。
- 自动编制未配置时显示准确说明和重新读取，不能降级出现另一套阶段启动按钮；首次读取进展也有加载反馈。

原复杂分支实现、历史版本和成果保留。最小模式不提供正式冻结、DOCX/PDF选择或模板配置入口；服务端原markdown-mvp格式限制继续拒绝新DOCX/PDF请求，不仅依靠隐藏控件。

## 2. 没有放松的规则

沿用原Scope、权限、主文件锁、版本输入指纹、引用、事实门禁、候选校核/采用、人工稿与CAS、调用预算和未知结果对账。没有通过制造资格/报价事实或跳过校核，让一个缺资料的项目假完成。部分稿、内容校核稿和正式成果仍分别说明。

本轮只验证最小技术义务的正常链路，并保留现有恢复回归。架构300的G01–G08并未因此全部实现；复合义务重构、完整事实卡、长期委托、多成员投影及更广变更失效等仍是后续收口项，复杂分支不计为本次已验收。

## 3. 可重复验证

新入口：`pnpm --dir portals/cloud test:minimal`。测试加入现有CI云端业务浏览器检查，证据归档到out/minimal-flow-evidence/browser，不新增/更名组织必需检查上下文。

测试使用正常签名OIDC协议、实际Next生产编译、隔离PostgreSQL16、私有对象协议fixture、Redis协议及Atlas SSE夹具。通过页面选择主文件、上传、创建、启动和下载；中途不使用SQL把任务/正文改为成功。页面关闭后的进度仅只读观察实际任务，避免用GET唤醒掩盖后台续接故障。

| 场景 | 验证 |
| --- | --- |
| M01 | 页面选择主文件并上传，单页提交创建准确的一项目/一版本，10页偏好，直接进入该版 |
| M02 | 一个入口启动并唤起小瑜，真实流计数，三视图与刷新仍为同一Run，无阶段独立按钮 |
| M03 | 关闭执行页后后台完成解读/规划/生成/校核/采用/MD；5次不同Atlas协议请求，无重复传输 |
| M04 | 内容校核稿实际浏览器下载，字节hash与同版不可变清单相同 |
| M05 | 旧阶段地址兼容三视图，原阅读器返回相同版本及环节 |
| M06 | 等到已保存正文与进展均载入后，在363/760/1366宽度检查内容可达、面板关闭与截图 |
| M07 | AI未配置显示产品说明和重读，不出现阶段降级启动入口 |

首轮7场景通过，费用0。AI响应来自确定性协议夹具，不能据此声称真实模型输出质量或生产端到端已通过。

## 4. 验证与交付记录

- 生产编译和TypeScript检查通过；当前独立云端/产品边界检查通过。
- 云端35项已有单元测试通过。
- 实际隔离PostgreSQL的content-workflow 30项通过，覆盖预算、暂停/停止、资料承接、进程中断、未知结果与撤权。
- 最终最小浏览器7组、既有Markdown导出6组、共享创建编辑/登录浏览器4组均通过，pageerror均为空。已等待当前进展/正文载入后目视检查363/1366宽度截图，关闭窄屏小瑜后正文可达。
- 下载合成内容校核稿SHA256：`250de25d139fb2048830460366677b5c359e715269a495036d324f16e6bf4577`，与同一版本登记清单一致。该文件仅为协议验收小样，不是客户真实标书或真实模型质量证明。
- 本地PostgreSQL16.16为独立临时测试实例；便携工具包核对registry公布SHA512后使用，存于忽略的out目录，不进入产品依赖或仓库。所有测试实例由原夹具负责停止和清理。
- 永久回执见[最小主线验证摘要](assets/minimal-markdown-flow-2026-12-18.json)。详细浏览器截图、下载文件与协议回执位于out/minimal-flow-evidence/browser，CI会归档对应目录。

目前代码与本地证据保留在工作分支；未发布。上线后的真实平台/模型全链、真实Office及正式格式不在本地协议验收的通过声明中。

## 5. PR136 首轮CI的精确失败与测试修正

首轮CI50289942702的静态、构建、audit、quality-gate、test-coverage通过，browser-delivery在原content-browser会话恢复场景失败，未运行到新增minimal用例。失败项目的实际诊断为runs/steps/attempts/calls全部空，content.execution=null、wakeCount=0，无PG错误；不是已建立任务停在组稿。

该场景点击start后立即page.goto进行整页导航，没有等待服务端接受，浏览器可取消尚在途的启动请求。修正测试为先等待准确URL的POST成功及runId，再进行原切页/草稿/登录恢复检查，并断言等待任务编号与接受回执相同。没有放宽超时、下载或完成条件，也没有改产品状态来让场景通过。完整本地/远端重验结果随后记录；首轮失败回执保留。

## 6. 主干合并与受保护发布准备

PR136已合并为`08020c2cb7a45dc7cca681b813bd9af12b31aaa9`。准确主干CI50333244287全部通过，包含browser-delivery与test-coverage；PR准确源码a727061的CI50293488439同样全部通过。本地完整content浏览器19组、37次合成请求、0真实模型及0PG错误，原失败恢复场景已通过。

镜像构建50334099120成功，GHCR精确manifest回读200，摘要为`sha256:12574c8c560d01954feae4573280fd91208d437bca991563db2a147ccdab89bb`。部署不改DDL或旧激活配置；复用原数据库/OSS及既有activation input。

现网升级前只读核对：health/ready为独立云端fd47a6c、active、PostgreSQL/Redis/OSS ready；实际业务库运行/核验/对账步骤0、有效租约0、unknown调用0，2项历史needs_input保留。该汇总只证明当前没有活动执行，不是完整业务已完成。

已发起[受保护升级50336428430](https://github.com/vxture/vx-agent-jadera/actions/runs/50336428430)，固定上述主干和镜像。当前等待Jadera仓库production环境指定审核人stonesmoker；没有代批、绕过门禁或从SSH替代执行升级。线上仍为fd47a6c，后续必须以运行回执与公开health复核新版本。

真实账号页面/模型闭环仍待：本会话内置浏览器返回`Local browser access is unavailable for this chat`，不使用浏览器cookie提取或伪造身份替代。最小合成采购源保留于out/jadera-mvp-closeout/mvp-technical-source.md，待可用正常登录上下文继续同一链路验收。现有Q4部分成果不计为完整MVP出口。

## 7. 已上线与发布后独立核验

受保护发布50336428430已由人工审批并实际成功。发布回执与公网health均为`08020c2cb7a45dc7cca681b813bd9af12b31aaa9`，镜像digest仍为12574c8c…dab89bb，currentWriterCount=1、sameDatabaseReused=true。服务器实际活动容器的digest与回执一致，markdown-mvp、active、解读/交付Worker均开启，应用无业务数据挂载；未改变数据库、OSS及AI策略。

公网health/ready为200，PostgreSQL/Redis/对象均ready。匿名bootstrap和项目API为401；旧game/workbench API为404。正常登录入口307转至accounts.vxture.com，client_id=jadera、授权码及S256 PKCE、回调为本产品HTTPS来源，未输出state/code或令牌。实际库在发布后运行/核验/对账步骤0、有效租约0、unknown调用0，历史2项needs_input继续保留。

用户随后明确已登录；工具内核恢复并重新绑定准确项目URL后，仍返回本聊天无法访问本地浏览器。这是控制通道不可用，不能归因为用户未登录，也不再要求反复登录。生产的AI与Office就绪项为configured_not_attested，并非真实模型流程已验。真实小样从正常账号发起到校核/采用/下载仍保留为唯一完整主线验收缺口，MVP不因此标记最终完成。

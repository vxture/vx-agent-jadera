# Jadera 共享 Office 最新合同适配

2026-12-10（Asia/Shanghai）。承接计划590第6节已实际完成的目录隔离，归入原R3.2/R3.5及R4–R5，不新增总批次。此文登记下一项接口适配的真实缺口、实施顺序与验收；不是Office业务联调已完成的证明。

## 1. 已核对的合同差异

平台最新已核对main为c4aad782。来源为services/infrastructure/office/src/office.types.ts、office-session.service.ts、bff/platform-api/src/platform/office-save-delivery.ts及Office路由；平台主检出既有修改未改动。随后fetch因连接重置失败，已用GitHub main ref再次确认仍为同一准确SHA，源码核对有效；不能据此称平台本地主检出已更新。

| 平台现行行为 | Jadera当前差异 |
| --- | --- |
| 仅POST /platform/office/sessions和POST原生callback | 客户端仍向平台GET会话、POST renew，已失效 |
| create接受saveCallbackUrl及显式permissions，不接受aclRevision | 旧客户端发送aclRevision，缺少产品保存回调URL |
| create返回sessionId/resourceId/version/documentServerOrigin/editorConfig/saveState=product_save_required | 旧客户端要求已删除的租期、续期、authorization等字段 |
| 编辑器原生回调经平台验签，再向产品发送office.document.save，使用现有产品webhook凭据签名 | 独立Jadera尚无该签名投递入口，仍轮询平台事件列表 |
| 产品完成持久保存后返回eventId/saved/resourceId/version；非保存事件返回eventId/received | 旧R2先排队、后采用的结果不能冒充25秒同步回执已保存 |
| Office已移除套餐/席位/profile商业门槛；当前保留customer OBO来源保护 | 不重复开发商业清理，不在产品侧擅自改变平台身份政策 |

服务归属保持平台L1共享能力。Jadera不安装引擎、不读取DS JWT、不维护Office套餐或另一套运营开通。文件原件/修订/最终成果归Jadera PG与OSS，编辑器缓存不是唯一业务存储。

## 2. 实施顺序与承接

| 步骤 | 具体工作 | 验收 |
| --- | --- | --- |
| A 合同固定 | 从准确平台main固定create输入/输出、保存事件、webhook签名及确认结构，更新设计150与交付170的现行段落 | 合同测试覆盖已删除字段/路径；不凭通用ONLYOFFICE协议猜平台合同 |
| B 产品授权与会话 | 沿用Scope/ACL/外部原件只读、内部材料编辑、资源和文件hash绑定；产品自身编辑互斥与服务会话分开 | view不能提权；不存在平台租期字段时不制造“平台已续租”；关闭/重新打开状态一致 |
| C 保存投递入口 | 复用产品webhook密钥轮换验证，校验原始body、时间窗、eventId及tenant/workspace/product/session/documentKey/resource/version；端点独立于浏览器CSRF | 错签、跨租户、跨资源、改正文、过期及重放冲突全部拒绝；原件不能被写回 |
| D 持久保存及恢复 | 复用FileService/R2/操作账本/CAS/不可变修订；同步投递只有PG/OSS持久事实成立后才确认，重复回调读取同一事实；断点恢复不重复修订 | 下载/上传/确认/CAS前后杀进程重放；并发/乱序/冲突候选保留；超时不能返回假saved |
| E 身份连续与界面 | 明确用户离页、登录过期、权限撤销后已授权保存如何承接；有界资源委托需先设计，禁止伪造Scope或随意转服务管理员；前端只读本产品状态 | 不依赖页面计时驱动保存；不将用户登出与后台成功混淆；真实状态与提示一致 |
| F 联调和收口 | 先合成合同/真实隔离PG/进程恢复测试，再独立云端候选与现有共享Office原格式view/edit/save/reopen；正式转换另按原门禁 | 引擎不受产品重启影响；保存字节hash与新修订一致；至少保留跨产品隔离联合验收项 |

现有77表/1184列及0004–0012原字节不因接口适配全量重写。优先复用现有office_sessions/document_operations/save_receipts；若产品保存委托或持久投递事实无法安全承载，先登记最小增量模型，再写DDL，不把加密Redis缓存当唯一收件箱。同步HTTP确认和持久后台恢复使用同一保存事实，不另开产品调度器。

## 3. 范围与真实验证边界

此任务实施在agent-server和portals/cloud独立候选，保留旧桌面恢复和当前过渡生产镜像。不能为了目录搬迁而对旧在线端混入另一套新业务流程；新云端发布仍需历史业务导入、产品UUID/商业身份及准确镜像门禁。

默认新增Atlas/Runos/解析/转换0；先进行无外部费用的合同、合成文件与隔离PG验证，旧预算不重置。原格式浏览/编辑不能用转PDF替代；正式PDF/许可证问题仍是原R3.5门禁。真实客户招标原件不编辑、不重算；需要登录仅使用正常登录流程。Office平台配置、他产品权限、DNS或额外实例不在产品适配中擅自修改。

本次目录迁移审批仅绑定迁移脚本和部署路径配置，不是这项产品业务代码的生产发布审批。实现、开发验收、准确候选CI及真实联调通过后，再走现有production发布规则。剩余仍3个大批次/6个子批次：R3.2、R3.5、R4.1、R4.2、R5.1、R5.2。

## 4. 2026-12-11 用户要求应用新调度模式

用户明确要求把平台侧对Jadera的修改合并应用，当前启动本计划A–F的独立云端代码适配与本地开发验收。前述MD优先顺序不再阻止本次Office适配。生产发布、平台配置、真实业务数据和付费调用保持原边界。

已从worker02只读核验找到documents-adapter/front及独立数据库；实际镜像来源为[vxture-foundation/vxture-services#1](https://github.com/vxture-foundation/vxture-services/pull/1)，main/运行版本6642f34de1e77ba4cfc115adc2a9d55e8a15d77c。平台[PR792](https://github.com/vxture-platform/vxture-platform/pull/792)对应deed2b610a059e5978f13a0086cb31411819cdc2。平台旧主检出的未提交修改全部保留；git fetch连接重置后，使用GitHub准确ref源码和运行镜像标签核对，没有称本地主检出已更新。

| 现行共享服务合同 | 本次产品适配 |
| --- | --- |
| 私网POST /capabilities/v1/documents/sessions，产品OBO凭证携带product_id/trusted_origins | 使用既有平台私网HttpPort；保持产品订阅/文件权限由Jadera决定 |
| documents.vxture.com承载原生编辑资源；原文/原生回调在引擎私网 | 外部原件只读，内部材料原格式编辑；原生配置按服务返回绑定，产品不持有引擎密钥 |
| 仅create/source/callback，无服务read/renew | 产品本地会话、编辑保护和状态读取；退出后由推送回调完成保存，移除活跃云端的服务会话轮询 |
| 服务Ed25519事件JWT，独立公开JWKS，scope=event:documents.save | 校验固定issuer/audience/purpose/kid/时间/body hash与本地会话资源绑定；事件只证明传输 |
| 产品同步确认eventId/saved/resourceId/version，25秒内持久事实成立 | 复用现有R2与FileService/操作账本，重复事件读取同一保存事实，冲突副本保留 |

详细实施约束见[设计240](../30-design/240-shared-documents-office-adaptation.md)。为使已授权保存独立于浏览器登录，产品签发最长9小时、绑定原文件/会话/主体/租户/版本/动作的密封资源授权；使用已有服务端会话加密密钥派生用途密钥，既有PG会话与私有文件持久保存绑定和配置。服务事件签名与产品资源授权分别校验。77表1185列保持，无新增DDL；旧协议代码/安全恢复回归作为历史迁移证据保留，独立云端组合根接入新合同。

开发验证新增真实模型/解析/转换0；使用实际共享服务源码合同、本地签名协议与隔离PG，覆盖正常OIDC界面、推送保存、重放/冲突、进程中断和租户隔离。原生共享服务实时浏览/编辑联调待独立云端候选可达并按原发布门禁验证，不能以本地协议fixture代替。剩余仍3总批次/6子批次。

## 5. 2026-12-12本地实施收口

A–E已按最新服务合同接入独立候选；F本地合同、PG和正常OIDC浏览器验证见[实施290](../40-implementation/290-shared-documents-office-adaptation.md)，包含五处实际进程强制终止后的同事件恢复。运行时、CSP和readiness统一新origin配置，固定原actor资源授权承接退出后的保存，不新增管理员Scope。43项新旧文件/Office联合回归通过；准确提交CI和独立归档按最终回执记录。

真实引擎view/edit/save/reopen与正式转换仍是原发布门禁，不能由本地合成DocsAPI替代。本轮无生产配置或业务写入、无新付费调用、无DDL变化；当前77表1185列。剩余3总批次/6子批次保持。

## 6. 2026-12-13真实共享Office联调

用户明确同意推进Office联调。先核对准确候选424f8e5/远端8f014b8及全部11项CI、实际服务6642f34d和现有入口/身份配置，再让同一独立云端候选消费现有共享服务。只使用专门标识的合成小DOCX；验证原格式只读、编辑、结束/离页推送保存、文件hash/内容/修订、重开及原任务终态。最多3个编辑会话，浏览可重用；不调用模型、解析或转换，不编辑现有招标原件。

测试数据、PG/对象存储和访问入口必须与当前真实业务隔离；复用已受信的产品身份和可达入口，不伪造平台OBO或扩大授权。不把production路由指向候选、不改平台/共享Office配置、不执行生产DDL或历史导入。可以准备隔离候选及本地验证，但若缺少受信回调入口、准确身份或正常登录，需要先报告具体关口；不得拿合成OIDC冒充平台授权。只有真实原生引擎及产品保存事实同时通过，才标记此关口已验。剩余3总批次/6子批次按实际结果更新。

实测结果：私网admission401，实际共享服务Node访问JWKS与原生脚本200；Jadera正常授权400 invalid_client，当前线上仍以bidproposal运行，新签名事件入口404。尚无独立候选运行配置，未创建真实会话。详细证据、最小身份/候选入口衔接顺序见[实施300](../40-implementation/300-shared-office-live-preflight.md)；下一步先正常运营登录只读核对同一产品UUID和客户登记，不靠修改旧代码回退身份来伪装通过。

用户登录后补验：原Jadera Starter订阅服务中至2026/12/24，原项目与89页招标PDF可读。当前在线端的共享Office实际编辑合成样例、状态6/2保存回执、v6→v7、重开标记及DOCX下载hash与产品账本一致均通过；共1个真实编辑会话，原产品UUID已从平台验签后的服务快照取得。最新事实和体验问题见实施300第6–7节。目标独立候选未部署，client_id=jadera与R2真实验收仍未闭合，不合并两个运行时的通过结论。原订阅和产品沿原UUID修正，不新增产品、不重复订阅。

## 7. 后继计划650（2026-12-13，规划）

原订阅和当前在线Office保存已通过。下一批按[计划650](650-subscription-continuity-candidate-access.md)／[设计250](../30-design/250-subscription-continuity-candidate-access.md)核对同产品权威身份、准备受控修正和独立候选接入，同时关闭实际保存／协作／账户／窄屏问题。任务、依赖和24项验收在[HTML规划页](../30-design/assets/shared-office-live-2026-12-13/next-batch.html)长期保留。仍属R3.2／R4原依赖，剩余3总批次／6子批次；本次只规划，无运行代码、生产配置、DDL或新增付费调用。

## 8. 优先顺序修正（2026-12-13）

用户明确将接入修正延后，先做[计划660业务与交互](660-business-completeness-interaction.md)。第7节的计划650保留为后序；原生服务合同／身份和真实候选验收不阻挡本地业务、人工稿、MD和全页面交互检查，也不从发布门禁删除。此处仅修正规划，已有Office代码和真实证据保留。

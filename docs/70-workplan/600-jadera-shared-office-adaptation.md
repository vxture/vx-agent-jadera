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

# R3.2 文件工作台与 Office：实施任务及开发验收计划

日期：2026-12-08（Asia/Shanghai）。授权：用户已批准“R3.2 A–H整体实施”。本仓代码、0009、阅读界面及Office协议/持久保存已实施，开发验证收口中；真实Office/转换外部关口仍未关闭。设计：[150](../30-design/150-cloud-file-workspace-r32.md)，当前实施：[170](../40-implementation/170-cloud-file-workspace-r32.md)，外部审批：[500](500-cloud-office-r32-integration-approval.md)。以下详细矩阵保留原验收要求，实际状态以实施证据为准。

## 1. 验收目标与前序入口

从R3.1的项目来源/版本材料直接打开同一个文件工作台。主招标文件及外部附件/澄清可浏览、下载且不可编辑；内部当前模板/材料允许原格式Office或MD/TXT编辑，保存为新的不可变版本并重新打开，原文件及版本采用pin不变。浏览、编辑、平台回调、产品保存、采用变化各有真实状态，页面退出不丢保存任务。

入口基线：Jadera最终提交19384ab6/tree325de592，完整CI48017339371/Sonar通过；57表/851列、0004–0008冻结，独立cloud/agent-server、Scope/PG/OSS、R2执行/受保护会话及R3.1领域。工作副本继续原路径，不新建worktree、不编辑RUYIN主检出。

出口：统一阅读与编辑组件、受限内容/Range、逻辑内部文件修订、Office OBO/租约/收件保存/CAS、可恢复后台任务、正式转换原语核验；为R3.3提供fileVersion/hash/引用位置，为R3.4提供编辑修订，为R3.5提供转换适配器。完整标书业务输出和生产切换仍在后序。

## 2. A–H任务清单、依赖与交付

| 包 | 输入与任务 | 可验收交付 / 继续条件 |
| --- | --- | --- |
| A 契约与增量锁定 | 读取平台已合并Office版本、756真实配置状态；核定create/read/renew/callback/force-save/convert、URL/事件保留；审查旧阅读器纯UI闭包，完成0009逻辑/物理模型与最小权限 | 契约字段/错误/租约时间/远端幂等能力/真实部署证据清楚；缺口清单具体；不能用旧五分钟协议或fleet key原型 |
| B 授权文件与内部修订 | 复用R1原件hash及R3.1关系授权；meta/content/HEAD/Range；assets/asset_versions/绑定；初始化已有内部材料、MD/TXT CAS与幂等新版本 | 私有draft、项目、版本、历史与正式交付权限一致；外部原件API/DB均不能编辑；新修订不自动采用 |
| C 统一阅读界面 | 拆取DocumentPage/PDF/MD/图片的纯UI，保留认可设计；五种核心显示族；来源/材料行href；48px头、专注/小瑜/导航状态和错误恢复 | PDF真实搜索/定位，MD安全渲染，图片缩放，614/1046/1655px与键盘；没有新造一套重复阅读页 |
| D Office会话与租约 | 正规C1→office OBO；本地session/资源别名/编辑fence/窄用途fetch grant；DocsAPI原格式view/edit；期限/续租/撤权 | 浏览与编辑缓存隔离；服务端只读强制；租约不无限续期；无任意URL、无RP/OSS/DS secret泄露 |
| E 保存收件与恢复 | GET平台events持久去重；R2 Worker有限轮询与原用户凭据引用；受限下载/格式/hash核验；asset CAS/成功receipt/冲突副本；重新打开 | 两进程重复回调不多存；保存失败保留候选，旧输入不覆盖；关闭页/杀Worker后承接；状态6与终态保存不混淆 |
| F 真实Office与转换原语 | 检查已部署profile/client和路由；准备具体配置审批；小合成DOCX/XLSX/PPTX view、DOCX edit/save/read-back及长编辑；正式转换DOCX→PDF1次 | 真正加载编辑器/WS和文档字节，不只HTTP200；新增平台配置先审批；转换协议缺失则保留整批未关闭 |
| G 联合开发验收与修复 | J32-01–36、原DB30/F24/EX30/R2能力/R3.1全部回归；Linux standalone与真实Redis；问题→修复→复测 | 所有适用用例及真实Office链路有证据，外部未验明确，原五必需检查/Sonar不削弱 |
| H 设计及交付收口 | 正式实施记录、三页模块HTML、source/模型/CI指纹、PR与独立备份；更新后续承接 | 代理完成开发验收后报告；用户验收上线统一，未自动进入R3.3或生产发布 |

顺序A→B→C/D→E→F→G→H。外部平台启用/转换契约未完成时继续B/C/本地协议故障验证，准备具体可执行的集成方案；未通过F不能把H状态写为整批完成。内部八个包不是新增八个子批次。

## 3. 文件、接口和数据影响

| 位置 | 拟改内容 | 前序约束 |
| --- | --- | --- |
| agent-server/src/documents/（新增） | 权限/元信息/格式/asset版本/session/保存命令固定SQL | 不从旧runtime取数据，不将业务关系藏JSON |
| files/service.ts、objects/oss.ts、ports.ts | 复用原件读写确认；必要受控Range/头；DocumentPort正式适配 | R1字节/hash/64MiB/无覆盖语义不变，老下载兼容 |
| platform/identity.ts、capabilities/office.ts（新增） | office精确受众/claims、服务端HTTP、签名配置核验/URL固定origin | 原Atlas/Runos/vxture全部回归；无OBO→service降级 |
| execution及integration必要接点 | 保存收件/转换handler、授权续期、超时/unknown/恢复与安全Projection | 复用Run/Step/Attempt/Call，不能另建内存调度器；不因持续有效工作设任意总时限 |
| deploy/database/ddl/incr/0009及assets/r32模型（拟） | 复用assets、asset_versions、office_sessions、save_receipts；增绑定/持久操作、必要派生关系 | A锁定字段/FK/RLS/列grant/trigger，0004–0008不改；最终表数以真实模型为准 |
| portals/cloud/ui/documents/、app项目文件路由 | DocumentWorkspace及格式工具；纯UI拆取、文件入口和readonly状态 | 不导入旧shared/workbench包，不套整页iframe |
| portals/cloud/server、同源API | 真实C1/ACL、窄用途grant、session状态/renew/close、meta/content/版本保存 | BFF无直接SQL；客户端不自报租户/URL/读写权限 |
| 独立cloud lock/构建资源 | PDF.js+匹配worker/font/cmaps/wasm、安全Markdown及小解析依赖 | 安全审计、闭包guard、standalone真实启动；不得移除旧回归 |
| test-support/r32-*与cloud浏览器 | 真实PG/Redis/两进程/HTTP故障屏障、真实文件/引擎小样 | 不用DOM快照取代字节、回执和数据库断言 |
| 正式设计/台账/HTML/liaison准备材料 | 新事实、已实现/未启用/待审批分明 | 不改原架构历史，不擅自给平台发消息或改配置 |

候选路径、模式与状态详见设计150第5–7节。若仅用既有表无法正确绑定draft/actor、asset/project或保存操作，应追加最小0009，不能为“少表”丢租户约束；也不能在本批顺带做知识库或正文全模型。

## 4. J32-01–36联合开发验收矩阵

每项记录source/tree、Scope/actor/resource/baseVersion/session/operation、预期发送/写入次数、字节hash、故障屏障和清理结果。所有时间用可注入虚拟时钟加真实短时链路，不让用户等待8小时才验收租约。

| 用例 | 输入、故障与验收要求 |
| --- | --- |
| J32-01 | 原R3.1产物/模型/DDL/下载入口保持；新source/lock/standalone闭包无RUYIN/SQLite/LibreOffice；旧桌面与第一份架构指纹未变 |
| J32-02 | meta/content/HEAD/Range/download/Office会话跨tenant/workspace/product/actor/private draft猜ID均拒绝，先鉴权再OSS；不存在与不可访问不泄露 |
| J32-03 | R3.1主文件/外部附件/澄清、历史/归档/正式交付文件view正确；客户端改mode或通用新版本API均不能将其改成editable |
| J32-04 | 实际下载原字节/hash；200/206/416、Content-Range/If-Range/HEAD/ETag、单Range/多Range及大文件有界内存；OSS中断/损坏不返回伪成功 |
| J32-05 | 同一点击路径打开项目来源/版本材料/本人draft，刷新/后退/返回正确；GET不创建AI Run、不改变Basis/项目主文件 |
| J32-06 | PDF中文/分页/适宽缩放/缩略图/文本选择/搜索/page锚点真实工作；匹配worker/cmaps/font/wasm；损坏/加密/取消有状态 |
| J32-07 | MD阅读/源码/对照、GFM/代码/标题/line定位；TXT纯文本；HTML/script/危险链接/远端图片不执行、不静默联网 |
| J32-08 | PNG/JPEG/WebP/GIF实际解码、缩放拖动旋转/动画控制；伪装扩展名/损坏/超大像素拒绝，原图字节不变 |
| J32-09 | 未支持/空/超限/Office加密文件给明确中文原因及重试/原件下载；不无限loading、不默默转换PDF |
| J32-10 | DocumentWorkspace与列表共用壳；48px单行header、正确内容滚动、专注和小瑜/导航持续；614/1046/1655px、键盘/focus、重要链接无下划线 |
| J32-11 | 编辑当前内部asset生成新fileVersion/assetVersion，旧字节/hash不变；R3.1版本pin不变，显式采用触发正确格式/依据影响且不归零其他版 |
| J32-12 | MD/TXT并发CAS/幂等：两进程同键同payload只存一次，同键改payload拒绝，旧base冲突保留输入；失败回滚/未确认文件不成为当前版本 |
| J32-13 | Office OBO严格aud=office/scope=tool:office、客户user、原产品UUID/client/channel及Scope/org；无权限/套餐/席位拒绝，错误受众与service降级均拒绝 |
| J32-14 | create响应核验绑定/已签配置origin/mode/期限；不输出RP/refresh/OSS/DS secret，DS key只留平台；create回包丢失记录unknown且不重复建可写会话 |
| J32-15 | 同原fileVersion的view/edit/不同会话/产品/channel key隔离；内部单asset编辑锁，第二编辑方占用；到期接管fence阻止旧会话提交 |
| J32-16 | Document Server实际无cookie抓取；窄用途grant重复/Range合法，过期/撤销/换资源/错session拒绝；URL不进入日志，不变成任意文件代理 |
| J32-17 | DocsAPI原格式DOCX/XLSX/PPTX真实加载及view；脚本资源、WebSocket/TLS、中文和布局可见；不能以session HTTP200替代 |
| J32-18 | 超过旧5分钟仍合法编辑，返回时间驱动续租；lease过期/8小时绝对上限/profile修订变更不可复活；保存宽限不是新编辑授权 |
| J32-19 | 用户撤权/退出/席位或ACL变化停止续租和新取件；503保留服务故障不伪注销，授权失效不自切service；真实撤权若未获配置仍保留AC05 |
| J32-20 | 平台status1/4不创建版本；3/7明确错误；2/6才进入候选。编辑器dirty=false、平台error:0或events出现都不显示“保存成功” |
| J32-21 | callback由平台验原生签名/key/mode/URL；产品只读受信平台events，篡改/跨会话/重放/未知status/过期事件拒绝；原件view会话不能写回 |
| J32-22 | 两个Worker竞争同event，实际只下载/确认一份成功版本；响应丢失重放同ID；同event不同payloadHash拒绝，不复制费用或对象 |
| J32-23 | saveUrl只接受配置Document Server origin/合法下载协议，无重定向/SSRF/超限/zip炸弹；取回字节及格式/hash核验后才确认文件 |
| J32-24 | 真实DOCX编辑→关闭/保存事件→产品新版本→重新打开/下载实际内容；旧文件保留，成功receipt与hash一致 |
| J32-25 | 保存时baseFileVersion/assetRevision/ACL/正式交付/编辑fence变更，拒绝旧输入覆盖；候选冲突文件可恢复下载，不冒称已采用 |
| J32-26 | 多次status6/重复status2、事件乱序/64上限/临时URL到期准确处理；检查点与终态候选不混淆；必要协议缺口阻止错误提交 |
| J32-27 | 接到event后杀Worker，在下载后/confirm后/CAS前后逐切点重启，复用同操作和回执，未确认孤儿按R1封闭清理，已确认文件不误删 |
| J32-28 | 切页/关页/网络断开仍有受控保存取件；重新登录恢复原主体任务，不从内存重建；未保存离开/切模式给真实提示、dirty内容保留 |
| J32-29 | 当前平台真实合同若支持转换，合成DOCX→PDF经同一引擎、R2操作/receipt/输出hash验证；未具备正式接口时此项未通过，不用LibreOffice顶替 |
| J32-30 | 转换超时/未知/重复响应/临时URL丢失不盲目重复；转换结果继承原Scope/ACL，原Office不变，PDF非正式交付 |
| J32-31 | 私有draft内部asset登记及提交转绑定原子；本人/他人/同workspace共享边界正确；旧R3.1未关联内部文件可幂等升级不改字节 |
| J32-32 | 0008→0009、空库初始化、重复重放/catalog全核；删RLS/actor/版本唯一/FK/fence/终态保护的变异能被发现，池复用不串号 |
| J32-33 | R1 DB30/F24、EX30、R2全部能力故障、R3.1 J31/浏览器回归保留原语义；无新增付费AI，旧Web偶发F3竞争单列复验记录 |
| J32-34 | 新独立锁审计/密钥扫描/命名空间/Sonar/五必需检查、Linux standalone真实Redis浏览器；不扩大扫描排除、不跳过失败项 |
| J32-35 | 真实Office配置/平台发布版本、原产品×渠道profile/download_domain、Origin/WS/抓取/保存证据及安全审批记录齐全；默认不改生产/授权 |
| J32-36 | 代理开发走查完成，问题/复测/清理/指纹/PR/独立备份与三页设计同步；外部未验和用户上线验收如实标注，剩余路线更新 |

## 5. 真实联调前置及成本控制

平台PR777代码已合并；本轮只读实测Office路由存在、引擎内网200但正式公网入口404，原评论不再作为当前部署状态。实施A继续核对实际发布版本/profile并恢复既有正式入口；确证缺失或停用后才提出新增配置：精确Office平台client、原Jadera产品UUID×stable profile/download_domain、受控服务origin/callback、最小权限与安全key位置、测试回调抓取可达方案和回退。用户批准前不创建、启用、发版或变更路由。本仓scope也不授权修改平台仓。

本批不需要付费Atlas/模型，不重复秦岭项目。默认合成文件：3页中文PDF、短MD/TXT、5种小图片、含中文/表格的DOCX和最小XLSX/PPTX。已有用户小招标DOCX留R3.3，不在规划时打开或上传。真实Office一次view各格式、一次DOCX编辑保存、一次长编辑续租、一次DOCX→PDF；发现问题只重跑相关最小用例。真实OSS写入继续遵循既有独立验收前缀/授权，不追加桶策略或权限。

远端契约缺force-save/convert、临时URL保留或取件协议时准备具体差异和最小补齐请求；不让用户解释协议，不凭普通DocsAPI猜平台接口。可先完成B/C/本地联测，但F/J32-29/J32-35未通过必须保留“外部待验”，不得归档为整批完成。

## 6. 建议审批范围及开发出口

建议一次审批 **R3.2 A–H整体实施**：上述本仓文件服务/内部修订、必要0009、纯UI复用与独立依赖、Office OBO/租约/持久保存、新格式阅读、36项联合开发验收、CI/PR/长期设计及独立备份。代理自行完成开发验收，必要时用户正常登录。新增平台生产配置/发布或安全权限扩大仍按可审具体方案另行审批。

完成后提交可运行云端候选、真实新版本保存/下载证据及36项矩阵；统一更新设计150/计划490/实施记录/HTML。完成R3.2不等于用户已验收生产，不自动开始R3.3业务或切换线上。

## 7. 总路线与剩余批次

2026-12-08收尾：本仓文件/Office协议/恢复及交互开发验证已交付，最新代码完整CI48052842480/9项检查确证见实施170。36项矩阵已核为24项本地通过、7项部分通过、5项外部未验；余项的恢复条件与证据见收尾台账。用户已明确暂缓生产配置，真实Office/转换不宣布通过；后续只在批准恢复联调或取得正式契约后关闭对应项。

| 总批次 | 当前状态 |
| --- | --- |
| R0 / R1 | 完成；R1用户已验收 |
| R2 | 开发与CI通过，AC05真实用户撤权/团队目录、AC19技能信任仍保留 |
| R3 | R3.1开发验收通过；R3.2已批准实施，本仓验证收口、真实Office/转换待验；R3.3–R3.5未实施 |
| R4 | R4.1迁移恢复、R4.2具体切换回退计划待推进 |
| R5 | R5.1发布候选、R5.2审批切换/在线用户验收待推进 |

仍剩余 **3个总批次 / 8个子批次**：R3.2–R3.5、R4.1–R4.2、R5.1–R5.2。规划不减少计数；R3.2完成开发验收后剩7个。D桌面端独立保留，不进入本轮云端MVP。下一关口为真实Office联调启用审批与转换契约补齐；完成R3.2后下一项为R3.3详细规划。


实施授权登记（2026-12-08）：用户明确批准“R3.2 A–H整体实施”。基线6dfd9ae，分支codex/r32-file-workspace；下方规划前审批措辞仅作历史。已授权本仓实施及开发验收，生产平台新增配置/发版仍依具体方案审批。

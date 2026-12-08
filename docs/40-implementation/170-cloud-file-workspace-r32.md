# R3.2 文件工作台与 Office 保存实施记录

日期：2026-12-08（Asia/Shanghai）。状态：本仓A–E已实施，G/H开发验证与归档收口；F真实Office及转换未通过，不宣布整批完成。用户批准R3.2 A–H整体实施，分支`codex/r32-file-workspace`，计划基线6dfd9aea。承接R3.1最终完整CI48017339371/PR97。

## 1. 交付内容与前序承接

| 工作包 | 本仓实现 | 状态 |
| --- | --- | --- |
| A | 0009及R32物理模型，60表/922列；冻结0004–0008和既有模型 | 已实施，真实PG空库/升级/重放及catalog回归通过 |
| B | 同一资源授权的meta/content/HEAD/Range/download；内部asset与新修订CAS、幂等/冲突副本；草稿提交转绑定 | 已实施，实际PG/官方OSS SDK协议fixture通过 |
| C | 同一Shell/48px文件头，PDF.js中文/文本层/搜索/页码/缩略图，安全GFM阅读/源码/对照，UTF8 TXT、PNG/JPEG/WebP/GIF | 已实施，真实浏览器和字节断言通过；不支持格式保留下载 |
| D | office精确OBO、平台create/read/renew、受保护fetch grant、actor RLS、资源别名、共享asset租约/fence | 已实施，正式协议fixture验证；实际平台产品登记未核验 |
| E | 平台事件去重、status6检查点、status2字节核验和CAS、R2 Worker/lease/fence、同凭据族恢复、杀进程恢复、Next后台收件 | 已实施，真实PG/OSS与独立进程故障验证；真实Office引擎仍待验 |
| F | 原格式真实view/edit/save/read-back、受控Office登记、DOCX→PDF | 外部待验；Office公网入口404，实际profile/版本未核实，转换正式契约缺失 |
| G | R1/R2/R3.1回归、新文档测试、浏览器、独立锁审计、闭包、CI/Sonar | 本地已执行项如下；远端完整结果见[PR97当前检查](https://github.com/vxture/vx-agent-jadera/pull/97/checks)及独立备份CI附录 |
| H | 设计150/计划490/三页HTML/审批500、实施与证据、PR/独立备份 | 按最终指纹持续补齐；外部待验如实保留 |

默认进程不自动跑DDL，不向生产旧Web写业务数据。只有明确配置Office origin并开启Worker开关才宿主唤醒；R2数据库保存任务/竞争/事件/恢复，Redis仅索引原加密凭据引用。原件全量hash核验后才切Range，64MiB上限保持。

## 2. 实际发现及修复

新增Office actor RLS不能借本人的session可见性判断另一个用户是否编辑，因此租约/fence持久放在共享asset binding；会话明细仍本人私有。升级前无actor旧记录归legacy-unbound，默认不可访问。

操作创建前不存在候选fileVersion，不能提前写FK；使用operation UUID作为上传幂等ID，字节确认后再写candidate关系。普通上传不能冒充Office候选：server candidate事实不存在时，必须从正式事件取件并用prepare比较内容hash。两进程争抢、确认后杀进程、CAS后响应丢失都复用相同操作/文件/回执。

R2短授权与长编辑承接通过同一原用户凭据族重验C1并追加同范围委托解决；不修改旧授权事实，不续撤销委托，不扩大额度。退出/中央撤权拒绝新抓取与续租；本人重新登录可恢复原会话凭据引用，其他actor不能接管。浏览器dirty=false仅是编辑器信号，页面仍等待PG成功回执。

R3.1采用配置pin保留旧fileVersion。新asset修订可通过原preview/commit显式采用，文件归属查询增加assetVersion关系，避免把同项目合法成员保存的材料误判为未授权。外部依据仍不能用内部修订接口修改。

宿主联合测试另发现Next instrumentation与API可能在不同服务端bundle：把运行时闭包放globalThis会跨Scope/Error类身份边界，导致未登录错误被误报503。改为模块内实例，跨bundle仍由同Redis锁/CAS保持凭据族一致。实际Next+OIDC+PG+协议DocsAPI+后台Runner测试已通过；合成DocsAPI明确不称作真实Office引擎。CSP改为运行时中间件，精确Office origin不冻结在构建时。

## 3. 开发验证与证据界限

本地执行过：后端unit80项、R1实际PG/OSS56项、R2执行32项、R2能力18项、R3.1领域25项；新增文档/Office25项与三组生产构建浏览器结果见[验收矩阵](assets/r32-acceptance-2026-12-08.json)。生产模型/工具调用0、生产DDL0、生产业务写入0。

真实浏览器基于生产构建、隔离PostgreSQL和实际HTTP/JWKS/OIDC，614/1046/1655px通过。PDF使用实际三页中文CID文本、匹配CMaps/字体/worker，画布渲染、文本层、搜索定位通过；4种小图片真实解码，GIF暂停/播放，MD脚本/危险链接/远端图片反例通过。Windows使用Next start；Linux standalone/真实Redis结果由CI单列，不把本机RESP fixture称为真实Redis。

两份独立生产依赖审计均为0漏洞；原5项必需检查与Sonar维持。默认无RUYIN/Bridge/SQLite/LibreOffice闭包，旧桌面和原始架构保留。协议fixture没有真实Office引擎，不证明WebSocket或实际分页、编辑保存；J32-17/24/29/30/35保持外部未验。精确每项状态及真实平台事件保留/终态合同缺口在矩阵列明；本地已覆盖满64条窗口拒绝、乱序/重复与URL失效。

## 4. 运行配置与批准关口

继续使用R3.1的`JADERA_CLOUD_*`数据库/身份/私有OSS/加密Redis配置。Office新增`JADERA_CLOUD_OFFICE_DOCUMENT_ORIGIN`、`JADERA_CLOUD_OFFICE_CALLBACK_ORIGIN`、受控验收用`JADERA_CLOUD_OFFICE_FETCH_BASE`及可选`JADERA_CLOUD_OFFICE_WORKER_ENABLED=true`。CSP只允许配置的精确文档服务origin/WS；Document Server JWT只能由平台签发，代码没有产品自签或共享fleet key。

本轮只读实测平台Office路由存在（401），ONLYOFFICE内网健康检查/脚本200，正式公网入口同路径404；实际部署SHA与profile仍未核实。旧issue未部署评论不再作为当前运行结论，正式转换合同仍不存在。具体管理面登记、合成验收、临时限定入口与回退见[500联调审批](../70-workplan/500-cloud-office-r32-integration-approval.md)。未批准前不改平台repo、client/profile、安全配置或公开路由，不合并/打tag/上线。

## 5. 路线与交付指纹

R0/R1完成（R1用户已验收）；R2开发/CI通过，AC05真实用户撤权/目录和AC19技能信任保留；R3.1通过。当前R3.2在本仓验证、真实Office/转换待验；R4/R5待推进。仍剩3个总批次/8个子批次：R3.2–R3.5、R4.1–4.2、R5.1–5.2，D桌面端独立。

初轮实施代码提交57982baa（远端等树414f21e8，tree3c6cbe61）；草稿[PR97](https://github.com/vxture/vx-agent-jadera/pull/97)。独立备份位于D:/MyWebSite/backups/jadera/2026-12-02-desktop-preservation-154546/r32-cloud-2026-12-08-review，含Git bundle、source/design/evidence及逐文件SHA256校验，后续修复采用追加文件保留各版。完整CI与本次文档交付提交以PR最新检查和备份manifest/CI附录为准。本记录不把实现代码存在等同于用户上线验收。


本地回归：后端80 + 数据库/OSS56 + 执行32 + 能力18 + 项目25 + 文件/Office25 = 236项，全部通过；三组浏览器（原R3.1、R3.2阅读/文本修订、合成DocsAPI后台保存）通过，consoleErrors=0。Office宿主测试在关闭编辑后离开文件页，由Next后台Runner完成新字节保存；此证据仍标记realOfficeEngine=false。本机真实PG、官方OSS SDK经HTTPfixture，Windows生产编译启动；CI负责Linux standalone/真实Redis。远端完整CI与Sonar以[PR97最新检查](https://github.com/vxture/vx-agent-jadera/pull/97/checks)为准，确证结果另存独立备份CI附录。


Sonar联测修复：Office后台宿主用例改为独立身份origin与独立平台/Office origin，直接通过现有固定origin客户端接入；删除fixture中的HTTP请求转发，不保留一个可接收外部路径的代理。专项真实Next/OIDC/PG后台收件复测通过，实际Office引擎仍未启用。设计三页在614/1046/1655px及明暗主题全部通过，36项实际状态可见、链接及两份冻结架构hash验证通过。


补充独立边界验收已完成：加密PDF提示与原始字节下载、后端meta的readable/readReason、超过8MiB文本下载降级、64MiB实际PG/OSS读取/Range缓冲区共用。消除二次收集和整串UTF8验证后，本地单用例RSS增量由423120896降至288059392字节；预算断言为512MiB，未宣称并发容量。R1数据库/OSS56项回归、新文档/Office20项及相关浏览器复测通过，累计后端相关227项。最新字节与PDF边界修订、完整CI以PR97当前HEAD和独立备份CI附录为准。


最终会话收尾验证：只读Office会话不产生Worker唤醒；编辑保存和R2延迟poll任务全部结束后清理索引，避免无待办仍轮换RP凭据。授权失效也移除无效唤醒，PG事实保留供本人明确恢复。专项真实Next+OIDC+PG/后台Runner用例已验证索引从无到有、保存完成后清空，协议故障/进程恢复20项复测通过。

## 6. 本轮收尾与真实运行核对

本轮在235项全后端联合回归之后，补充保存过程中到达冲突终态的回归；最终80项unit与25项文档/Office再次通过，累计236项后端相关测试。五个实际子进程切点（下载后、上传后确认前、确认后、CAS前、CAS后）恢复后均只有一个新assetVersion与一个成功receipt；确认后删除临时源仍无需重新下载。新终态在下载期间到达会阻止CAS，已确认候选保持可读。保存失败会释放本人原fence占用，不让用户空等旧租约。无修改关闭明确显示会话结束；关闭、失败和过期终态停止页面轮询，不再显示仍在等待保存。

严格数字status、事件摘要/时间/来源检查、完全相同重复去重；不同终态和满64条的无确认窗口拒绝猜测采纳。404平台路由故障不伪装成登录失效；保存源404/410记录DOCUMENT_SAVE_UNAVAILABLE，不循环重试。三组本地浏览器沿用生产构建和合成DocsAPI，真实引擎未计通过。并行构建曾与后端清理dist竞争，已改为后端产物完成后顺序构建云端；该基础设施失败不计为通过证据。

运行核对已从“平台未部署”的旧评论推进到真实结论：会话路由存在，Document Server容器和内网脚本正常，但office.vxture.com健康检查及编辑器脚本404。公开入口恢复、原产品×stable的实际登记/版本核验和正式转换合同是剩余外部工作。详见[只读收尾证据](../30-design/assets/r32-office-closeout-2026-12-08.json)与[500可审配置方案](../70-workplan/500-cloud-office-r32-integration-approval.md)。本轮未改平台repo、生产路由、安全配置、旧业务数据或密钥。

## 7. 交互恢复收尾与生产暂缓

用户2026-12-08明确选择“暂不改生产配置，保留待处理”，随后继续要求R3.2整体收尾。本轮继续完成本仓可独立执行的事项，不将继续开发解释为解除生产暂缓，也不再次请求同一项审批。正式入口、产品登记核验、真实Office/转换仍保留外部未验；整批计数保持3总批次/8子批次。

实际生产构建浏览器先复现两项问题：“重新读取会话”销毁并重建编辑器，destroy次数从1增至2；失败操作已确认候选，但页面没有下载入口。现将会话状态反映与编辑器生命周期分离；同一会话授权恢复也保留当前编辑器和未保存文字。异步读取/恢复结果按当前页面代次核验，不能覆盖已离开的会话。已关闭/失败/过期会话不再提供“结束编辑并保存”。

失败操作仅在具有已确认候选fileVersion时显示“下载未采用的保存副本”；链接仍走原文件服务/Scope/资源关系鉴权，不暴露临时saveUrl。实际下载哈希与取回候选一致；原asset指针和成功回执数保持不变。缺候选不会产生下载入口；副本不标为已采用、检查点或正式成果。

专项25项文档/Office回归、独立云端生产构建、浏览器刷新/授权恢复/失败候选下载、原后台保存和无修改关闭全部通过。没有新增后端计数，完整基线仍为236项；本轮新增的是浏览器行为断言。测试中一轮定位器误匹配Next路由播报与业务alert，已修正后重新复现真实缺失链接，不将测试自身错误计作产品缺陷。仍使用合成DocsAPI，不证明真实ONLYOFFICE分页/编辑保存。证据见[交互收尾](../30-design/assets/r32-interaction-closeout-2026-12-08.json)。

前一提交f5b5d4a的完整CI48049502954、9项检查、Linux standalone/实际Redis及三组浏览器通过，现已长期收录[CI确证记录](../30-design/assets/r32-verified-ci-2026-12-08.json)。本次提交继续走同一套完整CI，最终检查按[PR97当前head](https://github.com/vxture/vx-agent-jadera/pull/97/checks)及独立追加CI附录核实，不能沿用旧绿灯。本仓交付与真实联调分别记录，旧桌面、原架构及0004–0009均未改。

## 8. R3.2收尾台账与恢复顺序

本次不增加运行时代码。再次核实平台main仍为67a88281，Office/转换合同没有变化；核实dee62f2的完整CI48052842480共9项检查全部通过。对应本地78ca22e/tree5d4feaed，236项后端相关测试、Linux standalone/实际Redis及三组浏览器证据已归档。CI确证新增agent-server/portals/cloud的Git对象清单指纹；本次仅修改交付资料，该源码与测试指纹保持一致，后续文档审查CI单独记录。

验收矩阵J32-34从过时的“部分通过”修正为本地通过：36项中24项本地通过、7项部分通过、5项外部未验。其余12项均有本地已完成部分和明确的真实服务/契约缺口，不再把它们混列为尚待本仓继续开发的事项。[机器可读收尾台账](../30-design/assets/r32-closeout-ledger-2026-12-08.json)逐项列出缺口和验收证据。真实Office/转换未通过，R3.2整体保持未关闭。

| 恢复顺序 | 外部依赖 | 待完成验收 |
| --- | --- | --- |
| 1 | 既有Office入口与原产品登记 | 解除暂缓后按500恢复/核验；记录实际部署/profile/revision/domain，不更换商业身份 |
| 2 | 真实ONLYOFFICE引擎 | 原格式浏览、中文/布局、编辑续租、保存重开、加密文件、断网/关页 |
| 3 | 原用户权限与原生回调 | 撤权/席位/ACL/退出和签名/key/mode反例；保留AC05，不绕过平台验签 |
| 4 | 正式保存事件契约 | 窗口/截断/终态/消费确认、临时源保留期限；本地拒绝歧义策略不能替代平台保证 |
| 5 | 正式转换契约 | 用户OBO/原登记下DOCX→PDF执行/查询/幂等/未知结果及hash，再经R2落库与真实验收 |

用户暂缓生产配置的决定继续有效；本轮没有重试生产联调、修改平台仓、发送平台消息或新增权限。方案500补齐具体合同核对清单，但不虚构平台转换URL/字段。下一项是按上述条件恢复真实联调；在条件未满足前，保留外部待办和3总批次/8子批次，不把重复本地测试当作批次推进。

## 9. Office未保存状态与文件头离开保护

本轮继续核对J32-10/J32-28，发现一个本仓遗漏：OfficeReader直接向Shell上报dirty，但DocumentWorkspace的返回/修订选择只检查自身text与baseline，因此Office未保存时可直接切换修订。真实Next生产构建的浏览器先复现：期望1次离开确认，实际0次；该失败是产品行为，不是测试模拟计数。

文件工作台现将Office和文本的dirty合并，由同一事实驱动文件头保护和Shell离开提示。取消修订切换、取消返回均保留原URL、编辑器实例、会话创建数和文字；不会先卸载编辑器触发保存再询问。后端仍独立核定资源可写和成功回执，本地dirty不授予写权限。

生产构建、Office浏览器原后台保存/无修改关闭/刷新/授权恢复/失败副本下载及新增两个取消跳转用例通过；PDF、Markdown安全阅读、图片、文本修订与多宽度回归也通过，consoleErrors=0。云端单元/依赖闭包/产品隔离检查通过；后端代码与DDL未改，236项基线不增加虚假计数。本次提交完整CI仍经PR97按head记录。证据见[导航保护收尾](../30-design/assets/r32-navigation-closeout-2026-12-08.json)。

此前“本仓开发完成”是已执行用例的开发验收结论，并不保证不存在遗漏；本轮把新增可复现缺陷单独记入交付，未把它归咎于外部服务。再次只读核对正式Office健康检查和编辑器脚本均404，平台main与契约未变。用户暂缓生产配置继续有效；24项本地通过/7项部分通过/5项外部未验及3总批次/8子批次保持，真实Office和转换未通过，不宣布整批完成。

## 10. 故障注入用例的调度等待修正

完整CI48058338239的test-coverage失败，定位到既有五切点杀Worker用例：要求到barrier，子进程却返回done。该helper把一次tick未领到任务当作结束；执行账本允许退避、未来调度或租约等待，这个退出条件不能证明目标操作已完成。原CI没有记录具体哪种不可领取条件，因此不臆断是某个宿主慢或生产故障。

隔离PG中把目标dispatch延迟1秒可稳定复现同一done-before-barrier分支。修正helper：按operationId匹配中断点；有界等待目标Run事实，不因单次空闲结束；杀进程后查询实际PG租约失效再接管，替代固定2100ms；最终既核对目标Run成功，又核对新修订/回执/字节唯一性。父进程在异常和超时也清理子进程。

修复后25项文件/Office测试通过，仍覆盖下载后、上传后确认前、确认后、CAS前、CAS后五个中断点；保留已确认后删除临时源的恢复反例。本轮没有增加后端测试计数，基线仍236项，没有改生产Worker超时、租约、重试、调度逻辑或DDL。失败run保留，不把失败标作通过；新提交完整CI单独核对，证据见[进程恢复验收](../30-design/assets/r32-process-recovery-2026-12-08.json)。

## 11. 文本保存快照与迟到响应隔离

本轮发现并用真实Next生产构建/隔离PG复现两个文本保存竞态：实际修订已在后台保存、响应被延迟时，编辑框仍可追加输入；用户确认切换修订后，旧响应完成会把页面跳回保存结果。第二项必须等完整响应正文与后续导航结束再判定，两个requestAnimationFrame不足以证明没有回跳；已保留实际失败断言。

现在保存点击使用内容快照和同一幂等键，响应未完成时编辑区只读。登记绑定、提交保存、成功/冲突/错误和finally均按当前文件加载代次处理；新文件加载设置自身saving状态，旧保存不能跳转或修改新页面。用户确认离开不撤销已发的服务端保存，也不删除已确认修订。

浏览器延迟的是经真实BFF完成PG/OSS保存的响应，修复后切换到原文件仍停留在选择的页面；新修订字节与提交文本完全一致，本版采用pin保持原文件。另用延迟503验证旧错误不会出现在新文件页。测试首次清理延迟路由发生抢先unroute，已改为等路由交付完成；窄屏下修订选择非可见，场景切回1655后再验证跳转，不把测试自身失败算成产品缺陷。

本地独立生产构建/类型/单元/闭包与产品隔离检查通过，阅读与文本修订浏览器（含多宽度、PDF/Markdown/图片）及Office保存/恢复/离开保护回归通过，consoleErrors=0。后端、DDL与依赖锁未改，后端基线236项；新增浏览器断言不虚增计数。证据见[文本保存收尾](../30-design/assets/r32-text-save-closeout-2026-12-08.json)。最新提交继续按PR97完整CI核验；真实Office/转换待验、生产配置暂缓及3总批次/8子批次保持。

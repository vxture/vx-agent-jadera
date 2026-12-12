# R3.2 统一文件工作台、ONLYOFFICE 与版本保存设计

2026-12-12当前补记：最新共享服务合同已在独立云端候选实施，采用私网create与签名产品推送保存，远端read/renew不再进入活跃组合根。详见[设计240](240-shared-documents-office-adaptation.md)和[实施290](../40-implementation/290-shared-documents-office-adaptation.md)。本地协议/PG/浏览器验收与真实引擎关口分别记录；未生产发布。下文按日期保留。

2026-12-10后续状态：Office已实际迁入独立平台root /srv/md0/office，Jadera已实际迁入/srv/md0/jadera；两个服务容器/网络/挂载隔离，迁移证据见计划590第6节。共享Office最新create/callback及签名产品保存合同差异已核对，下一项按[计划600](../70-workplan/600-jadera-shared-office-adaptation.md)适配独立云端候选。下文旧read/renew是保留的历史设计，不代表现行兼容；本次未修改业务Office代码或宣称save/reopen已真实通过。

2026-12-10最新来源校正：平台origin/main的7ad99f9d已包含PR787/788，Office逐产品profile运营入口已经移除，保留customer OBO来源保护和产品确认保存，现行只有POST create/callback。本文件下面旧GET/read/renew与租约字段是历史协议；Jadera适配尚未跟进，不能拿fixture通过当最新平台兼容。用户当前只要求Office独立宿主迁移，执行范围见[计划580第6节](../70-workplan/580-platform-office-l1-execution-plan.md)，不在本轮重写平台授权或Jadera接口。

2026-12-10用户新决定：Office是与Atlas/Runos并列的L1第三方共享能力，全部受信平台产品默认不限额调用，独立部署，无Office商业开通/套餐/席位/计费运营。本设计下文的逐产品profile与强制用户OBO是旧协议事实，目标方案由[计划580](../70-workplan/580-platform-office-l1-execution-plan.md)取代；文件ACL/租户隔离、限定文档票据、回调验签及保存CAS继续有效。现有运行协议尚未实施替换，不把设计决定写成已上线。

日期：2026-12-08（Asia/Shanghai）。状态：R3.2已获A–H实施批准，本仓实施与开发验收收口中；真实Office/转换外部关口未关闭。任务见[490](../70-workplan/490-cloud-file-workspace-r32-plan.md)。前述规划阶段保留在Git历史；本次实施新增0009及独立文件工作台，未启用平台或修改生产配置。

## 1. 本批定位与承接

用户已批准并完成 R3.1 A–H 开发验收，最终提交19384ab6、tree325de592，完整CI48017339371、Sonar及Linux standalone/真实Redis通过。本批沿用独立 `portals/cloud` + `agent-server`、可信Scope、PG/私有OSS及R2执行链，接通“点击材料 → 原格式浏览 → 合法内部文件编辑 → 保存新版本 → 重开核对”。原件、编辑副本、版本采用和正式交付各有独立事实。

这仍是云端Jadera；工作副本历史目录名不代表产品。不能引入RUYIN包、Bridge、SQLite或本机Office进程。现有 `office.vxture.com` / ONLYOFFICE 是唯一目标Office引擎。旧LibreOffice只留在尚未切换的历史代码，不进入新候选；Office默认浏览不转PDF。

| 前序已交付 | R3.2增加 | 给后序的稳定出口 |
| --- | --- | --- |
| R1不可变fileVersion/hash、上传确认、私有OSS | 同源metadata/content/Range、逻辑内部文件和新版本 | 精确fileVersionId/hash、可读性、受控字节入口 |
| R2授权/Worker/lease/fence/Call账本/outbox | Office会话、保存取件与恢复；同一Worker处理可恢复步骤 | R3.3引用位置/格式状态，R3.4修订保存，R3.5转换接口及失败语义 |
| R3.1项目/版本/来源、私有草稿、采用影响与永久主文件锁 | 从来源行/材料行进入同一文件界面；保存内部材料不偷偷改变版本pin | 编辑生成新fileVersion；采用仍走R3.1 preview/commit |
| R3.1 C1/OBO/受保护Redis会话 | office受众换票、用户与资源双重授权、续租 | 同一订阅和产品ID，禁止复制登录/共享Document Server密钥 |

不在本批实现：真实AI解读/写作、通用知识库/Karda、多人协同合并、图片编辑器、全部旧格式转换、完整业务DOCX组装与正式交付。R3.5负责最终标书DOCX/PDF质量；R3.2提供文件和转换能力基础，不把合成转换测试叫标书交付。

## 2. 已核对事实及外部依赖

本次读取Jadera本地代码、平台GitHub权威源码和已授权worker02只读运行事实；未修改平台检出或运行配置。平台main为67a882812b3878017d63424ff24d9dcce1027635，相对91bb731c仅增加AI05诊断，Office合同未变。跟踪[756](https://github.com/vxture-platform/vxture-platform/issues/756)的未部署评论已不能代表全部运行事实：真实session路径返回401 office_token_invalid，已存在该路由；不能据此推断PR777全部迁移/续租或产品profile已启用。现有ONLYOFFICE容器健康，内网healthcheck/api.js均200；正式office.vxture.com对应路径均404。产品登记和实际平台SHA仍待核验，公网入口需恢复后才能真实联调。早期五分钟入场期不等于编辑会话总期限。

| 项目 | 实际证据 | 设计结论 |
| --- | --- | --- |
| 新候选文件入口 | R3.1只有授权附件下载；没有统一阅读/编辑UI | 增加单一工作台，保持现有列表/上传入口 |
| 旧Office路线 | 原 `api/office/[operation]` 返回503；旧helper由产品自签Document Server JWT | 不迁移共享secret原型，不把旧helper计作真实接通 |
| 可复用视图 | shared/presentation下DocumentPage、PDF/MD/图片/Office组件及纯CSS | 审核后拆取纯视图；不能依赖旧shared包而带入workbench闭包 |
| 平台创建/读取/续租 | POST sessions、GET sessions/:id、POST :id/renew | 路径和字段按已核定版本，不猜通用SSE或另写平台适配器 |
| 文档回调 | 平台验原生签名/key/mode/saveUrl后记录events，返回error:0 | 产品以OBO取件并独立完成下载、校验、CAS；收到事件不等于已保存 |
| Office生产登记 | session路由存在；实际平台版本/profile尚未核验，Office公网入口404 | 不能宣称已可用或仍完全未部署；先修复既有入口并核验原产品登记，新增配置先审批 |
| force-save / 转换 | 已读session router无force-save/convert端点；本地DocumentPort仅接口 | 实施A核定正式转换协议。缺失则登记平台能力缺口，不绕过平台用fleet key |
| 取件事件 | eventId=hash(session/status/saveUrl)，最多64事件；无消费确认API | 产品本地持久去重、及时取件；临时URL生命周期和事件上限须实际验证 |

源码指纹在 `assets/r32-plan-sources-2026-12-08.json`。这些是源码/跟踪证据，不是生产启用证明。本次没有向平台或他人发送消息；具体缺口清单供实施A核定和后续授权协调。

## 3. 一个文件入口与显示方式

页面复用R3.1云端Shell、导航/小瑜全局状态及48px单行头部。文件点击进入 `/projects/{projectId}/files/{fileVersionId}`；保留真实href、返回来源、刷新/前后退和精确版本。草稿文件经本人draft上下文打开；不暴露无上下文的任意fileId。版本材料与项目来源共用同一个DocumentWorkspace，不再复制项目专用“源码预览页”。

头部一行：返回、文件名、用途/只读或编辑状态、版本选择、下载/专注。PDF/MD/图片工具条在内容区按格式出现；Office自己的工具栏只在文档区域。展示空间优先，小瑜保留全局开合状态，窄屏用可关闭抽屉。加载、实际进展、错误和恢复必须明确；没有模型调用时不显示“小瑜正在分析”。

| 格式 | 本批浏览与定位 | 编辑政策 / 失败 |
| --- | --- | --- |
| DOCX / XLSX / PPTX | ONLYOFFICE官方DocsAPI原格式view；中文、分页/工作表/幻灯片由引擎展示 | 当前内部授权文件可edit；外部依据/历史/归档/正式交付只读 |
| PDF | PDF.js；页码、缩略图、缩放/适宽、文本选择与搜索、page锚点 | 只读；加密/损坏有状态和原件下载，不依赖浏览器插件猜测可读 |
| Markdown / UTF-8 TXT | 阅读/源码/对照；GFM表格/代码/标题锚点，TXT按纯文本 | 仅当前内部MD/TXT可CAS保存；外部源码仅查看、禁任意HTML/远端图片追踪 |
| PNG / JPG / JPEG / WebP / GIF | 适配/原尺寸、缩放、拖动、旋转；GIF播放/暂停 | 只在视图变换，不重写对象；图片尺寸/解码故障有恢复 |
| SVG/HTML/AVIF/BMP/TIFF/老Office | 默认下载或明确“当前格式尚不支持在线浏览”；AVIF仅验证后启用 | SVG/HTML绝不原样内联；不承诺转换服务未覆盖的格式 |
| 空文件、伪装后缀、超限、加密、损坏 | 统一原因、重试、下载；保留页面和输入 | 不转圈冒充处理，不静默换成PDF/MD掩盖失败 |

文件meta返回后端计算的 `format/readable/editable/reason`，不是浏览器按扩展名授予权限。大小范围承接R1单文件64MiB和R3.1配置总20MiB，R3.2不自动扩容；查看历史合法文件不被创建表单20MiB限制误拦。MD编辑限2MiB UTF-8、图片解码限50MP、PDF搜索可取消且画布只渲染可见页。PDF大文档和图片内存边界以实测结果锁定，不扫描全页一次生成canvas。

阅读定位使用 `{fileVersionId,sha256,location}`：PDF为1-based page/可选矩形；MD为稳定heading/line；TXT为line。Office页定位仅声明实际支持的能力，不虚构精确坐标。R3.3在此协议上做证据引用，阅读不创建AI Run。

## 4. 数据归属、不可变版本与最小增量

冻结0004–0008和既有模型。拟追加0009及R3.2物理模型，A先核定完整列/FK/索引/状态转移与服务最小权限，再写领域代码。既有57表/851列是入口基线；不能在详细核定前宣称最终表数。

| 既有实体 | 本批用途 / 拟增量 |
| --- | --- |
| file_versions / file_objects / upload_intents | 原字节和哈希依旧不可变；Office保存/MD编辑通过同一上传确认建立新fileVersion，不能改原row或旧对象 |
| assets / asset_versions | 复用逻辑内部模板/企业材料族及其精确fileVersion修订；当前指针CAS，不能把file_versions.revision_no全局identity当文件族版本号 |
| office_sessions | 补主体、上下文、resource/asset/baseFileVersion、ACL指纹、provider引用、租约/上限/宽限、credentialRef、状态；仅保存引用不存明文OBO/编辑JWT/saveUrl |
| save_receipts | 复用成功保存回执，按session/providerEvent唯一；payloadHash防同键改内容；将saved_file_version及本地assetVersion绑定完整 |
| 拟增asset_bindings | 内部asset与draft/project/version关系，复合Scope/project/version FK；draft绑定含私有actor策略；创建项目时原子转为正式绑定 |
| 拟增document_operations | 保存/转换的持久命令、收件状态、失败/冲突、幂等payload、执行Run/Step引用；不能另建一套调度器 |
| 拟增file_derivations（仅转换交付需要时） | 输入fileVersion/hash、格式、provider版本、结果fileVersion/hash和操作唯一关系；继承原资源ACL，不伪装成新招标依据 |

projectId/compilationVersionId与draft引用需要明确nullable/XOR约束；不能只把隔离关系塞JSON。内部asset是否项目专属由绑定决定，本批默认每版材料独立可修订，跨项目材料猜ID不能取得编辑权。工作区共享知识库管理不在本批扩大实现。

R3.1现有内部files只有精确fileVersionId：打开时可做幂等“登记为逻辑内部文件”，生成初始assetVersion但不改原字节、不改项目main/Basis。旧来源不能通过更改用途变成internal。新增保存只移动asset当前指针，版本模板/材料pin仍不变；用户选择“本版采用新修订”时走R3.1 preview/commit及精确文件归属/格式影响规则。外部依据不提供“另存后替换原件”捷径，项目主文件规则继续由R3.1唯一控制。

## 5. 授权下载、Range与会话隔离

普通阅读每次先C1/Scope及资源关系鉴权，再访问OSS。content与download使用同一授权函数；HEAD不旁路、不查询其他Scope对象。`ETag`取不可变SHA-256，private/no-store、nosniff；content只对已判定的安全格式使用inline，Office/未知类型保持下载控制。

本批先用R1已确认、完整hash核验的有界字节提供单Range：206及Content-Range；无效/多Range为416；If-Range不匹配返回完整200；HEAD和Range范围仍逐次鉴权。64MiB上限下不因URL Range绕过完整性核验。不先引入OSS匿名直链或跨租户hash缓存；并发/内存实测若不达标，再核定受控spool/分块摘要方案，不能静默改成未核验直传。

Document Server抓取文件不能带用户RP cookie，也不能拿永久OSS链接。产品签发短期、窄用途的opaque fetch grant，只存摘要/密文引用，绑定原Scope、主体、localSession、fileVersion/hash、mode、ACL修订、期限。无文件枚举、任意URL或请求自报租户。该grant只用于Document Server读取既定字节，支持其合法重复/Range请求，不能误设一次性导致加载失败；撤权/关闭/代际变化立即拒绝后续抓取。生命周期按实际抓取和租约核定，URL/query从访问日志及证据中清除。

抓取grant不是另一套长期授权：后端用受保护用户凭据引用重建可信Scope并查session/ACL。产品本地关闭、fence与ACL变动立即生效；平台成员撤权受C1已有最长30秒刷新窗口约束，不能声称瞬时失效。grant缺live身份核验时拒绝读取；没有把浏览器cookie或refresh令牌放进URL的退路。

平台生成的documentKey取决于product/channel/workspace/resourceId/version，未区分view/edit。产品提交的resourceId采用本地会话的opaque隔离别名，后端持久映射真实资源；version仍精确fileVersionId，ACL指纹独立。避免浏览会话命中另一个编辑缓存看见未保存内容。首版采用单asset编辑租约，不做多人共同编辑；并发编辑方明确占用/过期接管，view可并行，旧会话不能在接管后提交。

## 6. ONLYOFFICE 正式协议与保存过程

平台当前代码（待核对实际部署版本）：

| 调用 | 已核定协议 / 产品责任 |
| --- | --- |
| POST /platform/office/sessions | customer OBO，aud=office，scope严格tool:office；原产品UUID×渠道登记、client、当前用户/成员/套餐/席位；resourceId/version/title/fileType/mode/downloadUrl/aclRevision |
| 创建响应 | sessionId/documentServerOrigin/已签editorConfig；admissionExpiresAt/leaseExpiresAt/editDeadline/expiresAt/renewAfterSeconds；authorization=product_asserted_acl |
| GET /platform/office/sessions/:id | 精确user/tenant/workspace/product/client/channel；返回events、editingLeaseActive、saveState=product_cas_required |
| POST /platform/office/sessions/:id/renew | 再次核对原resource/version/aclRevision；不能改变资源/模式，过期租约不可复活；profile修订变化拒绝 |
| POST /platform/office/sessions/:id/callback | 由Document Server调用平台；平台验原生签名、documentKey/mode、可信saveUrl，记录eventId/status/saveUrl/receivedAt，ack为error:0 |

本仓 `createTokenExchange` 已加入精确office受众，并与原Atlas/Runos/Vxture能力及Office OBO联合用例验证；禁止拿vxture/Atlas票替代，禁止OBO转service。Document Server密钥留平台，浏览器只拿受限已签配置，RP/OSS秘密不进入配置或前端包。

状态：创建中 → 载入中 → 浏览/编辑中 → 等待保存事件 → 保存字节中 → 核验中 → CAS提交 → 已保存新版本/冲突/授权待恢复/失败。`onDocumentStateChange(false)`只描述编辑器，平台error:0只说明收件；只有PG成功回执且新版本可读才显示“保存成功”。

保存流程：

1. 产品原子建立本地session/编辑锁/幂等意图，C1与内部资源写权限通过后换office OBO；固定平台origin发请求。create无远端幂等/结果查询键时，超时记unknown，不自动重复建可写会话。
2. DocsAPI只在文档内容区挂载；onReady/dirty/error来自真实引擎。按返回renewAfterSeconds续租，每次重验用户和产品ACL。当前main常量：入场5分钟、lease15分钟、编辑绝对上限8小时、迟到保存宽限15分钟；客户端按返回时间工作，虚拟时间边界需测试。
3. 保存动作使用正式可用的编辑器关闭/平台保存能力。未核定force-save接口前不提供必然即时保存的承诺。编辑器关闭后继续显示“正在保存”，收件Worker不随页面卸载退出；不因dirty=false销毁唯一恢复线索。
4. 受保护vault续期原用户OBO，定期GET对应session。每个新event在PG登记，再由R2持久步骤受限下载；进程重启按eventId恢复。授权撤销/凭据失效停止取件/续租并显示恢复，不能用service身份绕过精确caller。会话凭据引用不绑定浏览器内存，也不允许退出后复活RP会话。
5. 仅status2/6进入保存候选；1为活动、4为无变更关闭、3/7为错误。平台来源、session及URL allowlist复核；无重定向/任意host代理，限制大小/解包比/OOXML类型，hash核验后确认新fileVersion。
6. 同事务检查asset/baseFileVersion/ACL修订、编辑fence、项目归档/正式交付与session权限，追加assetVersion、成功receipt和事件。旧输入不覆盖，保存失败不移动当前指针；冲突结果作为可恢复副本保留，用户可下载/另存内部新修订。
7. status6为检查点但编辑器可能仍活动：先保留候选，不移动新基线或错误重开同documentKey；按实际支持的终止/保存协议结束当前编辑，再采纳并以新key重开。若平台协议不足，A登记差异，不能把多次force-save都CAS到初始旧基线。
8. 成功后重开已保存fileVersion，下载核对内容/字节hash。旧fileVersion、原件、旧项目pin及输出保持。采用变化另走R3.1。

当前events无push/ack，临时saveUrl保留时间、64事件上限、多个status2/6排序与临近宽限取件是必须验证的真实边界。保存候选失败记录是业务状态，不能直接把安全URL写到前端日志。若缺平台协议，保留明确未完成项，不把fixture通过当真实Office通过。

R3.2收尾补核：不把事件数组顺序当成引擎保存顺序。严格接收数字status和同一session的事件摘要，完全相同重复可去重，同ID不同内容拒绝。检查点先入候选，单一终态随后处理；多个不同status2、成功与失败/无变更终态并存、满64条的无确认事件窗口均停止自动采纳并显示失败，不能猜“第一条/最后一条为准”。平台补齐终态序号/截断标志/消费确认前，此策略只保证不误提交，不保证这些歧义可自动恢复。临时取件404/410明确记录保存源不可用，不转为登录过期或无限重试；候选已确认则以已核验的本地不可变字节恢复，不再依赖临时URL。逐切点覆盖下载后、上传后确认前、确认后、CAS前、CAS后杀进程恢复。

R3.2交互收尾：读取会话状态不得销毁、关闭或重新创建正在编辑的DocsAPI实例，必须保留未保存内容；恢复同一会话授权时，已有编辑器同样保持。只有明确结束编辑、离开文件或显式重新打开浏览才走编辑器生命周期。失败操作若已有确认过的候选fileVersion，提供经原资源鉴权的“下载未采用的保存副本”，明确它未被采用，不伪装成检查点或成功修订。原件和当前asset指针仍保持；无候选时不显示下载链接。用实际Next、隔离PG及合成DocsAPI复现/验证，不把这类交互证明计作真实ONLYOFFICE验收。

同一文件工作台的离开保护必须合并文本与Office的未保存事实：Office仅发出的dirty信号不得只上传到Shell而绕过本文件头的返回/修订选择。取消切换修订或返回时保留同一URL、原会话、编辑器和文字，不能先销毁再询问；允许离开后仍依原会话/后台收件规则处理，不把离开确认当成保存成功。保护状态仅取本地编辑事实，服务器仍独立核定资源可写和成功回执。

故障注入验收必须等待目标操作的事实，不能把一次Worker无任务可领取当作测试完成；执行账本的退避/租约本就允许暂时空闲。进程切点按operationId匹配，杀进程后按数据库实际租约失效再接管，采用有界轮询；测试增加隔离库延迟调度反例，原生产Worker超时/租约/重试策略不变，五切点、唯一修订和回执断言保持。

文本修订提交使用点击时的内容快照及幂等键；保存响应未完成时编辑区只读，避免提交后新增文字被导航丢弃。用户确认离开或切换文件后，旧请求只能保留其服务端结果，不能更新新页面的文本/错误/保存状态或触发回跳。每次异步边界按文件加载代次核验；离开不等于撤销已发保存，不盲目重复或删除已确认修订。延迟实际保存响应的浏览器测试同时核对原件/本版采用pin不变和新修订字节，不能只断言提示文字。

键盘验收等待历史前进/返回后的页面内容恢复完成，再从明确起点验证焦点顺序；不能只在Tab之后瞬时断言activeElement不是BODY。收起或因窄屏隐藏的框架导航不应继续接收键盘焦点，展开入口和可见内容保持正常可达。

自动续租只在有真实编辑活动/可续租UI且授权仍有效时执行；页面消失不后台续满8小时。保存收件可独立继续到已知保存终态/宽限边界，重试按R2退避和剩余时间调度，不能忙轮询无限挂起。平台事件由HTTPS/OBO读取并依赖平台对Document Server回调的验签，不声称每个GET事件自带独立签名。内部文件编辑是人工操作，相关记录进入统一任务/活动面板，小瑜只解释已保存、待处理或冲突等真实状态。

浏览器BFF与保存Worker引用同一受保护凭据族，跨进程共用刷新锁/CAS，不能各复制一枚refresh令牌自行轮换。Office引用记录不延长用户授权，RP退出/中央会话失效同时停止相关续租和新取件；已有合法落库候选继续可追溯，需用户恢复身份后再处理。R3.1凭据TTL/刷新实现与R2授权端口必须联合测试，不因平台支持8小时编辑就默认产品具备8小时后台授权。

## 7. 本批API、模块和转换边界

以下为拟议产品API，不冒称平台已经提供：

| 产品路径 | 语义 |
| --- | --- |
| GET /api/jadera/files/{fileVersionId}/meta | 上下文、名称/格式/大小/hash、只读原因、允许动作和定位能力 |
| GET/HEAD /api/jadera/files/{fileVersionId}/content | 同源、关系授权、inline安全类型/Range；原download入口继续兼容 |
| POST /api/jadera/files/{fileVersionId}/editor-sessions | 解析上下文/权限、localSession意图和office OBO创建；模式只能后端核定 |
| GET /api/jadera/editor-sessions/{id} | 返回安全状态、活动/保存阶段、新版本引用及中文恢复动作，不返saveUrl |
| POST /api/jadera/editor-sessions/{id}/renew、/close | 精确session CAS；重验权限、续租/结束本地编辑意图；不假装存在平台close端点 |
| GET/HEAD /api/jadera/editor-content/{grant} | 文档服务抓取精确原件；opaque窄用途grant，逐次状态验证 |
| POST /api/jadera/assets/{assetId}/revisions | MD/TXT新版本或经确认上传的内部文件；expectedRevision/baseFileVersion/幂等命令 |
| POST /api/jadera/files/{fileVersionId}/conversions | 若正式平台转换协议具备，创建R2持久转换步骤；固定输出格式，不能传自报URL或脚本 |

新领域放agent-server/src/documents/，固定SQL注册且按document.view/edit/convert/receipt/renew最小action核定。平台Office外部协议放capabilities/office.ts或独立受审适配器，网络仍经platform/http.ts受控origin，不让BFF直接写SQL。云端UI在ui/documents/接DocumentWorkspace，路由共用既有项目Shell。新增依赖限独立锁：PDF.js/React Markdown/GFM及必要安全解析库，冻结版本/worker/cmaps/font/wasm对应；无旧shared包依赖。

R3.2转换验收限1个合成DOCX → PDF原语，结果经FileService保存且可下载。已核定session API不含convert，A必须从权威API/源码找到正式转换入口并核对授权、轮询、结果取回与过期/unknown语义；找不到则形成具体平台补齐清单，继续其他无依赖工作，但不能宣布R3.2整批通过。R3.5负责字体/目录/页码/长表全链与正式交付。

## 8. 实施顺序、开发验收与停止点

A锁协议/复用/数据增量 → B授权内容和资源修订 → C统一PDF/MD/图片 → D Office会话/续租 → E持久保存/CAS/恢复 → F真实受控Office/转换联调 → G前后序联合验收 → H设计/CI/PR/独立备份。A–H属于一个R3.2子批次，不新增八个路线批次。

验收用例J32-01–36见计划490。必须包含实际浏览器、真实PG/Redis、两个进程保存竞争、Worker杀进程重启、状态/保存边界与字节hash；真实Office还要验证脚本资源/WebSocket/Document Server抓取、原格式view/edit/save/read-back、跨用户/租户/工作区/渠道反例。通过代码和fixture不等于现有服务已启用。

实施默认合成小文件、隔离PG与对象HTTPfixture；平台/OSS真实测试只在已批准配置与独立验收资源范围。用户只需在必要时正常登录；新增Office客户端/profile/密钥、临时公网回调、权限扩大或平台发布必须先形成具体可审配置方案再审批，不凭“开始R3.2”擅自启用生产。无需重复要求用户提供协议、密码或S2S票据。

本轮只交详细规划。R3.2实施审批建议覆盖A–H、本仓必要0009、独立UI/依赖、36项联合开发验收；真实服务的既有配置可在受控范围验证，新增平台生产配置/发布仍独立审批。完成后更新详细设计；用户验收统一在R5上线。当前剩余3总批次/8子批次，R3.2开发验收完成后为7；下一项R3.3解读/需求/规划。


实施授权登记（2026-12-08）：用户明确批准“R3.2 A–H整体实施”。基线6dfd9ae，分支codex/r32-file-workspace；下方规划前审批措辞仅作历史。已授权本仓实施及开发验收，生产平台新增配置/发版仍依具体方案审批。


## 10. A实施锁定（2026-12-08）

0009已核定为60表/922列（入口57/851）；新增asset_bindings、document_operations、file_derivations。既有0004–0008和R31模型不改。绑定使用draft/project XOR及复合Scope/project/version FK；draft仅本人可见。session/operation按actor RLS；升级前无actor的历史Office记录明确标记legacy-unbound，不授予任何登录用户。新操作以幂等payload和PG行锁串行化；成功/冲突终态不可变。

私有草稿MD/TXT可同步CAS保存；Office在草稿内先支持view，edit在项目/版本建立后通过R2持久执行链提供，不能伪造项目/Run。原草稿提交需同事务把已有内部绑定转入首版。读取不会自动创建asset；首次有编辑意图时登记，不创建AI Run。原始外部文件不登记为可编辑asset。历史文件和正式交付始终只读。平台转换契约未补齐前conversion明确不可用，不以fixture伪造能力。


A补核：Office actor RLS不能用于跨用户编辑占用判断，因此占用authority在共享asset_bindings上持久保存ownerSession/lease/fence三列。office_sessions增加project/version/draft显式FK，外部只读会话不强行创建内部asset。此为0009最终922列候选。操作ID保留上传ID；candidate_file_version_id只在文件确认之后写入，避免把尚未存在的文件写入FK。ZIP验真限制压缩比、条目数、总展开长度和单条长度；仅允许标准无宏OOXML。


## 11. 已实施承接与当前限制

文件API、正文版本与Office会话由独立agent-server实现；云端BFF无SQL，正常Next路由复用原Shell。PDF.js6.5.438及配套worker/cmaps/fonts/wasm独立构建，真实中文PDF文本层/搜索/页码通过；Markdown/GFM安全渲染，PNG/JPEG/WebP/GIF解码及动画控制通过。当前PDF只渲染当前页及最多5个缩略图，不为全文搜索生成画布；图片在返回在线内容前先检查格式及50MP尺寸。

Office使用正式create/read/renew协议，原用户OBO、同凭据族refresh锁/CAS、actor会话RLS、共享asset编辑租约与fence。新增可选Next instrumentation宿主只唤醒Redis中的密文凭据引用，任务状态/事件/竞争仍在R2 PG。默认不开启，不在构建期间启动。生产启用要与正式Office配置和独立候选运行环境一起审批。保存操作ID同时作为不可变上传ID；结果确认后才写candidate FK，进程重启使用同一ID。

R2与C1的一个实际承接问题已处理：C1可信Scope很短，不能直接假定它授权8小时后台任务。Office Worker每次由同一受保护用户凭据重验C1，追加同主体/同actions/resources/maxUnits的新委托并移动Goal授权指针；不扩大额度，不续被撤销的委托，不复制refresh token或降级service。lease/接管fence、PG提交时Worker fence和版本CAS同时核对。

草稿内部MD/TXT可先保存新修订，提交项目时资产绑定同事务转入首版；版本配置pin仍指原修订，显式采用走R3.1 preview/commit。项目内已保存的新assetVersion加入原R3.1文件归属核验，其他合法成员可显式采用，不能因上传actor不同而误拒。

正式开发证据见[实施170](../40-implementation/170-cloud-file-workspace-r32.md)，外部启用/缺失转换合同见[联调审批500](../70-workplan/500-cloud-office-r32-integration-approval.md)。Fixture及杀进程恢复测试不等于实际ONLYOFFICE已上线；尚未执行真实Officeview/edit/save/read-back、真实8小时边界或DOCX→PDF。0009未在生产执行，默认云端候选未切换线上。


边界补验：文本阅读上限8MiB、编辑2MiB，由后端meta返回readable/readReason；更大的合法文件仍可按原授权下载。损坏/加密文件的“下载原件”独立使用授权原始字节入口，不受预览格式校验阻断。加密PDF真实样例已覆盖中文密码提示。FileService在server-only返回verifiedBytes，Range适配器复用该已校验缓冲区；UTF8验证按块进行，不构造整份巨大字符串。实际64MiB PG/OSS文件上传确认→内容读取→单Range验证通过，观测RSS增量约275MiB，未为Range复制第二份正文。该数字为单次本地用例，不宣称多请求吞吐或生产容量。


凭据生命周期收尾：浏览会话不登记后台唤醒；编辑保存完成后，等待相关R2延迟轮询Run结清再清理唤醒索引。无待办或授权失效时不继续后台刷新RP凭据，PG会话/任务事实保留，恢复须同主体显式授权。实际Next宿主用例断言只读无唤醒、离页后台保存成功、Run结清后索引清空。

## 12. 保存下载的连接中断恢复（2026-12-08实施登记）

本轮按已批准R3.2 E/G与J32-23/27继续补验：真实HTTP在200响应头和部分字节后断开，fetchCandidate目前抛出原始ECONNRESET，Office操作被误记为永久失败。完整响应前不得确认候选或移动asset指针；正文读取的连接故障应归类CAPABILITY_TRANSPORT，交还既有R2延迟恢复，复用同一操作、事件和候选ID。404/410临时源失效、64MiB上限与格式校验仍保留各自明确失败语义，不把协议错误当成瞬态重试。

验收先复现永久失败，再验证第一次中断后等待重试、无候选/回执/指针移动，恢复后同一Run与操作保存一份精确字节、一个assetVersion和一个成功receipt。本轮不调整Worker租约、超时或生产配置。此前CI48072942765的TARGET_FAILED仍缺底层事实；该独立复现不能代替对原间歇失败的归因，J32-27继续部分通过。

## 13. 事务回滚与业务冲突分离（2026-12-08实施登记）

CI48080446961已捕获candidate_downloaded恢复阶段的候选已确认、操作REVISION_CONFLICT、Run OFFICE_SAVE_FAILED。当前PG适配器把40P01死锁和40001串行化回滚与23505唯一键冲突混为REVISION_CONFLICT；Office将其作为永久失败。使用隔离PG的相反行锁顺序构造真实死锁，核验该匹配机制，再把已回滚事务故障归为PERSISTENCE_FAILED，沿用R2现有延迟承接。真实业务CAS与23505仍为冲突，不盲目重放业务命令；不改锁/重试/租约时限。

原生SQLSTATE诊断仅限服务端可信组合的可选观察钩子，不含SQL、参数、连接串或正文。五切点进程测试使用独立Scope，避免失败留下的Run污染其他用例；仍核验目标Run、唯一修订/回执与原字节。原CI若未捕获SQLSTATE，不冒称已确认其确切数据库死锁；按匹配复现和新CI事实分别记录。

收尾补核：CI48084086202的原五切点确实捕获两次40P01，并在同Run恢复成功，独立死锁反例及全部238项后端、云端浏览器/实际Redis通过；因此本地J32-27恢复验证可收口。旧失败运行未保留原生码的历史事实仍保留。该CI另一个旧Web交付job在Ubuntu EC2镜像下载系统包时耗尽20分钟，未执行测试。仅在临时CI主机将EC2 Ubuntu源替换为官方HTTPS源，保留Signed-By、套件/组件和全部包/检查，并为apt设置连接超时与有限重试；不调整job时限，不把旧LibreOffice引入独立云端闭包。完成后按新提交执行完整CI。

镜像入口补核：失败日志实际使用file:/etc/apt/apt-mirrors.txt Mirrorlist；首次辅助脚本漏掉该间接文件，尚不能算实际镜像修复已通过。现同时处理直接源和apt-mirrors.txt内的区域EC2 Ubuntu URL，保留mirror+file引用、镜像优先级、签名/套件与其他URL；样本验证两种布局和重放，实际效果以apt日志中的HTTPS下载和完整CI为准。

## 14. Worker停止后的取件与写入边界（2026-12-09实施登记）

按R3.2 E/G与J32-23/27/28补核：Office provider目前未接收R2传入的内部AbortSignal，而是使用tick调用方signal或固定取件时限。R2已因无有效数据停止后，下载可能仍继续，迟到正文仍进入候选准备链。应由同一尝试的内部signal贯穿受信收件读取与下载，并在候选准备/上传/确认/采用的异步边界检查停止；不得因停止把会话标为永久失败，已确认文件/原采用继续保留，恢复沿用同一Run/操作。

隔离PG与真实HTTP将下载停在响应头和部分字节后；核验R2内部无数据停止确实断开socket，释放迟到正文后无上传/候选/成功回执/指针移动，再显式恢复原Run并核对精确字节与唯一修订/回执。沿用既有R2无数据时限，不添加总时限、不改变生产配置、DDL或正式Office协议；合成服务证据不代替真实引擎。

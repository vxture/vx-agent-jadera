# 招标文件与关联材料：只读展示、依据归属与采用管理

规划日期：2026-11-30（Asia/Shanghai）。用户已批准 F1 -> F2 -> F3 -> F4
连续实施并测试验证，并于同日明确要求“推进上线”，本批发布已获批准。
以下未上线检查点保留为历史；按第 13 节完成当前发布。继续现有产品检出目录，
不创建 worktree，保留业务原件和历史。

## 1. 已确定的业务约束

1. 一份标书项目只对应一个当前主招标文件，所有编制版本共同引用。版本配置
   不得单独指定主文件，新建版本也不得绕过约束。
2. 主文件和招标附件、正式补遗/澄清均为外部原件。入库后原始字节、原始文件名、
   内容指纹和来源记录不可覆盖或编辑；人工和 AI 均无修改原件的能力。
3. 首次需求确认前允许纠正上传错误：新原件入库、切换项目主文件引用；旧原件
   保留为历史。任一版本首次完成有效需求确认后，项目主文件永久锁定；撤销当前
   确认、退回流程或新建版本均不解除锁定。更换主文件必须新建标书。
4. 补充材料是追加新原件，修正文档也是追加新原件及替代关系，不修改旧原件。
   上传到项目和被某版本采用是两个动作，未采用材料不得进入本版 AI 输入。
5. 项目保存外部材料及关系，版本固定采用清单、原件指纹和生效依据。添加材料
   不静默改变其他版本；已确认交付的版本只能浏览，后续采用进入新编制版本。
6. 原件浏览与原文解析分开；查看已上传原件不要求 AI 解读完成，不触发 AI 消耗。
   解析文本、来源定位和预览缓存均为派生产物，不替代或回写原件。
7. 浏览器限制不能通过数据库写入、提取会话或绕过访问控制代替。真实项目验证
   只通过正常授权入口，原“秦岭项目四期”材料及既有成果完整保留。

## 2. 现状与必须补齐的边界

- 原文件和用途主要保存在版本容器及 version configuration；项目概览没有项目级
  主文件板块，版本详情以下载为主。
- 招标解读的“查看原文”依赖 readingId/units，显示解析文字，不等于查看原件。
- 工作台已有任务/资料侧栏及 PDF 阅读器，可复用；资料侧栏目前是通用文件列表。
- 通用文件 DELETE、版本初始化/编辑、分支复制和 AI 任务输入均需补后端约束，
  不能仅隐藏删除/编辑按钮。
- 当前新增文件容易使整个规划失去确认，需按实际依据变化判断影响，区分企业
  资料、模板与外部招标依据，避免无关工作全部重做。

## 3. 页面与信息组织

### 项目概览

顺序：项目摘要 -> 招标文件 -> 编制版本。招标文件使用现有概览板块样式，
标题和操作单行，不增加该层级 icon/缩进。主文件单独显示，关联材料分为
招标附件、补遗/澄清和历史依据；正常视图优先显示有效材料。

文件名点击浏览，提供下载与详情。展示用途、原始名称、来源/发布日期（未知
保持未知）、上传时间及材料状态；长信息在详情，不铺满列表。内容指纹在
详情供核验，不把内部 ID 当用户标签。采用次数和版本关联从实际记录取数。

### 版本工作台及编辑页面

沿用任务/资料侧栏，资料内先显示“本版招标依据”，后显示企业/参考资料和
模板，保持来源类别清楚。页头提供明确“招标文件”入口，直接打开此分组；
六阶段均可使用，状态和返回位置保持一致。小瑜引用和需求引用打开同一个阅读器。

共用版本配置页显示项目主文件只读引用，不再上传/选择本版主文件。
外部原件的补充、采用、关系确认通过共用资料管理流程处理，不在阅读器中编辑。
“查看”与“管理采用范围”职责分开，不新增另一套设置页或多个编辑弹窗。

### 阅读器

点击原件进入独立、宽幅、只读阅读页，可返回项目或原版本/阶段/选中条目。
正文需对照依据时支持在既有上下文区域查看及展开阅读，不同时叠多层抽屉，
不遮挡全局小瑜。入口复用一个 reader/controller，沿用 Next App Router 和 DS。

PDF 原页预览；Word 使用受控服务端只读预览转换；Markdown 安全渲染。
支持页导航、缩放、查找、选择复制、下载及原件详情；不显示编辑/保存/覆盖/
涂改/填写表单等修改工具。源引用优先定位实际原页；无法精确定位则显示
原文位置和引文，不猜测页码。明确区分原件页和解析文本定位。

Word 转换为派生缓存，按原件指纹及转换器版本复用。转换无 AI 消耗且不
改变原文件，不把通过重新排版生成的 PDF 冒充原始 PDF。转换失败或不支持
时给出失败原因、重试和原件下载，不显示虚构预览。不提供外部在线编辑服务。

## 4. 批次与详细任务

| 批次 | 可独立验收成果 | 前置 | 状态 |
| --- | --- | --- | --- |
| F1 依据归属与原件保护 | 项目唯一主文件、确认后锁定、原件不可修改、旧数据核对 | 已批准 | 已实施，业务自测通过 |
| F2 展示入口与只读阅读 | 项目概览、版本侧栏、编辑只读引用、共用阅读器与定位 | F1 | 已实施，DOM 通过，视觉待验 |
| F3 关联材料与本版采用 | 附件/澄清追加、关系确认、采用清单与影响处理 | F1/F2 | 已实施，增量业务测试通过 |
| F4 全链路验收与发布 | 历史兼容、性能/权限、实际文件走查、受保护发布 | F1-F3 验收 | v0.3.21 已上线，公开检查通过；视觉/真实项目待验 |

### F1：依据归属、原件保护与旧数据

- F1.1 登记项目级主文件引用、确认锁定凭据、外部原件清单、材料关系和版本采用
  快照的数据契约及接口。复用加密文件/文档存储，优先不引入 SQL 迁移。
- F1.2 统一主文件读取：创建标书、首版、新建版本、版本编辑、分支复制和所有 AI
  任务都解析同一项目主文件，拒绝版本侧传入不同主文件。
- F1.3 入库后原件不可变；前后端同时限制覆盖、改内容和删除。扫描所有相关调用，
  包含通用文件接口、旧版本配置和代理工具，不能绕过新约束。
- F1.4 首次有效需求确认原子写入项目锁定凭据；主文件切换与需求确认并发时只能
  有一个合法结果。锁定后不可通过退回、撤销或新建版本解除。
- F1.5 未锁定的纠错为追加新原件及切换引用，记录实际操作人、时间、原因、前后
  指纹；保留旧文件及关联提取历史，停止旧输入的受影响任务。
- F1.6 旧数据先只读盘点。同内容不同存储 ID 可建立共同逻辑引用，不搬动原字节；
  多份不同内容或主文件用途缺失时标记冲突，继续允许浏览下载，禁止静默选定、
  覆盖、合并或拆分项目。交由用户确认具体归属处理，保留旧版本来源。

F1 验收：

1. 首版/V02/V03 显示同一主文件指纹；通过版本编辑、分支复制、直接接口尝试换主
   文件均失败，既有数据不变。
2. 首次确认前纠错成功，旧原件仍可下载且字节一致；确认后所有版本的更换入口
   失效并说明“需新建标书”，服务端同样拒绝。
3. 两窗口并发确认/更换、丢失响应后重试、刷新和服务重启，不出现双主文件、
   重复入库、确认绑定错误或锁定消失。
4. 人工、AI、通用 DELETE/写入及旧接口均不能改动或删除已入库外部原件。
5. 历史多主文件样本仅展示冲突，不改旧资料、任务、正文及输出。

### F2：入口与阅读体验

- F2.1 项目概览新增招标文件板块，展示主文件及关联材料；资料为空、历史冲突、
  文件不可用均有明确状态和恢复入口。
- F2.2 六阶段资料侧栏复用项目清单和本版采用投影，支持直接打开招标文件分组；
  主文件在所有版本保持一致，关联材料显示“本版已采用/未采用/历史”。
- F2.3 新建/编辑版本页面将主文件改为只读引用，保留已确认的共用布局和操作。
- F2.4 共用阅读页与上下文阅读容器，PDF/Word/Markdown 展示、下载、页导航、
  查找、复制、错误处理、返回位置和来源详情；预览与 AI 任务独立。
- F2.5 需求引文、小瑜消息、文件列表统一跳转；固定文件身份及原件指纹，不能
  打开同名新文件或另一版本的来源。无法定位时诚实降级。
- F2.6 沿用 DS48px 页头、内容宽度、页边距、滚动和侧栏规范；正常/窄屏、明暗
  主题、长文件名、左右面板并存均实际检查。

F2 验收：

1. 从项目概览、六个阶段和版本配置都能找到主文件并打开同一原件；未启动任何
   解读任务时也能浏览和下载，不创建 AI 调用或计量。
2. 实际 PDF 的正文、表格、图片、横向页及长文件正常；Word 的中文段落、表格、
   图片、页眉页脚可读。实际排版差异如实提示，不用解析纯文字冒充原件预览。
3. 查找、页导航、缩放、复制及下载有效，原件下载指纹与入库一致；浏览、转换、
   复制及刷新后原文件不变。
4. 从需求来源定位后返回仍保留阶段、所选需求/章节和位置；用户未保存的正文
   不丢失，也不被阅读跳转绕过离页保护。
5. 阅读器没有任何修改原件的入口；恶意 Markdown、外链和文件名不执行脚本。
   不同组织/工作区、无权项目和伪造文件引用不能读取文件或派生预览。
6. 窄屏不重叠、不出现双重正文滚动，小瑜显隐保持；使用实际界面核验，DOM
   检查和像素验收分别记录。

### F3：补充材料、采用范围与影响

- F3.1 项目级追加招标附件、正式补遗/澄清。记录来源、发布日期（可未知）、适用
  标包/范围及关联对象，不把企业资料或用户笔记归为正式招标依据。
- F3.2 追加材料和“本版采用”分离；原件永远只读，允许管理的是材料关系及采用
  记录。关系和采用操作追加审计，不回写原件。
- F3.3 新版默认展示当前项目主文件；附件清单由所选来源版本继承或明确确认，
  项目新上传材料以“待评估”提示，不自动进入全部版本。
- F3.4 正式澄清区分解释、补充、替代和冲突；AI 给出原文依据和建议，缺来源、
  范围不明或冲突时组织人工决定，不能只按日期判定全部覆盖。
- F3.5 采用前生成受影响需求/目录/章节/审核/成果清单；先保存人工稿，暂停及
  核对受影响任务，原子切换采用快照后再恢复。旧任务结果不能采纳进新快照。
- F3.6 仅更新受影响内容，重复相同字节不重复解析；仅看文件、补内部参考资料或
  改模板不重置整份需求。新发布文件明确替代主文件时按新标书处理，不能伪装成
  附件绕过主文件唯一性。
- F3.7 已交付版本冻结采用清单和成果；新附件可以进项目资料，但采用必须新建
  编制版本。非交付草稿按影响处理，不因导出过 PDF 就禁止继续编制。

F3 验收：

1. V01/V02 共用主文件；新增附件仅上传时两版有效输入不变；V02 确认采用后
   仅 V02 的采用快照和受影响成果变更，V01 仍能打开旧依据及成果。
2. 一份补遗替代一项要求，旧要求和原文可追溯；无关需求、章节和人工正文保留。
3. 两份正式澄清矛盾或适用标包不明时，明确待决策，不宣称完成或自动覆盖。
4. 运行中追加可入库；采用需安全交接，旧任务晚到结果不能覆盖较新正文或依据。
5. 交付后新增材料不改变原确认和下载字节；新版本采用后产生自己的新结果。
6. 企业资料、参考知识和模板不会混进招标需求；内部补充说明不能伪装成官方澄清。

### F4：验证、兼容与发布

- F4.1 业务回归覆盖主文件唯一性、锁定、原件不可变、采用隔离、幂等并发、任务
  恢复、来源定位、旧数据和跨租户访问。测试围绕业务风险，不镜像实现。
- F4.2 代表性真实 PDF/Word/Markdown 文件走查，验证大文件分页加载、取消与资源
  释放；预览缓存不重复转换、不产生 AI 费用，读取和下载不突破已有容量权限。
- F4.3 回归创建、版本编辑、解读、需求确认、规划、编写、复核和交付；现有旧成果
  仍可下载。桌面共享模型兼容与 Web 独立验证，不能据此宣称完整桌面发布。
- F4.4 本地测试及可操作预览交付用户验收；修正问题后，另行取得本批上线批准，
  按 PR、精确 main 五项必需检查、Sonar、真实排版及 production 门禁发布。
- F4.5 发布材料列出精确版本、数据适配、回退兼容和保留证据；新只读约束下的
  原件不得因回退变成可删除。若旧镜像不具备保护，须准备兼容修复镜像，不能
  仅回指旧标签并宣称安全。
- F4.6 获准后使用“秦岭项目四期”做实际在线浏览及下载核验；补充/采用等会改变
  真实业务数据的场景优先隔离样本，不擅自替换或重分配该项目原件。

F4 验收：全部关键场景通过；真实文件及正常/窄屏实际界面检查有证据；历史
数据无丢失、来源无串用、原件无改动；远程检查和受保护发布通过；线上版本、
鉴权、原件下载及授权项目实际访问分别记录。工具不可用时明确待验，不能用
合成样本或匿名健康检查替代登录后的项目验收。

## 5. 工作流程与审批

F1 -> F2 -> F3 -> F4，按大板块独立交付。用户批准后实施，提供可操作结果
及验收清单，由用户确认；上线需要本批明确批准。当前实施、自测及本批发布均已获批准。

详细数据/HTTP 设计在 F1 编码前登记；若发现必须 SQL 迁移或需要处理历史
不同主文件的归属，先提交具体处理方案，不擅自合并、删除或迁移。

## 6. 实施检查点（2026-11-30）

- 已补项目级主文件、永久锁定、不可删除、版本采用快照、追加来源记录及可恢复的变更日志；来源补充不会回写原件，也不会自动变更任何版本采用。
- 新增项目概览/六阶段侧栏/版本配置入口和共用只读阅读页。PDF 按需绘制，支持页导航、缩放、文本层复制和按页查找；Word 受控转换为派生预览；Markdown 安全渲染。
- 采用变化要求完成或取消现有任务、明确确认影响，再继续解读核验；下游规划/生成/复核/交付受到来源复核约束。旧需求、章节及输出不被删除。
- 最终完整本地回归通过 391 项应用测试、133 项模型/资产测试、7 项桌面测试，共 531 项。另有 2 项 Linux 真实转换/安全验证通过。全工作区类型检查及可重复桌面兼容包构建通过（未签名、未发布）。
- Windows 本地 Next 编译成功，standalone 打包在创建依赖符号链接时遇到 EPERM；PR #73 已通过完整 Linux 构建、真实 LibreOffice 转换、五项必需检查和 Sonar；最后细化改动继续同一检查链。未改系统权限或生产配置。
- 浏览器连接不可用；原生 Chrome 控制又因工具无法确认 URL 而停止。没有绕过浏览器限制，没有访问或修改秦岭项目四期，实际视觉和登录后项目验收仍待进行。实际 Next.js 页面 DOM 检查已验证概览、独立阅读页及六阶段侧栏，均无 AI 任务、编辑框或 iframe；安全 Markdown 和下载入口通过。
- 本批不打发布标签、不执行上线。回退必须使用含原件保护的兼容构建，不能回退到缺少只读守卫的旧镜像。

## 7. 文件展示复用修正（2026-11-30）

用户验收指出原文件列表松散、查看页重复搭建。已将文件区接回 ProposalSectionHeading 和既有 DS 表格/标题单元格/序号选择组件；项目概览按文件、用途、采用情况、来源和操作分列，侧栏采用紧凑的同一表格。项目层仅展示实际采用版数，不再混用“本版”判断。

现有 ResourceDocumentPage 的框架提取为 DocumentPage，知识/模板及招标原件都复用同一页头、工具栏承载区、专注模式、OriginalFile 和正文滚动。删除招标原件自建的全宽查找输入及常驻信息行，原件信息改为页头按需查看。Word 继续通过只读派生预览端口显示，下载仍为原件，未引入编辑或 iframe。

完整本地回归通过 394 项应用、133 项共享模型/资产、7 项桌面测试，共 534 项；类型检查通过。实际 Next DOM 验证原件表格、共用工具栏/专注模式、六阶段入口，以及既有资料阅读/编辑/放弃流程，原文不变。浏览器连接仍不可用，用户提供的截图是问题依据，不将 DOM 检查宣称为实际视觉通过。保持原预览地址和业务数据，未上线。

## 8. 其他页面复用检查（2026-11-30）

检查范围为项目概览/版本详情、版本配置五环节、六阶段资料侧栏、知识/模板、类型管理、个人信息和成果导出。确认并修正以下遗留：

- 抽出基于 DS Table/TableTitleCell/IndexSelection 的 FileTable；招标依据、版本资料、成果清单和待保存输入共用列宽、标题、操作及紧凑模式，移除旧列表样式。
- 六阶段侧栏与概览抽屉共用 VersionMaterials，分开外部依据与内部参考，剔除原件/资料库复制件的重复展示；固定版本仍按所选版本读取，不跟随资料库最新版本。
- 内部原件及固定资料库原件接入已有 DocumentPage/OriginalFile；查看区只读，管理进入现有版本配置页。尚不具备浏览服务的格式保留原件下载回退，不扩建编辑或转换服务。
- 资料/模板类型管理改用 DS 表格和共用序号/操作规则；保留管理权限、修订冲突和在用类型删除限制。个人信息使用 DS DetailList/DetailRow。
- 导出 PDF 接入相同文档页头及工具栏承载区；保留快照选择、下载与交付检查。嵌入式文档使用 section，独立阅读页使用 main，避免嵌套主页面。
- 章节正文、候选及审核引文是业务片段，保留嵌入式展示；未为外观统一改动工作流程。

全量本地回归通过 395 项应用、133 项共享模型/资产、7 项桌面测试，共 535 项。新增真实服务回归覆盖外部依据/内部文件分离、资料复制件去重和新上传后仍读取固定旧版；类型检查和可复现的未签名桌面兼容打包通过。页面 DOM 检查覆盖只读原件、内部资料、固定资料、概览抽屉、类型权限/创建、个人信息、导出框架及六阶段资料入口；它不等同于实际视觉验收。

补验还覆盖阅读内部资料期间点击原文依据：侧栏切换到对应招标原件并保留页码/引文，异步打开旧文件的迟到响应不能切回。为避免两个本地预览共用编译缓存，本次临时预览服务单独使用缓存，原地址与隔离项目记录保持可用；没有改动产品配置。

原隔离预览及记录保持可用；未访问或修改生产业务文件，未合并、打标签或上线。视觉、真实文件和秦岭项目四期在线验收仍按第 6 节保留。

## 9. 项目招标资料管理入口修正（2026-11-30）

用户再次验收发现：概览“管理资料”指向版本配置，项目编辑页实际没有渲染资料区；页面只提供了后端能力，未打通项目级重新上传渠道。已改为概览 -> 项目设置，设置页在项目信息表单之后展示同一个 SourceLibrary。主文件重新上传、附件/澄清追加和来源记录属于项目；版本配置仅处理本版采用，并提供返回项目资料管理的入口。上传结果立即保存并反馈，不混入项目信息表单。原件字节仍不可编辑，未更改后端规则。

需求未有效确认时显示“重新上传招标文件”，明确所有版本共用新主文件并需重新解读。任何版本已确认需求后入口禁用，说明更换需新建标书，仍可追加附件/澄清。文件选择复用 DS FileTrigger。概览三个板块统一标题间距，消除标题 margin 与 source flex gap 叠加；内容距标题为 space-sm，板块间为 space-xl，页面宽度保持。

验证：535 项原完整本地回归通过，新增项目/版本操作边界回归及 5 项定向测试通过，合计 536 项。所有工作区类型检查、可复现未签名桌面兼容包通过。实际 Next DOM 从概览点击管理资料进入项目设置并提交重新上传，验证两版本共用新文件、旧原件下载字节保留、附件追加不自动采用；锁定后主文件禁用且附件上传仍成功。布局只验证统一结构/CSS，未宣称实际视觉验收。保留原隔离项目和预览，未上线。

## 10. 创建与编辑页面顺序、标题间距修正（2026-11-30）

上次仅压缩概览页，未覆盖项目设置，且把招标文件放在项目信息之后，用户再次驳回。本次保持 ProposalSetupPage 的创建/编辑模式，招标文件 slot 移到元数据 form 前方；与创建项目一致，先文件、后项目信息。移除编辑专属长说明和“整份标书共用”副标题，项目信息标题、图标与操作回到单行。项目招标文件管理沿用同一 DS 标题图标，不新增页面。

统一 setup 页标题到内容为 DS space-xs（默认 8px），板块间为 space-lg（默认 24px），随密度偏好自适应。消除来源区 flex gap 与标题 margin 叠加，并去掉旧 section 的 28px padding + 28px margin。创建与编辑的页面起始距离使用同一 space-md，文件操作仍位于项目元数据表单之外。

验证：工作区类型、5 项定向回归及可复现未签名桌面打包通过。实际 Next DOM 对照创建/编辑的文件优先顺序、标题图标及单行项目信息；再执行两个版本的主文件重新上传、旧字节保留、附件不自动采用和锁定后继续补附件，均通过。浏览器连接仍不可用，不宣称像素验收。原隔离预览和记录保留，未上线。

## 11. 创建与编辑的招标文件区真正复用（2026-11-30）

用户指出“不是移动过去的问题”：虽然共用了 ProposalSetupPage，创建的私有 tender card/dialog 与编辑的 SourceLibrary/inline upload card 仍是两套实际界面。现抽出 TenderSection，共用标题、图标、格式说明及区域布局；创建待保存文件和项目已保存原件均使用 FileTable。FileUploadDialog 统一空内容图标、选文件、格式/容量校验、错误、上传中保护和底部操作；创建、版本内部原件、项目重新上传/补充/来源记录均接入。原私有创建文件卡片/上传弹层与编辑内联上传卡片及样式已删除。

状态适配分别保留创建暂存/信息提取、编辑项目原件命令/来源元数据、确认后锁定和版本采用；项目字段仍来自同一表单实现。共用组件的创建状态不写入既有项目，编辑状态提交才更新原件登记；未新建页面、后端接口或数据模型。

536 项完整本地回归、工作区类型和可复现未签名桌面包通过。实际 Next DOM 同时操作创建和编辑，验证同一 TenderSection/FileTable/FileUploadDialog、创建暂存、编辑跨两版共用主文件、旧字节保留、附件不自动采用、锁定后仅可追加，以及不支持格式不提交、文件处理期间禁用取消。原预览项目和数据保留。浏览器连接不可用，像素验收仍未完成；未上线。

## 12. 流程整条交互与重要链接规范（2026-11-30）

按用户要求，重要导航、列表/卡片/表格标题与操作链接不使用文字下划线；仅正文行内链接允许。规则写入工作约定及设计记录。移除全局链接 hover 下划线，独立页脚导航和引用项目入口改用背景反馈，Markdown 和显式行内链接保留下划线。

六个流程条目的标题、状态、起止时间及耗时合并到一个完整链接，整条支持点击、悬浮、当前选择与键盘焦点。保留 DS 的选中背景和导航几何、原有时间提示、真实 href 与组合键打开，以及既有未保存离页保护；移除时间区独立焦点，不引入额外导航机制。规则同时适用于 Web 与共享桌面展示。

验证：537 项完整本地回归（397 应用、133 共享模型/资产、7 桌面）、工作区类型及可复现未签名桌面包通过。首次全量有一项既有 F3 异步用例返回修订冲突；该用例单独复核和随后完整复跑均通过，未改动后端并发保护。实际 Next DOM 验证点击时间进入原导航/离页保护、组合键维持原生行为、独立加载需求页选中正确、焦点时间提示和折叠六个目标均保持。此为 DOM 交互验证，浏览器像素验收仍待完成；原预览和数据保留，未上线。

## 13. 发布批准与执行（2026-11-30）

用户在最后交互修正交付后明确要求“推进上线”，批准本批 F1-F4 及其验收修正通过既有 PR、main 检查和 production 审批发布，目标 v0.3.21。原禁止发布记录为当时状态，不再作为当前发布阻断。

发布顺序：确认 PR73 精确提交全部检查及 Sonar 通过，squash 合并；等待精确 main 提交的五项检查及 Sonar，再推正式版本标签；执行现有镜像构建、真实 Writer 回归和 production reviewer 审批。部署后核对版本/提交、健康/依赖就绪、静态资源、匿名业务拒绝及登录入口。仅应用更新，无 SQL、文件搬迁、凭据或环境配置变更。

v0.3.20 及更早镜像缺少本批原件保护，禁止作为本批数据的回退目标。保留本批含守卫的不可变镜像摘要及发布来源作为兼容恢复基线；界面问题修复前向发布，基础设施问题可重部署同一受保护镜像。若需替代镜像，必须从本批来源保留主文件唯一性、永久锁定、只读/删除守卫及采用快照，重新检查后发布，不能直接降回旧版。

实际视觉、真实 AI 质量与秦岭项目四期登录后业务验收仍按可用工具分别记录；不把公开探测、DOM 或隔离样本写成业务验收。发布精确 SHA、运行链接、镜像摘要和在线结果记录到正式发布说明。

## 14. 发布结果与真实项目验收收口（2026-11-30）

v0.3.21 已于 2026-11-30 16:12（Asia/Shanghai）发布；16:11 公开验证通过，16:23 再次检查就绪状态仍正常。来源为 PR73 squash 提交 `5593b8821351abfd4eaa651582a71d3cd808b579`。

- [PR 最终检查](https://github.com/vxture/vx-agent-jadera/actions/runs/46377476342)、[精确 main 检查](https://github.com/vxture/vx-agent-jadera/actions/runs/46377791451)的五项必需检查及 Sonar 通过；Linux 真实 Word 预览及 OOXML 安全回归通过。
- [受保护发布](https://github.com/vxture/vx-agent-jadera/actions/runs/46378174396)成功，原有 production reviewer stonesmoker 按用户授权完成审批，未修改门禁；镜像内 7 项真实 Writer 排版回归通过。
- 主仓库拉取超时后沿用既有 ACR 备用链，所拉摘要与构建一致：`sha256:fd775f95aa03ee23a491cb1366842b7c002ecfb00c2c1a3afe7ce3b1d3afa296`，标签 `sha-5593b88`。这是第 13 节的兼容恢复基线。
- 公开 health/ready 返回 v0.3.21、5593b882、production；configuration/db/redis 均正常。18 项入口静态资源 200，5 项匿名项目/来源/原件/预览接口 401，匿名 /app 正确进入 gate。DB/Redis 容器保持 Running，仅 app Recreated。
- [正式发布记录](https://github.com/vxture/vx-agent-jadera/releases/tag/v0.3.21)已补齐证据和回退边界；无 SQL、原件搬迁、凭据或环境配置变更。

用户要求继续收口真实项目验收。此部分只使用已登录的正常浏览器入口，项目按实际名称“秦岭项目四期”识别，不猜测内部 ID，不通过会话提取、数据库或管理旁路替代。当前工具返回 `Local browser access is unavailable for this chat`，因此下表仍为待验；没有读取、替换或修改该项目原件。

用户补充首要核验点：实际招标原件是一份 PDF，先确认是否真正上传。须在真实项目中核对实际文件名、PDF 用途/格式、非空字节数及可读原页，下载须为真实 PDF 并与所示原件指纹一致。只有解析文字、项目名称或隔离样本 `Tender-original.md` 均不能证明该 PDF 已上传；当前尚无证据可确认其存在或缺失，不据此补传任何文件。

| 次序 | 实际操作 | 可验收结果与证据 | 当前结果 |
| --- | --- | --- | --- |
| 1 | 打开实际项目概览及已有版本，记录真实短名/编号和现有状态 | 明确同一项目；记录版本数及已有文件数，不创建样本版本 | 待浏览器入口 |
| 2 | 从概览打开招标文件及来源详情 | 主文件唯一；名称、用途、字节数、指纹及来源取自实际记录；未知来源不编造 | 待验 |
| 3 | 查看所有已有版本的资料和采用情况 | 同一主文件；附件采用按各版本事实显示；无额外版本时记录不适用，不为验收新增 | 待验 |
| 4 | 打开原件，使用该格式现有的阅读、页导航、缩放、查找、复制及下载入口 | 真实内容可读；下载字节与所显示原件指纹一致；无修改/覆盖/删除入口 | 待验 |
| 5 | 依次走查解读、需求、规划、编写、复核、导出的资料入口 | 六处可打开对应原件；返回保持版本/阶段与定位；不启动 AI 或改变已有确认 | 待验 |
| 6 | 打开项目设置与本版配置，仅查看控件及退出 | 项目级资料管理与本版采用职责正确；是否可更换符合真实需求确认状态；不提交任何变更 | 待验 |
| 7 | 检查正常/窄屏、导航整条 hover/focus、小瑜显隐及阅读返回 | DS 页头/页边距一致，无遮挡和双重正文滚动；小瑜显隐跨页保持，重要链接无文字下划线 | 待验 |
| 8 | 回到概览核对文件、采用、任务及既有成果 | 浏览前后原件身份、字节、采用关系和业务任务不变；旧成果仍有正常入口 | 待验 |

只读走查不替代更换/追加/采用的有写入验收：这些破坏性或状态变化场景已由隔离测试覆盖，不在该项目中触发。真实 AI 质量与“未保存正文离页”等需要写入的实际场景单独记录，不能因阅读走查通过一并勾选。发现归属冲突仅记录并交由用户决定，不自动修复。

## 15. 当前真实示例与 AI 解读授权（2026-11-30）

用户将原示例主文件更换为真实 PDF，明确授权使用目前展示的“西安智慧秦保四期”项目验证；这取代只按早先“秦岭项目四期”名称寻找样本的安排。当前项目路由由用户提供，项目 ID 为 `prj_7cf5e662ce53d3834fb5845d238cf5a3`，打开的原件路由为 `sources/src_e8f278d8c240e005f34c2c034df49c60`。截图展示一包“智慧秦保”系统服务采购项目 PDF、1019.1 KB、1 版采用；这是页面记录证据，尚非下载字节指纹核验。原件阅读和下载分别由用户确认通过，不写成代理工具亲自检验。

用户要求一步一验收，随后明确授权“你来推进招标解读，重点在 AI 使用”。可在该示例 V01 通过正常应用入口启动本版 W2 目标，使用其固定原件由小瑜分批提取、来源核验、条款关系整理及可靠需求接入；普通条目自动核验的设计保留，不要求人工逐条代办。存在歧义、资料缺口、冲突或需人工业务选择时保留待办，不代替用户作出决定；不自行推进目录、写作或交付，也不更换主文件、追加材料或改变采用范围。

本步验收须记录真实任务/运行身份、固定 PDF 指纹与完整读取覆盖、实际模型任务结果和服务端可见调用/用量证据；缺证据就标记未知。重点抽查技术/商务要求、数量单位、评分、期限、适用标包、原文位置，以及需人工处理的疑点。文件日期较早本身不阻止解读，不改动日期或伪造当前有效性判断。

已核对代码路径：生产任务通过保存的产品成员身份重新授权并进入 Atlas resolver；W2 仅允许 analyze_tender_batch、verify_tender_sources、reconcile_tender_requirements 三类任务。全文按完整读取单元及表格有界分批，校验输入标识/覆盖和引文，结果不完整或扫描/图片异常形成待办；可靠条目可自动确认并由既有规则锁定项目主文件。此为静态链路核对，不证明该真实项目已经调用模型或质量通过。浏览器仍返回 `Local browser access is unavailable for this chat`；本次尚未启动真实 AI 任务，未读取生产会话或绕过正常身份入口。

## 16. 真实 AI 验收发现的进度及待办阻塞修正（2026-11-30）

用户已在真实 V01 点击“交给小瑜”。截图显示读取 89 个原文单元后等待补充，主区没有明显执行反馈；提交时出现英文 `Tender execution changed; refresh before deciding`。本次据此实施修正，不把截图当作已完成模型调用的证据。

- 启动、继续及提交决定时立即打开已有全局小瑜面板，主区先显示提交中，服务端接受后显示当前阶段及实际批次数量。主区进度卡和小瑜六阶段详细流程共用同一投影，不造总体百分比、耗时估计或收费数字。
- GET/POST tender-execution 增加只读 progress 投影，仅含各文件读取状态和解读/核验/关系任务的完成批次数量；不暴露模型上下文或私有身份，不写入执行文档。轮询可感知仅批次变化，失败时明确提示状态未同步。
- 相同内容的后台 tick 不再反复递增修订。真正过期的命令仍拒绝，但界面自动重读状态、保留决定文字、显示中文恢复提示，不自动重放人工决定。重复点击不会提交第二个命令。
- 图片或少量文字异常不再阻断整份可读正文进入 AI；待办列出实际页码及原因，可点击对应原页。图片未转写、文字稀疏及乱码仍需人工核对，不能静默算完整。完全没有可读内容时继续阻止 AI，不提供无依据确认捷径。
- 已有图片待办可从原固定读取快照补齐页码与明确选项，不重传、不换源、不清空已做任务。仅保存“暂无补充”等材料说明不解除待办，界面明确反馈；人工核对记录必须由用户提交。

验证通过 545 项完整本地回归（402 应用、136 共享模型/资产、7 桌面）、工作区类型和可复现未签名桌面兼容包。新增回归覆盖等待状态修订稳定、旧图片待办恢复、可读文本继续/空文本阻断、原页位置、进度独立刷新、冲突中文恢复与保留说明。实际 Next DOM 覆盖启动即时主区反馈、唯一全局小瑜、六阶段/真实批次、页 1 疑点及中文 409 不丢输入；使用隔离合成模型，无真实 AI 费用，不等同像素/真实项目验收。

独立本地预览 `http://127.0.0.1:59503/review` 展示图片待办和处理后进度，数据与生产项目分离；原有预览保持。未部署本次修正，线上仍 v0.3.21；真实项目原件与采用关系未被本次代码操作修改。按用户一步一确认的流程，修正交付验收后再执行下一步。

## 17. AI 进度与阻塞修正发布批准（2026-11-30）

用户在第 16 节修正、隔离预览及检查结果交付后明确要求“推进上线”，批准 PR74 合并及按现有 production 门禁发布为 v0.3.22。第 16 节尚未部署为当时检查点；本批准不代表真实 AI 结果、原文疑点或后续编写已验收。

按精确 PR/main 五项检查及 Sonar、镜像内真实 Writer 回归、原有 production reviewer 审批部署；上线后检查版本/提交、依赖就绪、入口资源及匿名业务保护。保留原全局小瑜显隐偏好、主文件和版本采用关系，不更换文件、不代替用户作出人工核对决定。新增状态字段兼容原 schema1，无 SQL、存储搬迁、凭据或环境配置迁移。

部署后后台可以恢复用户已经授权的 W2 目标，可读正文继续处理，但页级疑点保留待办；不能把恢复或自动普通条目核验称为人工决定。恢复基线优先使用本次不可变受保护镜像；v0.3.20 及更早仍禁止降回。v0.3.21 虽保留原件守卫，却含已知进度/修订缺陷，若需紧急回退先暂停 W2，保留新增待办信息和已保存任务，避免用旧交互继续作出决定。实际部署证据补到正式发布说明。

## 18. v0.3.22 发布结果（2026-11-30）

PR74 已合并，main 提交 `37e0a21e8c2994e56224c09d0a4c9aa6833f4b03`。
[精确 PR 检查](https://github.com/vxture/vx-agent-jadera/actions/runs/46400049037)、
[精确 main 检查](https://github.com/vxture/vx-agent-jadera/actions/runs/46400470555)
的五项必需检查及 Sonar 通过；545 项回归、类型、可重复未签名桌面兼容包及镜像内 7 项真实 Writer 测试通过。
[受保护发布](https://github.com/vxture/vx-agent-jadera/actions/runs/46400896505)成功。
镜像 `sha-37e0a21` 的摘要为
`sha256:072bbcd3f3aa29ddd4c32e27861b56ffc9b6c38af61ad85b75ca1069e33b9714`。
18:42（Asia/Shanghai）公开 health/ready 版本和提交、配置/DB/Redis、18 项入口资源、
5 项匿名保护和登录重定向通过。DB/Redis 保持 Running，仅应用重建，无 SQL、凭据或配置迁移。
完整证据在[正式发布说明](https://github.com/vxture/vx-agent-jadera/releases/tag/v0.3.22)。
公开探测不证明特定批次仍在运行，不替代真实 AI 结果验收。

## 19. 真实任务状态与自动超时停止（2026-11-30）

用户随后报告真实 V01 长时间停留在 4/12 个提取批次和 1 项待办。截图证明页面有此记录，
尚不能判定第 5 批在执行、挂起、排队或失去驱动。已复现运行内核的差异：底层任务在有界重试后
可为 suspended，而通用作业和目标仍为 running；旧界面仅根据后两者转圈，存在误导。
这是代码及隔离内核复现，不是已取得该线上批次的错误原因。

修正扩充同一只读 progress：当前批次、实际任务状态、执行器占用/排队/空闲、真实任务更新时间、
最近完成时间及已保存输出数。主区、小瑜和页头共用实际状态；挂起、排队或缺少驱动不再动画表示模型执行。
沿用现有任务查看入口，不暴露原始提供方错误、模型上下文或凭据，也不在 GET 时修改/重试任务。

用户明确要求自动放弃规则，批准加入服务器现有 W2 tick 的超时守卫：

| 情况 | 规则 | 到期行为 |
| --- | --- | --- |
| 执行、挂起、失去驱动或准备提交 | 连续 10 分钟没有实际任务状态、输出或活动变化 | 请求安全取消本作业，暂停目标和后续派发 |
| 执行队列 | 连续排队 15 分钟 | 停止等待，不把排队称为模型执行 |
| 人工待办、主动暂停、终态任务 | 不计入上述时间 | 保留记录，明确继续后建立新观察窗口 |

观察窗口写入现有执行文档，轮询和队列位置变化不延长期限，进程重启保留期限。
先保存超时停止意图，再调用已有取消 API；重启时先处理这些意图，再进行通用任务恢复，避免再次调用模型。
正在进行的请求保留安全收尾，“正在停止”和“已停止”分别显示。完成批次、原始输出、主文件、采用关系和其他人工待办均不删除；迟到结果不自动推进后续阶段。
未完成批次仅在用户明确选择后通过既有重试机制执行；停止尚未收尾时拒绝重试，普通“继续”不能绕过超时待办，界面说明可能产生模型用量。

用户已主动暂停线上目标。本次不恢复、不重试、不更换依据，不推进后续编写阶段。
浏览器仍返回 `Local browser access is unavailable for this chat`，合法只读服务器入口也未连通；
不通过令牌提取、数据库或其他主机绕行取得真实项目数据。线上第 5 批原因和模型质量仍待核实。
本批仅实施及测试，未经本批后续上线批准不合并、打标签或部署。

本地验证：557 项完整回归（409 应用、141 共享模型/资产、7 桌面）、工作区类型、
可重复未签名桌面兼容包通过。新增定向回归覆盖 10/15 分钟临界值、真实活动重置、
轮询和队列位置不延时、人工/暂停豁免、4 批保留、停止中禁止重试、明确重试幂等、
再次超时的新待办、取消中断恢复及启动先停止后恢复。最终细化另经 18 项模型和 9 项界面回归通过。
真实隔离 Harness 验证挂起与通用 running 差异、只读查看不重放、重启不再调用模型。
实际 Next DOM 交互验证主区/小瑜/页头一致、动画停止、任务入口、超时后保持暂停、
明确重试入口和用量提示，不产生替代作业。使用合成端口，无生产 AI 费用；不等同浏览器像素或线上项目验收。

## 20. 代码回归排查与真实适配链路修复（2026-11-30）

用户要求优先排查“为什么不通”，并指出原链路能走通。对比历史确认 Atlas 请求/响应适配和
独立核验协议在最近 W2/F1-F4 发布间没有改变；新增目标控制层缺少对底层挂起状态的恢复处理。
第 19 节的状态/超时修复不能当作该故障已调通。继续保持真实目标暂停，不恢复线上模型调用。

已用实际 Harness、BackgroundJobs、队列、加密存储、AtlasTurnResolver 和真实本地 HTTP 请求复现：
89 个原文单元分成 12 批，前 4 批成功，第 5 批收到临时上游错误，现有内核重试 3 次后挂起。
上游恢复后，普通 pause/resume 仍停在 4/12，不再请求第 5 批；原因是通用 resume 仅解除 job.paused，
不重新驱动已无 resume 标记的 suspended task。它在原启动恢复扫尾前不会自行恢复。
这是与截图相同的可复现控制缺口，尚非对线上首次错误原因的确认。

修正如下：

1. 挂起任务形成实际执行待办，只提供明确重试，不把服务故障变成排除招标原件的业务决定。
   普通继续不能伪装成已重新启动，也不会自动重跑收费工作。
2. 明确重试先暂停所属 job 的后续派发，再用公开 TaskRunner.cancel 安全停止当前任务；
   由公开 jobs.tick 观察 cancelled task 并落到 job.error，最后使用公开 retry。保留同一 job、
   固定输入、前 4 批任务/输出及历史；第 5 批 attempt 递增、旧任务保留，后续继续原批次。
3. 上一批超时实现用了 job.cancel，但发布的 retry 只接受 job.error，遇到 job.cancelled 会无操作返回。
   之前模拟适配器放行了这条路径，未覆盖真实限制。本批纠正模拟和实际停止路径，超时使用同一安全停止/重试机制。
   仍在执行/排队/人工检查点的任务拒绝重试；不同成员、不同目标不能停止或接管此作业。
4. 启动恢复先尊重普通用户暂停和超时停止：相关中断/挂起任务先安全取消，避免部署重启悄悄再调用模型。
   原人工检查点及已保存结果保留，真实目标仍需用户明确继续/重试。
5. 完整链路还发现需求 Markdown 会 trim 引文首尾空白、去掉 CR，导致落盘后依据摘要失配，
   刚保存的汇总却仍称已确认。保持现有 7/8/9 列格式，通过数字实体无损编码边界空白/CR，
   字面实体和 ampersand 正确往返；不改原件、不弱化来源校验、不在读取旧记录时猜测丢失内容。
6. 模型异常原来转换成通用临时不可用后丢失分类。现仅保留安全错误来源、代码、HTTP 状态和合法请求编号，
   供后续实际定位；不记录原始上游文本、提示、来源内容、令牌或服务 URL，不能倒推出此前丢失的线上错误。

两条实际 HTTP 故障恢复用例通过：挂起明确重试、超时明确重试都从 4/12 完成 12/12，
随后来源核验、关系核对及需求保存完成，重读后有效需求保持确认且无来源问题。
前 4 批任务身份和输出不变，只有原第 5 批重试一次；重复提交不创建第二个作业。
网络层使用本地合成上游/身份，未调用生产模型、不代表真实 PDF 质量或线上已通。
新逐字引文回归先在旧代码失败、修正后通过；暂停重启、停止中拒绝重试和身份/目标隔离均验证。
实际 Next DOM 已操作超时待办的明确重试按钮，完成来源核验和需求保存；未替代浏览器像素验收。

本批沿用 PR75 草稿，完整检查后更新，保持未合并/未发布。线上第 5 批的首个模型错误、真实结果质量
以及修复后实际项目推进仍是待验项，不能把本地故障注入写成线上验收。

最终本地完整回归 562 项通过（413 应用、142 共享模型/资产、7 桌面），所有工作区类型检查、
可重复未签名桌面兼容包、文档编号和源码 ASCII 检查通过。实际 Next DOM 从挂起、超时、
明确重试到来源核验/需求完成通过；先前用于冲突验证的合成 409 已与本次成功路径分开，
不在测试里绕过真实接口校验。真实线上目标保持暂停，未合并、打标签或发布。

## 21. v0.3.23 发布检查点（2026-12-01）

用户后续批准上线验收，PR75 已合并，前述“草稿/未发布”成为历史记录。
精确 main `b7e249f46d1b6bc209304f964eeb6815a059b235` 的五项必需检查和 Sonar 通过：
[CI 46449373797](https://github.com/vxture/vx-agent-jadera/actions/runs/46449373797)。
[受保护发布 46456230832](https://github.com/vxture/vx-agent-jadera/actions/runs/46456230832)
沿用 production 必需审批人，没有修改审批门槛。线上镜像摘要：
`sha256:9cc5007f9b7cd3a62e3ff98193946a7997acf047cfb91356f31bcfdfcae7e7b9`。
镜像内 7 项真实 Writer 回归、健康/readiness、18 份入口资源、5 项匿名业务保护及登录重定向通过。
仅应用重建，DB/Redis 保持 Running；无 SQL、凭据或配置迁移。
实际默认/上传模板 DOCX/PDF 和固定模板预览证据见
[正式发布说明](https://github.com/vxture/vx-agent-jadera/releases/tag/v0.3.23)。
发布及公开探测不等于真实第 5 批模型故障已定位或真实项目已经完整跑通。

## 22. 继续回退与原始故障诊断（2026-12-01）

用户报告点击“继续自动处理”约三秒返回继续入口，并再次要求调查迁移前能运行的链路。
确认新的目标控制缺陷：页脚把所有非运行态映射为 resume，而 resume 跳过 error 作业；
下次 tick 发现未处理失败又进入等待。此前明确 retry-job 还没有恢复普通暂停目标，
也没有清除同一作业的全部重复 failure 事件。这些是可复现的恢复问题，不能当作线上首次错误的根因。

实施范围：

1. 页脚和小瑜共用实际状态推导的主操作。已停止故障显示“重试未完成批次”；停止中、超时及人工待办
   显示查看/处理入口；正常主动暂停才显示普通继续。通用 resume 在更改状态前拒绝未处理失败。
2. 沿用原 revision/requestId 决策接口及公开安全重试链；同一 job 的 failure 同步解决，普通暂停目标在
   明确重试后恢复运行。历史缺少事件的停止记录在读取时投影为可处理待办，不写库、不重新执行。
3. 操作故障无需用户编造业务理由，也不能通过排除主文件规避；独立来源决定保留。重试前提示 AI 用量。
4. 删除尚未启动目标的顶部“一次授权”卡片；新项目完整编制入口放在原操作行，有目标时展示实际进展。
5. 默认 executionGateway 同时覆盖原会话授权、C2 与 Atlas turn：任务私有加密记录只保存安全来源、
   代码、HTTP 状态和合法请求 UUID；新 turn 前清除旧诊断，诊断存储故障不能替代原错误。
   页面以中文区分会话/身份、权益/额度、超时、返回不完整等；原始错误、来源、令牌、URL 不进入该投影。
   私有记录不允许普通文档接口访问，也不进入项目导出。没有分类证据时明确原因未确认。

针对迁移差异的结论范围：v0.2.7 至当前 main 的 Atlas HTTP 客户端没有变化，turn.ts 仅品牌文案变化。
Web 后台必须通过固定产品会话重新授权，桌面宿主路径的历史整链验收不能替代此环节。
尚未取得真实第 5 批的原始错误，因此没有证据认定为模型、超时或会话中的某一种。
本轮浏览器再次返回 `Local browser access is unavailable for this chat`，不通过提取令牌或数据库绕行。

验证使用与生产相同的 gateway 组合、实际 Harness/作业/加密存储和本地 HTTP 适配；只替换隔离身份与上游：
前四批成功，第五批收到三次 503 后挂起，暂停后普通继续拒绝，明确重试完成原 12 批、来源核验和
关系检查，需求重读保持确认。超时恢复同样通过；前四批 task ID/输出不变，重复提交不产生额外作业。
实际 Next DOM 已点击同一恢复按钮，验证小瑜展开、同作业恢复、需求保存及无顶部授权卡。
身份拒绝时零 AI 请求、缺少任务身份、诊断脱敏、旧错误失效与存储异常均有单独回归。
这些不是线上 AI 业务结果或像素验收。修复未发布，原始文件、采用关系和生产设置均未更改。

整体验证还复现全流程入口的同类缺陷：解读挂起被归为普通 waiting，上层继续并不重试。
新增用例先在旧实现因 waiting/error 分类失败；修正后，全流程明确 retry 使用同一子目标 decision，
普通 resume 拒绝绕过故障，并从原作业推进到两个成果下载入口。已完成的子目标不会隐藏整流程入口，
暂停或运行中的子目标仍禁止升级。模型/排版为合成控制流，此用例不声称生成真实业务文档。

本地完整 586 项通过（433 app、146 模型/资源、7 desktop）；最终全流程/界面 18 项定向复验通过，
其中新增 1 项全流程解读故障恢复，合计覆盖 587 项独立用例。工作区类型及最后生产修正后的应用类型、
可重复未签名桌面包、文档编号、数据结构、占位符、diff 和变更源码 ASCII 检查通过。
首轮并发回归的两个失败也保留记录：Windows 同步目录清理 EPERM 改为异步有界重试，
增量解读测试在后台 tick 抢先更新后按正常流程刷新版本号并保留同一请求意图；未放宽产品 409。
两个原用例独立复验 19 项通过，随后完整套件通过。线上真实错误仍未知，不能据此写为已调通。

## 23. 可查看与复制的执行调试信息（2026-12-01）

用户要求添加调试信息并说明查看入口。PR76 原头 `fb4781a` 已通过精确头五项必需检查、Sonar、
587 项测试、正式 standalone 构建/启动、可重复未签名桌面包及真实 Linux Writer 成果/模板预览检查，
但未上线。本节在同一 PR 补充诊断可见性，不批准发布或重新执行真实项目。

查看方式：招标解读主区“查看详细进展”打开小瑜，在当前批次下展开“调试信息”，可复制纯文本。
主区维持原来的中文状态和故障摘要；详细面板新增批次/任务编号、实际任务状态/后台驱动状态、
本次调用编号、授权/等待 AI 返回/已返回/失败、开始与阶段变更时间、耗时、错误代码和请求编号。
没有历史记录时如实说明，没有补造旧任务记录。耗时不是模型心跳，调用返回不是业务验收通过。

真实默认 executionGateway 逐次写出 `[bid-execution]` 结构化生命周期日志，故障日志也带同一调用编号。
本地开发从启动服务的终端查看；线上发布后从应用容器日志查看，页面复制出的任务/调用编号可以关联。
最新调用写入既有加密私有文档，普通文档接口和导出均禁止读取；不输出原文、模型正文、URL 或凭据。
记录失败不影响实际执行。没有新增调试路由、登录旁路、生产配置或凭据变更。

只读进度根据开始时间计算当前等待时长，保持任务更新时间和超时签名不变。
定向检查覆盖授权阶段等待、真实调用阶段等待、返回/失败顺序、新调用编号、记录故障隔离、
字段白名单、终态耗时固定、原任务时间不变、诊断计时不延长 10 分钟超时、中文折叠内容及复制字段。
真实 Harness/HTTP 故障恢复用例已同时验证失败调用记录、私有访问限制与导出排除。
仍使用隔离上游，不代表线上第 5 批首次故障已定位。

本地 21 项诊断/真实 HTTP 恢复/页面投影定向检查、146 项共享模型、应用类型、源码 ASCII、
文档编号和 diff 检查通过。实际 Next DOM 已操作“查看详细进展”→小瑜→“调试信息”→复制，
复制内容包含原任务编号及无历史记录说明、不含原文；随后原恢复路径仍完成需求保存。
测试最初引用了未导出的内部超时模块，改为在已有共享模型用例中断言诊断计时不构成活动；
没有新增包导出或改动产品超时逻辑。浏览器像素、真实 AI 和线上首次错误不计为通过。

## 24. 已取消第五批的实际重启验收（2026-12-01）

用户补充截图显示旧第五批实例仍为 cancelled，并明确要求以“能否重启”为验收；若不能恢复可以从头执行。
在隔离本地服务复现同状态：前四批完成，第五批三次模拟 503 后挂起，再安全取消旧实例。
明确 retry-job 后应产生第五步的新 taskInstanceId，旧 cancelled 实例作为历史保留，新实例实际执行，
原 12 批作业完成、需求确认，前四批任务和结果不变。仅在不能恢复时考虑原目标取消后重新执行，
不得通过篡改旧 cancelled 状态伪装重启。本次不修改线上原件或偷偷恢复真实 AI。

本地手动接口验收实际产生了新第五批并依次完成后续批次，同时发现 progress 取错 job：
来源核验和提取作业均引用 analysis manifest，旧查询按最近时间选到了单批核验 job，
界面提取计数从 11 回到 0/1。底层原 12 批 job 已 completed，并非重新失败。
新增断言先复现 `1 !== 12`，修正为只选择含 `analyze_tender_batch` 的提取作业；
核验仍绑定独立 review job。两条实际 Harness/HTTP 故障恢复及进度/UI 共 14 项、应用类型检查通过。
真实上游配置在本地缺失，样例始终明确标为模拟 AI，不能替代线上首次错误定位或真实 AI 质量验收。

完整本地服务重新验收通过：旧第五批 cancelled，新第五批 task ID 不同且 completed，
原作业 12/12、来源核验和关系核对后需求全部确认；前四批 task ID 和保存文档逐字比较均不变。
最新计数修复后页面 progress 保持 12/12。样例服务沿用当前产品 Next 页面和实际任务 API，
仅身份/模型为隔离模拟；没有使用线上文件。初次验收脚本因正确发现 progress 计数混用而失败，
修正产品选择条件后新样例完整通过，没有仅删除断言。

## 25. 恢复与调试修复上线授权（2026-12-01）

用户在本地重启验证后明确要求“继续推进上线”，批准 PR76 最终修复按原受保护发布路径合并与发布。
预计版本 v0.3.24；发布前必须同步最新 4052be7 计数修复及本授权记录，等待精确 PR 头五项必需检查、
Sonar 和真实 Writer 检查，通过后 squash 合并，再等待精确 main 检查，最后打标签。
当前 GitHub 远端仍是 52dd5ad，最后推送遇到连接重置/超时；不得忽略本地未推送提交直接发布旧头。

发布保持现有 production 必需审批人，不调整门槛，不改变 DB/Redis/业务原件/采用关系/凭据/配置。
上线核对精确版本、提交、镜像摘要、readiness、入口资源、匿名保护及原登录路径；
已登录真实项目若浏览器可用则检查修复入口/调试信息，明确重试按既有授权和单步验收继续。
本地模拟恢复及公开健康均不代表线上第 5 批首次错误已定位，不伪造完整真实 AI 成果验收。

发布已完成：PR76 合并为 `5ed0c53f1001c9d2e6e35950393573cf055e4499`，受保护部署
[46484670336](https://github.com/vxture/vx-agent-jadera/actions/runs/46484670336) 于
2026-12-01 02:35:16（Asia/Shanghai）报告 success，deployment `8174768107`。
正式镜像摘要 `sha256:6c9195982df929ab209188a6f74f6c00afe5d4e286ad77bf14a0943b9945ce63`；
GHCR 主源拉取成功，DB/Redis 保持 Running，仅应用重建。精确 PR/main 五项必需检查、Sonar、
591 项测试、真实 Writer 下载/模板预览和正式镜像内 7 项排版测试通过；29 项公开检查通过。
沿用原 production 必需审批人，无配置/凭据/数据库迁移。
[发布说明](https://github.com/vxture/vx-agent-jadera/releases/tag/v0.3.24) 保存不可变证据与回退。
Git HTTPS 推送超时，后以 Git Data API 同步未推送提交，逐个核对 blob/tree 一致；仅提交元数据改变，
原本地提交由 refs/codex/release-local-before-api 保留。发布标签仍指向原受检 main，不绕过检查。

## 26. 真实第五批 90 秒超时与停止来源诊断（2026-12-01）

用户提供线上重试记录：任务 `ti_5e6270d941134646b71408460836c389`，
调用 bf681665-4c47-429b-9134-29ca33793b54 开始于 02:38:43；随后调用
f8741c2f-859f-475e-abd8-7f5f69831493 开始 02:40:14，02:41:45 失败，耗时 90.1 秒，
错误 `CALL_TIMEOUT`。用户明确没有手动停止，最终 task 为 cancelled，driver idle。
证据确认新任务确实执行并遇到客户端超时，没有显示 401/403 权限拒绝；不能断言权限就是根因，
也不能凭 cancelled 反推是用户取消或哪条自动规则触发。90 秒与 Atlas 请求时限吻合，
服务令牌交换时限为 10 秒；现有“等待 AI 调用返回”仍混合这两层及响应体读取，需要继续区分。
本轮 worker02 已授权只读日志 SSH 仍超时，未使用令牌提取/数据库/其他主机绕行。

后续修正在原调用链中增加 token exchange、Atlas 请求、响应头已收到/读取内容的实际阶段，
将生成的 Atlas request UUID 从请求开始就记录，传输/响应体超时保留 UUID 和阶段；
令牌超时不再与模型请求超时混为一类，HTTP 只记录实际收到的状态，不能伪造 504/403。
保持原 90 秒/10 秒边界、现有重试次数及幂等请求形状，不擅自换模型、放宽等待或缩小业务输入。
诊断回调异常不改变实际调用结果，无原文/提示/令牌/URL/原始响应进入复制与日志。

现有产品主动停止路径记录请求原因和时间，区分无进展自动停止、全流程故障收尾、用户取消、
显式重试及启动保持暂停；不改变停止语义，不补造历史原因，停止记录继续走私有加密文档保护。
截图的“成果状态已变化”另已定位：查看执行中任务发了只能用于 verification_review 检查点的事件。
新增任务查看事件打开既有任务历史，成果审核保留原独立事件和后端检查，不建第二套任务管理。

定向测试用真实本地 HTTP 延迟响应头/部分响应体，真实 fetch abort 后验证 Atlas 超时阶段与 UUID；
令牌交换超时、明确 403 无重试、观察回调故障、自动/明确停止、私有文档保护及 12 批恢复通过。
实际 Next DOM 验证任务查看打开原侧栏、显示任务 ID、不发送成果审核事件、不出现误导红字；
随后同一恢复按钮仍完成需求确认。没有通过这些本地测试宣称真实上游已经调通。

本地完整 600 项（447 应用、146 模型/资源、7 桌面）通过，最终 abort 分类和回调类型修正后
23 项定向检查、全工作区类型及 docs/data/placeholders/diff/新增源码 ASCII 检查通过。
首轮类型检查发现可选 inspectTask 回调在 JS 中被推断为 undefined，已补准确 JSDoc 类型，
没有使用 any 或屏蔽类型检查。实际页面交互通过，浏览器像素和真实 AI 质量不计为验收。
本节为后续诊断/任务查看修复，尚未上线；不依据此记录自动提高时限或改权限。

## 27. Systematic model-chain diagnosis and authorization (2026-12-01)

Owner has checked the DeepSeek routes and provided the operator view:
chat/default and chat/extract both use deepseek-v4-flash as primary. This
supersedes the missing-route-information question; actual inference and provider
balance still require their own evidence. Owner explicitly authorizes systematic
analysis, repair, tests and publication while away. PR77 may use the existing
protected release path after exact-head/main gates; do not weaken that path.

Code inspection of the published 0.2.2 job/runtime adapters shows each extraction
task reads its declared tender_batch_snapshot project document. The analysis
manifest is used for pinned job integrity, not automatically appended as an AI
context type. Batches default to 24,000 UTF-8 bytes. Add actual HTTP assertions
that the extraction snapshot equals its saved job-step context and stays within
that bound; verify all twelve contexts and preserve first-four task/output IDs.

Add only safe correlation fields to existing diagnostics: capability (including
verification capability), effective endpoint and actual serialized request bytes.
Keep model routing, timeouts, retries and source/adoption unchanged. Existing
90-second signal covers both response-header wait and full body consumption.
The old calling phase cannot establish whether the provider accepted work.

PR77 exact head 5ffb145 passed all five checks and Sonar, 600 tests, standalone
smoke, reproducible unsigned desktop and actual Linux Writer checks. Its new
follow-up must pass its own exact-head/main gates before v0.3.25 publication.
Browser inspection again reports unavailable; local SSH had already timed out.
Do not bypass either boundary with extracted sessions or arbitrary remote jobs.
After release, record public checks separately from authenticated original-project
and true-AI acceptance. Root cause remains open until actual upstream evidence
and successful real batch completion are obtained.

Follow-up verification: 29 focused tests passed, including real local HTTP
header/body stalls, UTF-8 payload correlation, validated safe projections and
both twelve-batch recovery paths. Every actual extraction request equals its
saved job-step snapshot and is <=24,000 bytes before prompt/transport encoding;
no complete analysis manifest is appended. First-four task/result identities
remain unchanged. App types, docs/data guardrails and diff checks passed. This
uses synthetic identity/inference and does not establish live model health.

## 28. Confirmed successful upstream / premature client abort (2026-12-01)

PR77 is now merged and v0.3.25 LIVE atb1d52a7b, protected run46500956491,
deployment8176878720 succeeded04:05:52 Asia/Shanghai. Digest
1216976ac55c998d808a3c275a1144e1da38d88091de06b8c0e4d9c0eab03f3a.
Exact PR/main five checks/Sonar,603 tests, actual Writer and29 public checks
passed. Release notes retain evidence and rollback; earlier pending statements
above are historical.

At09:34:37 the owner explicitly retried, creating new fifth task
ti_10edc3bd372b464d8c5ceb3e3ac2fed8. At09:37:39 its last turn
9fbd99be-e1c4-4a43-9848-6cf540dc48a2 exchanged the token and waited for
headers;09:39:09 CALL_TIMEOUT after90.1s, driver idle/task suspended.
Effectivechat/default, requirement_analysis,26435 serialized request bytes.
Owner then provided the exact Atlas request a3c6e67d-cccb-4c1c-883a-cc013be16086:
success at09:39:57, deepseek-v4-flash/deepseek,42046 total tokens,137437ms.
The screenshot shows three same-task successes:137437/139700/174199ms,
each input6355 tokens and output35691/33625/27184. Thus requests reached the
model and succeeded after the product had abandoned its90s wait; auto retries
created repeated upstream work. Do not keep diagnosing this as missing balance.

Use bounded240s complete Atlas wait; retain10s identity exchange,10-minute
inactivity and existing public proxy configuration. Ambiguous Atlas local
timeout/abort becomes a terminal failure requiring explicit inspection/retry,
not automatic transient replay. Identity timeout and explicit retryable503
retain their existing retry behavior. No kernel/platform/model-configuration,
source/adoption or batch-budget change. Do not assume output tokens equal
visible output; no unsupported parameter for thinking or output cap is added.

Acceptance: delayed success beyond the old90s bound must be accepted; response
body remains bounded; a timeout through the actual Harness sends exactly one
model request, offers explicit recovery and retains prior task/output identities;
explicit503 still uses its bounded retry. Existing603+ checks and actual Writer
must remain green before protected publication. Real fifth-task content quality
and end-to-end business acceptance stay independent of synthetic transport tests.

Local verification passed:26 focused checks, all workspace types and docs/data/
placeholders/diff guards. An actual nonstreaming HTTP response delayed137437ms
returned successfully after137513ms with exactly one request and the original
10s identity/240s model signals. This is a real-duration local transport test,
not a live DeepSeek-content acceptance claim. Body/header stall tests remain
bounded. The actual Harness ambiguous-timeout path sends one fifth request,
then explicit recovery completes12/12 and retains first-four task/output IDs;
declared503 still gets its original three attempts. A first combined run exposed
the old in-flight-guard test racing an immediate local503; a promise gate now
holds that fixture until the guard assertion completes, without changing product
behavior or removing assertions. Isolated and combined final runs pass.

First CI run correctly blocked publication: the new ambiguous-timeout test read
task failed before the independent background-job tick had persisted job error.
Wait for both real states before asserting recovery readiness; retain the error
assertion and all request-count checks. No product code or release gate weakened.

## 29. Owner correction: streaming progress, not total-time cutoff

Before publication owner rejected inferring240s from the observed174s. PR78
merged toc18867cc but no release tag/deployment occurred; production remains
v0.3.25. Full authorization continues for the corrected implementation.

Found current authoritative Atlas repo vxture-foundation/vxture-atlas at854e3fd9.
POST/v1/chat stream:true emits typed SSE; omittedtimeoutMs means no total
deadline. Read its actual runtime.types/controller/http-surface before coding.
User need not supply developer API documentation. Use stream for business
tasks and verification, retain explicit recovery without automatic replay of
unknown outcomes.120s of no real valid delta/tool event is an inactivity failure;
there is no task-call elapsed-total cap while output continues. Heartbeats,
transport fragments and page polls do not reset it. User stop aborts the active
reader/Atlas upstream through the existing cancellation state. Full done metadata
and [DONE], then existing output validation, are required before adoption.

Safe count/timestamp/kind observations feed existing detailed/main progress and
the batch inactivity watchdog; do not expose raw reasoning or change saved
materials/results. Do not change platform/model configuration or silently
fallback to a second paid nonstreaming request. Detailed design and acceptance
are registered in design30 Stream progress instead of a total-duration guess.

Owner further requests real output feedback on the work page. Main and detailed
progress show body-character count, separate thinking-output count, current
thinking/generation/verification state and last genuine arrival. Counters come
from validated SSE events; no fake percent, heartbeats or raw reasoning text.
The activity mark replaces continuous spinning only while real data is observed.

The whole-production watchdog also consumes genuine stream progress while
excluding elapsed/poll time, so a healthy long writing/review call cannot be
killed by an outer10-minute no-progress check. Shared activity UI covers those
later production stages; analysis uses its existing dedicated card once.

Local verification: complete614 tests (461 app+146 models+7 desktop) passed
before the final whole-production activity integration; final18 production/
cancel/UI cases,9 stream/UI cases and all workspace types passed afterward.
Actual real-time SSE acceptance ran260271ms, received26 real deltas on one
request, omittedtimeoutMs and started only the10s identity timer, not a total
model timer. Heartbeat/empty-delta silence expires; cancellation closes the real
connection; split UTF-8, opaque reasoning, tools, terminal validation and12-batch
explicit recovery pass. These are local synthetic-model tests, not a claim that
the real project's generated requirements have been accepted. Exact CI/Writer
and protected publication remain required. No v0.3.26 tag exists yet.

## 30. Final Writer gate: render/readiness completion ordering

PR79 merged7e631384 after exact PR checks/Sonar and615 tests/real Writer passed.
Main first run encountered an unchanged F3 stale-revision fixture race. Failed
checks rerun passed615 tests but real Linux Writer acceptance then stopped at
output with a completed render and readiness computed earlier. Do not publish
or bypass the check. New branchcodex/production-completion-snapshot from exact
origin/main registers this before code: read render state before computing
readiness, so in-progress and completed snapshots cannot falsely pause output.
Keep all real readiness/checksum checks. Add deterministic held-render boundary
regression and safe failing-check IDs for actual completed-output rejection.
Full standing repair/publication authorization applies; no v0.3.26 tag exists.

Deterministic regression passed corrected ordering in10.1s and rejected the
unchanged old source in10.0s (staleRead true, expected false); corrected source
was restored in finally. App types/docs/diff passed. Actual Linux Writer and
the full exact-head/main checks remain mandatory for publication.

## 31. Verification stream interruption and navigation audit

Registered before implementation on2026-12-01. v0.3.26 is LIVE atdb56ca53,
protected run46564611523/deployment8184873030, image digest
23dcbbf0532f74bb53ed5f9da8966ec04f58c91b805bd8dae0362b17ca03fb5c.
Exact-main five checks/Sonar,616 tests, real Linux Writer and29 public checks
passed. These supersede earlier unreleased checkpoints; authenticated business
quality remains separate.

Owner reports source verification stopped. Screenshot has an older failed task
with `terminated` and a replacement then running. New manual continuation shows
batch6/taskti_1d96f8fc26494377b71601dc6b461874 receiving real output, request
09e3dc81-e281-41fb-a72d-9ebf7eff394e. Owner left execution for home-card progress.
Audit navigation/server job ownership and home projection; do not infer the
latest failure cause from an older row. Classify actual fetch disconnects with
safe correlation, Chinese failure presentation and no implicit paid replay.
Test abrupt real HTTP stream loss, no-page-polling execution and explicit source
verification recovery preserving prior extraction/review outputs. Keep original
issues and historical evidence; future model explanations use Chinese without
changing quotations/IDs. Standing repair/testing/protected-publication authority
applies. No platform/config/credentials/material/adoption changes.

Owner subsequently explicitly requests complete checks and retain this repair
UNPUBLISHED while the real run continues. No production restart or release tag.
New screenshots show13/17 source-review batches completed and batch14 receiving
reasoning at12:04:38; an earlier no-record snapshot then updated to actual
execution. This is evidence of resumed progress, not final business acceptance.

Local result:621 distinct tests passed (468app+146models+7desktop), all workspace
types and seven static guardrails/diff checks passed. Native local HTTP socket
loss before headers/after output failed against old code and passes the typed
Atlas correlation repair. No total deadline/model route/config change. Actual
Harness+HTTP test runs without any execution-page poll:12 extraction batches and
first4 source reviews finish; home overview reads show running; confirmed partial
stream receipt then socket destruction fails once without saving partial output.
Explicit retry finishes the same review job, preserving all extraction task IDs
and saved bytes plus the first4 review IDs/bytes. Task API Chinese projection
does not rewrite persisted history. Scheduler cadence is accelerated only in
the isolated fixture. Initial fixture bounds/buffer-delivery assumptions were
corrected; they are not evidence of a production scheduler fault.

Future AI explanatory fields request Chinese while quotes/JSON/IDs remain exact.
The known legacy bookmark issue has a neutral Chinese presentation with its
exact original retained, never automatically acknowledged or dismissed. Other
legacy English explanations remain available with an explicit language notice.
Real source-verification batch14 is now in independent source_scope_review,
requeste1cf05bd-a3a4-4d1b-a4f7-193ee8d081a6, HTTP200, real reasoning14,431chars
at12:06:32 (owner-supplied). Browser control remains unavailable in this chat.
Actual latest-stop cause/final business quality are not established. CI/Sonar/
real Linux Writer remain required; hold deployment as explicitly requested.

PR81 exact initial head60b97f4 passed build/static/quality/gitleaks/Sonar, but
audit blocked on newly reported GHSA-ghv9-86vm-4v8m (cross-spawn7.0.6, critical
9.2, fixed7.1.0). Register the required dependency repair before editing it:
pin the patched7.1.0 in the existing pnpm override policy, regenerate the lock
and rerun frozen install/types/tests/CI/Writer. Public registry metadata confirms
the same three dependencies and Node>=8. Do not suppress the advisory or weaken
the audit gate. Git transport failed; Git Data API synced the exact verified
source tree4e7e95dd, and local60b97f4 now matches remote with originalcfbf4dbf
preserved at refs/codex/evidence/disconnect-local-cfbf4dbf. No production changes.

Latest owner screenshot: extraction12/12 and source verification17/17 are now
complete. Phase5 relationships has not started,262 requests and a generic
operation-error banner. This may be a controller error as well as human source
requests; do not claim all262 are failures or automatically acknowledge them.
Static audit finds explicit relationship item/group/plan budgets (14KB/item,
18KB/group,8groups,900KBplan). They can reject input before any model call;
the exact live error/input size remains unavailable. Scope this follow-up to
honest Chinese messages for these exact known legacy errors and prioritizing
execution failures before source questions in Xiaoyu. Do not guess new limits,
silently truncate evidence, launch more paid tasks or alter business decisions.
Record larger-scale relationship planning as unresolved until real input and
failure evidence are obtained. Publication remains on hold.

Final software result: code head26b19d382d292f2db131926ab2848444209439f3,
treea868b8fe045119058b96b5fd8015ae19c669d98c;622 distinct local tests passed
(469app+146models+7desktop), all workspace types/frozen install passed. Exact
CI46575847819 passed quality-gate/build/test-coverage/audit/gitleaks plus Sonar.
Its real original conversion and automatic Linux Writer Word/PDF download checks
also passed. The patched dependency passes audit without exception. DraftPR81
retains the candidate; no merge/tag/deploy/production restart. Final docs-only
checkpoint records these verified code checks. Actual phase5 cause and business
quality remain open, separately from this repaired transport/UI/security scope.

## 32. Owner-authorized phase5 handling and compact relationship jobs

Registered before code. Owner authorizes handling the stopped phase5 and262
pending requests. Browser API still unavailable; normal SSH read times out.
No source doubt can be resolved without its real evidence; no token/DB bypass.
Repair the reproducible relationship expansion defect without claiming it is
the proven live cause. Use canonical groups+pair indices in schema2, stable
page job identities, <=800KB job requests/<=80steps, unchanged14KB item/18KB
group/900KB document limits and exact all-pair coverage. Sequential pages keep
prior completed outputs, cancellation/scope/whole-production controls and
global progress. Preserve existing schema1 jobs. Add safe Chinese controller
diagnostics and honest phase5 pending status. Validate a262-row long fixture,
all-pair/budget bounds, real Harness page recovery and legacy compatibility.
Keep PR81/current worktree; no agents/newworktree/platform changes. The owner's
publication hold remains in force pending explicit release instruction.

Priority correction: owner reports0/0 plus main tender excluded after typing
only 'continue execution'. Cause unknown: current exact intent matcher does
not handle that phrase and generic chat has no write tools. Confirmed design
defect is file-wide exclude offered on main-source doubts. Add server main-file
exclusion guard and view filtering; explicit scoped resume restores only an
unchanged current main ID/hash, reopens obsolete source doubts and reuses saved
jobs/bytes. Add grounded generic continuation for one existing goal, preserve
explicit paid recovery requirements and return accurate errors. No automatic
business choices or production mutation until normal access is available.

Implementation evidence: old planner fails the262-long-row fixture at its
eight-group cap. Compact schema2 passes exhaustive pair coverage,900KB manifest,
800KB/80step page request and context bounds. A real Harness synthetic-model
fixture with240rows completes12 extraction batches, multiple relationship job
pages, then a settled next-page failure. Pause/restart/explicit retry completes
the same jobs while every prior task/result byte stays identical; existing
schema1 contexts/job identities also pass unchanged. Cross-page pause/cancel
and whole-production ownership are covered. Exhaustive review can require more
bounded model turns than the old8-group ceiling; no pair is silently skipped.

Main-source exclusion is now server-rejected even for forged legacy choices.
Explicit continuation restores only matching immutable ID/hash and reopens
its unresolved doubts, retaining historical exclusion decisions separately.
Actual scoped chat test continues the saved goal, preserves original file/task
records and rejects ambiguity without an inferred model reply. Historical
progress remains12/12 and17/17 in the UI while restoration is needed; state is
waiting, not active model work. The actual production incident remains unread.

Local baseline full suite634 distinct tests (473app+154models+7desktop) and
workspace types/static guards pass; final focused/CI/Writer follow latest small
refinements. No publication or live source changes. These are software/synthetic
acceptance, not a claim that the real262 requests are resolved.

Final focused19 application cases and all workspace types passed after source
history/whole-production refinements; final25 controller model cases pass.
The main tender cannot be demoted to reference either. A never-started schema1
plan with no request/job can upgrade its derived manifest to schema2; once a
request/job exists its source revision/context/result binding remains exact.
Both migration boundaries are tested. Historical exclude decisions move to an
append-only issue history when explicit continuation reopens the source doubt.

Initial head13fd09ab passed required build/audit/static/gitleaks, but Sonar
correctly blocked reliability on a possibly missing page reference and two
new complex functions. Refactor grouping/paging and main-issue restoration,
initialize the page explicitly and precompute deterministic page IDs through
independent hashes. Model155 cases pass, including unchanged deterministic
page identities/budgets. Do not override the failed gate; exact updated head
must pass normal CI/Sonar/Writer before this is a release candidate.

Sonar39a0e95f passes. Final safety audit retains an excluded main's task jobs
in ownership checks, so ordinary continuation cannot hide a failed paid call.
Explicit failed-batch retry may restore the unchanged main and reuse completed
steps; it never turns generic resume into paid retry. Model156 andUI13 focused
cases pass, including this exclusion/failure combination. Final-head full gates
and real Writer remain required. Publication hold and live-access limitations
remain unchanged; no actual source doubts or production records were modified.

Owner now explicitly approves publication and continued real-project recovery,
revoking the hold. Exactcode2349e74b passed all five checks/Sonar at46593511686,
636tests (473app+156models+7desktop), real read-only original conversion and
actual Linux Writer Word/PDF production/download checks. Releasev0.3.27 through
exact-main checks, protected tag deploy and final-image Writer; keep rollback
and the existing reviewer gate. No source replacement/adoption/config/credential
or DDL changes. Live recovery must use normal authenticated continuation and
only the matching immutable main file; unresolved source decisions stay open.
Browser control remains unavailable, so no live restoration is claimed yet.

## 33. Real legacy snapshot recovery after v0.3.27

Registered before code. Owner authorizes publication and continued recovery.
v0.3.27 protected deployment46595890775/deployment8188846835 succeeded at
2026-12-01T07:14:25Z; image sha-7173420 digest
sha256:4a4e4e2f23fe6acfbe4946b63b8344761c5904fd0051d35d6ca0c7a568ee59af.
Exact-main636tests/fivechecks/Sonar/Writer and29public checks passed.
Authenticated live continuation restores matching mainPDF, keeping12/12 and
17/17 results. Actual run error is Task not declared by this product: the old
1.17.2 contract lacks relationship task,33tasks settled,253pairs planned and
no relation job started. No business doubt was silently resolved.

Implement narrow supported contract supplement for missing requested tasks,
settled-only safeguards, version-only policy compatibility preserving exact
old digests, repeated global failure reopening/history and scheduler stop.
Use existing upgradeProject; no direct production DB, source, credential or
platform changes. Test an actual legacy Harness recovery without re-extraction,
active/failed-job refusal, current/newer/conflicting snapshots and no empty-loop
retry after recurrence. Publish only through exact-code/main required checks,
Sonar, actual Writer and protected deployment, then verify actual live progress.

Publication and actual recovery2026-12-01: PR82 merged01ebc069, exactmain
CI46603516836 passed646tests(481app+158models+7desktop), fivechecks/Sonar,
realoriginal conversion andLinuxWriter DOCX/PDF/templatepreview/renderedpages.
v0.3.28 protecteddeploy46604259790/deployment8190002052 succeeded at
16:21:39Asia/Shanghai withrequiredreviewer approval under explicitownerauthority.
Image sha-01ebc06 digest208c6c70c0f7d5b5df27ee8973c27233c834a68a8cb4124b26b7d2b0770bada1;
7finalimageWriter checks and29public checks/18assets passed. Primaryregistry
pull timedout; theexistingACRfallback deliveredthesamedigest. DB/RedisRunning,
onlyappRecreated. Release https://github.com/vxture/vx-agent-jadera/releases/tag/v0.3.28 .

Normal authenticated UI retry reopened/resolved the actual controller incident,
retainingoldresolutionhistory, then upgraded theprojectthrough existingruntime
APIto1.17.3 withrelationshiptaskpresent. SamePDF/12extraction/17reviewresults
remain. Realfirstpairtaskti_2c6b9a98fe4f468fb053ec6d51c807e5 receivedAtlas200,
request6d53d720-0931-486f-bc46-fb32d3a125e1, savedoutput andpassed independent
review at16:26:32. At16:27:07UIshows1/253pairscompleted andsecondpairreceiving
realoutput.253sourcequestionsremainuntouched. This isverifiedrecovery/automatic
nextbatch, NOT completedrelations orfullbusiness/DOCX/PDFacceptance. No later
productionrestartwhilethisrealrunisactive; sourcequestionsneedgroundeddecisions.

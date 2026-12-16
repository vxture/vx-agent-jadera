# 独立候选准备与真实接入推进

## 2026-12-17 Markdown 线上验收与正文恢复定位

[生产写入端 49846266412](https://github.com/vxture/vx-agent-jadera/actions/runs/49846266412) 激活 PR #121 的 622f284。原 Q4 小文件在正常工作空间生成、登记并下载成果 01，7,635 字节。六章均无已采用正文，草稿列出逐章原文要求和资料缺口。草稿仍可核对，正文继续标为调用结果待核对。此后通过需求关系登记了用户已确认的测试口径，按详细表使用商务 20、技术 50、价格 30，并保留原文概述商务 40、技术 30、价格 30 的差异及原始要求。

[Atlas 当前调用生命周期查询](https://github.com/vxture-foundation/vxture-atlas/blob/f26b479fd0cf46446bc1c0f2eac6f72353d2deec/service/src/lifecycle/call-lifecycle.service.ts) 返回身份约束下的状态、事件和时间，响应正文不在契约中。两笔已成功结算且 Jadera 缺少结果文件的调用，不能按调用状态作为正文重新采用。后续生产续跑需要绑定原输入与预算，只补生成缺失或失败的单元，并保留原请求和已采用内容。

本轮代码让 Markdown 保留当前依据下的已确认选择和有效冲突说明，撤销或失效的关系仅在历史快照保留。生成期间没有 DOCX 时不显示 PDF 下载提示，Markdown 的组装步骤从执行计划识别。

## 2026-12-16 真实正文回执与草稿导出

部署 [49818925499](https://github.com/vxture/vx-agent-jadera/actions/runs/49818925499) 后，真实项目通过原任务生成 6 章、6 页目录，覆盖 17 项已采纳需求。规划恢复沿用原解析与模型回执。小瑜进入正文，首个商务单元生成与复核均入账，因采购人与项目名称混写且缺精确依据，保持待处理。两笔后续请求的 Atlas 账本均显示成功，耗时 1.9 秒与 1.7 秒，Jadera 账本仍为 sent，原响应正文未持久化。现有迟到或未知回执继续由原规则约束。

Atlas 流读取与进度事务解耦，最多保留一个正在写入的进度和一条最新累计值，完成后落最终计数。保留完整终止帧验证、授权、既有预算与落库保护。整版工作等待期间，成果导出仍可用当前有效的目录和已采纳内容生成 Markdown 草稿，缺口列在草稿中。正式候选稿与已确认成果继续使用已有条件。生产 Markdown 文件尚待实际下载验收。

## 2026-12-16 编制规划输出上限与目录接续

部署 [49792793399](https://github.com/vxture/vx-agent-jadera/actions/runs/49792793399) 成功。生产原任务复用已有回执，采用十七项需求进入已确认基线，三项缺失留待补齐，两项保留来源提示。规划的 Atlas 请求返回 length，耗尽本次解读的模型调用额度。原竞争报价和合同条件的实质决定沿用现有业务约束。

规划遇到已确认的输出截断时，依据已采纳需求生成可编辑目录草案。保留各项需求及其准确修订，按响应类型组织章节，保持现有篇幅可行性与企业材料校验；原任务可以从规划单步恢复，不解析原件、不重新调用 Atlas 生成目录。正文仍按正常的 AI 及材料核验流程，资料缺口留存，正式成品门槛继承原规则。真实线上 Markdown 下载待验证。

## 2026-12-16 复核结果的入库与可选补写

部署 [49782879971](https://github.com/vxture/vx-agent-jadera/actions/runs/49782879971) 启用 d3eaf4a，沿用同一 PostgreSQL 和唯一写入端。正常账号重试原需求核验，运行编号未变化，原 Runos 解析、Atlas 提取与复核回执继续复用。复核产物在生产进入 verified，但两条可选补写的公式或实质约束超出逐字依据，采纳事务整体失败。连续观察确认同一已保存产物重复被领取，未增加模型调用。

修复在采纳时逐条核对可选补写。缺乏原文依据的补写保存在已记录的复核产物中，原义务及其引用继续使用；有凭据的复核与后续工作继续。原文约束检查、人工决定、正式交付门槛继续生效。生产 Markdown 下载仍待验证。

## 2026-12-16 真实小文件需求核验与引用回放

受保护部署 [49752535541](https://github.com/vxture/vx-agent-jadera/actions/runs/49752535541) 已上线 719524b，PostgreSQL 沿用原实例，当前只有一个写入应用。通过小瑜继续原整版任务，源件解析回执保持一个，Atlas 两个提取批次均返回并入库，共十八项候选要求。Markdown 验收仍待完成。

需求核验的两份线上 Atlas 回执均完整返回且保留。逐字回放发现，两份都将派生 Markdown 中价格公式的反斜杠转义省略，引用核验在同一个原文单元失败。修复仅为派生 Markdown 查找唯一匹配的显示文字区间，并保存、核验原字符串的区间和 SHA-256。原有数字、义务和来源校验继续生效。小瑜区分正在承接与需求核验失败，支持复用原任务和回执接续。使用两份生产回执在本地校验器回放，修复前均失败、修复后均通过，回放没有发起 Atlas 或 Runos 请求。

## 2026-12-16 真实小文件编制的模型输出边界

受保护升级 [49738611611](https://github.com/vxture/vx-agent-jadera/actions/runs/49738611611) 已切到 299e85e，保留原库、会话库与已有任务，写入端为一个。通过 Vxture 单点登录回到原六页验收版后，原任务恢复执行。Runos 已成功解析原 DOCX，衍生原文 95 个单元、10,922 字节。Atlas 首个提取批次使用 2,048 个输出 token，返回 length，执行账本保留回执，系统拒绝采纳截断数据。整版与 Markdown 下载尚未通过线上验收。

改用 Atlas 现有客户端支持的每次最多 4,096 输出 token、单个解读目标最多六次 Atlas 调用的预算。整版既有 Atlas 预算继续约束子调用。旧目标保留原预算，用户明确重试已确认截断的失败步骤时才更新该解读目标的预算，保留同一任务、原件解析和历史调用；完整既有批次可以重用。界面把技术失败显示为“解读输出达到上限”，提供重试入口。后续真实验收仍以已成功生成且可下载的 Markdown 为准。

## 2026-12-16 启用写入后的会话恢复

生产写入切换 49716587429 成功，公网与宿主均确认运行 f404a5c，旧写入应用和候选应用已停。真实账号的小文件整版请求虽然未在浏览器时限内收到回包，后台仍已创建同一任务。轮询随后收到授权已到期，子任务停在读取原件且租约过期。Runos／Atlas 调用记录均为空。

真实生产访问令牌签发时长为 900 秒。原运行时每 30 秒尝试轮换刷新令牌，可能在访问令牌仍有效时因刷新失败而中断业务。隔离浏览器在访问令牌尚未过期、刷新接口返回 400 时重现 401。修正后仅在访问令牌临近过期时轮换，原平台会话、订阅、工作区校验与登出撤销仍在每次授权时生效。真实发布和原任务恢复另记结果。修复镜像经 production 审批后复用已启用写入端的私有配置和 PostgreSQL 实例，按同一端口先停旧容器再启新容器。保留已写入的任务和会话。启动或公网校验失败时恢复旧写入容器。

## 2026-12-16 Jadera 订阅与 Runos 用量结算边界

用户确认对外销售 Jadera 订阅，Runos 是产品内部能力。撤销以下历史记录中的解析人民币价格门槛。生产启用改为核验已登记的 Runos 版本、生产端点和 Jadera 授权。业务调用继续使用用户会话换取面向 Runos 的委托凭据，验证能力契约，按任务预算限制次数并记录回执。Runos 上报用量，费率和结算由平台负责。Atlas 原模型预算继续生效。

## 2026-12-16 写入启用和同库只读恢复

新增 Jadera 仓库的 `activate-writer` 工作流，使用现有 production 审批和发版互斥。启用请求固定主干 SHA、镜像摘要、宿主受保护输入摘要。输入绑定正常账号的只读验收、目标 PostgreSQL 基线和 Atlas／Runos 费用依据。正式写入前核对旧应用已停、两个临时候选的 worker 已关闭及目标网络成员。应用停止后再次读取目标库摘要，再启动唯一写入容器。落盘记录区分停机与启动意图，分别支持恢复只读与观察未知启动结果。读写切换沿用同一 PG、Redis 和 OSS，回退保留写入期间已提交的记录。恢复动作使用上一写入版本的准确修订，即使原费用策略已过期也能回到只读。

首发只开放新生成 Markdown，接口和成果格式控件同时生效，历史成果仍可读取和下载。8 项 Linux 执行器测试通过，覆盖部分停机中断、开始后基线漂移、启动应答丢失、已成功回执重放、写入后回退和费用边界。独立数据库环境的 6 项浏览器回归验证限制格式、Markdown 生成、下载字节与 SHA-256、权限及尺寸适配。生产仍服务只读修订 `b3994a3`，真实模型和解析请求均为 0。

提交正式启用审批前，仍需可核验的 Runos 正式解析单次人民币上限，将其与既有 Atlas 定价、经核验的生产基线及只读验收一起锁定至宿主私有输入。正式启用后验证真实账号的 AI 流程和新生成 Markdown 下载。此执行器适用于首次写入接续，回退后若要恢复正式写入，需要核对新增数据并重新确定发布基线。Office、正式 DOCX／PDF 和目录整理继续使用各自的原验收项。

## 2026-12-15 正式写入恢复基线、AI 发送前费用核验

只读换版 49558007451 成功，真实账号验证秦岭主文件 89 页预览、翻页及原件 SHA-256，归档 Markdown、招标解读、正文页均可读取。写入切换准备使用只读宿主基线，读取两次 PostgreSQL 的稳定数据摘要并绑定当前公网回执与停写的源。当前演练覆盖目标 91 张表、4,069 条记录、79 张领域表全部 FORCE RLS，目标执行记录 0。

独立解读的 Runos 请求在执行账本标记发送前核对价格上限，连续编制复用同一位置。已确认 Atlas 的 `chat/default` 定价。Runos 支持按次记账，仍缺能用于本产品政策的生产单次人民币上限。没有新的真实模型或解析调用。正式回切需保留同一个已接续数据库的新增数据，盘点结果不能作为整库恢复演练或 AI 持票成功回执。

## 2026-12-15 公网只读环境的原件与流程读取修正

受保护运行 49543147914 已完成公网只读切换。停写后复核 65 个源文件记录及开通台账一致，旧版停机。真实账号重新发起授权后可读取两份项目及秦岭历史任务。秦岭主 PDF 的预览与下载接口同报 OBJECT_FAILED，另一个归档 Markdown 也读不到正文。线上容器用同一配置、同一对象路径对照验证。应用包内的 OSS SDK 抛出 ReferenceError，直接加载的 Node SDK 能读回 1,043,580 字节，SHA-256 与原件记录一致。云端由宿主显式提供直接加载的 Node SDK，继续保留现有文件范围校验、OSS 路径和完整性校验。

招标解读、需求确认、编制规划和正文读取复用原业务视图，读取无需 Atlas、Runos 或成本配置。生产只读模式继续禁止提交和自动执行。发布通过 production 审批核对原只读回执、停写快照及同一候选数据。启动新只读镜像后核对同域名和原端口，失败恢复上一只读容器。发布后用正常账号验证业务读取、PDF 原件下载和只读写入限制。

## 2026-12-15 候选升级实际完成，进入生产只读入口准备

PR110已合并，准确主干49536369106在Office fixture的首个原格式会话失败。失败截图显示403对应的权限提示。确定性回归将同一次签发的两次时钟读取隔开1毫秒，实际重现 `FORBIDDEN`。原默认九小时与验证上限相同，跨毫秒时两次读取使有效期比上限多1毫秒。修复将生效和过期时间都从同一签发瞬间计算，保留九小时、文件关联与身份权限；新源码完成检查前暂停只读路由派发。

[49531319036](https://github.com/vxture/vx-agent-jadera/actions/runs/49531319036) 经审批从 ACR 拉到原摘要，成功启动候选修订82684f5。实际宿主回读 health／ready 均200，PG、Redis、OSS就绪，OIDC预跳转使用 jadera 和已登记回调。候选回执摘要a852b7e845fed5a56f5272790a253029f930691d2f8c4fad8943d9259135a76a。Actions 显示失败发生在成功输出后，提权 Python import 写入了 root 所有的临时缓存，部署用户清理失败。工作流以 `python3 -B` 启动临时操作器，无需重启容器来补状态。

生产只读路由执行器复用现有4070入口并校验公网与本机回执，拒绝源端差异，失去就绪回执时恢复原入口。纯边界测试覆盖部署顺序、成功后重放、源端漂移恢复、公开入口失败恢复与拒绝采用写入模式容器。实际 worker02 仅执行预检，固定导入包、业务数据、候选镜像回执和现有源端一致。正式路由使用新修订通过检查后构建的镜像。当前线上仍旧，标准账号、AI正式收费配置和真实 Markdown 交付尚待验证。

## 2026-12-15 后续正式入口核对

真实宿主执行固定导入回执及原私有归档的源预检，65个文件与三类开通记录均一致，历史任务全部终态（完成66／失败4／取消3）。同一代码的最终停写模式正确拒绝仍运行的源容器；路由仍为旧线上版本。切换控制器新增只读路由（零写入端）和首次真实登录核验的有序约束，5项实际PostgreSQL／HTTP控制器验收通过。

二进制原文回归复现应用层提前拒绝，解析服务收到0次请求。把固定1 MiB原文的Base64传输单独设定参数上限并保留原调用预算与身份校验。用合成1 MiB文件验证真实数据库任务、完整字节hash和已落库的解析回执，解读套件19项通过。Runos源码确认解析连接器以一次调用计量，金额是计量占位，暂未见可核验的生产人民币单价；Atlas已核对的单价与Runos计量单位不混用。

## 2026-12-15 运行时升级失败与可验证恢复

获批后的 [49522280191](https://github.com/vxture/vx-agent-jadera/actions/runs/49522280191) 在服务器执行步骤失败。真实宿主仅保留原计划 `b4e16c21`，候选新容器、镜像和成功回执均不存在，源及原候选仍运行。该步用时196秒，和原镜像拉取180秒上限吻合；原脚本吞掉具体异常，未核定链路深层原因。GHCR manifest及10层的首段下载均实际通过，构建日志显示ACR和GHCR的完整manifest digest相同，服务器部署身份已核验ACR可读取该摘要。

恢复使用原批准运行修订82684f5、镜像digest f6d19100、导入回执SHA256 6b50b1f4和原计划。受控动作优先用现有ACR镜像仓，固定摘要读取失败后回到GHCR；失败码区分超时和拉取失败。每条路线均核对本机RepoDigests、镜像用户／修订和实际容器镜像ID，保留拉取来源回执。6项镜像／容器边界测试通过。原65文件、3类开通记录实际回读与已迁入快照一致，需在最终停写后再检测。

云端增加由环境配置控制的只读验收模式。真实独立PostgreSQL验收32项通过，新增回归确认 RLS 仍生效，写事务被PG以25006拒绝且连接能继续读取。24项云端单测与编译通过；浏览器11场景通过，覆盖正常登录、权限、历史正文、原件下载hash、Office事件／开通事件／项目提交拒绝。生产切换与正常用户真实验收还未执行。此次未新增真实模型、解析或收费转换调用。

## 2026-12-15 实际预置完成与修复运行时升级包

主干82684f5的CI49512105160全部SUCCESS。production审批后的[导入49514216891](https://github.com/vxture/vx-agent-jadera/actions/runs/49514216891)实际成功；18:07（Asia/Shanghai）独立宿主回读为3735迁移记录／51文件引用／33保全对象、14资料、2正常＋5历史容器、6逻辑组，C3为2实例／2水位／6投递，execution.runs仍0；原源容器ID及运行保持。实际导入回执SHA256为6b50b1f41168d4e2906aabe63077a40605ec918d86a77eb9044dfe441d343362。仍明确finalFencedSnapshot=false、normalUserVerified=false、publicRouteChanged=false，不能把预置报成上线。

[镜像构建49514269428](https://github.com/vxture/vx-agent-jadera/actions/runs/49514269428)已发布修复运行时82684f553c64fca69eae0f2dd77b3c2a8ed6d5d9，digest为f6d19100f4249403274caec9141ae37fa873a6789128d68c41136675cb6abe4b；真实宿主匿名manifest回读摘要一致。受保护stage-candidate-runtime动作只创建独立无端口的新app，保留301e56b原候选、原计划及导入数据，worker全部false；原数据／源应用不修改，无DDL。私有意图先于Docker效果，复试先核对实际配置／效果，不盲重建。新容器实际health与ready及GIT_SHA通过后才落盘阶段回执；缺失AI配置仍单列，不冒称生产就绪。

5项纯Python测试在远端临时目录、模拟Docker／网络下通过，包含丢创建回包后只观察实际效果、总共创建一次，以及改回执／配置重复键／worker启用／浮动镜像／容器挂载和安全参数漂移拒绝。实际宿主执行同一代码的只读input_plan与source_target，确认独立PG系统ID、计数、原资源和0600配置符合，生成计划hash b4e16c218c5014857aae892dade6a9ac2bae3d6d654692844e71628038f9922d；未运行stage、未拉宿主镜像或创建容器。准确新CI与该production动作执行仍待完成。

剩余明确为AI endpoint／成本策略及worker正式配置、最终停写后源／C3全量与增量、生产执行适配、正常用户C1／C2／C3与文件／MD验收、唯一writer切流及恢复基线。不能仅发普通tag覆盖旧配置，也不能以当前ready200宣称AI业务可用。Office／正式格式按下节显式保留待验；0新真实模型／解析／收费转换调用，原5子批次及AC05／AC19保持。

## 2026-12-15 Markdown 发布范围对齐

受控切换离线评估现增加显式 `markdown-mvp` 范围，固定策略修订、禁用正式格式标记、准确候选修订、真实用户／业务流程验收与同 Scope 实际下载 hash 均须满足；缺省继续完整 Office 与 DOCX／PDF 门禁。输出单列 Office／正式交付待验及 `formalDeliveryReady`，范围错误或下载证明缺失时无可执行动作。保留所有原数据、身份、准确 CI、停写、唯一 writer 和回退保护。164 后端单测通过，包含 5 项发布门禁测试及字段变更的拒绝断言；测试数据各自深拷贝 Scope，避免交叉污染。

此修改仅为受控评估，不是生产执行器。PR107 已合并 main `82684f553c64fca69eae0f2dd77b3c2a8ed6d5d9`，准确 PR 检查全部通过；其主干 CI49512105160 在本节登记时仍运行，不能提前宣称成功。已修数据库死锁、完成态旧修订与成功保存后旧目录问题；候选仍为301e56b镜像，业务数据未导入、未切流、未启 AI worker。当前真实 AI 配置缺 endpoint／cost policy，技术 ready200 不等于业务 AI 就绪。本轮新真实模型／解析／收费转换调用0；继续原R4.2／R5出口，不新增批次。

## 2026-12-15 最终CI验收资源清理

最终4e28d79检查中，browser／image／Sonar／静态／安全全部通过，test-coverage在新增导入用例结束时57P01失败；同批业务／并发／历史迁移断言通过。Node22/Linux按注册顺序运行两个after钩子，旧清理先停测试cluster，再关闭尚存的admin／pool，引发未捕获的管理员终止连接事件。合并为单一清理钩子，按pool→admin→OSS→owned cluster关闭；不吞异常、不改变业务断言。新准确CI需完整通过后才合并及提交生产任务。

## 2026-12-15 导入包质量及第二个浏览器断点

死锁修复主干CI49503477793已全部成功，不能继续记为running。导入PR107首轮质量扫描指出临时输入路径和分支书写问题，已将输入归档移至部署用户独占0700目录`/home/stone/.local/share/jadera-release/`，归档600、准确hash核对；不使用公共可写目录作为受控输入源。所有分支和重复常量按扫描修正，不抑制规则。新的实际服务器只读解包／源文件／C3预检通过，仍未执行生产业务导入。

另一次浏览器失败发生于r33“撤销同义关系”，截图明确REVISION_CONFLICT，尚未进入多材料场景，不是40P01。完成态execution与业务workflow分两次读取可跨过后台最终提交，导致“已完成＋旧CAS修订”。新增实际PG交错用例修正前返回3而真实已为4；完成／待输入快照返回前刷新业务视图并核对同run后，用例通过。另修正POST成功后异步刷新即清除busy导致再次编辑旧目录；成功时等待刷新，未知失败保持原命令可重试。新增扣住成功GET的实际浏览器断言，原丢回包重试和关系撤销／归组均保留，29场景全部通过。CAS不放宽、未知命令不自动重发；准确新源码CI仍待完成。

只读运行配置检查另确认：候选Atlas地址存在，但AI_ENDPOINT／AI_POLICY_REVISION／AI_COST_POLICY未配置，基础ready200不能证明AI业务已开放。实际Atlas当前chat/default主路由deepseek-v4-flash、无fallback，正式价格CNY每百万input2／output8、request0、当前无到期；读取未发模型调用。正式运行时升级必须补齐经核验的业务预算／成本策略和worker启动条件，再做正常用户持票业务验收；本次预置导入不擅自开启AI或把原测试预算重置。原正式成果／Office／AC05／AC19仍按真实出口保留。

## 2026-12-15 17:02–17:05 死锁修复合并，受控导入包开发验收

死锁PR106源码1404473全部11项检查成功、Sonar新增未解决问题0，已合并main14cc824，树042ec4c5与受测源码一致；新主干自身CI另行核对。实际PG四个强制锁环用例修正前均40P01，修正后全部通过且第二控制请求仍互斥；21项内容任务和14项浏览器回归通过，PG错误0、真实模型0。该证据仅关闭已明确复现的延迟外键锁冲突，不将全部历史停滞一概归为同一原因。候选仍301e56b，尚未升级本轮运行时。

原R4.2导入工具已组合为受控操作器candidate／candidate-cli：只消费准确计划、原已验签Scope及共享服务产品回执hash，不使用测试IdentityPort，不猜租户或owner。业务导入继续jadera_svc＋RLS，C3原三表仅使用隔离候选管理员保全原ID／顺序。源端原任务不执行，公网路由不变。

db-init新增stage-candidate-import动作，保留production reviewer、准确SHA／全量检查、原运行时祖先与相同DDL门禁。操作器生产依赖从CI准确源码包携带，宿主不联网安装；私有输入归档必须准确SHA256／planHash，拒绝路径穿越／链接／重复成员和体积超界。只读取固定源／候选名，核对原源容器ID、源完整文件集、C3原生时间／水位及PG system_identifier不相等；前后源不一致即不形成成功回执。导入用独立临时容器／只读挂载／丢弃全部capabilities，外部无HTTP入口；原凭据仍只在宿主受控env进入临时操作器，不进源码／日志。

实际开发验证：2项导入／恢复PG用例和3项Python纯边界通过。真实原始源用同一操作器在独立PG16全量导入及重放通过，3735记录／51文件引用／14资料／2规范项目＋5历史容器／6逻辑组；33个归档与去重原件逐个回读，C3为2实例／2水位／6投递，execution.runs0。原source和证明hash不变，操作计划hash为3afb7a6df5b97bdc03cb694f07b3758c6095c820b61a46a9bf1b1d832e5f06f9。服务器只读执行同一源预检确认65个实际文件记录与C3全部匹配，没有进行生产业务写入。

本执行包为隔离数据预置，receipt明确finalFencedSnapshot=false／normalUserVerified=false。正式切流前仍须源停写后的完整指纹与C3复核、运行时升级、注册HTTPS上的正常登录／C2／C3及唯一writer／delta安全回退。Office／正式成果与AC05／AC19按实际证据保留。新导入包准确CI／PR／production执行尚未完成，不能提前标已导入或已上线；不新增产品批次或收费调用。

## 2026-12-15 主干阻塞定位：资料确认与执行控制死锁

PR105已合并99f60a7、受测树一致，但其主干CI49494840522实际失败：浏览器多材料确认停在performance，PG日志代码40P01，事实未确认成功。该结果取代“主干正在运行”，没有绕过失败上线。artifact与父子任务链已单独保存。

隔离PG使用实际SQL注册表强制交错，准确复现四个入口的死锁：事实事务持有tender／writing工作流锁；控制事务持有项目／版本FOR UPDATE并等待工作流；事实COMMIT执行延迟外键KEY SHARE校验又等待项目／版本。修正执行控制与配置操作的4个父行锁为FOR NO KEY UPDATE，保留互斥修改和不可变主键／租户键，允许合法外键检查完成。没有修改DDL／RLS／CAS／事务边界或延长测试超时。

新增同一实际PG回归修正前四项全部40P01、修正后全部通过；第二控制请求仍55P03证明互斥保留。21项整版内容任务回归通过，原多材料浏览器回归正在进行；新准确CI、镜像与受保护升级仍待完成。此前候选301e56b仍运行，不将本地修复说成现网已修正。其余原迁移／正常持票／唯一writer出口继续，无新增收费调用。

## 2026-12-15 15:32–15:42 候选技术准备通过，真实C3迁移缺陷已验证

用户批准[run49487237566](https://github.com/vxture/vx-agent-jadera/actions/runs/49487237566)后实际SUCCESS。执行脚本da9e8cb来自已通过全部检查的PR104／main CI49485556262，运行时仍301e56b、镜像f5935d05、原planhash与配置保持。OSS探针stage=verified，receipt为0600；已有DDL只verify，没有重放。此前run49224370307失败保留为历史，不再处于waiting。

服务器独立只读复核`/api/ready`200，configuration／postgres／redis／objects全部ready。独立PG system_identifier与源不同；79张业务表全部FORCE RLS，projects=0／runs=0。候选三容器均运行且无公开端口，app为nextjs／只读根；完整主机身份扫描failures为空，实际运行配置、PG角色、镜像闭包均通过。sourceRetiredStillRunning仍true，源jadera-app保持原ID和旧镜像，不代表现网已切换。正常持票、共享Office、正式转换仍未验；ready同时明确office=configured_not_attested／conversion=not_configured。[永久机器回执](../30-design/assets/r42-release-2026-12-13/approved-candidate-ready-2026-12-15.json)区分这些状态。

继续原迁移出口时，用真实只读C3导出复现并修复两点：

| 实际问题 | 修正及验收 |
| --- | --- |
| 两条旧app_instance的tenant_id均为null，旧工具仅允许UUID，因此拒绝真实源 | 显式源映射允许原null并严格比对；保留已开通／已撤销工作区全部ID、状态、时间和水位，不回填、不授权、不丢记录 |
| 首次导入后重放报PROVISIONING_TARGET_MODIFIED | 原因是驱动Date的时间表达归一化及微秒截断；改为PG原生完整字段双向集合差比较，不修改源字符串或DDL |

新增2项源映射单测及5项实际PG发布／迁移测试通过。PG用例覆盖微秒时间、UTC与+08等价表达、超过JS安全整数的BIGINT水位、相差1微秒拒绝、重放、撤销状态、后续签名事件／去重和原tenant列UPDATE权限仍为false。真实原始导出在隔离PG导入与重放全部通过：app_instance2／provision_seq2／webhook_delivery6；原tenant_id保持null，业务projects／runs仍0。源文件SHA256为501cfec8e06be7b48bd9f65554495584d5e2ca2d36a02e3fc99c34a3ebea07da，内层source摘要9ac0f18b4219032b733995cd197d36ce0e863dafc3ffdfe694ec36800594d298，两种口径分别记录，源未变化。当前新增工具修复的准确CI／PR回执待补，不能将da9e8cb检查冒称验证了后续工具变更。

本轮无生产业务导入、路由切换、worker启用或新增模型／技能／收费转换；运行时及DDL均不变。正式切换仍需维护窗停写后的新鲜源／delta与可信业务Scope、固定生产适配器、正常用户C1／C2／C3、候选文件／Office和唯一writer／回退证据。原5个未关闭子批次及AC05／AC19保持，不新增批次。

## 2026-12-15 审批已执行：数据库完成，对象探针恢复中

用户已批准run49224370307，任务实际执行后以CANDIDATE_OPERATION_UNCONFIRMED失败。独立PG／Redis／app均已运行，无公开端口；19份DDL记录（3基础文件＋0001–0016）全部applied。源jadera-app仍原ID运行，没有切路由、导入业务或启AIworker。不能继续将该run写成waiting或说尚未创建容器。

分项只读检查：candidate配置／PG／Redis均ready；OSS SDK可加载，技术key HEAD返回404 NoSuchKey，整体/api/ready为503、objects unavailable。旧探针吞掉SDK细节，当前证据只能定位到对象阶段，不能确认具体写失败provider code。修复采用现有FileService已实测的OSS私有禁止覆盖头，替换未验证的If-None-Match写条件，新增单独探针与安全stage／HTTP／code回执。

4项Node探针回归与19项Python恢复边界通过，无真实OSS写入或Docker效果。覆盖存在对象不写／并发409回读／内容hash不符／HEAD、PUT、GET分别失败和安全回执／原计划key与bytes绑定。19项恢复测试继续验证原配置重放、权限错误、准确源码双SHA和DDL相同。正式恢复仍须从通过准确CI的修复源码提交production门禁，不从SSH补写对象；已有app仅做DDL verify，保留现有资源与原计划。

## 2026-12-14 14:04-14:09 现网旧标识复核

平台已统一jadera，但本产品现网切换尚未完成。不能用新源码的旧标识零命中代替服务器验收。[机器回执](../30-design/assets/r42-release-2026-12-13/live-identity-audit-2026-12-14.json)与私有执行证据保存本次只读检查。

| 对象 | 本次实际结果 |
| --- | --- |
| 独立目标源码／部署入口 | 124个活动文件守卫通过；product／client为jadera，新镜像jadera-app，目标库vxturebiz_jadera_prod、角色jadera_svc |
| 现网jadera-app | 仍运行旧bidproposal-app镜像；OIDC_CLIENT_ID=bidproposal，数据库连接仍指向vxturebiz_bidproposal_prod／bidproposal_svc；实际可解析@vxture/ruyin-node-runtime |
| 现网受控配置 | etc/.env、etc/app.env仍旧client／数据库连接；etc/db.env仍旧POSTGRES_DB。文件0600，密钥值不输出 |
| 候选配置 | cloud.env／db.env均已jadera，旧值0；候选三个容器仍不存在，不能说已生效 |
| 登录实际影响 | 公网/auth/login仍307到client_id=bidproposal，平台授权400；同一公共参数只改client_id=jadera得到302/login。未提交用户凭据 |
| 路径／旧恢复 | 活动容器卷都在/srv/md0/jadera；/srv/md0/bidproposal目录仍保留data／etc／deploy／backups等，未被活动产品挂载；3个恢复容器为exited。/srv/md0/ruyin不存在 |
| GitHub配置 | 仓库／production明文变量未检出旧值，仓库secret名称未检出旧名；不读取secret值，不将此说成秘密内容已全查 |
| 保留源与历史 | 440个tracked文件含旧名：259恢复源、122文档、16不可变DDL、8对应生成器、8离线解码器、13测试、8检测器、4恢复CI／workspace、2工作约定历史。新镜像闭包排除旧源／RUYIN／SQLite；不能全仓替换历史字节 |

结论：本轮可确认的活动残留在产品现网镜像、配置和旧存储／运行时，已经影响重新登录。不能只把.env中client改掉就宣称完成；旧镜像还有固化业务码与旧存储协议，需要原计划中的隔离目标、业务导入、同产品准入和受控切换。原订阅／产品UUID／凭据不重建，源保持恢复能力。

PR102已合并main ed6b88f841821c1432e117c31ecb06ee9e7427cd，PR准确CI49213414595及主干CI49215482026全部成功。一次多材料承接停滞的根因仍未确认；本地并发／14浏览器和随后PR／main通过不将原问题标为已解决，候选业务出口保留该风险与新增任务链诊断。

恢复[run49224370307](https://github.com/vxture/vx-agent-jadera/actions/runs/49224370307)已提交：expected_sha=ed6b88f、candidate_revision=301e56b、镜像仍f5935d05摘要，原planhash／配置／DDL保持。当前waiting production reviewer=stonesmoker，新run尚未执行；旧run49203109576已审批且失败，二者不得混淆。GitHub每个deployment单独保护，没有代替reviewer或从SSH补做写入。候选初始化不切路由／导入业务／启worker；后续仍需真实持票与业务验收。

## 最新：审批已完成，网络缺失误判已定位并修复

PR102恢复CI49206151116中，PG隔离／迁移、正常登录、资料、Office合同、编写与MD等已通过，但多材料浏览器场景在三条事实均保存后停止，parent／writing child均needs_input、evidenceRequests为空。该失败不能当作页面或网络超时处理。本地原缓存构建14浏览器场景与隔离PG并发复现通过（0真实模型、PG错误0），尚未复现CI原因。已保留原失败artifact并补充仅合成项目的父子任务链／步骤／尝试／调用状态及唤醒计数，不含令牌或provider正文，不改原断言或延长超时。此风险保留在原R4.2业务出口；候选初始化和实际业务承接分别验收。

用户已批准run49203109576；该run实际通过production reviewer、源码检查和SSH，在执行prepare时失败，错误CANDIDATE_INSPECTION_FAILED。服务器只读核对：原三容器ID保持且运行，候选镜像已拉取、plan／configuration／env为0600，receipt不存在，候选network／app／db／redis均不存在。实际Docker原文为`Error response from daemon: network jadera-candidate-net not found`，旧逻辑仅识别`No such`。未运行候选DDL或业务迁移。

修复准确匹配资源类型、资源名和单条daemon缺失响应；权限／daemon不可达／其他资源／混合错误均继续拒绝。16项纯测试通过，新增网络缺失→准确创建→重放只观察、标签漂移拒绝和错误隔离。另在临时真实Git仓库与本地假gh验证：原运行时与修复脚本双SHA均须CI通过，HEAD准确、运行时祖先及database整树相同；错误SHA／任一CI失败／DDL不同／无关历史均拒绝，测试不接Docker或网络。

受保护重试明确区分脚本expected_sha与原candidate_revision，保留301e56b运行时镜像、原计划和受控凭据，避免为脚本修复清除原计划。新准确CI与受保护重试尚待执行；旧run不再处于waiting，文末旧待审批描述由本节取代。原始业务、路由、上游和免费验证边界保持，0新增模型／技能／收费转换。

2026-12-14（Asia/Shanghai）。用户明确连续推进，承接R4.2及C65-D–H；设计270／计划550先登记。上游平台#796配置已完成并复核，不再修改Atlas／Runos。

## 已查明与修正

1. 现网仍旧jadera-app／原PG与Redis，新独立候选尚未部署。原etc/oss-stable.json已有受控stable/files/配置，原client密钥保持。候选使用同一原产品UUID和独立资源，不新建订阅。
2. Atlas／Runos源配置为Tailscale HTTP3100／3120，旧新运行时配置不完全承接。已增加固定服务端口／精确mesh主机约束，拒绝公网HTTP、错误主机／端口／路径／userinfo，readiness消费同一配置；无自动降级。
3. 原手动build把codex/分支名当image tag，会因斜杠失败。已抽取并动态验证metadata脚本，分支产物使用candidate-完整SHA，正式tag仍vX.Y.Z且prod来源隔离，保持不可变来源。
4. 既有db-init增加prepare-candidate动作，保留production reviewer、main／正式tag分支策略和expected_sha，不通过SSH绕过。脚本固定独立PG／Redis／network／0700根与0600配置，原client／webhook／OSS凭据只在受控host文件／内存流转；新DB／会话凭据仅供新候选，原凭据不覆盖。
5. apply.sh增加固定candidate目标和源／目标PG system_identifier不等证明，target标签／源ID／数据卷与plan hash一致；不可变DDL及checksum回执继续使用，verify现在准确核对每文件已应用hash。旧source运行不阻止隔离候选，但候选writer运行时拒绝DDL。重复prepare先核对完整容器env／网络／卷／只读／非root属性，漂移拒绝；已运行app只做DDL校验，不重放schema动作。

## 本地与开发验证

23云端单测、153后端单测通过；9项Python边界测试在服务器临时目录执行，无Docker／网络／生产动作。两个实际PG16实例验证目标初始化：误指同实例／源数据卷／错误plan／候选writer运行均在DDL前拒绝；新目标历史DDL完整应用，原实例角色密码与名称保持，目标出现jadera最小权限角色；checksum变化和中断／未接管schema仍拒绝。编译BFF／最终协议10场景及六阶段30视图通过；准确CI及已发布镜像见下方最终回执，真实候选等待原production审批。

## 生产执行门禁

当前GitHub production环境仅main分支／v*.*.*标签可进入，保留required-reviewer。本次先完成代码、完整CI、准确镜像与固定执行包，再通过原门禁初始化候选；没有对原PG、原文件、路由、平台配置执行写入。候选默认无公网端口／worker，readiness对象仅技术探针，不代表客户Scope或业务迁移。

真实登录／Documents要求已登记jadera.ruyin.work HTTPS来源能准确承载候选的callback、文件取件和签名推送。隔离容器ready、localhost、旧端保存通过均不代替候选真实持票验收；正式成果／AC05／AC19和最终新鲜全量／delta／唯一writer仍是原出口。新增模型／解析／收费转换0；不借用已耗尽预算。

最终本地编译BFF／签名协议10场景与六阶段30视图回归通过，模型请求均合成。候选内网配置23云端单测与153后端单测通过；准确CI及部署尚未执行，不能据本地结果宣称候选真实接入。

## 最终代码与受保护执行回执

PR97已合并main 301e56b01dc351d60a86045f5b015ad9aff52dd5，树460567549ddba9026f763381504ddcc4c2a146f7与PR受测树完全相同。PR CI49198243489和主干CI49200506804全部检查SUCCESS；主干真实LinuxPG／Redis／完整编制和旧Writer下载、独立镜像／Sonar／审计／密钥扫描通过。build49200565789已发布精确镜像ghcr.io/vxture/jadera-app@sha256:f5935d05000153e7fe6a9daf5cd001b41f5e1da790fbea69fcd8df92f000c535，worker02匿名manifest读取已通过。

参数扫描最初指出外部CLI数据进入进程参数。实际修复取消外部DDL路径，由准确源码包自身相邻目录导出；镜像／SHA严格固定长度并hex解码规范化后才进入无shell参数数组。新源码Sonar通过，无抑制规则。另实查现有部署用户registry登录对新包返回denied，而jadera-app本身是public；root匿名manifest实际通过，因此候选使用公开包匿名读取，不复制或旋转现有登录配置。

当前新鲜源于12月14日只读导出，源在导出过程中指纹未变化，与12月10日开发源不同；新增7个原件对象、未删除原件。重新验证原可信映射，在两个空目标恢复并重放得到相同ledger hash：3735迁移记录、51文件引用、14资料／21修订、2规范项目＋5历史容器／6逻辑组，execution.runs=0。原始导出／规范映射／迁移记录计数口径分别保留，不将3735迁移记录冒称3727原始行。该源仍非最终维护窗停写快照；正式切换前再次固定全量和增量。私有原件与源码／证据已备份，不把客户正文放入公开设计页。

[初始化任务49203109576](https://github.com/vxture/vx-agent-jadera/actions/runs/49203109576)已提交，action=prepare-candidate／expected_sha固定上述main／image固定上述digest，当前db-init job为waiting。GitHub现有production环境指定reviewer=stonesmoker，分支策略main或v*.*.*；本仓[db-init配置](../../.github/workflows/db-init.yml)第60–61行引用该环境。本轮没有调用审批API代替reviewer，也没有从SSH绕过。审批后仅创建独立候选／79表显式DDL／技术OSS探针并验证ready，不切现网、不迁入客户数据、不启AIworker。

当前可审范围见[准确机器验收](../30-design/assets/r42-release-2026-12-13/controlled-candidate-2026-12-14.json)。候选初始化尚未实际运行，因此candidateReady、真实持票C2／C3／Office、正式成果和生产切换均不能标通过。下个执行动作就是该准确初始化，之后继续原真实候选接入；不新增产品批次。当前仍5个未关闭子批次R3.2／R3.5／R4.2／R5.1／R5.2及AC05／AC19；本轮新真实模型／技能／收费转换0。

服务器另确认cloud.env／db.env与排序后的configuration日志值相同、字节顺序不同。新增实际回归先复现CANDIDATE_ENVIRONMENT_DRIFT，修复后16项全通过；重试按唯一键／准确值比较，不改原文件字节，重复键、缺项、多项、非法行、真实值变化仍拒绝。before／after日志保存在恢复证据目录。

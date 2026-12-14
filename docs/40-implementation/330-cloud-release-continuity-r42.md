# R4.2 接入连续性、切换恢复与旧身份退出

## 当前：平台上游修正已完成并复核（2026-12-14）

[平台#796完成回执](https://github.com/vxture-platform/vxture-platform/issues/796#issuecomment-7675414747)已正式关闭；本产品于12月14日09:40—09:49（Asia/Shanghai）独立只读复核，原“等待平台修正Atlas”不再是阻塞项。

| 项目 | 最新事实 | 连续性证据 |
| --- | --- | --- |
| Atlas活动授权 | 旧码0／jadera12 | 原12个ID一致；产品码投影回旧值后的全行MD5仍c9ae2e0c24afde9b1440754dac340f89，与本产品12月13日21:08快照完全一致；12条成功审计对应同批原ID |
| Runos产品授权 | 旧主体0／jadera879 | 与平台原始before.json的879条授权按grant_id逐字典比较，除subject_ref外全部字段相同；均direct／read／critical_requires_approval=true；879条成功审计与原capability集合一致 |
| 运行生效 | 平台已证明Atlas现网仓储按请求读库、无授权缓存；本产品复查Runos运行中快照staleness=0、刷新约0.07秒 | 无服务重启、无扩权；RUNOS_ENTITLEMENT_ENFORCED仍未设置，本轮不将此配置状态说成当前实际调用阻断或完整鉴权证明 |
| 历史保留 | Atlas旧历史210；Runos旧调用5、汇总3，数量独立复核 | 完整历史摘要来自平台正式提交回执；本产品没有将不同序列化的试算摘要当作历史变更或独立全字节复核 |

Atlas已于12月13日23:31:07执行批次5a787a73-5f1c-4ec3-94df-9eb9aaa414df，固定计划SHA256 3a42867e54adb2701cd3e5b77b1fe2b8882040444cd97d40932ebd3f222e6502；Runos于23:46:03执行批次f804e09f-2433-4703-88ac-be18e7198aaf，计划SHA256 5d684119099154a0afad1fcc38da0a7877fc2d2e75fc0e4a46deb15ef9985fc7。服务器计划文件SHA与各自committed／ok正式回执均相符，备份目录0700／文件0600。Runos审计object_id合同是product:jadera:{capability_id}，并非grant_id；按该实际合同核对879条均匹配，不将错用裸ID比较的结果报故障。

[长期机器回执](../30-design/assets/r42-release-2026-12-13/upstream-verification-2026-12-14.json)记录本次证据及边界。本产品不运行原Atlas离线apply脚本、不重做平台已完成配置；该脚本只保留本地演练用途。Jadera真实持票HTTP／C2／C3及新候选部署验收仍待完成，不能把授权配置通过等同产品上线。原R4.2及5个未关闭子批次数量不变；本轮运行代码／DDL／生产配置写入／模型与技能调用均0，无新构建或付费测试。

以下12月13日的“平台未修正／等待回执”是当时检查记录，已由本节取代。


当前2026-12-13 21:08：Owner要求先核Atlas。真实只读仍旧活动12／新活动0，已转交[平台#796](https://github.com/vxture-platform/vxture-platform/issues/796)负责受控配置和权限连续验收；产品不直接写Atlas数据库，原产品离线演练工具不作为Atlas生产执行入口。产品只等平台完成回执后复查接入，不把已建Issue当作已修正。此责任划分取代下文可能由产品执行Atlas迁移的早先措辞；平台#750已完成范围不重开。运行代码／准确CI保持，生产写入和模型调用0。

## 当前生效交接：平台已完成最终jadera身份（2026-12-13）

Jadera issue101于07:43:29Z追加正式回执，已取代PR794保留旧client的方案：product_code、OIDC client_id／aud、5活动套餐码及33列活动配置均为jadera，原product UUID与client行UUID／密钥hash保持；旧client已不存在，23条有效旧刷新票撤销，30条退出投递完成。审计90c42170-5b10-47b9-afb6-0c8aa5fb04dd。该平台操作未修改本产品或Atlas。

本产品当前候选已改为最终jadera单一路径，撤掉临时非默认client绑定，不接受alias／旧client／身份绑定覆盖。原产品UUID继续固定，普通权限仍由平台签名／当前会话／C2决定。以下早先“保留原client／等待client能力”的记录仅说明本轮平台交接变化，已失效，不能作为当前实施前置。

只读实查产品仍为v0.3.37／6a525673旧镜像，OIDC_CLIENT_ID及2实例／2序号水位1、2仍旧码，6投递回执保留。Atlas12条旧活动绑定待本产品接入窗口协同，不因平台已完成就冒称产品已升级。当前最终剩余是Atlas活动授权、新鲜业务及C3迁移、受控产品配置／独立候选和真实切换；平台最终OIDC改名本身不再是等待项。


2026-12-13。用户要求继续原下一批R4.2，并配合平台彻底修正旧产品代码，接受维护停服。[计划550当前登记](../70-workplan/550-cloud-migration-release-r4-r5-plan.md)和[设计200](../30-design/200-cloud-migration-release-r4-r5.md)在代码前更新；R4.1既有交付／原始数据／付费结果直接承接，不开新一轮业务优化。

## 1. 已查明的前置

平台仓实际为vxture-platform/vxture-platform。PR794／main4ff1896和主干CI49078421020已通过。Jadera issue101后续明确独立云端路线替代旧app补丁，平台商业码迁移、Atlas12条活动绑定与产品版本同窗；原产品UUID和订阅保持。

平台最新已完成最终client／aud／商业码jadera；早先PR794保留client方案失效。[完整交接与时序](../80-liaison/10-jadera-commercial-and-protocol-cutover.md)记录已完成平台身份和产品／Atlas准确剩余，不把“等待平台最终client能力”改写成产品已完成清理。当前没有发送平台消息、修改平台工作区或应用生产。主检出原未提交工作保持。

## 2. 本轮实现

| 工作 | 已交付行为 |
| --- | --- |
| 商业／协议分离 | 产品固定jadera，协议client显式配置；只接受最终client=jadera，无alias或旧绑定，正常权限仍来自平台实时签名／会话／C2；非本地环境锁定原产品UUID |
| 会话隔离 | 最终client与商业声明均固定jadera，无旧身份自动回退／cookie复活；分别校验登录aud和商业act／C2 |
| 部署修正 | 移除Compose写死client的覆盖；配置例只含最终jadera与原UUID并修正Documents独立入口，原角色／DB名不从client推导 |
| C3连续 | 离线固定源迁移现有实例／序号／投递回执，保留UUID、状态、时间、水位和去重，目标人工变更拒绝覆盖，不产生旧事件重投或用量重报 |
| 切换回执 | 明确fence→import→identity→candidate→route→enable→verify；固定计划hash和目标库／镜像／配置，每步重新观察前置与真实效果 |
| 未知恢复 | 动作前持久pending；动作回包丢失／进程死亡后先核对观察再reconcile，不重做未知动作。死进程遗留锁只在同机原owner已不存在且原锁内容相同时恢复 |
| delta保护 | 双方停写、路由版本一致；新写入数量未知或delta未保全则拒绝回退。有新写入即使保全也不自动启旧writer，不覆盖新库 |
| 最终旧名门禁 | 在用链原guard继续执行，补全源码保留清单及hash；最终切换必须最终client=jadera且在用旧标识0，保留恢复／历史不伪造全仓字符串零命中 |

没有新增业务表或DDL，当前79表1225列，0004–0016原字节保持。导入器及切换控制器只供受控离线操作者，无HTTP入口／通用shell／SQL执行权限。生产适配器与受保护固定执行包尚未交付／执行，不把测试adapter当成生产命令。

## 3. 本地开发验证

真实PG16验证原开通记录迁移和准确重放，随后真实HMAC C3投递：旧seq拒绝覆盖、下一seq继续、同delivery去重；错误工作区／tenant映射拒绝，目标新变化不覆盖。

真实本地HTTP路由与PG记录演练：旧writer写入后停写得到503；导入回包丢失后留unknown，新进程读取同journal核对后继续；路由先切候选再唯一启写。旧行与新行均保留；已有新写入无delta拒绝回退，保全后仍保持双方停写等待对账。源／配置／身份／候选漂移、观察过期均阻止下一动作。

另真正杀死持有操作锁的Node进程，在动作已落地、回执尚pending时恢复；owner仍活着不能抢锁，owner死亡后按准确原锁恢复，只reconcile并保留0次动作重发。该测试是本地进程与文件事实，不是模拟“进程死亡”布尔值。

正常生产编译产物、隔离PG／OSS和本地签名OIDC夹具验证最终jadera登录／refresh、商业jadera票据／C2、原项目／文件历史可读、跨商业主体拒绝。只说明本地合同通过，不证明生产产品已使用新客户端。

首轮页面回归发现新会话族命名包含原vault不允许的额外分隔符，已修为既有合法键名结构再验证；没有放宽vault规则。真实固定源、平台配置和已有云数据不参与该合成回归。

平台退出通知缺口已修复：原POST忽略operation并只检查浏览器同源，无法接收平台服务端通知。按identity/080 §2.7和auth-bff真实签发实现表单、RS256／JWKS／iss／aud=jadera／exp／iat／jti／sid／event验真，禁止nonce；登录记录平台sid，Redis原子索引与撤销标记删除同sid全部RP会话，阻止并行refresh／callback复活，其它设备不受影响。前台与后台reference均检查撤销，无新增表。重复通知幂等；未知POST不再被当作logout。

本机Redis采用仅测试RESP夹具，不能据此宣称真实Lua原子性；Linux CI必须用真实Redis再执行同样的通知／刷新竞争用例。

## 4. C42-01–08与真实剩余

| 出口 | 当前开发／既有证据 | 生产仍需 |
| --- | --- | --- |
| 01 独立镜像 | 原独立镜像闭包／精确构建继续回归 | 最终部署准确镜像digest |
| 02 最小权限 | 原PG／OSS／非root，配置原UUID／无秘密和active guard | 当前宿主／最小角色准确证明 |
| 03 就绪 | 原真实依赖探针及本轮身份配置一致性 | 真实受信候选入口与C2/Office |
| 04 DDL显式 | 现有db-init／checksum／角色迁移保持，本轮无DDL | 新目标经受保护应用及全catalog核验 |
| 05 精确配置 | 产品／协议分离、Compose覆盖修正、平台时序交接 | 当前受控env／Atlas／最终client回执 |
| 06 备份恢复 | 复用R4.1真实固定源双目标，新增C3／切换journal | 维护窗最终新鲜全量与增量 |
| 07 唯一写入 | 真PG／HTTP路由停写／唯一writer演练 | 宿主真实排空、停写与路由核对 |
| 08 回退delta | 真实新增PG行保持、未知动作不重发、delta拒绝覆盖 | 真实PG／OSS delta与同窗平台回退 |

R4.2开发项交付不等于生产出口关闭；当前仍5个未关闭子批次。平台最终协议身份已完成；Atlas／新鲜增量／真实候选与切换待上述具体回执，不能只为减少批次数量提前扣减。R3.2／R3.5／AC05／AC19保留；新增真实模型／解析／Office／转换0，生产写入0。

准确CI、PR97和独立备份结果在本页后续追加；本轮源码与工作副本固定为独立Jadera，不操作RUYIN，不新建worktree或子代理。

## 当前平台交接后的补充

本轮临时非默认协议绑定已撤掉，严格只接受jadera，无旧client回退。原UUID在非本地部署强制核对；当前平台已撤旧refresh，产品新登录必须新client与原密钥。Atlas只读确认12条旧活动绑定，新增精确离线plan/apply及真实PG反例，不调用模型或修改生产。平台新的单一身份使“恢复旧硬编码镜像即可回退”不再成立，回退必须核对新身份可用性，不能自动启旧writer。

## 最终本地验证回执

152后端单测、22云端单测、4项真实PG／HTTP／进程中断与Atlas授权迁移通过。最终jadera编译BFF通过9组正常签名OIDC／业务历史／退出协议验收及5张历史页面截图；六阶段五宽度30张业务页面回归通过，真实模型请求0。退出验证包含错aud／签名／事件／nonce／时间／格式拒绝、重复投递、同sid多会话、实际挂起refresh后撤销以及其它设备保持。活动目标123文件旧标识0；保留引用都有历史／离线迁移／独立恢复／负例边界。以上为本地开发回执，真实Redis及准确镜像由新提交CI再验证。

静态扫描首轮将新增退出事件标准JSON键误报S5332（AaJujRSiFgSv61fTeFP3、AaJujRMUFgSv61fTeFPx）。依OpenID Back-Channel Logout 1.0 §2.4及平台identity/080，该http命名空间须精确作为events键，既不fetch也不重定向；改HTTPS将破坏合法通知验真。仅在生产键和独立协议夹具两行附明确NOSONAR理由，保留可读标准值；未放宽全局规则或实际HTTP传输限制。最终需新提交重新通过原质量门禁。

## 刷新竞争的失败与修复

补测实际HTTP与平台refresh挂起：第一个请求持有Redis刷新锁时，第二个请求立即503（rotation-before.log，断言失败），证明页面／后台并发会将正常轮转误报INTERNAL_ERROR。独立编写25场景仍能通过，故不能用单次短回归排除该竞争。修复为只有会话旋转显式等待原Redis owner，取得锁后重读新快照；多个请求复用同一次refresh，不发第二次请求。等待上限30秒／owner锁60秒，等待未拿到锁不会执行token调用；普通vault锁仍默认立即拒绝。新增实际编译BFF竞争测试及等待超时单测，保留refresh过程中撤销、同sid多会话与其它设备隔离验证。Linux真实Redis及新准确CI仍需重新取得。

修复后本地22云端单测、10组最终协议／实际HTTP并发、六阶段30张页面回归通过；同次真实refresh计数仅+1、两个请求均200，退出竞争两个请求均401。rotation-before／rotation-after保留失败／成功证据。独立编写25场景也通过，调用均合成，真实AI0。准确CI将以本次新提交重新核对。

## 最终准确CI与开发交接

运行候选本地0dbae877b533587ea95db880c393778a001acca1、远端6e1d0bd7803b666fd2ce9f07b2061abdaf814ccf，源码树6d998a572a75ccd31036e60ce9a36e8cafe495b4。CI49091109133全部11项检查SUCCESS；PR测试合成提交2b63f010f622696812eae7964eb64a0abb2476e5与运行候选同树。真实LinuxPG／Redis、签名协议10场景、完整编写／私有稿／共享Office合同回归、旧Writer真实下载、独立镜像、Sonar／审计／密钥扫描均通过。平台退出／刷新竞争在CI真实Redis下通过，不能将Windows RESP夹具冒充该证据。

实际平台jadera匿名授权302到正常登录页，无invalid_client，尚不代表客户登录后验收。服务器只读仍旧库vxturebiz_bidproposal_prod、仅旧服务角色、无新目标业务表或DDL日志；Atlas仍12旧活动授权。历史0013会ALTER ROLE改实例级角色，源实例已有旧服务角色；仅新数据库不足以隔离，最终目标须独立PG实例／固定server身份，保留原实例用于恢复。现有db-init硬编码目标适配仍待固定执行包／原reviewer，不能对源实例直接应用。正式切换需独立目标vxturebiz_jadera_prod、原UUID／Scope的新鲜源与增量、C3／Atlas准确计划、受控配置、真实候选与唯一writer／delta证据。没有将旧库连接串直接交给新运行时，也没有执行生产DDL／导入／切流。

活动目标123文件旧标识0；历史DDL、已签事件／付费事实和独立恢复源保持原字节，原授权工作目录保持。质量服务Sonar展示名已Jadera，历史项目key仍vxture_vx-agent-bid，它不参与产品业务身份；纳入后续治理收口，不能将当前活动目标0冒称全仓／外部历史字符串0。

本轮新增实际AI／解析／Office／转换0，生产写入0。源码与证据D盘独立bundle／archive／hash核验完成；最终文档收据提交晚于该已检查运行提交，不能冒称新文档树经过同一CI。R4.2开发修正已交付，生产出口仍开；原剩余5子批次R3.2／R3.5／R4.2／R5.1／R5.2以及AC05／AC19保留，不加新批次。

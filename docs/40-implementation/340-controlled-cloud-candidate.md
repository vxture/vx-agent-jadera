# 独立候选准备与真实接入推进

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

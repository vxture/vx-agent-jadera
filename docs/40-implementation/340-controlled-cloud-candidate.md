# 独立候选准备与真实接入推进

2026-12-14（Asia/Shanghai）。用户明确连续推进，承接R4.2及C65-D–H；设计270／计划550先登记。上游平台#796配置已完成并复核，不再修改Atlas／Runos。

## 已查明与修正

1. 现网仍旧jadera-app／原PG与Redis，新独立候选尚未部署。原etc/oss-stable.json已有受控stable/files/配置，原client密钥保持。候选使用同一原产品UUID和独立资源，不新建订阅。
2. Atlas／Runos源配置为Tailscale HTTP3100／3120，旧新运行时配置不完全承接。已增加固定服务端口／精确mesh主机约束，拒绝公网HTTP、错误主机／端口／路径／userinfo，readiness消费同一配置；无自动降级。
3. 原手动build把codex/分支名当image tag，会因斜杠失败。已抽取并动态验证metadata脚本，分支产物使用candidate-完整SHA，正式tag仍vX.Y.Z且prod来源隔离，保持不可变来源。
4. 既有db-init增加prepare-candidate动作，保留production reviewer、main／正式tag分支策略和expected_sha，不通过SSH绕过。脚本固定独立PG／Redis／network／0700根与0600配置，原client／webhook／OSS凭据只在受控host文件／内存流转；新DB／会话凭据仅供新候选，原凭据不覆盖。
5. apply.sh增加固定candidate目标和源／目标PG system_identifier不等证明，target标签／源ID／数据卷与plan hash一致；不可变DDL及checksum回执继续使用，verify现在准确核对每文件已应用hash。旧source运行不阻止隔离候选，但候选writer运行时拒绝DDL。重复prepare先核对完整容器env／网络／卷／只读／非root属性，漂移拒绝；已运行app只做DDL校验，不重放schema动作。

## 本地与开发验证

23云端单测、153后端单测通过；8项Python边界测试在服务器临时目录执行，无Docker／网络／生产动作。两个实际PG16实例验证目标初始化：误指同实例／源数据卷／错误plan／候选writer运行均在DDL前拒绝；新目标历史DDL完整应用，原实例角色密码与名称保持，目标出现jadera最小权限角色；checksum变化和中断／未接管schema仍拒绝。正式编译产物和最终协议／业务浏览器回归运行中，准确CI／镜像／真实候选回执后续补充。

## 生产执行门禁

当前GitHub production环境仅main分支／v*.*.*标签可进入，保留required-reviewer。本次先完成代码、完整CI、准确镜像与固定执行包，再通过原门禁初始化候选；没有对原PG、原文件、路由、平台配置执行写入。候选默认无公网端口／worker，readiness对象仅技术探针，不代表客户Scope或业务迁移。

真实登录／Documents要求已登记jadera.ruyin.work HTTPS来源能准确承载候选的callback、文件取件和签名推送。隔离容器ready、localhost、旧端保存通过均不代替候选真实持票验收；正式成果／AC05／AC19和最终新鲜全量／delta／唯一writer仍是原出口。新增模型／解析／收费转换0；不借用已耗尽预算。

最终本地编译BFF／签名协议10场景与六阶段30视图回归通过，模型请求均合成。候选内网配置23云端单测与153后端单测通过；准确CI及部署尚未执行，不能据本地结果宣称候选真实接入。

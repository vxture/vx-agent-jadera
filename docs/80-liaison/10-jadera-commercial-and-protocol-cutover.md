# Jadera最终产品身份与同窗切换交接

2026-12-13。最新权威交接为Jadera issue101于07:43:29Z的平台完成回执，取代平台PR794保留旧client的早期方案。本文随实际登记重写，早期方案保存在Git历史，不能继续用作当前前置。

## 1. 平台已完成

product_code／OIDC client_id／登录aud为jadera；原product UUID 0b08ade1-a81b-4a82-b70f-99ca90df077f，原client行UUID 0a2bfbfa-e40c-4037-826b-6b8553ad5908与secret hash保持。5个活动套餐码已jadera，原价格／订阅／额度／席位／历史事实保持。旧client不存在，23条有效旧refresh已撤销，30条退出投递完成。活动配置33列无旧码，审计90c42170-5b10-47b9-afb6-0c8aa5fb04dd。

最终回调仅https://jadera.ruyin.work/auth/callback，退出返回https://jadera.ruyin.work/，backchannel logout https://jadera.ruyin.work/auth/backchannel-logout。平台没有修改本产品容器／业务库／文件／密钥／Atlas；不能据此宣称产品已升级。

## 2. 产品和Atlas真实剩余

16:16—16:19上海时间只读实查产品仍v0.3.37／6a525673，镜像为旧实现，OIDC_CLIENT_ID和2条app_instance／2条provision_seq仍旧码；状态各启用／停用1条，水位1／2，6条投递回执完整。目录／容器已经jadera，不能重复迁目录；健康200也不能代替新身份接入验证。

Atlas model.product_endpoint_grants仍12条旧活动绑定、0条jadera活动绑定。其余历史调用／用量和Documents旧签名快照保留发生时身份。活动授权只需要精确改product_code，endpoint／application／权限／有效期／原ID保持；不重发模型、不改历史账本。

## 3. 当前产品候选

新agent-server／portals/cloud严格商业码及client均jadera，原产品UUID固定，无旧client alias／自动回退／临时身份绑定。沿正式平台票据和实时会话／C2授权。Compose不覆盖受控client；数据库角色／命名空间是本产品既有受控迁移的结果，不从client推导。

原C3三表离线受控迁移保留UUID／状态／时间／last_seq／delivery_id，只迁活动商业键，不清零、不重投旧webhook或用量。固定源、目标库身份和计划hash核对，目标被人工更新则拒绝覆盖。

Atlas本轮提供精确12条活动绑定plan／apply函数，固定数据库指纹、原行hash与权限集合，冲突整体回滚、重复执行回原回执；无HTTP入口和生产自动执行器。真实隔离PG覆盖12条迁移、原ID／权限保持、旧非活动历史原样及漂移拒绝。当前未对Atlas生产写入。

## 4. 唯一维护窗口

1. 固定产品准确源码／镜像／配置、平台完成回执及Atlas精确计划，准备独立目标与可恢复备份。
2. 维护页、双方停写；真实排空任务／计量报告／webhook／Documents原生连接及未完成保存。平台已撤旧refresh仍需核对剩余旧短票；不能凭网页关闭推断后台排空。
3. 最终新鲜源与PG开通记录／文件导出，规范导入和全量／增量对账；不能以12月10日固定开发快照覆盖当前生产。
4. Atlas精确12条活动绑定改jadera，权限集合不变；产品受控env使用新client和原secret／原UUID，接续原C3状态水位。
5. 正常登录、C2／C3、原项目／文件／后台续接、Documents签名保存和正式成果门禁验证。旧C3事件或短票不能驱动新身份写入。
6. 候选就绪后先路由、后唯一新writer，在线验收并固定新写入基线。未知动作先reconcile，不盲重发。

平台最终client迁移不再是等待项。当前剩余是Atlas与产品部署／数据／真实接入；R3.2／R3.5／AC05／AC19仍按原门禁。生产保护和固定执行包的批准不以“允许短时维护”替代。

## 5. 回退与彻底旧名退出

平台现在仅jadera，旧镜像若重新启用仍硬编码旧身份会再次失败；回退不能假设平台旧client还存在。回退包须包含当前jadera身份可用的应用／路由策略及Atlas权限回退边界，不能无条件恢复旧writer。

无新写入时双方停写并核验可用身份后恢复已验证的前一路由；有新写入先保全PG／文件delta并对账，绝不备份覆盖新库或双写。

活动产品源码／配置／进程／路由／镜像／平台授权最终零旧标识；历史DDL、已签事件、付费回执、旧ID／HMAC派生键和独立恢复基线保留字节。这些离线证据不参与新默认运行。先验证独立备份和回退窗口，再退役恢复源码，不能先删唯一恢复能力。

本文件是长期可审交接；本轮未发送跨仓消息，未改平台仓，生产修改0。

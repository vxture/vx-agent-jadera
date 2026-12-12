# 共享文档服务的Office产品适配

登记：2026-12-11；实施细化：2026-12-12（Asia/Shanghai）。承接设计150、计划600及R2任务、R3.2文件和R3.5成果。用户要求应用平台最新Office调度模式；本设计登记代码实施前的合同与验收边界。Jadera为独立云端产品，共享服务服务所有可信产品，RUYIN仓库与桌面保持独立。

## 1. 准确来源

平台main deed2b61提供共享能力身份与私网入口；独立服务main及实际运行镜像为vxture-foundation/vxture-services@6642f34d。worker02已运行documents-adapter/front和office-documents-db，部署归属/srv/md0/office。只读核验未读取私钥或环境凭据、未修改任何服务。

产品调用POST /capabilities/v1/documents/sessions。请求为resourceId/version/title/fileType/mode/downloadUrl/saveCallbackUrl/permissions；返回sessionId/resourceId/version/documentServerOrigin/editorConfig/saveState=product_save_required。引擎配置中的source/callback是共享服务内部地址，原格式浏览资源使用documents公共origin。服务没有会话GET、renew或产品拉取事件接口。

平台platform-internal.conf已明确把该路径从私网8080转发至worker02:3130，并设置共享服务规范Host；services公网入口全部拒绝。产品沿用JADERA_CLOUD_PLATFORM_ORIGIN。若使用HTTP Tailscale入口，必须另外显式设置JADERA_CLOUD_PLATFORM_MESH_HOST与origin中主机完全一致，限制100.64.0.0/10及端口8080；运行时和readiness采用相同验证，再由既有HttpPort执行固定origin/无重定向请求。不把私网HTTP校验扩大到浏览器公共documents入口，也不新增公网admission回退。仅本地双loopback允许测试HTTP。

## 2. 产品资源授权

创建会话时，原用户正常登录、产品订阅和文件读写权已由原Scope/文件服务核验。产品为本次会话签发用途固定的密封授权，记录本地会话、tenant/workspace/product、原请求人、项目/版本、原文件hash、模式、ACL绑定、授权修订和期限；最长9小时。使用已有服务器密钥派生独立用途密钥，授权不能用于其他业务API。

只读成员创建浏览会话时，服务端配置用途Scope允许保存这一私有加密配置文件，保留原actor和租户；不含document.edit。正常资源Scope与浏览器会话不增加file.write，不能借浏览入口编辑或上传业务文件。该用途仅由创建流程内部选择。

读取原文件及接收保存使用该授权生成受限的原用户资源Scope，保留原actor与租户，兼容现有按actor隔离的会话/草稿RLS。文件保存仍按当前资源状态、编辑fence、原修订和不可变session绑定核验。服务事件JWT只证明事件来源及body，不授予业务权限。过期、跨文件/租户/会话、原件编辑、已撤销会话或改变的文件绑定拒绝采用；已经持久化的同事件回执可幂等读取。

本地会话/资源fence在原PG中，签名授权及原生配置加密持久保存到私有文件，Redis只缓存。退出浏览器登录后，原资源授权可在固定期限内完成已授权保存。权限变更导致的资源不可写或新持有人fence使旧保存保留为冲突副本。产品正常登录才能新建、接手或恢复编辑会话；密封授权不延长登录会话。

编辑保护到期表示可被新会话接手，不等于已授权资源保存立即失效。在9小时资源授权内，原持有人/fence/当前文件/修订全部未变、资源仍可编辑时，延迟的签名终态仍可采用；实际释放或接手使fence不匹配，保存为冲突副本。正常编辑保护每60秒由产品界面续期，服务端没有远端renew。显式撤销会话后禁止新保存；这不是实时同步平台成员权限变更的机制，资源授权有独立期限。

## 3. 事件验证

共享服务向产品固定回调URL投递原始JSON及x-vxture-event/delivery/signature。签名为EdDSA/Ed25519，typ=vxture-service-event+jwt；从配置的documents origin固定/.well-known/jwks.json读取有界公开密钥集，支持缓存和有界轮换刷新。

必须核对issuer、aud=jadera、scope=event:documents.save、kid、iat/exp、event_id与原始body_sha256；有效期不超过300秒。原始事件再核对type/id/sessionId/documentKey/resourceId/version/tenant_id/workspace_id/product/release_channel/status/saveUrl及会话时间边界。产品固定回调路径的密封授权与签名事件必须指向同一会话和原文件。回调不读取浏览器cookie；原actor只能来自产品已签发的密封授权，事件不得自报用户或扩大动作。不会变成服务管理员，也不恢复浏览器登录。

原生引擎密钥和服务事件私钥归共享服务。Jadera仅消费公开JWKS、产品自己的资源授权及已验证的文件字节。配置与诊断只记录安全错误代码、请求编号及必要公开绑定，不输出下载票据、签名、原生配置或私钥。

## 4. 同步持久保存与R2承接

状态2/6先建立原操作账本和R2步骤，按服务事件取回有界字节、格式校验、私有OSS确认，再执行当前修订/fence的CAS。只有持久保存事实存在才确认eventId/saved/resourceId/version。回执超时或失败由同事件重放承接，已保存结果不重复下载、修订或采用。进程中断保留PG操作与确认文件，重新投递仍走同一回执。

状态6为可下载的持久检查点；状态2结束编辑并尝试采用。并发修订时保留冲突文件和明确状态，已持久保存的副本仍能作为传输保存事实确认，当前正文保持新持有人结果。状态1/3/4/7按实际事件确认received并显示活动/关闭/失败，不伪造文件保存。

同事件并发使用固定操作键及PG事务锁建立一个操作；暂未完成的加密事件文件由原投递完成，竞争者返回可重试，再读取同一事实。R2处理类型绑定会话，不能认领该原用户其他会话的保存。重投递的occurred_at可变化，但事件内容和原操作hash须保持一致；确认文件后复用同一文件，不依赖临时下载URL仍有效。

采用事务与R2步骤完成之间可能中断；重投递须以已保存回执核对并完成原R2任务，不能仅返回saved后留下运行中的任务。活跃租约未结束时返回可重试，不建立新操作；恢复查询读取原回执，不重下或重复采用。显式暂停/取消的任务不自动恢复，持久保存事实仍可确认。

服务回调25秒确认窗口采用独立有界处理；超出窗口返回未确认，后台/重复投递继续原事实。R2授权、幂等、租约和已知/未知结果规则沿用，移除新云端对旧Office事件轮询及服务renew的依赖。产品本地状态读取与编辑保护在产品层完成，不声称平台已续租。

## 5. 界面与数据

Office原格式只读/内部编辑入口、刷新不销毁编辑器、结束编辑后离页保存、新修订入口与冲突副本下载保留。标题/配色/48px上下文及DS组件保持；模型编写和MD出口不依赖Office会话。新接口错误使用产品中文提示。

服务origin由JADERA_CLOUD_DOCUMENTS_ORIGIN提供，旧JADERA_CLOUD_OFFICE_DOCUMENT_ORIGIN仅作兼容别名。客户端、CSP和readiness共用同一验证与优先顺序；不再要求旧callback origin和Office worker开关。仅配置不代表真实引擎验收通过，readiness保持configured_not_attested。当前独立候选只选stable，其他发布渠道接入仍需准确身份和发布配置。无变化结束后提供重新编辑入口，冲突副本明确可下载。

复用office_sessions、document_operations、save_receipts、私有FileService和R2合同/回执。editor_config_ref指向加密的配置事实；服务事件及资源授权加密保存为私有文件，原任务输入仅记录文件ID/hash与会话/操作绑定，避免在任务记录中存下载票据。77表1185列保持，历史DDL及旧协议恢复证据保留。活跃云端组合根仅使用新共享服务合同。

## 6. 开发验收

覆盖新admission合同和禁止字段、来源/模式绑定、真实Ed25519签名/JWKS轮换、篡改body/错误audience/过期/重放冲突、跨租户与外部原件只读；实际PG验证2/6持久保存、重复回调、CAS冲突、失去浏览器登录后原资源授权承接、期限和撤销。

在下载、上传确认、采用与回执前后中断后重放，检查同一操作/文件hash/修订；Redis缓存丢失后仍以持久事实核对。正常OIDC和实际Next浏览器检查原格式浏览、编辑、关闭后离页、重开新修订、刷新不销毁、未知与冲突提示。能力服务与签名使用合成协议或准确源码本地对照；新增真实模型、解析和转换0。

共享服务配置、生产切流和真实业务写入不在本地开发验收内。真实引擎端到端验证与R4–R5发布门禁继续保留；剩余3总批次/6子批次，不因接口适配自动关闭。

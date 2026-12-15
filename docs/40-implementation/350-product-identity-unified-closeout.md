# Jadera 身份、默认工程与现网统一收口

2026-12-15最新：用户批准的恢复run49487237566已SUCCESS，OSS读写回验和ready200通过。服务器独立身份扫描failures为空，79表FORCE RLS、目标projects／runs0，原服务ID／运行状态保持。PR104与main da9e8cb全部CI通过；准确运行时仍301e56b。后续真实源演练发现并修正C3空tenant汇总引用及微秒时间重放误拒绝，开发验收见[实施340](340-controlled-cloud-candidate.md)。新工具准确CI仍待补；历史waiting／失败／候选不存在的描述均由最新事实取代。尚未导入客户业务或切流，原数据／凭据／付费结果保持。

2026-12-14（Asia/Shanghai）。Owner要求“考虑一起，彻底修正”，实施[设计280](../30-design/280-product-identity-retirement.md)，承接计划550原R4.2／R5；平台／Atlas／Runos已完成部分不重做，不增加产品批次。

## 本轮代码交付

| 范围 | 实际改动 |
| --- | --- |
| 默认工程 | 根workspace不再发现portals/app／desktop／旧共享包；根lock退出6000行旧依赖，agent-server与portals/cloud各自锁文件字节保持。install:cloud、build、test、type-check均明确指向两个云端工程 |
| 默认CI | 五个组织检查名称保持；浏览器交互／编写／MD／内容与业务视图转到独立云端browser-delivery。真实PG、迁移／恢复／权限／DDL／共享Office合同及登录检查保留，不执行旧桌面或旧Web |
| 冻结恢复 | frozen-recovery手动入口准确checkout已验证ed6b88f，原桌面／Web／原件／Writer验证保留；不跟随浮动main，不含部署或生产权限 |
| 服务器验收 | check-host-identity同时检查准确revision、实际镜像、env／受控文件一致性、PG实际身份、依赖闭包、网络／挂载、非root／只读及readiness。容器或目录改名不能掩盖旧client、旧镜像或RUYIN依赖；候选通过不宣称生产迁移完成 |
| 发布前保护 | 普通environment／directories／start先读受控云端配置和已迁移目标PG／全部DDL applied checksum，缺项或旧身份在pull／Compose之前拒绝；不执行schema动作，原DIRECTORY_SEPARATED保护保持 |

旧源码、历史DDL／生成器、原已签记录与离线解码器未被批量替换；默认安装／CI／镜像与它们脱离。旧受控服务器文件和容器须在真实数据／回退验收之后归档，尚未删除或伪报完全清理。

## 开发验收

默认pnpm test实际执行并通过155后端单测、23云端单测；云端类型检查通过。新增两项入口回归同时注入旧workspace／根命令、遗漏测试组、组织检查改名、恢复入口浮动来源和生产访问，均拒绝。实际pnpm workspace枚举只剩根项目，两个子lock冻结／离线校验通过。4份YAML解析通过，活动身份检查127文件旧码0。

9项服务器身份与4项发布前边界测试通过；包含多个错误子场景，只使用合成快照／临时文件和mock Docker，无生产调用。实际Bash部署测试通过：health与ready、旧环境在数据库访问前拒绝、旧库在pull／Compose前拒绝、主镜像成功／超时fallback／双失败均按原合同运行。默认root无旧依赖安装，旧桌面恢复源码保持。

新版服务器检查在worker02做只读实测，准确拒绝当前旧镜像、旧变量、旧库、旧依赖与原workbench挂载，sourceRetiredStillRunning=true；未修改现网。公开回执仅包含失败代码、镜像ID和配置hash，不含凭据或连接串。[此前实际盘点](../30-design/assets/r42-release-2026-12-13/live-identity-audit-2026-12-14.json)保留，不以源码127文件零命中冒称现网已改。

## 仍待完成的同一次出口

首次准确CI49228454894的默认build在新install:cloud步骤返回GitHub Packages401，原因为该新步骤遗漏既有NODE_AUTH_TOKEN绑定；旧安装步骤的env不会跨step继承。已补充原secret引用，不更换凭据；新增入口回归拒绝遗漏该绑定。另明确type-check:all先生成后端dist再检查BFF，避免缓存产物掩盖干净检出的依赖顺序。随后须以新准确提交重跑CI。

[初始化run49224370307](https://github.com/vxture/vx-agent-jadera/actions/runs/49224370307)当前仍waiting production reviewer；原包固定ed6b88f脚本／301e56b镜像／原计划与凭据，本轮工具修改不替换它。之后承接实际候选ready、可信HTTPS正常登录／C2／C3、原件和历史结果迁移、唯一writer切换、旧活动配置归档与线上回归。

一次多材料承接停滞的原因仍未确认，保留失败artifact和执行链诊断；后续PR／main与本地通过不将其标为根因已解决。正式Office／DOCX／PDF和AC05／AC19仍按真实能力证据收口。新增真实模型／技能／收费转换0；不擅自重置原预算。

本文件记录本地开发验收；准确远程CI、PR与独立备份将追加实际回执。当前不能将上述代码交付标作现网切换完成，productionIdentityMigrated仍false；剩余5个原子批次出口不变。

默认环境示例同时移除旧Web专用SHARED_SERVICES／事件key配置与未读取的Office callback变量，仅保留云端真实使用项。首次Sonar虽放行仍报告8项复杂度／可维护性问题，已拆分主机观察与检查函数、修正测试和正则风格，不添加抑制。13项Python边界与mock Bash回归再次通过；准确最终CI以新提交为准。

## 2026-12-15 最终PR与合并回执

准确运行源码27b414b1e7739a97a407f979d82a73dc97158e14，PR CI49229668082及全部11项检查SUCCESS；独立镜像、Sonar、审计、密钥扫描、真实PG隔离／迁移与云端浏览器／MD下载均通过。PR103已正常squash合并main012bb996838679b9434a180ddae4ecc344b7ec9e，源码树b0a44ee07670fc02b0f2958051d452ff1bd1c302与PR完全相同。主干自身CI49480306313刚触发，当前尚未完成，不能混作PR回执。

本日重新只读核对：现网仍旧bidproposal-app／client=bidproposal，候选app／db／redis均不存在、无初始化receipt；run49224370307仍waiting，pending deployment明确production reviewer=stonesmoker。代码合并不部署，尚未实际切流。当前阻塞为该准确执行的原GitHub人工审核。新文档收据晚于受测树，只作为状态记录，不宣称经过原CI。

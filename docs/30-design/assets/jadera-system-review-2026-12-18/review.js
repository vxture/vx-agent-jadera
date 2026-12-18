const scenarios={
 active:{result:'部分正文已采用',quality:'当前依据有效 · 尚未全稿校核',run:'正在编写第2单元',runNote:'真实输出计数与最近数据由调用回执提供',sync:'已同步',syncNote:'主区、小瑜、项目卡片共享一个快照版本',action:'主动作：查看正在形成的正文。可暂停；无需重复点击“继续”。'},
 material:{result:'2章已采用 / 1章待事实',quality:'已有稿可读 · 缺口保持可见',run:'等待1项企业证明',runNote:'同一根因归并一个事项，无依赖单元仍可推进',sync:'已同步',syncNote:'上传→AI准备事实卡→必要确认→原目标续接',action:'主动作：补充企业证明。显示影响的义务/章节；已有稿可下载为部分稿。'},
 offline:{result:'保留上次有效数量',quality:'不以网络错误覆盖成0',run:'当前执行待核对',runNote:'后台是否活跃须由合法服务端查询确认',sync:'连接中断',syncNote:'明确最后同步时间，暂停展示伪实时字数',action:'主动作：重新读取。命令回包丢失先查询原回执；未知调用不自动再付费。'},
 paused:{result:'已有内容和修订保留',quality:'人工稿不被后台候选覆盖',run:'用户已暂停',runNote:'读取页面不会越过暂停或扩大原授权',sync:'已同步',syncNote:'恢复仍需核对版本依据与合法动作',action:'主动作：恢复编制。原调用/结果/预算延续，不重新创建整条任务。'},
 complete:{result:'全部应响应内容已覆盖',quality:'事实齐备 · 当前全稿校核通过',run:'内容目标已完成',runNote:'已登记MD与当前输入指纹一致',sync:'已同步',syncNote:'主区与小瑜同时呈现内容完成',action:'主动作：浏览 / 下载内容校核稿。正式格式、签章与提交审批有单独条件。'}
};
document.querySelectorAll('[data-scenario]').forEach(button=>button.addEventListener('click',()=>{const value=scenarios[button.dataset.scenario];document.querySelectorAll('[data-scenario]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));for(const key of ['result','quality','run','runNote','sync','syncNote','action']){const el=document.getElementById('state-'+key);if(el)el.textContent=value[key];}}));


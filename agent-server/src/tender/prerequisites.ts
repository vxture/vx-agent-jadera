import type {Gap} from './plan-quality.js';

/** Preparing an implementation is possible without obtaining live credentials.
 * Keep the prerequisite visible; never infer a qualification, quote or deadline. */
export function writingGap(gap:Gap,requirements:readonly {id:string;category:string;text:string}[]):Gap{
 if(gap.blockingStage!=='writing'||gap.materialVersionId!==null||!gap.requirements.length)return gap;
 const affected=gap.requirements.map(id=>requirements.find(r=>r.id===id));
 if(affected.some(r=>!r||r.category!=='technical'||!/(接口|联调|配置|实施|连通)/.test(r.text)))return gap;
 if(!/(接口规范|对接点位|可配置范围|接入地址|鉴权方式|密钥获取|测试环境|测试账号|联调时间窗口)/.test(gap.detail))return gap;
 if(/资质|资格|业绩|报价|单价|总价|金额|付款|投标|偏离|保证金|违约|合同|验收标准|交付日期|工期|开始日期|完成时间|响应时限|保密|法律|授权代表|供应商|人员|团队|证书|\d/.test(gap.detail))return gap;
 return {...gap,blockingStage:'release',classification:'implementation_prerequisite'};
}

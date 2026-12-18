/** Existing markdown-mvp deployment profile exposes one continuous product flow.
 * Full-stage tools remain available to other profiles while this path is proven.
 */
export const minimalStages=[['analysis','解读与规划'],['writing','正文编写'],['export','内容成果']] as const;
export function minimalStage(stage:string){
 return ({requirements:'analysis',planning:'analysis',review:'writing',layout:'export'} as Record<string,string>)[stage]??stage;
}

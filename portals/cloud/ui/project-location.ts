export interface MigrationProjectLocation {
 category:string;
 container_key:string;
 disposition:string;
 project_id:string|null;
 compilation_version_id:string|null;
}

const legacyId=/^prj_[a-z0-9]{1,64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const stages=new Set(['analysis','requirements','planning','writing','review','layout','export','edit']);

export function legacyProjectContainer(pathname:string){
 const parts=pathname.split('/').filter(Boolean);
 if(parts[0]!=='projects'||!legacyId.test(parts[1]??''))return null;
 const version=parts[2]==='versions'&&legacyId.test(parts[3]??'')?parts[3]:parts[1];
 return 'projects/'+version;
}

export function legacyProjectDestination(pathname:string,records:readonly MigrationProjectLocation[]){
 const container=legacyProjectContainer(pathname);
 if(!container)return null;
 const history='/projects/history?'+new URLSearchParams({container});
 const projects=records.filter(row=>row.category==='project'&&row.container_key===container);
 const project=projects.length===1?projects[0]:undefined;
 if(project?.disposition!=='canonical'||!uuid.test(project.project_id??''))return history;
 const base='/projects/'+project.project_id,parts=pathname.split('/').filter(Boolean);
 if(parts.length===2)return base;
 if(parts.length===3&&parts[2]==='edit')return base+'/edit';
 if(parts.length===4&&parts[2]==='versions'&&parts[3]==='new')return base+'/versions/new';
 if(parts[2]!=='versions'||!legacyId.test(parts[3]??'')||!uuid.test(project.compilation_version_id??'')||parts.length>5)return history;
 const stage=parts[4]==='chapters'?'writing':parts[4]??'analysis';
 return stages.has(stage)?base+'/versions/'+project.compilation_version_id+'/'+stage:history;
}

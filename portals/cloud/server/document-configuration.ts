/** Shared by edge CSP and the server; request data never selects this origin. */
export function documentServiceOrigin(env:Record<string,string|undefined>):string|null{
 const raw=env.JADERA_CLOUD_DOCUMENTS_ORIGIN??env.JADERA_CLOUD_OFFICE_DOCUMENT_ORIGIN;
 if(raw===undefined)return null;
 try{const u=new URL(raw);if(u.pathname!=='/'||u.search||u.hash||u.username||u.password||u.protocol!=='https:'&&!(u.protocol==='http:'&&u.hostname==='127.0.0.1'))throw Error();return u.origin;}
 catch{throw Error('Invalid shared document service configuration');}
}

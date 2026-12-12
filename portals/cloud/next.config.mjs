import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
export default {
 // Windows lacks symlink privilege on the development host. Linux CI validates
 // and launches the real standalone closure; local acceptance uses next start.
 output:process.platform==='win32'?undefined:'standalone',outputFileTracingRoot:root,serverExternalPackages:['pg','ali-oss'],
 outputFileTracingIncludes:{'/*':['../../agent-server/dist/**/*']},
 experimental:{cpus:2},poweredByHeader:false,
 async headers(){return [{source:'/:path*',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'same-origin'}]}];}
};

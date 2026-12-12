import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";

// Use a known absolute executable, never an executable selected from PATH.
// Nonstandard installations may supply an explicit absolute path.
const configured=process.env.JADERA_GIT_EXECUTABLE;
const executable=configured??(process.platform==="win32"
 ? path.join(process.env.ProgramFiles??"C:\\Program Files","Git","cmd","git.exe")
 : "/usr/bin/git");
assert(path.isAbsolute(executable)&&["git","git.exe"].includes(path.basename(executable).toLowerCase()),"Absolute Git executable required");
assert(fs.statSync(executable).isFile(),"Git executable is missing");
export function gitCommand(args,cwd){
 return execFileSync(executable,args,{cwd,shell:false,timeout:10000});
}

import fs from "node:fs";
import net from "node:net";
import tls from "node:tls";
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import { syncBuiltinESMExports } from "node:module";

const refuse = () => { throw new Error("UNEXPECTED_CANDIDATE_SIDE_EFFECT"); };
globalThis.fetch = refuse;
net.Socket.prototype.connect = refuse;
net.Server.prototype.listen = refuse;
for (const module of [http, https]) for (const name of ["request", "get", "createServer"]) module[name] = refuse;
tls.connect = refuse;
for (const name of ["lookup", "resolve", "resolve4", "resolve6"]) { dns[name] = refuse; dns.promises[name] = refuse; }
for (const name of ["writeFile", "appendFile", "mkdir", "rename", "rm", "unlink"]) {
  fs[name] = refuse; fs[`${name}Sync`] = refuse; fs.promises[name] = refuse;
}
// Node's module loader must still open JavaScript for reading.
const writeFlags = fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_APPEND;
const readOnly = flags => flags === undefined || typeof flags === "string" && /^r[s]?$/.test(flags)
  || typeof flags === "number" && (flags & writeFlags) === 0;
for (const [object, name] of [[fs, "open"], [fs, "openSync"], [fs.promises, "open"]]) {
  const original = object[name];
  object[name] = function (file, flags, ...rest) {
    if (!readOnly(flags)) return refuse();
    return original.call(this, file, flags, ...rest);
  };
}
syncBuiltinESMExports();

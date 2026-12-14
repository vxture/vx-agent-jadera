/** Minimal local RESP fixture. Never used in CI or shipped in the product. */
import { createServer, type Socket } from "node:net";

export async function localResp() {
  if (process.env.CI) throw Error("CI must use real Redis");
  const values = new Map<string, { value: string | Set<string>; expires: number }>();
  const sockets = new Set<Socket>();
  const encode = (value: any): string => value === null ? "$-1\r\n" : Array.isArray(value)
    ? "*" + value.length + "\r\n" + value.map(encode).join("")
    : typeof value === "number" ? ":" + value + "\r\n"
    : "$" + Buffer.byteLength(value) + "\r\n" + value + "\r\n";
  const get = (key: string) => {
    const entry = values.get(key);
    if (entry && entry.expires < Date.now()) values.delete(key);
    return values.get(key);
  };
  const command = ([raw, ...args]: string[]): any => {
    const name = raw!.toUpperCase(), key = args[0]!;
    if (["CLIENT", "PING", "QUIT"].includes(name)) return "OK";
    if (name === "INFO") return "redis_version:7.2.0\r\n";
    if (name === "GET" || name === "GETDEL") {
      const result = get(key)?.value ?? null;
      if (name === "GETDEL") values.delete(key);
      return result;
    }
    if (name === "SET") {
      if (args.includes("NX") && get(key)) return null;
      values.set(key, { value: args[1]!, expires: args.includes("EX") ? Date.now() + Number(args[args.indexOf("EX") + 1]) * 1000 : Infinity });
      return "OK";
    }
    if (name === "EVAL") {
      const script=args[0]!, location=args[2]!, expected=args[3]!;
      if(script.startsWith('-- session-create')||script.startsWith('-- session-replace')){
        const revoked=args[3]!,index=args[4]!,replace=script.startsWith('-- session-replace');if(get(revoked)||(replace&&get(location)?.value!==args[5]))return 0;
        values.set(location,{value:args[replace?6:5]!,expires:Date.now()+3600000});const set=(get(index)?.value as Set<string>)??new Set<string>();set.add(location);values.set(index,{value:set,expires:Date.now()+3600000});return 1;
      }
      if(script.startsWith('-- session-revoke')){const index=args[3]!,sessions=[...((get(index)?.value as Set<string>)??[])];values.set(location,{value:'1',expires:Date.now()+86400000});sessions.forEach(name=>values.delete(name));values.delete(index);return sessions.length;}
      if(args[1]==='2'&&script.includes("redis.call('srem'")){const index=args[3]!,revision=args[4]!,member=args[5]!;if((get(location)?.value??'')!==revision)return 0;(get(index)?.value as Set<string>|undefined)?.delete(member);values.delete(location);return 1;}
      if (get(location)?.value !== expected) return 0;
      if (script.includes("redis.call('set'")) { values.set(location,{value:args[4]!,expires:Date.now()+Number(args[5])*1000});return 1; }
      return Number(values.delete(location));
    }
    if (name === "DEL") return args.reduce((n, k) => n + Number(values.delete(k)), 0);
    if (name === "EXPIRE") { const entry = get(key); if (entry) entry.expires = Date.now() + Number(args[1]) * 1000; return Number(!!entry); }
    if (name === "SADD") {
      let entry = get(key);
      if (!entry) { entry = { value: new Set<string>(), expires: Infinity }; values.set(key, entry); }
      const set = entry.value as Set<string>, size = set.size;
      args.slice(1).forEach(v => set.add(v)); return set.size - size;
    }
    if (name === "SSCAN") return ["0",[...((get(key)?.value as Set<string>) || [])]];
    if (name === "SMEMBERS") return [...((get(key)?.value as Set<string>) || [])];
    if (name === "SREM") return args.slice(1).reduce((n, v) => n + Number((get(key)?.value as Set<string>)?.delete(v)), 0);
    throw Error("Unsupported local RESP command: " + name);
  };
  const server = createServer(socket => {
    sockets.add(socket); socket.on("close", () => sockets.delete(socket)); socket.on("error", () => {});
    let buffer = Buffer.alloc(0), queue: string[][] | undefined;
    socket.on("data", chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const line = buffer.indexOf("\r\n"); if (line < 0) return;
        if (buffer[0] !== 42) throw Error("Expected RESP array");
        const count = Number(buffer.subarray(1, line)), parts: string[] = []; let at = line + 2;
        for (let n = 0; n < count; n++) {
          const end = buffer.indexOf("\r\n", at); if (end < 0) return;
          if (buffer[at] !== 36) throw Error("Expected RESP bulk string");
          const size = Number(buffer.subarray(at + 1, end)); if (buffer.length < end + 2 + size + 2) return;
          parts.push(buffer.subarray(end + 2, end + 2 + size).toString()); at = end + 2 + size + 2;
        }
        buffer = buffer.subarray(at);
        const name = parts[0]!.toUpperCase();
        if (name === "MULTI") { queue = []; socket.write("+OK\r\n"); }
        else if (name === "EXEC") { const commands = queue!; queue = undefined; socket.write(encode(commands.map(command))); }
        else if (queue) { queue.push(parts); socket.write("+QUEUED\r\n"); }
        else { try { socket.write(encode(command(parts)));if(name==='QUIT')socket.end(); } catch (error) { socket.write("-ERR " + (error as Error).message + "\r\n"); } }
      }
    });
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  return { url: "redis://127.0.0.1:" + (server.address() as any).port,
    close: async () => { sockets.forEach(s => s.destroy()); await new Promise<void>(done => server.close(() => done())); } };
}

// Storage-only acceptance launcher for the existing @wp-playground/cli. Not part of the repo.
// 1. Every net.Server binds 127.0.0.1 (the CLI calls listen(port) with no host).
// 2. Outbound network is refused at the Node socket + fetch layer; only loopback/IPC passes.
// 3. The WordPress version-check (made even for an explicit --wp) gets an offline empty answer,
//    so the CLI falls back to the cached prebuilt zip instead of downloading.
import fs from 'node:fs';
import net from 'node:net';
import { pathToFileURL } from 'node:url';

const [, , CLI, STATS, ...cliArgs] = process.argv;
const stats = { listen: [], fetchStubbed: 0, fetchBlocked: [], socketBlocked: [] };
const save = () => fs.writeFileSync(STATS, JSON.stringify(stats));
const isLoop = (h) => ['127.0.0.1', 'localhost', '::1', '::ffff:127.0.0.1'].includes(String(h ?? '').replace(/^\[|\]$/g, ''));

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const u = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url);
  if (u.hostname === 'api.wordpress.org' && u.pathname.startsWith('/core/version-check/')) {
    stats.fetchStubbed++; save();
    return new Response(JSON.stringify({ offers: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (isLoop(u.hostname)) return realFetch(input, init);
  stats.fetchBlocked.push(u.hostname); save();
  throw new TypeError('outbound fetch blocked (acceptance)');
};

const origConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  let o = args[0];
  if (Array.isArray(o)) o = o[0];
  let host; let ipc = false;
  if (o && typeof o === 'object') { host = o.host; ipc = !!o.path; }
  else if (typeof o === 'string' && Number.isNaN(Number(o))) ipc = true;
  else host = typeof args[1] === 'string' ? args[1] : 'localhost';
  if (ipc || isLoop(host ?? 'localhost')) return origConnect.apply(this, args);
  stats.socketBlocked.push(String(host)); save();
  process.nextTick(() => this.destroy(new Error('outbound socket blocked (acceptance)')));
  return this;
};

const origListen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  if (typeof args[0] === 'number' && typeof args[1] !== 'string') args.splice(1, 0, '127.0.0.1');
  else if (args[0] && typeof args[0] === 'object' && !args[0].path && !args[0]._handle) args[0] = { ...args[0], host: '127.0.0.1' };
  const r = origListen.apply(this, args);
  this.once('listening', () => { const a = this.address(); stats.listen.push(typeof a === 'string' ? 'ipc' : `${a.address}:${a.port}`); save(); });
  return r;
};

save();
process.argv = [process.argv[0], CLI, ...cliArgs];
await import(pathToFileURL(CLI).href);

#!/usr/bin/env node
// `npm run dev` at the repo root: the worker (wrangler dev, dev mode on) and
// the web app (next dev) together, in one terminal. Ctrl-C stops both.
//
// Ports: the worker uses its own `dev` script's 8787; the web app uses
// WEB_PORT (default 3000), pinned with -p so a port already in use fails
// loudly instead of moving the app somewhere this banner does not say.
// Node built-ins only: no new dependency.

import { spawn } from "node:child_process";

const WEB_PORT = process.env.WEB_PORT || "3000";
const WORKER_HOST = "localhost:8787";
const windows = process.platform === "win32";

function start(name, args, env) {
  const child = spawn("npm", args, {
    stdio: "inherit",
    env: { ...process.env, ...env },
    shell: windows,
    // Its own process group, so stopping it also stops wrangler/next under npm.
    detached: !windows,
  });
  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(`\n[dev] ${name} stopped (${signal ?? `exit ${code}`}); stopping the other one.`);
      stop(code ?? 1);
    }
  });
  return child;
}

let stopping = false;
const children = [];

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null || child.pid === undefined) continue;
    try {
      if (windows) spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
      else process.kill(-child.pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
  setTimeout(() => process.exit(code), 500);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

children.push(start("worker", ["run", "dev", "--workspace", "apps/worker"], {}));
children.push(
  start("web", ["run", "dev", "--workspace", "apps/web", "--", "-p", WEB_PORT], { NEXT_PUBLIC_WORKER_HOST: WORKER_HOST }),
);

console.log(`
[dev] Worker: http://${WORKER_HOST} (dev mode on)
[dev] Web:    http://localhost:${WEB_PORT}
[dev] Hanabi: open http://localhost:${WEB_PORT}/hanabi/start and press "Play solo (dev)".
[dev] Ctrl-C stops both.
`);

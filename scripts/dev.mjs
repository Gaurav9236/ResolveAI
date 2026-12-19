import { spawn } from "node:child_process";

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function start(name, args) {
  const proc = spawn(npmCmd, args, {
    stdio: "inherit",
    shell: isWin,
  });
  proc.on("exit", (code) => {
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  return proc;
}

const backend = start("backend", ["--prefix", "backend", "run", "dev"]);
const frontend = start("frontend", ["--prefix", "frontend", "run", "dev"]);

function shutdown() {
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

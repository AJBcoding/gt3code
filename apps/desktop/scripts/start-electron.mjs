import { spawn } from "node:child_process";

import { desktopDir, resolveElectronPath } from "./electron-launcher.mjs";

const childEnv = { ...process.env };
delete childEnv.ELECTRON_RUN_AS_NODE;

const extraArgs = (process.env.ELECTRON_EXTRA_ARGS ?? "").trim();
const args = extraArgs ? extraArgs.split(/\s+/) : [];
args.push("dist-electron/main.cjs");

const child = spawn(resolveElectronPath(), args, {
  stdio: "inherit",
  cwd: desktopDir,
  env: childEnv,
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});

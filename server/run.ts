// npm start の入口。server/index.ts を子プロセスで起動し、アップデート後（終了コード 75）は新しいバージョンで再起動。
// それ以外の終了時は同じ終了コードで終了（常駐の再起動は systemd などに委任）。windowsHide で空のウィンドウの表示を防止。
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const RESTART_EXIT_CODE = 75; // server/update.ts と同じ値
const dir = import.meta.dirname;

function start() {
  const child = spawn(process.execPath, [`--env-file-if-exists=${resolve(dir, ".env")}`, resolve(dir, "index.ts")], {
    stdio: "inherit",
    windowsHide: true,
  });
  const forward = (signal: NodeJS.Signals) => child.kill(signal);
  process.once("SIGINT", forward);
  process.once("SIGTERM", forward);
  child.on("exit", (code, signal) => {
    process.off("SIGINT", forward);
    process.off("SIGTERM", forward);
    if (code === RESTART_EXIT_CODE) {
      console.log("アップデートの適用のため再起動");
      start();
    } else process.exit(code ?? (signal ? 1 : 0));
  });
}

start();

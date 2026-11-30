// リリース（GitHub の Releases）によるアップデートの検知と実施。server/index.ts の /version・/update から使用。
// 検知: GitHub の API で最新のリリースを取得（1 時間ごとに再取得。認証なしの API の上限は 1 時間 60 回）。
// 実施: git でリリースのタグに切り替え → npm ci → npm run build → 終了コード 75 で終了し、server/run.ts が再起動。
//   失敗時は元のコミットと build/ に戻して稼働を継続。アップデート中（1〜2 分）は build/ を作り直すため画面の取得は不可
//   （iPad の画面は Service Worker のキャッシュで表示を継続）。
// 前提: git clone での設置で、git が管理するファイルに手元の変更がないこと（server/.env・storage/ は対象外）。
// 子プロセスは windowsHide で起動（Windows での空のコマンド プロンプトの表示の防止）。
import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { compareVersions, githubRepoOf, isReleaseTag, type ReleaseInfo, type UpdateStatus, type VersionInfo } from "../src/lib/core/release.ts";

const run = promisify(execFile);
const ROOT = resolve(import.meta.dirname, "..");
const BUILD = resolve(ROOT, process.env.BUILD_DIR ?? "build");
const BUILD_PREV = `${BUILD}.prev`;
/** server/run.ts へ再起動を求める終了コード */
export const RESTART_EXIT_CODE = 75;
const CHECK_EVERY_MS = 60 * 60 * 1000;
const RETRY_AFTER_MS = 10 * 60 * 1000;
/** GitHub の API の起点（試験用に差し替え可） */
const API = process.env.UPDATE_API ?? "https://api.github.com";

const current: string = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).version;
let status: UpdateStatus = { state: "idle", message: "" };
let latest: ReleaseInfo | null = null;
let checkedAt = 0;
let checkFailed = false;

const git = async (...args: string[]) => (await run("git", args, { cwd: ROOT, windowsHide: true })).stdout.trim();

/** npm（Windows では npm.cmd のためシェル経由。引数は固定の文字列のみで、外部の入力は不使用） */
function npm(...args: string[]): Promise<void> {
  return new Promise((ok, ng) => {
    const stdio = ["ignore", "inherit", "inherit"] as const;
    const child =
      process.platform === "win32"
        ? spawn(`npm ${args.join(" ")}`, { cwd: ROOT, stdio, shell: true, windowsHide: true })
        : spawn("npm", args, { cwd: ROOT, stdio, windowsHide: true });
    child.on("error", ng);
    child.on("exit", (code) => (code === 0 ? ok() : ng(new Error(`npm ${args.join(" ")} の失敗（終了コード ${code}）`))));
  });
}

/** 更新元のリポジトリ（環境変数 UPDATE_REPO、なければ git の origin） */
async function repo(): Promise<string | null> {
  if (process.env.UPDATE_REPO) return process.env.UPDATE_REPO;
  return githubRepoOf(await git("remote", "get-url", "origin").catch(() => ""));
}

async function fetchLatest(): Promise<void> {
  const r = await repo();
  if (!r) throw new Error("更新元のリポジトリの特定不可（UPDATE_REPO か git の origin を設定）");
  const res = await fetch(`${API}/repos/${r}/releases/latest`, {
    headers: { accept: "application/vnd.github+json", "user-agent": "rtm-cast-server" },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) {
    latest = null; // リリースの未発行
    return;
  }
  if (!res.ok) throw new Error(`GitHub の API の応答の異常（${res.status}）`);
  const j = await res.json();
  latest = { tag: j.tag_name, name: j.name ?? j.tag_name, body: j.body ?? "", url: j.html_url, publishedAt: j.published_at };
}

/** アップデートできない理由。可能なら空 */
async function blocker(): Promise<string> {
  if (!existsSync(resolve(ROOT, ".git"))) return "git clone での設置ではないため、手動でのアップデートが必要（docs/server-setup.md）";
  let dirty: string;
  try {
    dirty = await git("status", "--porcelain", "--untracked-files=no");
  } catch (e) {
    return `git の実行不可（${e instanceof Error ? e.message : String(e)}）`;
  }
  // 各行は「XY パス」。先頭の空白は git() の trim で欠落しうるため、状態の記号ごと除去
  const files = dirty.split("\n").map((l) => l.trim().replace(/^\S+\s+/, ""));
  return dirty ? `手元の変更があるためアップデート不可（${files.join("、")}）` : "";
}

export async function versionInfo(refresh = false): Promise<VersionInfo> {
  const age = Date.now() - checkedAt;
  if (refresh || age > (checkFailed ? RETRY_AFTER_MS : CHECK_EVERY_MS)) {
    checkedAt = Date.now();
    try {
      await fetchLatest();
      checkFailed = false;
    } catch (e) {
      checkFailed = true;
      console.warn("最新のリリースの取得不可", e);
    }
  }
  const reason = await blocker();
  return {
    current,
    latest,
    newer: latest !== null && compareVersions(latest.tag, current) > 0,
    updatable: !reason,
    reason,
    update: status,
  };
}

/** アップデートの開始。開始できなければ理由を返却。進行状況は versionInfo().update */
export async function startUpdate(tag: unknown, onRestart: () => void): Promise<string> {
  if (status.state === "running" || status.state === "restarting") return "アップデートの実行中";
  if (typeof tag !== "string" || !isReleaseTag(tag)) return "リリースのタグの不備";
  if (!latest || latest.tag !== tag) return "アップデートは最新のリリースのみ";
  if (compareVersions(tag, current) <= 0) return "稼働中と同じか古いバージョン";
  const reason = await blocker();
  if (reason) return reason;
  void perform(tag, onRestart);
  return "";
}

async function perform(tag: string, onRestart: () => void) {
  const step = (message: string) => {
    status = { state: "running", message };
    console.log(`アップデート: ${message}`);
  };
  const before = await git("rev-parse", "HEAD");
  let movedBuild = false;
  try {
    step("リリースの取得");
    await git("fetch", "--tags", "--force", "origin");
    step(`${tag} への切り替え`);
    await git("checkout", "--detach", `refs/tags/${tag}`);
    step("パッケージのインストール（npm ci）");
    await npm("ci");
    step("画面のビルド（npm run build）");
    rmSync(BUILD_PREV, { recursive: true, force: true });
    if (existsSync(BUILD)) {
      renameSync(BUILD, BUILD_PREV);
      movedBuild = true;
    }
    await npm("run", "build");
    rmSync(BUILD_PREV, { recursive: true, force: true });
    status = { state: "restarting", message: `${tag} で再起動` };
    console.log(`アップデート: ${tag} で再起動`);
    onRestart();
  } catch (e) {
    const message = `アップデートの失敗（${e instanceof Error ? e.message : String(e)}）。元のバージョンで稼働を継続`;
    console.error(message);
    try {
      if (movedBuild) {
        rmSync(BUILD, { recursive: true, force: true });
        renameSync(BUILD_PREV, BUILD);
      }
      await git("checkout", "--detach", before);
      await npm("ci");
    } catch (e2) {
      console.error("元のバージョンへの復旧の失敗", e2);
    }
    status = { state: "failed", message };
  }
}

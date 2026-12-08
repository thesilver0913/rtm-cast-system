// 自前のサーバー用の配信（Node.js 22.18 以上。追加のパッケージなし）。デモ版の Worker（worker/demo.ts）と同じ役割:
// - 画面: build/ の静的ファイル（npm run build の出力）
// - /api/*: WebCTC へのプロキシ（同一オリジン化。GET のみ）。環境変数 WEBCTC_URL
// - /version・/update: リリースによるアップデートの検知と実施（指令のパスワード。server/update.ts）
// - /notices*: 通告の受け渡し。規則は src/lib/core/notice-hub.ts。保存先は JSON ファイル（環境変数 DATA_FILE）
//   認証は Worker と同じ（運転台の取得・受領は不要、指令の操作は Authorization: Bearer <DISPATCH_TOKEN>）
// - /dia: 使用中のダイヤ（dias.csv の ID）。GET は認証なし、POST { id } は指令のパスワード。保存先は環境変数 SETTINGS_FILE
// HTTPS（PWA に必須）は前段のリバースプロキシ（Caddy・nginx など）で終端。手順は docs/server-setup.md
// ponytail: 保存は 1 ファイルへの全件の読み書き。通告が数千件を超えるなら SQLite へ
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { ackServerNotice, addNotice, cancelServerNotice, isForTrain, parseNoticeInput } from "../src/lib/core/notice-hub.ts";
import type { ServerNotice } from "../src/lib/core/types.ts";
import { DIAS_FILE, parseDiasCsv } from "../src/lib/adapters/master-source.ts";
import { RESTART_EXIT_CODE, startUpdate, versionInfo } from "./update.ts";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "127.0.0.1";
const ROOT = resolve(process.env.BUILD_DIR ?? "build");
const DATA_FILE = resolve(process.env.DATA_FILE ?? "storage/notices.json");
const SETTINGS_FILE = resolve(process.env.SETTINGS_FILE ?? "storage/settings.json");
const { WEBCTC_URL, DISPATCH_TOKEN } = process.env;

// ---- 通告の保存 -------------------------------------------------------------

interface Store {
  lastNumber: number;
  notices: ServerNotice[];
}

function load(): Store {
  if (!existsSync(DATA_FILE)) return { lastNumber: 0, notices: [] };
  return JSON.parse(readFileSync(DATA_FILE, "utf8")) as Store;
}

/** 一時ファイルへの書き込みと置き換え（書き込み中の停止でも元のファイルは無傷） */
function writeJson(file: string, value: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(value));
  renameSync(`${file}.tmp`, file);
}
const save = (store: Store) => writeJson(DATA_FILE, store);

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 64 * 1024) return null; // 通告 1 件に十分な上限
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

/** 指令の操作（全件の取得・作成・取り消し）か */
const needsToken = (method: string, url: URL) =>
  !(method === "GET" && url.searchParams.has("train")) && !(method === "POST" && url.pathname.endsWith("/ack"));

async function notices(req: IncomingMessage, res: ServerResponse, url: URL) {
  const method = req.method ?? "GET";
  if (needsToken(method, url)) {
    if (!DISPATCH_TOKEN) return send(res, 503, { error: "DISPATCH_TOKEN 未設定" });
    if (req.headers.authorization !== `Bearer ${DISPATCH_TOKEN}`) return send(res, 401, { error: "パスワードの不一致" });
  }
  const [, , rawId, action] = url.pathname.split("/"); // /notices/:id/ack
  const id = rawId ? decodeURIComponent(rawId) : undefined;
  // 本文は保存データの読み出しの前に取得。読み出しから書き込みまでは同期処理のため、他の要求の割り込みなし
  const body = method === "POST" && !id ? await readJson(req) : null;
  const store = load();
  const now = new Date().toISOString();

  if (method === "GET") {
    const train = url.searchParams.get("train");
    return send(res, 200, train === null ? store.notices : store.notices.filter((n) => isForTrain(n, train)));
  }
  if (method === "POST" && id && action === "ack") {
    const train = url.searchParams.get("train");
    if (!train) return send(res, 400, { error: "列車番号なし" });
    const next = ackServerNotice(store.notices, id, train, now);
    if (next !== store.notices) save({ ...store, notices: next });
    return send(res, 200, { ok: true });
  }
  if (method === "POST" && !id) {
    const input = parseNoticeInput(body);
    if (!input) return send(res, 400, { error: "入力の不備" });
    const next = addNotice(store.notices, store.lastNumber, input, randomUUID(), now);
    const created = next[next.length - 1];
    save({ lastNumber: created.number, notices: next });
    return send(res, 201, created);
  }
  if (method === "DELETE" && id) {
    const next = cancelServerNotice(store.notices, id);
    if (next !== store.notices) save({ ...store, notices: next });
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: "不明な操作" });
}

// ---- アップデート（server/update.ts） --------------------------------------------------

const authorized = (req: IncomingMessage, res: ServerResponse) => {
  if (!DISPATCH_TOKEN) return send(res, 503, { error: "DISPATCH_TOKEN 未設定" }), false;
  if (req.headers.authorization !== `Bearer ${DISPATCH_TOKEN}`) return send(res, 401, { error: "パスワードの不一致" }), false;
  return true;
};

async function update(req: IncomingMessage, res: ServerResponse, url: URL) {
  if (!authorized(req, res)) return;
  if (url.pathname === "/version" && req.method === "GET") return send(res, 200, await versionInfo(url.searchParams.has("refresh")));
  if (url.pathname === "/update" && req.method === "POST") {
    const body = (await readJson(req)) as { tag?: unknown } | null;
    const error = await startUpdate(body?.tag, () => {
      // 応答の送信を待ってから終了し、server/run.ts が新しいバージョンで再起動
      server.close();
      setTimeout(() => process.exit(RESTART_EXIT_CODE), 500);
    });
    return error ? send(res, 409, { error }) : send(res, 202, { ok: true });
  }
  return send(res, 404, { error: "不明な操作" });
}

// ---- 使用中のダイヤ ----------------------------------------------------------------

interface Settings {
  /** 使用中のダイヤの ID（dias.csv）。未設定なら一覧の先頭 */
  dia?: string;
}

const loadSettings = (): Settings => (existsSync(SETTINGS_FILE) ? JSON.parse(readFileSync(SETTINGS_FILE, "utf8")) : {});

async function dia(req: IncomingMessage, res: ServerResponse) {
  if (req.method === "GET") return send(res, 200, { id: loadSettings().dia ?? null });
  if (req.method !== "POST") return send(res, 405, { error: "GET・POST のみ" });
  if (!authorized(req, res)) return;
  const body = (await readJson(req)) as { id?: unknown } | null;
  const file = join(ROOT, "master", DIAS_FILE);
  const list = isFile(file) ? parseDiasCsv(readFileSync(file, "utf8")) : [];
  if (typeof body?.id !== "string" || !list.some((d) => d.id === body.id)) return send(res, 400, { error: "一覧にないダイヤ" });
  writeJson(SETTINGS_FILE, { ...loadSettings(), dia: body.id });
  return send(res, 200, { id: body.id });
}

// ---- WebCTC へのプロキシ -----------------------------------------------------------

async function webctc(res: ServerResponse, url: URL) {
  if (!WEBCTC_URL) return send(res, 503, { error: "WEBCTC_URL 未設定" });
  try {
    const upstream = await fetch(new URL(url.pathname + url.search, WEBCTC_URL), { signal: AbortSignal.timeout(10_000) });
    res.writeHead(upstream.status, {
      "content-type": upstream.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (e) {
    send(res, 502, { error: `WebCTC への接続不可: ${e instanceof Error ? e.message : String(e)}` });
  }
}

// ---- 静的ファイル -------------------------------------------------------------

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".csv": "text/csv; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

const isFile = (p: string) => existsSync(p) && statSync(p).isFile();

/** URL のパス → build/ の中のファイル。/dispatch → dispatch.html、/ → index.html。build/ の外は対象外 */
function resolveStatic(pathname: string): string | null {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  const base = join(ROOT, rel);
  if (base !== ROOT && !base.startsWith(ROOT + sep)) return null;
  for (const p of [base, `${base}.html`, join(base, "index.html")]) if (isFile(p)) return p;
  return null;
}

function serveStatic(res: ServerResponse, url: URL, head: boolean) {
  const file = resolveStatic(url.pathname);
  if (!file) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    return res.end("該当のページなし");
  }
  // ハッシュ付きのファイルは長期のキャッシュ。その他（HTML・sw.js・マスタ）は毎回確認
  const immutable = url.pathname.startsWith("/_app/immutable/");
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
  });
  res.end(head ? undefined : readFileSync(file));
}

// ---- 起動 ----------------------------------------------------------------------

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/notices" || url.pathname.startsWith("/notices/")) return await notices(req, res, url);
    if (url.pathname === "/version" || url.pathname === "/update") return await update(req, res, url);
    if (url.pathname === "/dia") return await dia(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "GET のみ" });
    if (url.pathname.startsWith("/api/")) return await webctc(res, url);
    serveStatic(res, url, req.method === "HEAD");
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: "サーバーの内部エラー" });
  }
}).listen(PORT, HOST, () => {
  console.log(`rtm-cast: http://${HOST}:${PORT}（配信 ${ROOT}、通告 ${DATA_FILE}）`);
  if (!WEBCTC_URL) console.warn("WEBCTC_URL 未設定（/api は 503）");
  if (!DISPATCH_TOKEN) console.warn("DISPATCH_TOKEN 未設定（指令の操作は 503）");
});

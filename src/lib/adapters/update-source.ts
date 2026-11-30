// アップデートの検知と実施（自前のサーバーの /version・/update。server/update.ts）。指令のパスワードで認証。
// デモ版の Worker と開発サーバーには /version がないため、取得結果は null（画面にアップデートの表示なし）。
import type { VersionInfo } from "../core/release.ts";
import { UnauthorizedError } from "./notice-source.ts";

export interface UpdateSource {
  /** 稼働中のバージョンと最新のリリース。アップデートの仕組みがないサーバーなら null。refresh で GitHub に再確認 */
  version(refresh?: boolean): Promise<VersionInfo | null>;
  /** アップデートの開始。開始できなければ例外（理由の文言） */
  start(tag: string): Promise<void>;
}

export function updateSource(token: string): UpdateSource {
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  return {
    async version(refresh = false) {
      const res = await fetch(refresh ? "/version?refresh" : "/version", { headers });
      if (res.status === 401) throw new UnauthorizedError("パスワードの不一致");
      if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) return null;
      return res.json();
    },
    async start(tag) {
      const res = await fetch("/update", { method: "POST", headers, body: JSON.stringify({ tag }) });
      if (res.status === 401) throw new UnauthorizedError("パスワードの不一致");
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `アップデートの開始の失敗（${res.status}）`);
    },
  };
}

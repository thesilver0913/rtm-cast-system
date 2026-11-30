// リリース（GitHub の Releases）によるアップデートの判定。サーバー（server/update.ts）と指令の画面で共用。純関数

/** 最新のリリース（GitHub の API の一部） */
export interface ReleaseInfo {
  /** タグ。"v1.2.0" の形（package.json の version に "v" を付けたもの） */
  tag: string;
  name: string;
  /** リリースノート（Markdown の原文） */
  body: string;
  url: string;
  publishedAt: string;
}

/** アップデートの進行状況 */
export interface UpdateStatus {
  state: "idle" | "running" | "failed" | "restarting";
  /** 実行中の段階、または失敗の理由 */
  message: string;
}

/** サーバーの /version の応答 */
export interface VersionInfo {
  /** 稼働中のバージョン（package.json の version） */
  current: string;
  /** 最新のリリース。取得不可・未発行なら null */
  latest: ReleaseInfo | null;
  /** 最新のリリースが稼働中より新しいか */
  newer: boolean;
  /** アップデートが可能か（git clone での設置時のみ。不可の理由は reason） */
  updatable: boolean;
  reason: string;
  update: UpdateStatus;
}

/** "v1.10.0" と "1.9.3" の比較。a が新しければ正。数字以外の部分（-beta など）は無視 */
export function compareVersions(a: string, b: string): number {
  const nums = (v: string) => v.replace(/^v/, "").split(/[.-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
  const [x, y] = [nums(a), nums(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/** git の remote の URL から "owner/name"。GitHub 以外は null */
export function githubRepoOf(remote: string): string | null {
  const m = remote.trim().match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** リリースのタグとして受理する形（git のコマンドへの引数のため厳格に） */
export const isReleaseTag = (tag: string) => /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/.test(tag);

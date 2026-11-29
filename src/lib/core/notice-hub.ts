// 通告の保管の規則（バックエンドの中身。純関数）。保管の場所は worker/demo.ts（デモ版の Durable Object）。
// id と時刻は引数で受理。取り消しは削除。

import type { NoticeKind, ServerNotice } from "./types.ts";

/** 指令の画面からの作成の入力 */
export interface NoticeInput {
  trainNo: string;
  kind: NoticeKind;
}

const text = (v: unknown, max: number): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;

/** 外部からの入力の検査（信頼境界）。不正なら null */
export function parseNoticeInput(body: unknown): NoticeInput | null {
  if (typeof body !== "object" || body === null) return null;
  const { trainNo, kind } = body as { trainNo?: unknown; kind?: Record<string, unknown> };
  if (!text(trainNo, 20) || typeof kind !== "object" || kind === null) return null;
  if (kind.type === "trackChange" && text(kind.station, 40) && text(kind.track, 20))
    return { trainNo: trainNo.trim(), kind: { type: "trackChange", stationId: kind.station.trim(), station: kind.station.trim(), track: kind.track.trim() } };
  if (kind.type === "other" && text(kind.title, 40) && text(kind.body, 400))
    return { trainNo: trainNo.trim(), kind: { type: "other", title: kind.title.trim(), body: kind.body.trim() } };
  return null;
}

/** 通告の作成。通告番号は既存の最大 + 1（最初は 1） */
export function addNotice(list: ServerNotice[], input: NoticeInput, id: string, nowIso: string): ServerNotice[] {
  const number = list.reduce((m, n) => Math.max(m, n.number), 0) + 1;
  return [...list, { id, number, trainNo: input.trainNo, kind: input.kind, issuedAt: nowIso, ackedAt: null }];
}

/** 受領の確定。冪等（受領済み・存在しない通告は不変） */
export function ackServerNotice(list: ServerNotice[], id: string, nowIso: string): ServerNotice[] {
  return list.some((n) => n.id === id && !n.ackedAt) ? list.map((n) => (n.id === id ? { ...n, ackedAt: nowIso } : n)) : list;
}

/** 取り消し（削除） */
export function cancelServerNotice(list: ServerNotice[], id: string): ServerNotice[] {
  return list.filter((n) => n.id !== id);
}

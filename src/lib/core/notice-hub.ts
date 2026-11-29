// 通告の保管の規則（バックエンドの中身。純関数）。保管の場所は worker/demo.ts（デモ版の Durable Object）。
// id と時刻は引数で受理。取り消しは削除。

import type { NoticeKind, NoticeTarget, ServerNotice } from "./types.ts";

/** 指令の画面からの作成の入力 */
export interface NoticeInput {
  target: NoticeTarget;
  kind: NoticeKind;
  /** 通告者（指令者） */
  issuer: string;
}

const text = (v: unknown, max: number): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;

function parseTarget(t: Record<string, unknown> | undefined): NoticeTarget | null {
  if (t?.type === "train" && text(t.trainNo, 20)) return { type: "train", trainNo: t.trainNo.trim() };
  if (t?.type === "section" && text(t.from, 40) && text(t.to, 40) && t.from.trim() !== t.to.trim())
    return { type: "section", from: t.from.trim(), to: t.to.trim() };
  return null;
}

function parseKind(k: Record<string, unknown> | undefined): NoticeKind | null {
  if (k?.type === "trackChange" && text(k.station, 40) && text(k.track, 20))
    return { type: "trackChange", stationId: k.station.trim(), station: k.station.trim(), track: k.track.trim() };
  if (k?.type === "other" && text(k.title, 40) && text(k.body, 400)) return { type: "other", title: k.title.trim(), body: k.body.trim() };
  return null;
}

/** 外部からの入力の検査（信頼境界）。不正なら null。区間の宛先は「その他」のみ（着線変更は列車あて） */
export function parseNoticeInput(body: unknown): NoticeInput | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as { target?: Record<string, unknown>; kind?: Record<string, unknown>; issuer?: unknown };
  const target = parseTarget(b.target);
  const kind = parseKind(b.kind);
  if (!target || !kind || !text(b.issuer, 40)) return null;
  if (target.type === "section" && kind.type !== "other") return null;
  return { target, kind, issuer: b.issuer.trim() };
}

/**
 * 通告の作成。通告番号は発行済みの最大（lastNumber。取り消した通告も含む）と既存の最大の大きい方 + 1。
 * 取り消した番号の再利用なし（同じ番号の別の通告による取り違えの防止）
 */
export function addNotice(
  list: ServerNotice[],
  lastNumber: number,
  input: NoticeInput,
  id: string,
  nowIso: string,
): ServerNotice[] {
  const number = list.reduce((m, n) => Math.max(m, n.number), lastNumber) + 1;
  return [...list, { id, number, ...input, issuedAt: nowIso, acks: {} }];
}

/** その列車あての通告か（区間の通告は全列車に配信し、運転台が自車の時刻表で絞り込み） */
export const isForTrain = (n: ServerNotice, trainNo: string): boolean =>
  n.target.type === "section" || n.target.trainNo === trainNo;

/** 受領の確定（列車ごと）。冪等（受領済み・存在しない通告・別の列車あての通告は不変） */
export function ackServerNotice(list: ServerNotice[], id: string, trainNo: string, nowIso: string): ServerNotice[] {
  return list.some((n) => n.id === id && isForTrain(n, trainNo) && !n.acks[trainNo])
    ? list.map((n) => (n.id === id ? { ...n, acks: { ...n.acks, [trainNo]: nowIso } } : n))
    : list;
}

/** 取り消し（削除） */
export function cancelServerNotice(list: ServerNotice[], id: string): ServerNotice[] {
  return list.filter((n) => n.id !== id);
}

/** 宛先の表示（列車番号、または「起点〜終点」） */
export const targetText = (t: NoticeTarget): string => (t.type === "train" ? t.trainNo : `${t.from}〜${t.to}`);

/** 通告種別の表示（着線変更は「着変」、その他は件名） */
export const kindText = (k: NoticeKind): string => (k.type === "trackChange" ? "着変" : k.title);

/** 検索。空白で区切った語のすべてが、指令番号・種別・宛先・通告者・本文（着変は駅と着線）のどれかに含まれる */
export function matchNotice(n: ServerNotice, query: string): boolean {
  const hay = [
    String(n.number),
    kindText(n.kind),
    targetText(n.target),
    n.issuer,
    n.kind.type === "trackChange" ? `${n.kind.station} ${n.kind.track}` : n.kind.body,
  ].join(" ");
  return query
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

// コマンドによる状態遷移。純関数（不変更新）。
// 画面は TripState の読み取りのみ、操作は Command として reduceTrip へ。
// 状態遷移の図は docs/spec.md の「状態遷移」。

import { effectiveTrip, isApproaching, nextStopIndex, nextHazardState, sectionApplies } from "./derive.ts";
import type { Actual, ClockState, Command, Notice, NoticeStatus, Position, ServerNotice, TripState } from "./types.ts";

/** 状態不変のコマンドは、元の state をそのまま返却（同一参照） */
export function reduceTrip(state: TripState, cmd: Command): TripState {
  switch (cmd.type) {
    case "approach":
      return state.phase === "running" ? { ...state, phase: "approaching" } : state;

    case "arrive": {
      // 「停車」は停車駅接近中のみ有効。フォーカス駅の着実績を記録。
      if (state.phase !== "approaching") return state;
      // 受領済みの通告（臨時停車・通過、行先変更）を反映した時刻表で判定
      const tt = effectiveTrip(state).trip.timetable;
      const i = nextStopIndex(tt, state.position.kilopost, state.actuals);
      if (i < 0) return state;
      const stationId = tt.stops[i].id;
      const actual: Actual = { stationId, arrival: cmd.atSec, departure: null };
      return { ...state, phase: "stopped", actuals: [...state.actuals, actual] };
    }

    case "depart": {
      // 「発車」は停車中のみ有効。直近の（発未記録の）実績に発時刻を記録。
      if (state.phase !== "stopped") return state;
      const idx = lastIndexWhere(state.actuals, (a) => a.departure === null);
      if (idx < 0) return state;
      const actuals = state.actuals.map((a, k) => (k === idx ? { ...a, departure: cmd.atSec } : a));
      return { ...state, phase: "running", actuals };
    }

    case "undo": {
      // 「戻る」は直前の実績記録の取り消し。
      if (state.phase === "stopped") {
        // 着の記録を消去し、停車駅接近へ復帰。始発駅（着の記録なし）では無効
        const idx = lastIndexWhere(state.actuals, (a) => a.departure === null);
        if (idx < 0 || state.actuals[idx].arrival === null) return state;
        return { ...state, phase: "approaching", actuals: state.actuals.filter((_, k) => k !== idx) };
      }
      if (state.phase === "running") {
        // 発の記録を消去し、停車中へ復帰
        const idx = state.actuals.length - 1;
        if (idx < 0 || state.actuals[idx].departure === null) return state;
        const actuals = state.actuals.map((a, k) => (k === idx ? { ...a, departure: null } : a));
        return { ...state, phase: "stopped", actuals };
      }
      return state;
    }

    case "selectNotice": {
      if (cmd.id !== null && !state.notices.some((n) => n.id === cmd.id)) return state;
      return state.selectedNoticeId === cmd.id ? state : { ...state, selectedNoticeId: cmd.id };
    }

    case "ackNotice":
      return setNoticeStatus(state, cmd.id, "unacked", "acking");

    case "ackConfirmed":
      return setNoticeStatus(state, cmd.id, "acking", "acked");
  }
}

/**
 * 位置の更新（アダプタから）。浸水域タグを更新し、走行中の停車駅への接近で接近状態へ。
 * 測位不可時はキロ程を据え置き（フォーカス駅は直前の値を保持）。
 */
export function applyPosition(state: TripState, position: Position): TripState {
  if (!position.valid) {
    return { ...state, position: { ...state.position, valid: false, updatedAtMs: position.updatedAtMs } };
  }
  const next: TripState = {
    ...state,
    position,
    hazard: nextHazardState(state.hazard, position.kilopost, state.master.hazardZones),
  };
  return next.phase === "running" && isApproaching(effectiveTrip(next).trip.timetable, position.kilopost, next.actuals)
    ? reduceTrip(next, { type: "approach" })
    : next;
}

/**
 * バックエンドの通告の一覧の反映。自車の列車番号あてと、自車の時刻表の範囲に掛かる区間の通告のみ（sectionApplies）。
 * 区間の通告は本文の先頭に区間を付記。状態はサーバーの自車の受領の確定を優先し、
 * 未確定でも送信待ち（pending）か端末で受領済みの操作中なら送信中。サーバーにない通告（取り消し）は除去し、選択も解除。
 * 変化がなければ状態は不変
 */
export function applyServerNotices(state: TripState, server: ServerNotice[], pending: string[]): TripState {
  const trainNo = state.timetable.trainNo;
  const notices: Notice[] = server
    .filter((s) =>
      s.target.type === "train"
        ? s.target.trainNo === trainNo
        : sectionApplies(state.timetable, s.target.from, s.target.to, state.master.stations),
    )
    .map((s) => ({
      id: s.id,
      number: s.number,
      kind:
        s.target.type === "section" && s.kind.type === "other"
          ? { ...s.kind, body: `${s.target.from}〜${s.target.to}　${s.kind.body}` }
          : s.kind,
      issuedAt: s.issuedAt,
      status: s.acks[trainNo]
        ? "acked"
        : pending.includes(s.id) || state.notices.some((n) => n.id === s.id && n.status === "acking")
          ? "acking"
          : "unacked",
    }));
  const selectedNoticeId = notices.some((n) => n.id === state.selectedNoticeId) ? state.selectedNoticeId : null;
  if (selectedNoticeId === state.selectedNoticeId && JSON.stringify(notices) === JSON.stringify(state.notices)) return state;
  return { ...state, notices, selectedNoticeId };
}

function setNoticeStatus(state: TripState, id: string, from: NoticeStatus, to: NoticeStatus): TripState {
  const target = state.notices.find((n) => n.id === id);
  if (!target || target.status !== from) return state;
  const notices: Notice[] = state.notices.map((n) => (n.id === id ? { ...n, status: to } : n));
  return { ...state, notices };
}

function lastIndexWhere<T>(arr: T[], pred: (x: T) => boolean): number {
  for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) return i;
  return -1;
}

// ---------------------------------------------------------------------------
// 時計の遷移（サーバー同期 ⇄ 端末時計）
// ---------------------------------------------------------------------------

export type ClockEvent =
  /** サーバー時刻の受信 */
  | { type: "sync"; serverNowMs: number; deviceNowMs: number }
  /** 同期の途絶の判断（途絶の判定は clockSourceAt） */
  | { type: "lost" };

/** 途絶中も、最後に同期したオフセットを保持 */
export function reduceClock(clock: ClockState, ev: ClockEvent): ClockState {
  switch (ev.type) {
    case "sync":
      return { source: "server", offsetMs: ev.serverNowMs - ev.deviceNowMs, lastSyncedAtMs: ev.deviceNowMs };
    case "lost":
      return clock.source === "device" ? clock : { ...clock, source: "device" };
  }
}

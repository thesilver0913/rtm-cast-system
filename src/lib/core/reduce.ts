// コマンドによる状態遷移。純関数（不変更新）。
// 画面は TripState を読むだけで、操作は Command として reduceTrip に渡す。
// 状態遷移の図は docs/spec.md の「状態遷移」を参照。

import { focusIndex, isApproaching, nextHazardState } from "./derive.ts";
import type { Actual, ClockState, Command, Notice, NoticeStatus, Position, TripState } from "./types.ts";

/** 状態が変わらないコマンドは、元の state をそのまま返す（参照が同じ） */
export function reduceTrip(state: TripState, cmd: Command): TripState {
  switch (cmd.type) {
    case "approach":
      return state.phase === "running" ? { ...state, phase: "approaching" } : state;

    case "arrive": {
      // 「停車」は停車駅接近中のみ有効。フォーカス駅の着実績を記録する。
      if (state.phase !== "approaching") return state;
      const i = focusIndex(state.timetable, state.position.kilopost, state.actuals);
      if (i < 0) return state;
      const stationId = state.timetable.stops[i].id;
      const actual: Actual = { stationId, arrival: cmd.atSec, departure: null };
      return { ...state, phase: "stopped", actuals: [...state.actuals, actual] };
    }

    case "depart": {
      // 「発車」は停車中のみ有効。直近の（発未記録の）実績に発時刻を記録する。
      if (state.phase !== "stopped") return state;
      const idx = lastIndexWhere(state.actuals, (a) => a.departure === null);
      if (idx < 0) return state;
      const actuals = state.actuals.map((a, k) => (k === idx ? { ...a, departure: cmd.atSec } : a));
      return { ...state, phase: "running", actuals };
    }

    case "undo": {
      // 「戻る」は直前の実績記録を取り消す。
      if (state.phase === "stopped") {
        // 着の記録を消して、停車駅接近に戻る。始発駅（着の記録がない）では何もしない
        const idx = lastIndexWhere(state.actuals, (a) => a.departure === null);
        if (idx < 0 || state.actuals[idx].arrival === null) return state;
        return { ...state, phase: "approaching", actuals: state.actuals.filter((_, k) => k !== idx) };
      }
      if (state.phase === "running") {
        // 発の記録を消して、停車中に戻る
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
 * 位置の更新（アダプタから）。浸水域タグを更新し、走行中に停車駅へ近づいたら接近にする。
 * 測位不可のときはキロ程を据え置く（フォーカス駅は直前の値を保持する）。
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
  return next.phase === "running" && isApproaching(next.timetable, position.kilopost, next.actuals)
    ? reduceTrip(next, { type: "approach" })
    : next;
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
  /** サーバー時刻を受信した */
  | { type: "sync"; serverNowMs: number; deviceNowMs: number }
  /** 同期が途絶えたと判断した（途絶の判定は clockSourceAt を使う） */
  | { type: "lost" };

/** 途絶中も、最後に同期したオフセットは保持する */
export function reduceClock(clock: ClockState, ev: ClockEvent): ClockState {
  switch (ev.type) {
    case "sync":
      return { source: "server", offsetMs: ev.serverNowMs - ev.deviceNowMs, lastSyncedAtMs: ev.deviceNowMs };
    case "lost":
      return clock.source === "device" ? clock : { ...clock, source: "device" };
  }
}

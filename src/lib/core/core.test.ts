// コア関数のテスト。Node 22.18 以上なら追加の設定なしで実行可:
//   npm test
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  departingAfter,
  departureChimeStopId,
  clockSourceAt,
  CLOCK_STALE_AFTER_MS,
  displayedTrack,
  effectiveTrip,
  departureStatus,
  distanceToNextStop,
  focusIndex,
  nextStopIndex,
  formatClockHMS,
  formatDateJst,
  formatDateTimeJst,
  kilopostFromPos,
  secondsOfDayAt,
  formatClockParts,
  formatKilopost,
  formatSegment,
  formatStripTime,
  hasPendingChange,
  isApproaching,
  autoRunCommand,
  nextHazardState,
  segmentSeconds,
  sectionSpeedRows,
  slowLimitStartingBetween,
  sortNotices,
  stopTargetLabel,
  upcomingSpeedLimit,
  validateTimetable,
} from "./derive.ts";
import { applyPosition, applyServerNotices, reduceClock, reduceTrip } from "./reduce.ts";
import type { Notice, StopTime, TripState } from "./types.ts";

const sample = JSON.parse(readFileSync(new URL("../../../data/sample/trip.json", import.meta.url), "utf8"));

function initialState(): TripState {
  return {
    train: sample.train,
    timetable: sample.timetable,
    master: sample.master,
    notices: sample.notices,
    position: sample.position,
    clock: { source: "device", offsetMs: 0, lastSyncedAtMs: null },
    phase: "running",
    actuals: [],
    selectedNoticeId: null,
    hazard: "outside",
  };
}

// --- 整形 -------------------------------------------------------------------

test("キロ程の整形", () => {
  expect(formatKilopost(13232)).toBe("013 k 232 m");
  expect(formatKilopost(5)).toBe("000 k 005 m");
});

test("時刻の整形（画面の表記）", () => {
  expect(formatClockParts(49290)).toEqual({ hm: "13.41", sec: "30" }); // 13.41 30
  expect(formatStripTime(49290)).toEqual({ min: ".41", sec: "30" }); // .41 30
  expect(formatSegment(195)).toEqual({ min: "3", sec: "15" }); // 3 15
  expect(formatClockParts(90600)).toEqual({ hm: "25.10", sec: "00" }); // 24時超
});

test("時計の整形（日本時間）", () => {
  // 2026-06-22 04:08:03Z = 13:08:03 JST
  const ms = Date.UTC(2026, 5, 22, 4, 8, 3);
  expect(formatClockHMS(ms)).toEqual({ hm: "13:08", sec: "03" });
});

test("日時の表示は端末の時間帯によらず日本時間", () => {
  expect(formatDateTimeJst("2026-11-30T15:05:03Z")).toBe("2026/12/01 00:05:03");
  expect(formatDateJst("2026-11-30T15:05:03Z")).toBe("2026/12/01");
});

test("実績の時刻は日本時間の 0 時からの秒", () => {
  expect(secondsOfDayAt(Date.UTC(2026, 5, 22, 4, 8, 3, 900))).toBe(13 * 3600 + 8 * 60 + 3);
  expect(secondsOfDayAt(Date.UTC(2026, 5, 21, 15, 0, 5))).toBe(5); // 0:00:05 JST
});

// --- 時刻表 -----------------------------------------------------------------

test("駅間時分と画面の値の一致", () => {
  const s = sample.timetable.stops as StopTime[];
  expect(segmentSeconds(s[0], s[1])).toBe(255); // 富田浜(通過) → 四日市: 4 15
  expect(segmentSeconds(s[1], s[2])).toBe(180); // 四日市 → 南四日市: 3 00
  expect(segmentSeconds(s[2], s[3])).toBe(195); // 南四日市 → 河原田: 3 15
  expect(segmentSeconds(s[3], s[4])).toBe(195); // 河原田 → 河曲: 3 15
});

test("サンプルの時刻表の検証の成功", () => {
  expect(validateTimetable(sample.timetable.stops)).toEqual([]);
});

test("参考画像の時刻（四日市の発 .46 30）の、時刻の逆転としての検出", () => {
  const stops: StopTime[] = JSON.parse(JSON.stringify(sample.timetable.stops));
  stops[1].departure = 49590; // 13:46:30。次駅の着 13:45:30 より後
  const codes = validateTimetable(stops).map((i) => i.code);
  expect(codes.includes("time-reversal")).toBeTruthy();
});

// --- フォーカス駅 -------------------------------------------------------------

test("フォーカス駅は通過駅を含む先の最初の駅、次の停車駅は通過駅を除外", () => {
  const tt = sample.timetable;
  expect(tt.stops[focusIndex(tt, 13232)].id).toBe("yokkaichi");
  expect(tt.stops[focusIndex(tt, 5000)].id).toBe("tomidahama"); // 富田浜(通過)の手前
  expect(tt.stops[focusIndex(tt, 8250)].id).toBe("yokkaichi"); // 通過駅はキロ程の通過で次へ
  expect(tt.stops[nextStopIndex(tt, 5000)].id).toBe("yokkaichi");
  expect(focusIndex(tt, 40000)).toBe(-1); // 終着の通過後
});

test("発車の秒読み・定刻・遅延の文言", () => {
  expect(departureStatus(57345, 57335)).toBe("発車時刻まであと10秒");
  expect(departureStatus(57345, 57285)).toBe("発車時刻まであと60秒");
  expect(departureStatus(57345, 57284)).toBeNull(); // 1 分より前は秒読みなし
  expect(departureStatus(57345, 57345)).toBe("定刻");
  expect(departureStatus(57345, 57359)).toBe("定刻");
  expect(departureStatus(57345, 57361)).toBe("15秒延");
  expect(departureStatus(57345, 57424)).toBe("1分15秒延");
  expect(departureStatus(86410, 5)).toBe("発車時刻まであと5秒"); // 24 時超の時刻表と 0 時からの秒
});

test("停車中の駅は、駅のキロ程を過ぎてもフォーカス駅（発車まで次の駅へ移さない）", () => {
  const tt = sample.timetable; // 四日市は 14000 m
  const staying = [{ stationId: "yokkaichi", arrival: 49295, departure: null }];
  expect(tt.stops[focusIndex(tt, 14500, staying)].id).toBe("yokkaichi");
  // 「停車」の押下前でも、STOP_OVERRUN_M までの行き過ぎは四日市に残留
  expect(tt.stops[focusIndex(tt, 14150)].id).toBe("yokkaichi");
  expect(tt.stops[focusIndex(tt, 14300)].id).not.toBe("yokkaichi");
});

test("停車・発車の自動記録は、駅の近傍での停止と、停車中の動き出しの瞬間のみ", () => {
  const at = (kilopost: number, phase: TripState["phase"]): TripState => ({
    ...initialState(),
    phase,
    position: { kilopost, accuracy: 5, updatedAtMs: 1, valid: true },
  }); // 四日市は 14000 m
  expect(autoRunCommand(at(13900, "approaching"), 30, 0)).toBe("arrive");
  expect(autoRunCommand(at(14100, "approaching"), 5, 0)).toBe("arrive"); // 駅の先での停止
  expect(autoRunCommand(at(13600, "approaching"), 30, 0)).toBeNull(); // 駅の手前 400 m（信号待ちなど）
  expect(autoRunCommand(at(13900, "approaching"), 0, 0)).toBeNull(); // 停止の継続（「戻る」の後の再記録なし）
  expect(autoRunCommand(at(13900, "approaching"), null, 0)).toBeNull(); // 初回
  expect(autoRunCommand(at(14000, "stopped"), 0, 3)).toBe("depart");
  expect(autoRunCommand(at(14000, "stopped"), 3, 5)).toBeNull(); // 走行の継続
  expect(autoRunCommand(at(14000, "running"), 0, 3)).toBeNull();
  // 手動送り: 停車は自動、発車は「次へ」のみ
  expect(autoRunCommand(at(13900, "approaching"), 30, 0, false)).toBe("arrive");
  expect(autoRunCommand(at(14000, "stopped"), 0, 3, false)).toBeNull();
});

test("駅接近の判定", () => {
  const tt = sample.timetable;
  expect(distanceToNextStop(tt, 13232)).toBe(768);
  expect(isApproaching(tt, 13232)).toBe(false);
  expect(isApproaching(tt, 13600)).toBe(true);
});

test("キロ程が減る方向の路線でのフォーカス駅の算出", () => {
  const tt = { ...sample.timetable, kilopostDirection: -1, stops: [...sample.timetable.stops].reverse() };
  // キロ程が減る方向では、20000 m より小さいキロ程の駅が「先」。最初の停車駅は南四日市(16800)
  expect(tt.stops[focusIndex(tt, 20000)].id).toBe("minami-yokkaichi");
  expect(tt.stops[focusIndex(tt, 26000)].id).toBe("kawarada"); // 24300 が先
});

// --- 着線と通告 -----------------------------------------------------------------

test("未受領の通告は非選択時は反映なし、選択中と受領後は着線を通告の値でハイライト", () => {
  let st = initialState();
  const at = (s: TripState) => effectiveTrip(s, s.selectedNoticeId);
  expect(displayedTrack(at(st).trip.timetable.stops[1], at(st).marks)).toEqual({ track: "上本", highlighted: false });
  expect(hasPendingChange(st.timetable.stops[1], st.notices)).toBe(true);
  st = reduceTrip(st, { type: "selectNotice", id: "n-2001" });
  expect(displayedTrack(at(st).trip.timetable.stops[1], at(st).marks)).toEqual({ track: "下本", highlighted: true });
  expect(displayedTrack(at(st).trip.timetable.stops[3], at(st).marks).highlighted).toBe(false); // 他の駅は不変
  st = reduceTrip(reduceTrip(reduceTrip(st, { type: "ackNotice", id: "n-2001" }), { type: "ackConfirmed", id: "n-2001" }), { type: "selectNotice", id: null });
  expect(displayedTrack(at(st).trip.timetable.stops[1], at(st).marks)).toEqual({ track: "下本", highlighted: true }); // 受領後は常時
  expect(st.timetable.stops[1].plannedTrack).toBe("上本"); // 元の時刻表は不変
});

test("受領済みの通告の反映（徐行・抑止・臨時停車・臨時通過・行先変更）と、判定への反映", () => {
  const n = (id: string, number: number, kind: Notice["kind"], status: Notice["status"] = "acked"): Notice => ({
    id,
    number,
    kind,
    issuedAt: "2026-06-22T04:00:00.000Z",
    status,
  });
  const base = initialState();
  const st: TripState = {
    ...base,
    notices: [
      n("a", 1, { type: "slow", from: "四日市", to: "南四日市", kmh: 25 }),
      n("b", 2, { type: "hold", stationId: "kawarada", station: "河原田" }),
      n("c", 3, { type: "stopChange", stationId: "minami-yokkaichi", station: "南四日市", stop: false }),
      n("d", 4, { type: "terminate", stationId: "kawano", station: "河曲" }),
      n("e", 5, { type: "stopChange", stationId: "yokkaichi", station: "四日市", stop: false }, "unacked"), // 未受領は反映なし
      n("f", 6, { type: "terminate", stationId: "nowhere", station: "架空" }), // 時刻表にない駅は無視
    ],
  };
  const { trip, marks } = effectiveTrip(st);
  expect(trip.timetable.stops.map((s) => `${s.id}:${s.kind}`)).toEqual([
    "tomidahama:pass",
    "yokkaichi:stop",
    "minami-yokkaichi:pass",
    "kawarada:stop",
    "kawano:stop",
  ]);
  expect(trip.timetable.stops[2]).toMatchObject({ arrival: null, departure: 49590 });
  expect(trip.timetable.stops[4]).toMatchObject({ arrival: 50040, departure: null });
  expect(trip.train.destination).toBe("河曲");
  expect(trip.master.speedLimits.at(-1)).toEqual({ kind: "restriction", fromKilopost: 14000, toKilopost: 16800, kmh: 25, temporary: true });
  expect(marks).toEqual({ kawarada: { hold: true }, "minami-yokkaichi": { kind: true }, kawano: { terminal: true } });
  // 始発・終着の臨時停車・通過は対象外
  const stop = effectiveTrip({ ...base, notices: [n("g", 1, { type: "stopChange", stationId: "tomidahama", station: "富田浜", stop: true })] });
  expect(stop.trip.timetable.stops[0]).toMatchObject({ kind: "pass" });
  // 判定にも反映: 臨時通過の南四日市を飛ばし、次の停車駅は河原田
  expect(nextStopIndex(trip.timetable, 15000)).toBe(3);
  expect(effectiveTrip(st).trip).not.toBe(st);
  expect(effectiveTrip(base).trip).toBe(base); // 反映なしは同一参照
  // レーンの帯: 徐行（14000〜16800）は富田浜〜四日市の間に始まり、四日市〜南四日市の間には始まらない
  const limits = trip.master.speedLimits;
  expect(slowLimitStartingBetween(trip.timetable, limits, 8200, 14000)?.kmh).toBe(25);
  expect(slowLimitStartingBetween(trip.timetable, limits, 14000, 16800)).toBe(null);
});

test("通告の並びは未受領が先頭", () => {
  const base = sample.notices[0];
  const list = sortNotices([
    { ...base, id: "a", status: "acked", issuedAt: "2026-06-22T05:00:00.000Z" },
    { ...base, id: "b", status: "unacked", issuedAt: "2026-06-22T03:00:00.000Z" },
    { ...base, id: "c", status: "unacked", issuedAt: "2026-06-22T04:00:00.000Z" },
  ]);
  expect(list.map((n) => n.id)).toEqual(["c", "b", "a"]);
});

test("通告の受領は 未受領 → 送信中 → 受領済 の順にのみ進行", () => {
  let st = initialState();
  st = reduceTrip(st, { type: "ackConfirmed", id: "n-2001" }); // 順序違いは無視
  expect(st.notices[0].status).toBe("unacked");
  st = reduceTrip(st, { type: "ackNotice", id: "n-2001" });
  expect(st.notices[0].status).toBe("acking");
  st = reduceTrip(st, { type: "ackConfirmed", id: "n-2001" });
  expect(st.notices[0].status).toBe("acked");
});

test("サーバーの通告の反映（受領の確定を優先、送信待ちは送信中、取り消しは除去）", () => {
  const kind = { type: "other", title: "注意", body: "徐行" } as const;
  const sv = (id: string, acks: Record<string, string> = {}, trainNo = "2309G") => ({
    id, number: 1, target: { type: "train", trainNo } as const, kind, issuer: "葛城ひなた", issuedAt: "2026-06-22T03:00:00.000Z", acks,
  });
  const acked = { "2309G": "2026-06-22T03:01:00.000Z" };
  let st = reduceTrip(initialState(), { type: "selectNotice", id: "n-2001" });
  st = applyServerNotices(st, [sv("a"), sv("b"), sv("c", acked), sv("d", {}, "7001")], ["b"]);
  expect(st.notices.map((n) => n.status)).toEqual(["unacked", "acking", "acked"]); // 他の列車あて（d）は除外
  expect(st.selectedNoticeId).toBe(null); // 取り消された通告の選択は解除
  st = reduceTrip(st, { type: "ackNotice", id: "a" });
  expect(applyServerNotices(st, [sv("a")], []).notices[0].status).toBe("acking"); // 端末の受領操作中は維持
  expect(applyServerNotices(st, [sv("c", { "7001": "2026-06-22T03:01:00.000Z" })], []).notices[0].status).toBe("unacked"); // 他の列車の受領は無関係
  const same = applyServerNotices(st, [sv("a"), sv("b"), sv("c", acked)], ["a", "b"]);
  expect(applyServerNotices(same, [sv("a"), sv("b"), sv("c", acked)], ["a", "b"])).toBe(same); // 変化なしは不変
});

test("区間の通告は時刻表の範囲に掛かる列車のみ、本文の先頭に区間を付記", () => {
  const sec = (id: string, from: string, to: string) => ({
    id, number: 1, target: { type: "section", from, to } as const, kind: { type: "other", title: "運転規制", body: "25 km/h 以下" } as const,
    issuer: "葛城ひなた", issuedAt: "2026-06-22T03:00:00.000Z", acks: {},
  });
  // サンプルの列車は富田浜（8.2 km）〜亀山（34.1 km）
  const st = applyServerNotices(initialState(), [sec("in", "河原田", "四日市"), sec("edge", "名古屋", "富田浜"), sec("x", "名古屋", "不明駅")], []);
  expect(st.notices.map((n) => n.id)).toEqual(["in"]); // 範囲の端で接するだけ・不明な駅の区間は対象外
  expect(st.notices[0].kind).toMatchObject({ body: "河原田〜四日市　25 km/h 以下" });
});

test("存在しない通告の選択は不可", () => {
  const st = initialState();
  expect(reduceTrip(st, { type: "selectNotice", id: "nope" })).toBe(st);
});

// --- 走行フェーズ ---------------------------------------------------------------

test("走行 → 接近 → 停車 → 発車 の遷移と実績の記録", () => {
  let st = initialState();
  expect(reduceTrip(st, { type: "arrive", atSec: 49295 })).toBe(st); // 接近前の停車は無効
  st = reduceTrip(st, { type: "approach" });
  expect(st.phase).toBe("approaching");
  st = reduceTrip(st, { type: "arrive", atSec: 49295 });
  expect(st.phase).toBe("stopped");
  expect(st.actuals).toEqual([{ stationId: "yokkaichi", arrival: 49295, departure: null }]);
  st = reduceTrip(st, { type: "depart", atSec: 49352 });
  expect(st.phase).toBe("running");
  expect(st.actuals).toEqual([{ stationId: "yokkaichi", arrival: 49295, departure: 49352 }]);
});

test("「戻る」による直前の実績記録の取り消し", () => {
  let st = initialState();
  st = reduceTrip(st, { type: "approach" });
  st = reduceTrip(st, { type: "arrive", atSec: 49295 });
  const stopped = st;
  st = reduceTrip(st, { type: "undo" }); // 停車 → 接近、着の記録の消去
  expect(st.phase).toBe("approaching");
  expect(st.actuals).toEqual([]);

  st = reduceTrip(stopped, { type: "depart", atSec: 49352 });
  st = reduceTrip(st, { type: "undo" }); // 発車 → 停車、発の記録のみ消去
  expect(st.phase).toBe("stopped");
  expect(st.actuals).toEqual([{ stationId: "yokkaichi", arrival: 49295, departure: null }]);
});

test("発車した駅はフォーカス駅から除外し、手前で停止中でも再接近は不成立", () => {
  let st: TripState = { ...initialState(), position: { ...initialState().position, kilopost: 13900 } }; // 四日市(14000)の 100 m 手前
  st = reduceTrip(st, { type: "approach" });
  st = reduceTrip(st, { type: "arrive", atSec: 49295 });
  st = reduceTrip(st, { type: "depart", atSec: 49352 });
  expect(st.timetable.stops[focusIndex(st.timetable, 13900, st.actuals)].id).toBe("minami-yokkaichi");
  st = applyPosition(st, { kilopost: 13950, accuracy: 5, updatedAtMs: 1, valid: true });
  expect(st.phase).toBe("running");
  st = reduceTrip(st, { type: "undo" }); // 発車の取り消しで四日市へ復帰
  expect(st.timetable.stops[focusIndex(st.timetable, 13950, st.actuals)].id).toBe("yokkaichi");
});

// --- 位置の更新 -------------------------------------------------------------------

test("位置の更新による停車駅への接近と、浸水域のタグの変化", () => {
  const pos = (kilopost: number, valid = true) => ({ kilopost, accuracy: 5, updatedAtMs: kilopost, valid });
  let st = applyPosition(initialState(), pos(13232));
  expect(st.phase).toBe("running");
  st = applyPosition(st, pos(13600)); // 四日市まで 400 m
  expect(st.phase).toBe("approaching");

  st = applyPosition({ ...initialState(), phase: "stopped" }, pos(13600));
  expect(st.phase).toBe("stopped"); // 停車中は接近へ戻さない

  st = applyPosition(initialState(), pos(20500));
  expect(st.hazard).toBe("inside");
  st = applyPosition(st, pos(19990));
  expect(st.hazard).toBe("inside"); // 境界の幅の内側
});

test("測位不可時のキロ程の据え置きとフォーカス駅の保持", () => {
  const st = applyPosition(initialState(), { kilopost: 0, accuracy: 0, updatedAtMs: 99, valid: false });
  expect(st.position).toEqual({ kilopost: 13232, accuracy: 5, updatedAtMs: 99, valid: false });
  expect(st.phase).toBe("running");
});

// --- 時計 -----------------------------------------------------------------------

test("同期の途絶による端末時計への切り替えと、オフセットの保持", () => {
  let clock = reduceClock(
    { source: "device", offsetMs: 0, lastSyncedAtMs: null },
    { type: "sync", serverNowMs: 1_000_500, deviceNowMs: 1_000_000 },
  );
  expect(clock).toEqual({ source: "server", offsetMs: 500, lastSyncedAtMs: 1_000_000 });
  expect(clockSourceAt(clock, 1_000_000 + CLOCK_STALE_AFTER_MS)).toBe("server");
  expect(clockSourceAt(clock, 1_000_000 + CLOCK_STALE_AFTER_MS + 1)).toBe("device");
  clock = reduceClock(clock, { type: "lost" });
  expect(clock.source).toBe("device");
  expect(clock.offsetMs).toBe(500);
});

// --- 浸水域 ---------------------------------------------------------------------

test("浸水域のタグの境界でのちらつきの防止", () => {
  const zones = sample.master.hazardZones; // 20000〜21000
  expect(nextHazardState("outside", 19990, zones)).toBe("outside");
  expect(nextHazardState("outside", 20000, zones)).toBe("inside");
  expect(nextHazardState("inside", 19990, zones)).toBe("inside"); // 幅の内側
  expect(nextHazardState("inside", 19979, zones)).toBe("outside"); // 幅を超えて離脱
});

test("速度制限標は、現在位置からフォーカス駅までの間の制限を表示", () => {
  const { timetable: tt, master } = initialState();
  const limits = master.speedLimits; // 13500〜13900 m、70 km/h
  expect(upcomingSpeedLimit(tt, limits, 13232)?.kmh).toBe(70); // 手前
  expect(upcomingSpeedLimit(tt, limits, 13700)?.kmh).toBe(70); // 区間の中
  expect(upcomingSpeedLimit(tt, limits, 13950)).toBeNull(); // 通過後
  expect(upcomingSpeedLimit(tt, limits, 15000)).toBeNull(); // 次のフォーカス駅（南四日市）までになし
  // 下り向き（キロ程が減少）でも同様
  const down = { ...tt, kilopostDirection: -1 as const, stops: [...tt.stops].reverse() };
  const downLimits = [{ kind: "restriction" as const, fromKilopost: 14100, toKilopost: 14300, kmh: 45, temporary: false }];
  expect(upcomingSpeedLimit(down, downLimits, 14500)?.kmh).toBe(45); // フォーカス駅は四日市（14000 m）
  expect(upcomingSpeedLimit(down, limits, 14500)).toBeNull(); // 駅の先の制限は非表示
});

test("速度制限標に区間の最高速度は非表示", () => {
  const { timetable: tt } = initialState();
  const onlySection = [{ kind: "section" as const, fromKilopost: 13000, toKilopost: 13900, kmh: 85, temporary: false }];
  expect(upcomingSpeedLimit(tt, onlySection, 13232)).toBeNull();
});

test("ヘッダーの区間速度は、現在位置を含む区間から進行方向へ 2 区間を駅の略称で表示", () => {
  const { timetable: tt, master } = initialState();
  const rows = (k: number) => sectionSpeedRows(tt, master.speedLimits, master.stations, k);
  expect(rows(13232)).toEqual([
    { from: "名", to: "河", kmh: 120 },
    { from: "河", to: "亀", kmh: 95 },
  ]);
  expect(rows(30000)).toEqual([{ from: "河", to: "亀", kmh: 95 }]); // 名〜河 は通過後
  // 下り向き（キロ程が減少）では、区間の端も進行方向の順
  const down = { ...tt, kilopostDirection: -1 as const };
  expect(sectionSpeedRows(down, master.speedLimits, master.stations, 30000)).toEqual([
    { from: "亀", to: "河", kmh: 95 },
    { from: "河", to: "名", kmh: 120 },
  ]);
});

test("菱形の停止位置目標は駅ごとのマスタ、なければ編成両数", () => {
  const { timetable: tt, master } = initialState();
  const yokkaichi = tt.stops[1];
  const minami = tt.stops[2];
  expect(stopTargetLabel(yokkaichi, "上本", 2, master.stopTargets)).toBe("4"); // マスタ（2 両でも 4 に停止）
  expect(stopTargetLabel(yokkaichi, "上本", 4, master.stopTargets)).toBe("4"); // マスタにない両数 → 両数
  expect(stopTargetLabel(minami, "下本", 2, master.stopTargets)).toBe("2"); // マスタにない駅 → 両数
  const byTrack = [{ stationId: "yokkaichi", track: "下本", carCount: 2, target: "6" }];
  expect(stopTargetLabel(yokkaichi, "下本", 2, byTrack)).toBe("6"); // 着線の限定
  expect(stopTargetLabel(yokkaichi, "上本", 2, byTrack)).toBe("2");
  const byDir = [{ stationId: "yokkaichi", direction: -1 as const, carCount: 4, target: "6" }];
  expect(stopTargetLabel(yokkaichi, "上本", 4, byDir, -1)).toBe("6"); // 方向の限定（上り）
  expect(stopTargetLabel(yokkaichi, "上本", 4, byDir, 1)).toBe("4"); // 下りは対象外 → 両数
});

// --- 座標 → キロ程 -----------------------------------------------------------

test("座標からキロ程への変換（最寄りの区間に射影して内分。端は外へ延長、遠ければ測位不可）", () => {
  // 実際の WayPoint に近い形: z が増える向きに駅が並列（湊川桜宮 3300 m、磯上公園 4100 m、東元町 5200 m）
  const anchors = [
    { kilopost: 4100, x: -1587, z: -597 },
    { kilopost: 3300, x: -1630, z: -1428 }, // 順不同で可
    { kilopost: 5200, x: -1558, z: 480 },
  ];
  const mid = kilopostFromPos(anchors, (-1630 + -1587) / 2, (-1428 + -597) / 2)!;
  expect(mid.kilopost).toBe(3700);
  expect(mid.offset).toBeLessThan(1);
  expect(kilopostFromPos(anchors, -1630, -1428)!.kilopost).toBe(3300);
  expect(kilopostFromPos(anchors, -1630 - 4, -1428 - 400)!.kilopost).toBeLessThan(3300); // 手前の端の外（車庫）
  expect(kilopostFromPos(anchors, -1400, -1000)).toBe(null); // 線路から 200 m の離隔
  expect(kilopostFromPos([anchors[0]], -1587, -597)).toBe(null); // 基準点が 1 つでは決定不可
});

test("いまから: 現在時刻以降の始発を発時刻の順に。発時刻なしと発車済みは除外、24 時超は 0 時以降の発", () => {
  const t = (key: string, departure: number | null) => ({ key, departure });
  const trains = [t("a", 36000), t("b", 30000), t("c", null), t("d", 33000), t("e", 88200)];
  expect(departingAfter(trains, 32000).map((x) => x.key)).toEqual(["d", "a", "e"]);
  // 0 時 30 分: 24 時 30 分（88200）発は 0 時 30 分発として先頭、日中の列車はその後
  expect(departingAfter(trains, 1800).map((x) => x.key)).toEqual(["e", "b", "d", "a"]);
});

test("発車予告のチャイム: 停車中、発時刻の 20 秒前から発時刻までのみ対象。走行中・終着は対象外", () => {
  const stop = (id: string, departure: number | null) => ({ id, departure }) as StopTime;
  const tt = { stops: [stop("a", 36000), stop("b", null)] } as unknown as Parameters<typeof departureChimeStopId>[0];
  expect(departureChimeStopId(tt, "stopped", 0, 35979)).toBeNull();
  expect(departureChimeStopId(tt, "stopped", 0, 35980)).toBe("a");
  expect(departureChimeStopId(tt, "stopped", 0, 36000)).toBe("a");
  expect(departureChimeStopId(tt, "stopped", 0, 36001)).toBeNull();
  expect(departureChimeStopId(tt, "running", 0, 35990)).toBeNull();
  expect(departureChimeStopId(tt, "stopped", 1, 35990)).toBeNull();
});

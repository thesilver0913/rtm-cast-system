// コア関数のテスト。Node 22.18 以上なら追加の設定なしで実行できる:
//   npm test
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  clockSourceAt,
  CLOCK_STALE_AFTER_MS,
  displayedTrack,
  distanceToFocus,
  focusIndex,
  formatClockHMS,
  kilopostFromPos,
  secondsOfDayAt,
  formatClockParts,
  formatKilopost,
  formatSegment,
  formatStripTime,
  hasPendingChange,
  isApproaching,
  nextHazardState,
  segmentSeconds,
  sectionSpeedRows,
  sortNotices,
  stopTargetLabel,
  upcomingSpeedLimit,
  validateTimetable,
} from "./derive.ts";
import { applyPosition, reduceClock, reduceTrip } from "./reduce.ts";
import type { StopTime, TripState } from "./types.ts";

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

test("実績の時刻は日本時間の 0 時からの秒", () => {
  expect(secondsOfDayAt(Date.UTC(2026, 5, 22, 4, 8, 3, 900))).toBe(13 * 3600 + 8 * 60 + 3);
  expect(secondsOfDayAt(Date.UTC(2026, 5, 21, 15, 0, 5))).toBe(5); // 0:00:05 JST
});

// --- 時刻表 -----------------------------------------------------------------

test("駅間時分は画面の値と一致する", () => {
  const s = sample.timetable.stops as StopTime[];
  expect(segmentSeconds(s[0], s[1])).toBe(255); // 富田浜(通過) → 四日市: 4 15
  expect(segmentSeconds(s[1], s[2])).toBe(180); // 四日市 → 南四日市: 3 00
  expect(segmentSeconds(s[2], s[3])).toBe(195); // 南四日市 → 河原田: 3 15
  expect(segmentSeconds(s[3], s[4])).toBe(195); // 河原田 → 河曲: 3 15
});

test("サンプルの時刻表は検証を通る", () => {
  expect(validateTimetable(sample.timetable.stops)).toEqual([]);
});

test("参考画像の時刻（四日市の発 .46 30）は時刻の逆転として検出される", () => {
  const stops: StopTime[] = JSON.parse(JSON.stringify(sample.timetable.stops));
  stops[1].departure = 49590; // 13:46:30。次駅の着 13:45:30 より遅い
  const codes = validateTimetable(stops).map((i) => i.code);
  expect(codes.includes("time-reversal")).toBeTruthy();
});

// --- フォーカス駅 -------------------------------------------------------------

test("フォーカス駅は現在位置より先の最初の停車駅（通過駅は飛ばす）", () => {
  const tt = sample.timetable;
  expect(tt.stops[focusIndex(tt, 13232)].id).toBe("yokkaichi");
  expect(tt.stops[focusIndex(tt, 5000)].id).toBe("yokkaichi"); // 富田浜(通過)の手前でも四日市
  expect(focusIndex(tt, 40000)).toBe(-1); // 終着を過ぎた
});

test("駅接近の判定", () => {
  const tt = sample.timetable;
  expect(distanceToFocus(tt, 13232)).toBe(768);
  expect(isApproaching(tt, 13232)).toBe(false);
  expect(isApproaching(tt, 13600)).toBe(true);
});

test("キロ程が減る方向の路線でもフォーカス駅を求められる", () => {
  const tt = { ...sample.timetable, kilopostDirection: -1, stops: [...sample.timetable.stops].reverse() };
  // キロ程が減る方向では、20000 m より小さいキロ程の駅が「先」。最初の停車駅は南四日市(16800)
  expect(tt.stops[focusIndex(tt, 20000)].id).toBe("minami-yokkaichi");
  expect(tt.stops[focusIndex(tt, 26000)].id).toBe("kawarada"); // 24300 が先
});

// --- 着線と通告 -----------------------------------------------------------------

test("通告を選択しない限り、着線はダイヤの値のまま", () => {
  const st = initialState();
  const yokkaichi = st.timetable.stops[1];
  expect(displayedTrack(yokkaichi, st.notices, null)).toEqual({
    track: "上本",
    highlighted: false,
    noticeId: null,
  });
  expect(hasPendingChange(yokkaichi, st.notices)).toBe(true);
});

test("通告を選択すると、その駅の着線が通告の値でハイライトされる", () => {
  const st = reduceTrip(initialState(), { type: "selectNotice", id: "n-2001" });
  const yokkaichi = st.timetable.stops[1];
  expect(displayedTrack(yokkaichi, st.notices, st.selectedNoticeId)).toEqual({
    track: "下本",
    highlighted: true,
    noticeId: "n-2001",
  });
  // 他の駅には影響しない
  const kawarada = st.timetable.stops[3];
  expect(displayedTrack(kawarada, st.notices, st.selectedNoticeId).highlighted).toBe(false);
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

test("通告の受領は 未受領 → 送信中 → 受領済 の順にだけ進む", () => {
  let st = initialState();
  st = reduceTrip(st, { type: "ackConfirmed", id: "n-2001" }); // 順序違いは無視
  expect(st.notices[0].status).toBe("unacked");
  st = reduceTrip(st, { type: "ackNotice", id: "n-2001" });
  expect(st.notices[0].status).toBe("acking");
  st = reduceTrip(st, { type: "ackConfirmed", id: "n-2001" });
  expect(st.notices[0].status).toBe("acked");
});

test("存在しない通告は選択できない", () => {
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

test("「戻る」は直前の実績記録を取り消す", () => {
  let st = initialState();
  st = reduceTrip(st, { type: "approach" });
  st = reduceTrip(st, { type: "arrive", atSec: 49295 });
  const stopped = st;
  st = reduceTrip(st, { type: "undo" }); // 停車 → 接近、着の記録が消える
  expect(st.phase).toBe("approaching");
  expect(st.actuals).toEqual([]);

  st = reduceTrip(stopped, { type: "depart", atSec: 49352 });
  st = reduceTrip(st, { type: "undo" }); // 発車 → 停車、発の記録だけ消える
  expect(st.phase).toBe("stopped");
  expect(st.actuals).toEqual([{ stationId: "yokkaichi", arrival: 49295, departure: null }]);
});

test("発車した駅はフォーカス駅から外れ、手前で停まっていても再び接近にならない", () => {
  let st: TripState = { ...initialState(), position: { ...initialState().position, kilopost: 13900 } }; // 四日市(14000)の 100 m 手前
  st = reduceTrip(st, { type: "approach" });
  st = reduceTrip(st, { type: "arrive", atSec: 49295 });
  st = reduceTrip(st, { type: "depart", atSec: 49352 });
  expect(st.timetable.stops[focusIndex(st.timetable, 13900, st.actuals)].id).toBe("minami-yokkaichi");
  st = applyPosition(st, { kilopost: 13950, accuracy: 5, updatedAtMs: 1, valid: true });
  expect(st.phase).toBe("running");
  st = reduceTrip(st, { type: "undo" }); // 発車を取り消すと四日市に戻る
  expect(st.timetable.stops[focusIndex(st.timetable, 13950, st.actuals)].id).toBe("yokkaichi");
});

// --- 位置の更新 -------------------------------------------------------------------

test("位置の更新で、停車駅に近づくと接近になり、浸水域のタグも変わる", () => {
  const pos = (kilopost: number, valid = true) => ({ kilopost, accuracy: 5, updatedAtMs: kilopost, valid });
  let st = applyPosition(initialState(), pos(13232));
  expect(st.phase).toBe("running");
  st = applyPosition(st, pos(13600)); // 四日市まで 400 m
  expect(st.phase).toBe("approaching");

  st = applyPosition({ ...initialState(), phase: "stopped" }, pos(13600));
  expect(st.phase).toBe("stopped"); // 停車中は接近に戻さない

  st = applyPosition(initialState(), pos(20500));
  expect(st.hazard).toBe("inside");
  st = applyPosition(st, pos(19990));
  expect(st.hazard).toBe("inside"); // 境界の幅の内側
});

test("測位不可のときはキロ程を据え置き、フォーカス駅を保持する", () => {
  const st = applyPosition(initialState(), { kilopost: 0, accuracy: 0, updatedAtMs: 99, valid: false });
  expect(st.position).toEqual({ kilopost: 13232, accuracy: 5, updatedAtMs: 99, valid: false });
  expect(st.phase).toBe("running");
});

// --- 時計 -----------------------------------------------------------------------

test("時計は同期が途絶えると端末時計へ切り替わり、オフセットは保持される", () => {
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

test("浸水域のタグは境界でちらつかない", () => {
  const zones = sample.master.hazardZones; // 20000〜21000
  expect(nextHazardState("outside", 19990, zones)).toBe("outside");
  expect(nextHazardState("outside", 20000, zones)).toBe("inside");
  expect(nextHazardState("inside", 19990, zones)).toBe("inside"); // 幅の内側
  expect(nextHazardState("inside", 19979, zones)).toBe("outside"); // 幅を超えて離れた
});

test("速度制限標は、現在位置からフォーカス駅までの間にかかる制限を出す", () => {
  const { timetable: tt, master } = initialState();
  const limits = master.speedLimits; // 13500〜13900 m、70 km/h
  expect(upcomingSpeedLimit(tt, limits, 13232)?.kmh).toBe(70); // 手前
  expect(upcomingSpeedLimit(tt, limits, 13700)?.kmh).toBe(70); // 区間の中
  expect(upcomingSpeedLimit(tt, limits, 13950)).toBeNull(); // 通り過ぎた
  expect(upcomingSpeedLimit(tt, limits, 15000)).toBeNull(); // 次のフォーカス駅（南四日市）までにはない
  // 下り向き（キロ程が減る）でも同じ
  const down = { ...tt, kilopostDirection: -1 as const, stops: [...tt.stops].reverse() };
  const downLimits = [{ kind: "restriction" as const, fromKilopost: 14100, toKilopost: 14300, kmh: 45, temporary: false }];
  expect(upcomingSpeedLimit(down, downLimits, 14500)?.kmh).toBe(45); // フォーカス駅は四日市（14000 m）
  expect(upcomingSpeedLimit(down, limits, 14500)).toBeNull(); // 駅の先の制限は出さない
});

test("速度制限標には区間の最高速度を出さない", () => {
  const { timetable: tt } = initialState();
  const onlySection = [{ kind: "section" as const, fromKilopost: 13000, toKilopost: 13900, kmh: 85, temporary: false }];
  expect(upcomingSpeedLimit(tt, onlySection, 13232)).toBeNull();
});

test("ヘッダーの区間速度は、現在位置を含む区間から進行方向へ 2 区間を駅の略称で出す", () => {
  const { timetable: tt, master } = initialState();
  const rows = (k: number) => sectionSpeedRows(tt, master.speedLimits, master.stations, k);
  expect(rows(13232)).toEqual([
    { from: "名", to: "河", kmh: 120 },
    { from: "河", to: "亀", kmh: 95 },
  ]);
  expect(rows(30000)).toEqual([{ from: "河", to: "亀", kmh: 95 }]); // 名〜河 は通り過ぎた
  // 下り向き（キロ程が減る）では、区間の端も進行方向の順になる
  const down = { ...tt, kilopostDirection: -1 as const };
  expect(sectionSpeedRows(down, master.speedLimits, master.stations, 30000)).toEqual([
    { from: "亀", to: "河", kmh: 95 },
    { from: "河", to: "名", kmh: 120 },
  ]);
});

test("菱形の停止位置目標は、駅ごとのマスタを使い、なければ編成両数を出す", () => {
  const { timetable: tt, master } = initialState();
  const yokkaichi = tt.stops[1];
  const minami = tt.stops[2];
  expect(stopTargetLabel(yokkaichi, "上本", 2, master.stopTargets)).toBe("4"); // マスタ（2 両でも 4 に停める）
  expect(stopTargetLabel(yokkaichi, "上本", 4, master.stopTargets)).toBe("4"); // マスタにない両数 → 両数
  expect(stopTargetLabel(minami, "下本", 2, master.stopTargets)).toBe("2"); // マスタにない駅 → 両数
  const byTrack = [{ stationId: "yokkaichi", track: "下本", carCount: 2, target: "6" }];
  expect(stopTargetLabel(yokkaichi, "下本", 2, byTrack)).toBe("6"); // 着線を限ったもの
  expect(stopTargetLabel(yokkaichi, "上本", 2, byTrack)).toBe("2");
});

// --- 座標 → キロ程 -----------------------------------------------------------

test("座標をキロ程にする（最も近い区間に射影して内分。端は外へ延ばし、遠ければ測位不可）", () => {
  // 実際の WayPoint に近い形: z が増える向きに駅が並ぶ（湊川桜宮 3300 m、磯上公園 4100 m、東元町 5200 m）
  const anchors = [
    { kilopost: 4100, x: -1587, z: -597 },
    { kilopost: 3300, x: -1630, z: -1428 }, // 順不同でもよい
    { kilopost: 5200, x: -1558, z: 480 },
  ];
  const mid = kilopostFromPos(anchors, (-1630 + -1587) / 2, (-1428 + -597) / 2)!;
  expect(mid.kilopost).toBe(3700);
  expect(mid.offset).toBeLessThan(1);
  expect(kilopostFromPos(anchors, -1630, -1428)!.kilopost).toBe(3300);
  expect(kilopostFromPos(anchors, -1630 - 4, -1428 - 400)!.kilopost).toBeLessThan(3300); // 手前の端の外（車庫）
  expect(kilopostFromPos(anchors, -1400, -1000)).toBe(null); // 線路から 200 m 離れている
  expect(kilopostFromPos([anchors[0]], -1587, -597)).toBe(null); // 基準点が 1 つでは決められない
});

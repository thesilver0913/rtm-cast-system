// .oud2 パーサーと変換のテスト。実データ（data/master/nanboku_202604_E3.oud2）に対して確認する。
//   npm test
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { buildStationMasters, listTrains, toTimetable } from "./convert.ts";
import { parseEkiJikoku, parseOud2Line, parseOud2StopEntry, parseOud2Time, parseOud2Tree } from "./parse.ts";
import { fillKiloposts, parseKilopostsCsv } from "../master-source.ts";
import { tripFromOud2 } from "./trip.ts";

const text = readFileSync(new URL("../../../../data/master/nanboku_202604_E3.oud2", import.meta.url), "utf8");
const line = parseOud2Line(text);
const KITEN = 4 * 3600;

// --- 時刻 ---------------------------------------------------------------------

test("時刻の桁数の違いを揃える（先頭の 0 が落ちた 3 桁・5 桁を含む）", () => {
  expect(parseOud2Time("1930", KITEN)).toBe(19 * 3600 + 30 * 60);
  expect(parseOud2Time("195910", KITEN)).toBe(19 * 3600 + 59 * 60 + 10);
  expect(parseOud2Time("530", KITEN)).toBe(5 * 3600 + 30 * 60); // 5:30
  expect(parseOud2Time("50730", KITEN)).toBe(5 * 3600 + 7 * 60 + 30); // 5:07:30
  expect(parseOud2Time("abc", KITEN)).toBe(null);
  expect(parseOud2Time("1275", KITEN)).toBe(null); // 75 分
});

test("起点時刻（4:00）より前の時刻は翌日として 24 時間を足す", () => {
  expect(parseOud2Time("0010", KITEN)).toBe(24 * 3600 + 10 * 60); // 24:10
  expect(parseOud2Time("005", KITEN)).toBe(24 * 3600 + 5 * 60); // 0:05 → 24:05
  expect(parseOud2Time("0400", KITEN)).toBe(4 * 3600);
});

// --- 1 駅分と 1 列車分 -----------------------------------------------------------

test("1 駅分の書式", () => {
  expect(parseOud2StopEntry("1;2000/2001$2", KITEN)).toEqual({
    mode: "stop",
    arrival: 72000,
    departure: 72060,
    trackIndex: 2,
  });
  expect(parseOud2StopEntry("2$1", KITEN)).toEqual({ mode: "pass", arrival: null, departure: null, trackIndex: 1 });
  expect(parseOud2StopEntry("1;202830/$2", KITEN)?.departure).toEqual(null); // 終点は着だけ
  expect(parseOud2StopEntry("", KITEN)).toBe(null);
});

test("時刻が 1 つだけの停車駅は、起点なら発、終点なら着になる", () => {
  const e = parseEkiJikoku("1;1930$0,1;1931/1932$0,1;1940$0", "down", 3, KITEN);
  expect(e[0].arrival).toBe(null);
  expect(e[0].departure).toBe(19 * 3600 + 30 * 60);
  expect(e[2].arrival).toBe(19 * 3600 + 40 * 60);
  expect(e[2].departure).toBe(null);
});

test("上りの時刻は路線の末尾の駅から数えた順なので、駅順に直す", () => {
  const e = parseEkiJikoku("1;1930$0,1;1931$0", "up", 4, KITEN);
  expect(e[3].mode).toBe("stop"); // 先頭の要素 → 最後の駅
  expect(e[2].mode).toBe("stop");
  expect(e[0].mode).toBe("none");
});

test("木構造の読み取り（BOM・CRLF）", () => {
  const t = parseOud2Tree("﻿FileType=X\r\nRosen.\r\nRosenmei=テスト\r\nEki.\r\nEkimei=A\r\n.\r\n.\r\n");
  expect(t.children[0].props["Rosenmei"]).toBe("テスト");
  expect(t.children[0].children[0].props["Ekimei"]).toBe("A");
});

// --- 実データ -------------------------------------------------------------------

test("路線の概要", () => {
  expect(line.name).toBe("伯方市営地下鉄南北線");
  expect(line.kitenSec).toBe(KITEN);
  expect(line.stations.length).toBe(32);
  expect(line.trainTypes.length).toBe(14);
  expect(line.diagrams.map((d) => [d.name, d.trains.length])).toEqual([
    ["南北線減便ダイヤ", 78],
    ["115年4月変更ダイヤ", 191],
    ["5月変更下電変更S特ツーマン", 199],
  ]);
  expect(line.stations[0].name).toBe("北湊中央");
  expect(line.stations[10].tracks.map((t) => t.name)).toEqual(["上本", "下本"]); // 東元町
});

test("列車 7001 の一覧と時刻表", () => {
  const first = listTrains(line, 0)[0];
  expect(first.number).toBe("7001");
  expect(first.direction).toBe("down");
  expect(first.typeName).toBe("急行");
  expect(first.origin).toBe("桜宮引上");
  expect(first.destination).toBe("学園都市");
  expect(first.canceled).toBe(true);

  const { timetable, kilopostIsPlaceholder } = toTimetable(line, 0, 0);
  expect(kilopostIsPlaceholder).toBe(true);
  const [origin, second] = timetable.stops;
  expect([origin.station, origin.kind, origin.arrival, origin.departure, origin.plannedTrack]).toEqual(["桜宮引上", "stop", null, 19 * 3600 + 59 * 60 + 10, "Y線"]);
  // 20:00 着 / 20:01 発、番線の添字 2 → 3番線
  expect([second.station, second.arrival, second.departure, second.plannedTrack, second.platform]).toEqual(["湊川桜宮", 72000, 72060, "3番線", 3]);
  const last = timetable.stops.at(-1)!;
  expect([last.station, last.arrival, last.departure]).toEqual(["学園都市", 73710, null]);
});

test("通過駅は着を持たず、通過時刻が発に入る", () => {
  const { timetable } = toTimetable(line, 0, 0);
  const pass = timetable.stops.find((s) => s.station === "磯上公園")!;
  expect(pass.kind).toBe("pass");
  expect(pass.arrival).toBe(null);
  expect(pass.departure).toBe(72125); // 20:02:05
});

test("上り列車は進行順（駅順の逆）に並び、キロ程が減る方向になる", () => {
  const i = line.diagrams[1].trains.findIndex((t) => t.direction === "up" && t.entries.some((e) => e.mode === "stop"));
  const { timetable, summary } = toTimetable(line, 1, i);
  expect(summary.direction).toBe("up");
  expect(timetable.kilopostDirection).toBe(-1);
  const kps = timetable.stops.map((s) => s.kilopost);
  expect(kps).toEqual([...kps].sort((a, b) => b - a)); // 単調に減る
});

test("日をまたぐ列車は 24 時超の秒になり、時刻が逆転しない", () => {
  const dia = 1;
  const idx = line.diagrams[dia].trains.findIndex((t) => t.entries.some((e) => (e.arrival ?? 0) > 86400));
  expect(idx >= 0).toBeTruthy();
  const { timetable, issues } = toTimetable(line, dia, idx);
  expect(timetable.stops.some((s) => (s.arrival ?? s.departure ?? 0) > 86400)).toBeTruthy();
  expect(issues.filter((x) => x.code === "time-reversal").length).toBe(0);
});

test("全ダイヤの全列車を変換しても、時刻の逆転や着発の矛盾は出ない", () => {
  const codes = new Set<string>();
  let converted = 0;
  line.diagrams.forEach((d, di) =>
    d.trains.forEach((t, ti) => {
      if (!t.entries.some((e) => e.mode === "stop" || e.mode === "pass")) return;
      converted++;
      for (const issue of toTimetable(line, di, ti).issues) codes.add(issue.code);
    }),
  );
  expect(converted).toBe(421);
  // 実データには「停車なのに時刻がない」駅がある（列車 9991 の桜宮車庫）。これだけは許す
  expect([...codes].filter((c) => c !== "stop-missing-arrival")).toEqual([]);
});

test("キロ程を渡すと仮の印が消える", () => {
  const stops = toTimetable(line, 0, 0).timetable.stops.map((s) => s.station);
  const kiloposts = Object.fromEntries(stops.map((n, i) => [n, 1000 + i * 1500]));
  const r = toTimetable(line, 0, 0, { kiloposts });
  expect(r.kilopostIsPlaceholder).toBe(false);
  expect(r.timetable.stops[1].kilopost).toBe(2500);
});

test("駅マスタ", () => {
  const m = buildStationMasters(line);
  expect(m.length).toBe(32);
  expect([m[0].id, m[0].name, m[0].short]).toEqual(["北湊中央", "北湊中央", "北"]);
});

// --- 実マスタからの TripState ---------------------------------------------------

test("kiloposts.csv を読み、空のキロ程は入れない", () => {
  const k = parseKilopostsCsv("\uFEFF駅名,キロ程(m)\r\nA,\r\nB,-300\r\nC,0\r\n");
  expect(k).toEqual({ B: -300, C: 0 });
});

test("キロ程のない駅は、前後の駅から駅順で直線に補い、端は隣の間隔で延ばす", () => {
  const { kiloposts, estimated } = fillKiloposts(["A", "B", "C", "D", "E"], { B: 0, D: 1000, E: 1600 });
  expect(kiloposts).toEqual({ A: -500, B: 0, C: 500, D: 1000, E: 1600 });
  expect(estimated).toEqual(["A", "C"]);
});

test("実マスタから列車を選んで TripState を作る", () => {
  const csv = readFileSync(new URL("../../../../static/master/kiloposts.csv", import.meta.url), "utf8");
  const trip = tripFromOud2(text, csv, { trainNo: "7007" });
  expect(trip.state.train.trainNo).toBe("7007");
  expect(trip.state.train.destination).toBe("学園都市");
  expect(trip.estimated).toContain("北湊中央"); // CSV でキロ程が空
  // キロ程が空の点は外すが、始発の北湊中央は残す
  const names = trip.state.timetable.stops.map((s) => s.station);
  expect(names[0]).toBe("北湊中央");
  for (const n of ["HS-30", "桜宮車庫", "桃川車庫", "千代田ZT"]) expect(names).not.toContain(n);
  expect(trip.hidden).toContain("HS-30");
  // 進行順にキロ程が増え（下り）、時刻表の警告がない
  const ks = trip.state.timetable.stops.map((s) => s.kilopost);
  expect(ks).toEqual([...ks].sort((a, b) => a - b));
  expect(trip.issues).toEqual([]);
});

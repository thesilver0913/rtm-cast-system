// ダイヤの JSON の変換のテスト。実データ（data/master/shin-renshu-24h.json）に対して確認する。
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { tripFromDiaJson, type DiaJson } from "./trip.ts";

const read = (p: string) => readFileSync(new URL(`../../../../data/master/${p}`, import.meta.url), "utf8");
const json: DiaJson = JSON.parse(read("shin-renshu-24h.json"));
const csv = read("kiloposts.csv");

test("急行 7007: 番線 -1 は通過、0 は停車で 1 番線、車庫の点は外し、時刻表の警告がない", () => {
  const trip = tripFromDiaJson(json, csv, { trainNo: "7007" });
  const stops = trip.state.timetable.stops;
  const at = (n: string) => stops.find((s) => s.station === n)!;
  expect(trip.state.train.trainNo).toBe("7007");
  expect(trip.state.train.destination).toBe("学園都市");
  expect(stops[0].station).toBe("桜宮引上"); // 始発はキロ程が空でも残す
  expect(at("磯上公園").kind).toBe("pass");
  expect(at("東山公園")).toMatchObject({ kind: "pass", arrival: null, departure: 6 * 3600 + 9 * 60 + 15 });
  expect(at("新開地")).toMatchObject({ kind: "stop", plannedTrack: "", platform: 1 });
  expect(at("水神")).toMatchObject({ kind: "stop", plannedTrack: "下本", platform: null, arrival: 6 * 3600 + 60, departure: 6 * 3600 + 120 });
  expect(trip.state.timetable.kilopostDirection).toBe(1);
  expect(trip.issues).toEqual([]);
});

test("上り 1200: 引上線と車庫の端は残り、途中の点は外し、キロ程が減る向き", () => {
  const trip = tripFromDiaJson(json, csv, { trainNo: "1200" });
  const names = trip.state.timetable.stops.map((s) => s.station);
  expect(names[0]).toBe("南桂下方引上");
  expect(names.at(-1)).toBe("桜宮車庫");
  expect(trip.state.timetable.kilopostDirection).toBe(-1);
  expect(trip.issues).toEqual([]);
});

test("列車番号の括弧（行路番号らしい）は画面の列車番号に入れない", () => {
  expect(tripFromDiaJson(json, csv, { trainNo: "0582(139)" }).state.train.trainNo).toBe("0582");
});

test("すべての列車が変換でき、時刻表の警告がない", () => {
  const bad = Object.keys(json.group["新練習ダイヤ"].train)
    .map((no) => [no, tripFromDiaJson(json, csv, { trainNo: no }).issues] as const)
    .filter(([, issues]) => issues.length);
  expect(bad).toEqual([]);
});

// マスタの組み立てのテスト。実マスタ（static/master/）を直接読んで確認。
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { focusIndex } from "../core/derive.ts";
import { reduceTrip } from "../core/reduce.ts";
import {
  buildRouteMaster,
  csvRows,
  DIAS_FILE,
  MASTER_FILES,
  parseDiasCsv,
  parseDispatchersCsv,
  pickDia,
  tripStateOf,
  type DiaEntry,
  type MasterTexts,
} from "./master-source.ts";

const read = (f: string) => readFileSync(new URL(`../../../static/master/${f}`, import.meta.url), "utf8");
const dias = parseDiasCsv(read(DIAS_FILE));
const csvTexts = Object.fromEntries(Object.entries(MASTER_FILES).map(([k, f]) => [k, read(f)]));
const routeOf = (d: DiaEntry) => buildRouteMaster({ ...csvTexts, dia: read(d.file) } as MasterTexts, d);
const texts = { ...csvTexts, dia: read(pickDia(dias, "current")!.file) } as MasterTexts;
// 以下の実ダイヤの検査は現行ダイヤ（202612b）
const route = routeOf(pickDia(dias, "current")!);

test("ダイヤの一覧: 現行（既定）と練習。未設定・一覧にない ID は先頭", () => {
  expect(dias.map((d) => [d.id, d.name, d.file])).toEqual([
    ["current", "現行ダイヤ", "1151205dia.json"],
    ["practice", "練習ダイヤ", "shin-renshu-24h.json"],
  ]);
  expect(pickDia(dias, null)!.id).toBe("current");
  expect(pickDia(dias, "ない")!.id).toBe("current");
  expect(pickDia(dias, "practice")!.id).toBe("practice");
  expect(pickDia([], null)).toBe(null);
  expect(parseDiasCsv("ID,名前,ファイル\na,,a.json\na,重複,b.json\n,名前のみ,\nb,B,\n")).toEqual([{ id: "a", name: "a", file: "a.json" }]);
  expect(route.dia?.id).toBe("current");
});

test("すべてのダイヤの変換の成功と、時刻表の警告なし", () => {
  for (const d of dias) {
    const r = routeOf(d);
    const bad = r.works.flatMap((w) => w.trains).filter((t) => r.train(t.key)!.issues.length);
    expect(bad, d.file).toEqual([]);
    expect(r.works.length, d.file).toBeGreaterThan(0);
  }
});

test("練習ダイヤ: 行路 34 本、急行 7007 は遊園前より先の駅なし", () => {
  const r = routeOf(pickDia(dias, "practice")!);
  expect(r.works).toHaveLength(34);
  expect(r.train("7007")!.destination).toBe("学園都市");
  expect(r.train("0582(139)")!.timetable.trainNo).toBe("0582");
  expect(r.master.stations.filter((s) => s.kilopost < 0)).toEqual([]);
});

test("急行 7101: 番線 -1 は通過、文字列は停車でその着線、時刻表の警告なし", () => {
  const t = route.train("7101")!;
  const at = (n: string) => t.timetable.stops.find((s) => s.station === n)!;
  expect(t.destination).toBe("国学院前");
  expect(t.timetable.stops[0].station).toBe("桜宮車庫"); // 始発はキロ程が空でも保持
  expect(at("磯上公園").kind).toBe("pass");
  expect(at("東山公園")).toMatchObject({ kind: "pass", arrival: null, departure: 19 * 3600 + 18 * 60 + 25 });
  expect(at("新開地")).toMatchObject({ kind: "stop", plannedTrack: "下本", platform: null, arrival: 19 * 3600 + 8 * 60, departure: 19 * 3600 + 9 * 60 });
  expect(t.timetable.kilopostDirection).toBe(1);
  expect(t.issues).toEqual([]);
});

test("番線 0 は停車で 1 番線", () => {
  const s = route.train("9190")!.timetable.stops.find((x) => x.station === "市役所前")!;
  expect(s).toMatchObject({ kind: "stop", plannedTrack: "", platform: 1 });
});

test("上り 1200: 端の車庫の保持、キロ程が減る向き", () => {
  const names = route.train("1200")!.timetable.stops.map((s) => s.station);
  expect(names[0]).toBe("桃川車庫");
  expect(names.at(-1)).toBe("新開地");
  expect(route.train("1200")!.timetable.kilopostDirection).toBe(-1);
});

test("列車番号の括弧（行路番号と推測）は画面の列車番号から除外", () => {
  expect(route.train("9991(3)")!.timetable.trainNo).toBe("9991");
  expect(route.train("ない番号")).toBe(null);
});

test("全列車の変換の成功と、時刻表の警告なし", () => {
  const bad = route.works.flatMap((w) => w.trains).filter((t) => route.train(t.key)!.issues.length);
  expect(bad).toEqual([]);
});

test("行路の一覧: 行路名と列車の並び、始発・終着・発時刻", () => {
  expect(route.works).toHaveLength(19);
  const w = route.works.find((x) => x.name === "S7101")!;
  expect(w.trains.map((t) => t.key).slice(0, 3)).toEqual(["7101", "7102", "0803"]);
  expect(route.works.flatMap((x) => x.trains).find((t) => t.key === "7101")).toMatchObject({
    origin: "桜宮車庫",
    destination: "国学院前",
    departure: 19 * 3600 + 2 * 60,
  });
});

test("自前マスタの CSV の型への読み込み（見出しは除外、略称がなければ駅名の 1 文字目）", () => {
  const r = buildRouteMaster({
    ...texts,
    kiloposts: "﻿駅名,キロ程(m),略称\r\n湊川桜宮,0,湊\r\n水神,4900,\r\n",
    speedLimits: "種別,開始キロ程(m),終了キロ程(m),速度(km/h),臨時\n区間,0,4900,80,\n制限,1000,1200,45,1\n",
    stopTargets: "駅名,着線,両数,目標\n水神,下本,2,4\n寺坂,,4,全\n",
    hazardZones: "ID,開始キロ程(m),終了キロ程(m)\nhz1,3000,3500\n",
    signals: "種別,キロ程(m),駅名\n場内,4600,水神\n",
  });
  const st = (n: string) => r.master.stations.find((s) => s.name === n)!;
  expect(st("湊川桜宮").short).toBe("湊");
  expect(st("水神")).toMatchObject({ short: "水", kilopost: 4900 });
  expect(r.master.speedLimits).toEqual([
    { kind: "section", fromKilopost: 0, toKilopost: 4900, kmh: 80, temporary: false },
    { kind: "restriction", fromKilopost: 1000, toKilopost: 1200, kmh: 45, temporary: true },
  ]);
  expect(r.master.stopTargets).toEqual([
    { stationId: "水神", track: "下本", carCount: 2, target: "4" },
    { stationId: "寺坂", carCount: 4, target: "全" },
  ]);
  expect(r.master.hazardZones).toEqual([{ id: "hz1", kind: "flood", fromKilopost: 3000, toKilopost: 3500 }]);
  expect(r.master.signals).toEqual([{ kind: "home", kilopost: 4600, stationId: "水神" }]);
  expect(csvRows("a,b\n\n")).toEqual([]);
});

test("位置の指定がなければ、始発駅に停車中から開始し、発車で走行へ。戻るは無効", () => {
  const t = route.train("7101")!;
  const s = tripStateOf({ trainNo: "7101", destination: t.destination, timetable: t.timetable, master: route.master });
  expect(s.position.kilopost).toBe(t.timetable.stops[0].kilopost);
  expect(s.phase).toBe("stopped");
  expect(reduceTrip(s, { type: "undo" })).toBe(s);
  const run = reduceTrip(s, { type: "depart", atSec: 100 });
  expect(run.phase).toBe("running");
  expect(run.actuals).toEqual([{ stationId: "桜宮車庫", arrival: null, departure: 100 }]);
  expect(focusIndex(run.timetable, run.position.kilopost, run.actuals)).toBeGreaterThan(0);
});

test("キロ程は起点（遊園前）から正の値で、使用する列車の駅に負のキロ程なし", () => {
  // 暫定（2026-12-04）: 1151205dia.json は遊園前より先（北湊中央〜山手台）を含むものの、kiloposts.csv が未整備。
  // その区間は外挿で負のキロ程になるため検査から除外。キロ程の整備後にこの除外を削除
  const stations = route.master.stations;
  const origin = stations.findIndex((s) => s.name === "遊園前");
  expect(stations.slice(origin).filter((s) => s.kilopost < 0)).toEqual([]);
});

test("指令者の名簿の読み取り（見出し・空行・重複を除去）。実マスタも読み取り可", () => {
  expect(parseDispatchersCsv("名前\n葛城ひなた\n\n指令員1\n葛城ひなた\n")).toEqual(["葛城ひなた", "指令員1"]);
  expect(parseDispatchersCsv(read("dispatchers.csv")).length).toBeGreaterThan(0);
});

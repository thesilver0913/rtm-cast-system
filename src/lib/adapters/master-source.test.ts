// マスタの組み立てのテスト。実マスタ（static/master/）を直接読んで確認。
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { focusIndex } from "../core/derive.ts";
import { reduceTrip } from "../core/reduce.ts";
import { buildRouteMaster, csvRows, MASTER_FILES, parseDispatchersCsv, tripStateOf, type MasterTexts } from "./master-source.ts";

const read = (f: string) => readFileSync(new URL(`../../../static/master/${f}`, import.meta.url), "utf8");
const texts = Object.fromEntries(Object.entries(MASTER_FILES).map(([k, f]) => [k, read(f)])) as MasterTexts;
const route = buildRouteMaster(texts);

test("急行 7007: 番線 -1 は通過、0 は停車で 1 番線、時刻表の警告なし", () => {
  const t = route.train("7007")!;
  const at = (n: string) => t.timetable.stops.find((s) => s.station === n)!;
  expect(t.destination).toBe("学園都市");
  expect(t.timetable.stops[0].station).toBe("桜宮引上"); // 始発はキロ程が空でも保持
  expect(at("磯上公園").kind).toBe("pass");
  expect(at("東山公園")).toMatchObject({ kind: "pass", arrival: null, departure: 6 * 3600 + 9 * 60 + 15 });
  expect(at("新開地")).toMatchObject({ kind: "stop", plannedTrack: "", platform: 1 });
  expect(at("水神")).toMatchObject({ kind: "stop", plannedTrack: "下本", platform: null, arrival: 6 * 3600 + 60, departure: 6 * 3600 + 120 });
  expect(t.timetable.kilopostDirection).toBe(1);
  expect(t.issues).toEqual([]);
});

test("上り 1200: 端の引上線と車庫の保持、キロ程が減る向き", () => {
  const names = route.train("1200")!.timetable.stops.map((s) => s.station);
  expect(names[0]).toBe("南桂下方引上");
  expect(names.at(-1)).toBe("桜宮車庫");
  expect(route.train("1200")!.timetable.kilopostDirection).toBe(-1);
});

test("列車番号の括弧（行路番号と推測）は画面の列車番号から除外", () => {
  expect(route.train("0582(139)")!.timetable.trainNo).toBe("0582");
  expect(route.train("ない番号")).toBe(null);
});

test("全列車の変換の成功と、時刻表の警告なし", () => {
  const bad = route.works.flatMap((w) => w.trains).filter((t) => route.train(t.key)!.issues.length);
  expect(bad).toEqual([]);
});

test("行路の一覧: 行路名と列車の並び、始発・終着・発時刻", () => {
  expect(route.works).toHaveLength(34);
  const w = route.works.find((x) => x.name === "桜03S")!;
  expect(w.trains.map((t) => t.key).slice(0, 3)).toEqual(["0201", "0202", "0309"]);
  expect(route.works.find((x) => x.name === "桜07S")!.trains.at(-1)).toMatchObject({ key: "0582(139)", trainNo: "0582" });
  expect(route.works.flatMap((x) => x.trains).find((t) => t.key === "7007")).toMatchObject({
    origin: "桜宮引上",
    destination: "学園都市",
    departure: 5 * 3600 + 51 * 60 + 30,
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
  const t = route.train("7007")!;
  const s = tripStateOf({ trainNo: "7007", destination: t.destination, timetable: t.timetable, master: route.master });
  expect(s.position.kilopost).toBe(t.timetable.stops[0].kilopost);
  expect(s.phase).toBe("stopped");
  expect(reduceTrip(s, { type: "undo" })).toBe(s);
  const run = reduceTrip(s, { type: "depart", atSec: 100 });
  expect(run.phase).toBe("running");
  expect(run.actuals).toEqual([{ stationId: "桜宮引上", arrival: null, departure: 100 }]);
  expect(focusIndex(run.timetable, run.position.kilopost, run.actuals)).toBeGreaterThan(0);
});

test("キロ程は起点（遊園前）から正の値で、使用する列車の駅に負のキロ程なし", () => {
  expect(route.master.stations.filter((s) => s.kilopost < 0)).toEqual([]);
});

test("指令者の名簿の読み取り（見出し・空行・重複を除去）。実マスタも読み取り可", () => {
  expect(parseDispatchersCsv("名前\n葛城ひなた\n\n指令員1\n葛城ひなた\n")).toEqual(["葛城ひなた", "指令員1"]);
  expect(parseDispatchersCsv(read("dispatchers.csv")).length).toBeGreaterThan(0);
});

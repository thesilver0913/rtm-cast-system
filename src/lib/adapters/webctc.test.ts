// WebCTC の LiveSource の純関数のテスト（通信はしない）
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { kilopostFromPos } from "../core/derive.ts";
import { buildRouteMaster, MASTER_FILES, type MasterTexts } from "./master-source.ts";
import { anchorsFrom, decideLive, summarizeFormations, type FormationSummary, type WebctcTrain } from "./webctc.ts";

const read = (f: string) => readFileSync(new URL(`../../../static/master/${f}`, import.meta.url), "utf8");
const route = buildRouteMaster(Object.fromEntries(Object.entries(MASTER_FILES).map(([k, f]) => [k, read(f)])) as MasterTexts);
const wp = (identifyName: string, displayName: string, x: number, z: number) => ({ identifyName, displayName, pos: { x, y: 0, z } });

test("基準点: 表示名が駅名の WayPoint と、WayPoint 列で指定した識別名を使い、キロ程を補った駅は使わない", () => {
  const anchors = anchorsFrom(route.master.stations, [
    wp("Minatogawa-Sakuramiya", "湊川桜宮", -1630, -1428),
    wp("Isogami-Park", "磯上公園", -1587, -597),
    wp("gakuen-toshi", "南伯方学園都市", -1080, 18028), // 表示名は違うが WayPoint 列で対応
    wp("Sakuramiya-shako", "桜宮車庫", -1630, -2364), // キロ程表で空（補った値）なので使わない
    wp("Nanabancho", "七番町", 3201, 3602), // 路線にない
  ]);
  expect(anchors).toEqual([
    { kilopost: 3300, x: -1630, z: -1428 },
    { kilopost: 4100, x: -1587, z: -597 },
    { kilopost: 23300, x: -1080, z: 18028 },
  ]);
  expect(kilopostFromPos(anchors.slice(0, 2), -1608.5, -1012.5)!.kilopost).toBe(3700);
});

const car = (formation: number, name: string, extra: Partial<WebctcTrain> = {}): WebctcTrain => ({
  formation,
  id: Math.random(),
  name,
  isControlCar: false,
  driver: null,
  pos: { x: 0, y: 0, z: 0 },
  ...extra,
});

test("編成ごとにまとめ、位置は運転士の乗る車両、いなければ制御車", () => {
  const list = summarizeFormations([
    car(1, "0309", { isControlCar: true, pos: { x: 1, y: 0, z: 1 } }),
    car(1, "0309", { driver: "katsuragi", pos: { x: 2, y: 0, z: 2 } }),
    car(2, "no_name", { isControlCar: true, pos: { x: 9, y: 0, z: 9 } }),
    car(2, "no_name"),
  ]);
  expect(list).toEqual([
    { formationId: "1", name: "0309", carCount: 2, driver: "katsuragi", pos: { x: 2, z: 2 } },
    { formationId: "2", name: "", carCount: 2, driver: "", pos: { x: 9, z: 9 } },
  ]);
});

const f = (formationId: string, name: string): FormationSummary => ({ formationId, name, carCount: 2, driver: "", pos: { x: 0, z: 0 } });

test("自車の特定: 名前で 1 つなら追い始め、複数なら選ばせ、なければ見つからない", () => {
  const s = { lock: null, trainNo: "0309", nextTrainNo: "0314" };
  expect(decideLive([f("1", "0309"), f("2", "7007")], s)).toMatchObject({ status: { kind: "ok" }, lock: "1" });
  expect(decideLive([f("1", "0309"), f("2", "0309")], s).status).toMatchObject({ kind: "ambiguous" });
  expect(decideLive([f("2", "7007")], s)).toMatchObject({ status: { kind: "notFound" }, lock: null });
});

test("追っている編成: 名前が次の列車番号なら切り替え、違う番号なら食い違い、消えたら探し直す", () => {
  const s = { lock: "1", trainNo: "0309", nextTrainNo: "0314" };
  expect(decideLive([f("1", "0309"), f("2", "0309")], s)).toMatchObject({ status: { kind: "ok" }, switchToNext: false }); // 同じ番号が増えても追い続ける
  expect(decideLive([f("1", "0314")], s)).toMatchObject({ status: { kind: "ok" }, switchToNext: true, lock: "1" });
  expect(decideLive([f("1", "7003")], s)).toMatchObject({ status: { kind: "mismatch", webctc: "7003" }, lock: "1" });
  expect(decideLive([], s)).toMatchObject({ status: { kind: "notFound" }, lock: null });
});

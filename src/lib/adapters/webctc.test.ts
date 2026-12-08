// WebCTC の LiveSource の純関数のテスト（通信なし）
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { kilopostFromPos } from "../core/derive.ts";
import { buildRouteMaster, DIAS_FILE, MASTER_FILES, parseDiasCsv, pickDia, type MasterTexts } from "./master-source.ts";
import { anchorsFrom, decideLive, signalsFrom, summarizeFormations, type FormationSummary, type WebctcTrain } from "./webctc.ts";

const read = (f: string) => readFileSync(new URL(`../../../static/master/${f}`, import.meta.url), "utf8");
// 既定のダイヤ（dias.csv の先頭）。駅とキロ程の検査のため、ダイヤの違いは不問
const dia = pickDia(parseDiasCsv(read(DIAS_FILE)), null)!;
const route = buildRouteMaster({
  ...Object.fromEntries(Object.entries(MASTER_FILES).map(([k, f]) => [k, read(f)])),
  dia: read(dia.file),
} as MasterTexts);
const wp = (identifyName: string, displayName: string, x: number, z: number) => ({ identifyName, displayName, pos: { x, y: 0, z } });

test("列車番号は運転士の車両、次に制御車の名前を優先（反対側の車両に前の列車番号が残る場合）", () => {
  const [a] = summarizeFormations([car(1, "0368"), car(1, "no_name"), car(1, "7075", { isControlCar: true })]);
  expect(a.name).toBe("7075");
  const [b] = summarizeFormations([car(2, "7075", { isControlCar: true }), car(2, "7076", { driver: "katsuragi" })]);
  expect(b.name).toBe("7076");
});

test("基準点: 表示名が駅名の WayPoint と、WayPoint 列で指定した識別名を使用し、キロ程を補完した駅は不使用", () => {
  const anchors = anchorsFrom(route.master.stations, [
    wp("Minatogawa-Sakuramiya", "湊川桜宮", -1630, -1428),
    wp("Isogami-Park", "磯上公園", -1587, -597),
    wp("gakuen-toshi", "南伯方学園都市", -1080, 18028), // 表示名は相違するが WayPoint 列で対応
    wp("Sakuramiya-shako", "桜宮車庫", -1630, -2364), // キロ程表で空（補完値）のため不使用
    wp("Nanabancho", "七番町", 3201, 3602), // 路線になし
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
  speed: 0,
  pos: { x: 0, y: 0, z: 0 },
  ...extra,
});

test("編成ごとの集約。位置は運転士の乗る車両、いなければ制御車", () => {
  const list = summarizeFormations([
    car(1, "0309", { isControlCar: true, pos: { x: 1, y: 0, z: 1 } }),
    car(1, "0309", { driver: "katsuragi", speed: -0.5, pos: { x: 2, y: 0, z: 2 } }),
    car(2, "no_name", { isControlCar: true, pos: { x: 9, y: 0, z: 9 } }),
    car(2, "no_name"),
  ]);
  expect(list).toEqual([
    { formationId: "1", name: "0309", carCount: 2, driver: "katsuragi", pos: { x: 2, z: 2 }, speedKmh: 36 },
    { formationId: "2", name: "", carCount: 2, driver: "", pos: { x: 9, z: 9 }, speedKmh: 0 },
  ]);
});

const f = (formationId: string, name: string): FormationSummary => ({ formationId, name, carCount: 2, driver: "", pos: { x: 0, z: 0 }, speedKmh: 0 });

test("自車の特定: 名前で 1 つなら追跡開始、複数なら選択、なければ列車なし", () => {
  const s = { lock: null, trainNo: "0309", nextTrainNo: "0314" };
  expect(decideLive([f("1", "0309"), f("2", "7007")], s)).toMatchObject({ status: { kind: "ok" }, lock: "1" });
  expect(decideLive([f("1", "0309"), f("2", "0309")], s).status).toMatchObject({ kind: "ambiguous" });
  expect(decideLive([f("2", "7007")], s)).toMatchObject({ status: { kind: "notFound" }, lock: null });
});

test("追跡中の編成: 名前が次の列車番号なら切り替え、別の番号なら食い違い、消失なら再検索", () => {
  const s = { lock: "1", trainNo: "0309", nextTrainNo: "0314" };
  expect(decideLive([f("1", "0309"), f("2", "0309")], s)).toMatchObject({ status: { kind: "ok" }, switchToNext: false }); // 同じ番号が増えても追跡を継続
  expect(decideLive([f("1", "0314")], s)).toMatchObject({ status: { kind: "ok" }, switchToNext: true, lock: "1" });
  expect(decideLive([f("1", "7003")], s)).toMatchObject({ status: { kind: "mismatch", webctc: "7003" }, lock: "1" });
  expect(decideLive([], s)).toMatchObject({ status: { kind: "notFound" }, lock: null });
});

test("信号機は本線の機種のみ、キロ程と対象の進行方向へ変換（重複は集約）", () => {
  // キロ程は +z 方向へ増加
  const anchors = [{ kilopost: 0, x: 0, z: 0 }, { kilopost: 1000, x: 0, z: 1000 }];
  const sig = (z: number, rotation: number, modelName = "USSignal_T4B") => ({ pos: { x: 3, y: 0, z }, rotation, modelName });
  const out = signalsFrom(
    [
      sig(200, 180), // -z を向く → +z（キロ程の増加）へ進む列車が対象
      sig(203, 180), // 同じ位置・同じ向きの重複
      sig(300, 0), // +z を向く → キロ程の減少方向が対象
      sig(400, 90), // 線路と直交
      sig(500, 180, "DeterrenceSign1"), // 標識
      sig(600, 180, "USSignal_RP_G"), // 中継信号
    ],
    anchors,
  );
  expect(out).toEqual([
    { kind: "unknown", kilopost: 200, stationId: "", facing: 1 },
    { kind: "unknown", kilopost: 300, stationId: "", facing: -1 },
  ]);
});

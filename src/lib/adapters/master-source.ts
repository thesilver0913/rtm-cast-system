// マスタの入口（MasterSource）。起動時にサーバーの /master/ からファイルを取得し、画面用の型へ変換。
// ダイヤ改正はファイルの差し替えのみ（再ビルド不要）。ファイルの形式は docs/data-sources.md。
//
// - dias.csv              ID,名前,ファイル。切り替えのできるダイヤの一覧（先頭が既定）。使用中のダイヤは
//                         サーバーの /dia（指令が切り替え。dia-source.ts）、なければ一覧の先頭
// - <ダイヤの JSON>       時刻表と行路（dias.csv のファイル。1151205dia.json・shin-renshu-24h.json）
// - kiloposts.csv        駅名,キロ程(m),略称,WayPoint。キロ程が空の駅は「画面に出さない点」。
//                         WayPoint は WebCTC の WayPoint の識別名（空なら駅名を表示名として検索）
// - speed-limits.csv      種別（区間/制限）,開始キロ程(m),終了キロ程(m),速度(km/h),臨時（1 なら臨時）
// - stop-targets.csv      駅名,着線（空ならすべて）,両数,目標
// - hazard-zones.csv      ID,開始キロ程(m),終了キロ程(m)
// - signals.csv           種別（場内/出発/閉塞）,キロ程(m),駅名

import { validateTimetable } from "../core/derive.ts";
import type {
  Formation,
  HazardZone,
  Master,
  Meters,
  Signal,
  SpeedLimit,
  StationMaster,
  StopTarget,
  Timetable,
  TripState,
} from "../core/types.ts";
import { diaSeconds, diaTimetable, type DiaJson } from "./dia-json/trip.ts";
import { activeDiaId } from "./dia-source.ts";

/** ダイヤ以外のマスタのファイル（ダイヤは dias.csv で選択） */
export const MASTER_FILES = {
  kiloposts: "kiloposts.csv",
  speedLimits: "speed-limits.csv",
  stopTargets: "stop-targets.csv",
  hazardZones: "hazard-zones.csv",
  signals: "signals.csv",
} as const;

/** dia はダイヤの JSON の本文 */
export type MasterTexts = Record<keyof typeof MASTER_FILES | "dia", string>;

export const DIAS_FILE = "dias.csv";

/** 切り替えのできるダイヤ（dias.csv の 1 行） */
export interface DiaEntry {
  id: string;
  name: string;
  file: string;
}

/** dias.csv の読み取り。ID・ファイルのない行と ID の重複は除外 */
export function parseDiasCsv(text: string): DiaEntry[] {
  const out: DiaEntry[] = [];
  for (const [id, name, file] of csvRows(text)) {
    if (id && file && !out.some((d) => d.id === id)) out.push({ id, name: name || id, file });
  }
  return out;
}

/** 使用するダイヤ。指定の ID が一覧になければ（未設定を含む）一覧の先頭 */
export const pickDia = (list: DiaEntry[], id: string | null): DiaEntry | null => list.find((d) => d.id === id) ?? list[0] ?? null;

export interface TrainSummary {
  /** ダイヤの JSON のキー（括弧付きもあり） */
  key: string;
  /** 画面の列車番号（括弧より前） */
  trainNo: string;
  origin: string;
  destination: string;
  /** 始発の発時刻 */
  departure: number | null;
}

/** 行路（spec 3.1）。始発〜終着は最初の列車の始発と最後の列車の終着 */
export interface WorkSummary {
  name: string;
  trains: TrainSummary[];
}

export interface RouteMaster {
  /** 使用中のダイヤ（dias.csv の行）。テストなどで直接組み立てた場合は null */
  dia: DiaEntry | null;
  master: Master;
  works: WorkSummary[];
  /** 列車の時刻表。なければ null。issues は時刻表の検証の警告（画面には非表示） */
  train(key: string): { timetable: Timetable; destination: string; type: string; cars: number | null; issues: string[] } | null;
}

export interface MasterSource {
  load(): Promise<RouteMaster>;
}

async function fetchText(base: string, file: string): Promise<string> {
  const res = await fetch(`${base}/${file}`);
  if (!res.ok) throw new Error(`マスタ ${file} の取得不可（${res.status}）`);
  return res.text();
}

/** ダイヤの一覧（dias.csv） */
export async function httpDias(base = "/master"): Promise<DiaEntry[]> {
  return parseDiasCsv(await fetchText(base, DIAS_FILE));
}

/**
 * サーバーの /master/ から取得。使用するダイヤは /dia の ID（なければ dias.csv の先頭）。
 * 1 つでも取得不可なら、ファイル名を添えて失敗
 */
export function httpMasterSource(base = "/master"): MasterSource {
  return {
    async load() {
      const [list, id] = await Promise.all([httpDias(base), activeDiaId()]);
      const dia = pickDia(list, id);
      if (!dia) throw new Error(`マスタ ${DIAS_FILE} にダイヤなし`);
      const entries = await Promise.all(
        [...Object.entries(MASTER_FILES), ["dia", dia.file] as const].map(async ([k, file]) => [k, await fetchText(base, file)] as const),
      );
      return buildRouteMaster(Object.fromEntries(entries) as MasterTexts, dia);
    },
  };
}

// ---------------------------------------------------------------------------
// 組み立て（純関数。テストはファイルを直接読んで渡す）
// ---------------------------------------------------------------------------

/** CSV の見出しを除いた行。BOM・空行・前後の空白を除去。ponytail: 引用符付きの値は非対応（現在のマスタには不要） */
export function csvRows(text: string): string[][] {
  return text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .slice(1)
    .filter((r) => r.trim() !== "")
    .map((r) => r.split(",").map((c) => c.trim()));
}

/** 指令者の名簿（dispatchers.csv。見出しは「名前」）。指令の画面の通告者の選択肢。重複は除去 */
export const parseDispatchersCsv = (text: string): string[] => [...new Set(csvRows(text).map((r) => r[0]).filter(Boolean))];

/** 指令者の名簿の取得（指令の画面のみ使用。運転台のマスタとは別に取得） */
export async function httpDispatchers(base = "/master"): Promise<string[]> {
  const res = await fetch(`${base}/dispatchers.csv`);
  if (!res.ok) throw new Error(`マスタ dispatchers.csv の取得不可（${res.status}）`);
  return parseDispatchersCsv(await res.text());
}

const num = (s: string | undefined) => (s === undefined || s === "" ? NaN : Number(s));

/** kiloposts.csv（駅名,キロ程(m),略称）の読み取り。キロ程が空の行は除外 */
export function parseKilopostsCsv(text: string): Record<string, Meters> {
  const out: Record<string, Meters> = {};
  for (const [name, km] of csvRows(text)) if (name && Number.isFinite(num(km))) out[name] = num(km);
  return out;
}

/**
 * キロ程のない駅（車庫・引上線など）を、前後の駅のキロ程から駅順で直線補完。
 * 端の駅は、隣の 2 駅の間隔で延長。補完した駅の名前を返却。
 */
export function fillKiloposts(names: string[], known: Record<string, Meters>): {
  kiloposts: Record<string, Meters>;
  estimated: string[];
} {
  const idx = names.map((n, i) => (known[n] !== undefined ? i : -1)).filter((i) => i >= 0);
  const kiloposts: Record<string, Meters> = { ...known };
  const estimated: string[] = [];
  if (idx.length < 2) return { kiloposts, estimated };
  const at = (i: number) => known[names[i]];
  names.forEach((n, i) => {
    if (known[n] !== undefined) return;
    const prev = [...idx].reverse().find((k) => k < i);
    const next = idx.find((k) => k > i);
    const [a, b] = prev === undefined ? [idx[0], idx[1]] : next === undefined ? [idx.at(-2)!, idx.at(-1)!] : [prev, next];
    kiloposts[n] = Math.round(at(a) + ((at(b) - at(a)) * (i - a)) / (b - a));
    estimated.push(n);
  });
  return { kiloposts, estimated };
}

/** キロ程が空の点（始発・終着を除く）を時刻表から除外 */
export function hideEstimated(timetable: Timetable, estimated: string[]): { timetable: Timetable; hidden: string[] } {
  const all = timetable.stops;
  const hidden = all.filter((s, i) => estimated.includes(s.station) && i > 0 && i < all.length - 1).map((s) => s.station);
  return { timetable: { ...timetable, stops: all.filter((s) => !hidden.includes(s.station)) }, hidden };
}

const SPEED_KIND: Record<string, SpeedLimit["kind"]> = { 区間: "section", 制限: "restriction" };
const SIGNAL_KIND: Record<string, Signal["kind"]> = { 場内: "home", 出発: "starting", 閉塞: "block" };

export function buildRouteMaster(t: MasterTexts, dia: DiaEntry | null = null): RouteMaster {
  const json: DiaJson = JSON.parse(t.dia);
  const group = Object.values(json.group)[0];
  const names = json.station.map(([n]) => n);
  const rows = Object.fromEntries(csvRows(t.kiloposts).map(([n, , short, wp]) => [n, { short, wp }]));
  const { kiloposts, estimated } = fillKiloposts(names, parseKilopostsCsv(t.kiloposts));

  // WayPoint はキロ程の基準点に使うため、キロ程が既知の駅にのみ付与（補完した駅には付与しない）
  const stations: StationMaster[] = names.map((n) => ({
    id: n,
    name: n,
    short: rows[n]?.short || n.slice(0, 1),
    kilopost: kiloposts[n],
    ...(estimated.includes(n) ? {} : { waypointId: rows[n]?.wp || n }),
  }));
  const speedLimits: SpeedLimit[] = csvRows(t.speedLimits).map(([kind, from, to, kmh, temp]) => ({
    kind: SPEED_KIND[kind] ?? "restriction",
    fromKilopost: num(from),
    toKilopost: num(to),
    kmh: num(kmh),
    temporary: temp === "1",
  }));
  const stopTargets: StopTarget[] = csvRows(t.stopTargets).map(([stationId, track, cars, target, dir]) => ({
    stationId,
    ...(track ? { track } : {}),
    ...(dir === "下り" ? { direction: 1 as const } : dir === "上り" ? { direction: -1 as const } : {}),
    carCount: num(cars),
    target,
  }));
  const hazardZones: HazardZone[] = csvRows(t.hazardZones).map(([id, from, to]) => ({
    id,
    kind: "flood",
    fromKilopost: num(from),
    toKilopost: num(to),
  }));
  const signals: Signal[] = csvRows(t.signals).map(([kind, km, stationId]) => ({
    kind: SIGNAL_KIND[kind] ?? "home",
    kilopost: num(km),
    stationId,
  }));

  const train: RouteMaster["train"] = (key) => {
    const raw = group.train[key];
    if (!raw) return null;
    const { timetable } = hideEstimated(diaTimetable(key, raw, kiloposts), estimated);
    return {
      timetable,
      destination: timetable.stops.at(-1)!.station,
      type: raw.type,
      cars: raw.cars,
      issues: validateTimetable(timetable.stops).map((i) => i.message),
    };
  };
  const summary = (key: string): TrainSummary => {
    const data = group.train[key].data;
    return {
      key,
      trainNo: key.replace(/\(\d+\)$/, ""),
      origin: data[0][0],
      destination: data.at(-1)![0],
      departure: diaSeconds(data[0][3]),
    };
  };

  return {
    dia,
    master: { stations, speedLimits, stopTargets, signals, hazardZones, trackMappings: [] },
    works: Object.entries(group.work).map(([name, keys]) => ({ name, trains: keys.map(summary) })),
    train,
  };
}

/**
 * 時刻表とマスタから TripState を構成。始発駅に停車中から開始（着の実績は空、「発車」で走行へ）。
 * 位置の指定時（試し描画）は走行中から開始。位置は WebCTC から更新（M5）
 */
export function tripStateOf(a: {
  trainNo: string;
  destination: string;
  formation?: Formation;
  timetable: Timetable;
  master: Master;
  kilopost?: Meters;
}): TripState {
  return {
    train: { trainNo: a.trainNo, destination: a.destination, formation: a.formation ?? { model: "", carCount: 2 } },
    timetable: a.timetable,
    master: a.master,
    notices: [],
    position: { kilopost: a.kilopost ?? a.timetable.stops[0].kilopost, accuracy: 0, updatedAtMs: 0, valid: true },
    clock: { source: "device", offsetMs: 0, lastSyncedAtMs: null },
    phase: a.kilopost === undefined ? "stopped" : "running",
    actuals: a.kilopost === undefined ? [{ stationId: a.timetable.stops[0].id, arrival: null, departure: null }] : [],
    selectedNoticeId: null,
    hazard: "outside",
  };
}

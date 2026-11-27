// 実マスタ（.oud2 と kiloposts.csv）から TripState を作る。画面を実マスタで試すための入口。
// ponytail: M4 で MasterSource に置き換える。編成・速度制限・停止位置目標・信号・浸水域は実マスタにないので空か仮の値
// kiloposts.csv でキロ程が空の駅は「画面に出さない点」として時刻表から外す（始発・終着は残し、キロ程を補う）

import type { Formation, Meters, StationMaster, Timetable, TripState } from "../../core/types.ts";
import { buildStationMasters, listTrains, toTimetable, type TrainSummary } from "./convert.ts";
import { parseOud2Line, type Oud2Line } from "./parse.ts";

/** kiloposts.csv（駅名,キロ程(m)）を読む。キロ程が空の行は入れない */
export function parseKilopostsCsv(text: string): Record<string, Meters> {
  const out: Record<string, Meters> = {};
  for (const row of text.replace(/^﻿/, "").split(/\r?\n/).slice(1)) {
    const [name, km] = row.split(",").map((c) => c?.trim());
    if (name && km !== undefined && km !== "" && Number.isFinite(Number(km))) out[name] = Number(km);
  }
  return out;
}

/**
 * キロ程のない駅（車庫・引上線など）を、前後の駅のキロ程から駅順で直線に補う。
 * 端の駅は、隣の 2 駅の間隔で延ばす。補った駅の名前を返す。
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

/** 時刻表と駅マスタから、走行中の TripState を組む。実マスタにない編成・速度制限などは空か仮の値 */
export function tripStateOf(a: {
  trainNo: string;
  destination: string;
  formation?: Formation;
  timetable: Timetable;
  stations: StationMaster[];
  kilopost: Meters;
}): TripState {
  return {
    train: { trainNo: a.trainNo, destination: a.destination, formation: a.formation ?? { model: "", carCount: 2 } },
    timetable: a.timetable,
    master: { stations: a.stations, speedLimits: [], stopTargets: [], signals: [], hazardZones: [], trackMappings: [] },
    notices: [],
    position: { kilopost: a.kilopost, accuracy: 0, updatedAtMs: 0, valid: true },
    clock: { source: "device", offsetMs: 0, lastSyncedAtMs: null },
    phase: "running",
    actuals: [],
    selectedNoticeId: null,
    hazard: "outside",
  };
}

/** キロ程が空の点（始発・終着を除く）を外し、4 番目の停車駅の 700 m 手前を既定の現在位置にする */
export function hideAndPlace(timetable: Timetable, estimated: string[], kilopost?: Meters) {
  const all = timetable.stops;
  const hidden = all.filter((s, i) => estimated.includes(s.station) && i > 0 && i < all.length - 1).map((s) => s.station);
  const shown = { ...timetable, stops: all.filter((s) => !hidden.includes(s.station)) };
  const stopStations = shown.stops.filter((s) => s.kind === "stop");
  const target = stopStations[Math.min(3, stopStations.length - 1)];
  return { timetable: shown, hidden, kilopost: kilopost ?? target.kilopost - 700 * shown.kilopostDirection };
}

export interface Oud2TripOptions {
  diaIndex?: number;
  /** 列車番号。なければ最初の運休でない列車 */
  trainNo?: string;
  /** 現在のキロ程。なければ 4 番目の停車駅の 700 m 手前 */
  kilopost?: Meters;
  /** 編成は WebCTC から取るので、実マスタにはない。仮の値（形式は空で、画面では出さない） */
  formation?: Formation;
}

export interface Oud2Trip {
  state: TripState;
  summary: TrainSummary;
  trains: TrainSummary[];
  /** キロ程を補った駅（kiloposts.csv で空） */
  estimated: string[];
  /** キロ程が空なので時刻表から外した点 */
  hidden: string[];
  issues: string[];
}

export function tripFromOud2(oud2Text: string, csvText: string, opts: Oud2TripOptions = {}): Oud2Trip {
  const line: Oud2Line = parseOud2Line(oud2Text);
  const diaIndex = opts.diaIndex ?? 0;
  const trains = listTrains(line, diaIndex);
  const pick =
    trains.find((t) => t.number === opts.trainNo) ?? trains.find((t) => !t.canceled && t.stopCount > 1);
  if (!pick) throw new Error(`列車 ${opts.trainNo ?? ""} が見つからない`);

  const { kiloposts, estimated } = fillKiloposts(
    line.stations.map((s) => s.name),
    parseKilopostsCsv(csvText),
  );
  const converted = toTimetable(line, diaIndex, pick.trainIndex, { kiloposts });
  const { summary, issues } = converted;
  // kiloposts.csv でキロ程を空にした点（車庫・引上線・信号場など）は画面に出さない。始発・終着は残す
  const { timetable, hidden, kilopost } = hideAndPlace(converted.timetable, estimated, opts.kilopost);

  return {
    state: tripStateOf({
      trainNo: summary.number,
      destination: summary.destination,
      formation: opts.formation,
      timetable,
      stations: buildStationMasters(line, kiloposts),
      kilopost,
    }),
    summary,
    trains,
    estimated,
    hidden,
    issues: issues.map((i) => i.message),
  };
}

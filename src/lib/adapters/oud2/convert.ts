// .oud2 の路線データ → 画面用の型（StopTime / Timetable / StationMaster）。
// oud2 に含まれないもの（キロ程・速度・停止位置・車両・浸水域など）は、ここでは作らない。
// キロ程だけは型の都合で値が要るので、与えられなければ仮の値（駅の並び × 1000 m）を入れ、結果に印を付ける。

import { validateTimetable, type TimetableIssue } from "../../core/derive.ts";
import type { Meters, StationMaster, StopTime, Timetable } from "../../core/types.ts";
import type { Oud2Line, Oud2Station, Oud2Train } from "./parse.ts";

export interface TrainSummary {
  /** 同じダイヤ内での位置。列車番号が重複・未設定でも一意に指せる */
  trainIndex: number;
  number: string;
  direction: "down" | "up";
  typeName: string;
  origin: string;
  destination: string;
  /** 発着の時刻が 1 つ以上ある駅の数 */
  stopCount: number;
  canceled: boolean;
  note: string;
}

export interface ConvertOptions {
  /** 駅名 → キロ程(m)。なければ仮の値を使う（結果の `kilopostIsPlaceholder` が true になる） */
  kiloposts?: Record<string, Meters>;
  /** ダイヤ版。既定 1 */
  version?: number;
}

export interface ConvertResult {
  timetable: Timetable;
  /** 画面の行先・種別など */
  summary: TrainSummary;
  kilopostIsPlaceholder: boolean;
  issues: TimetableIssue[];
}

/** 駅マスタ。id は駅名。略称は先頭の 1 文字（仮。区間速度の表示用に、必要なら上書きする） */
export function buildStationMasters(line: Oud2Line, kiloposts?: Record<string, Meters>): StationMaster[] {
  return line.stations.map((s) => ({
    id: s.name,
    name: s.name,
    short: s.name.slice(0, 1),
    kilopost: kiloposts?.[s.name] ?? s.index * 1000,
  }));
}

function platformOf(station: Oud2Station, trackIndex: number | null, direction: "down" | "up"): {
  track: string;
  platform: number | null;
} {
  const idx = trackIndex ?? (direction === "down" ? station.downMain : station.upMain);
  const t = station.tracks[idx];
  if (!t) return { track: "", platform: null };
  const fromShort = /^\d+$/.test(t.short) ? Number(t.short) : null;
  const m = /^(\d+)番線$/.exec(t.name);
  return { track: t.name, platform: fromShort ?? (m ? Number(m[1]) : null) };
}

/** 路線の駅順の配列を、列車の進行順に並べ、停車・通過の駅だけを返す */
function runOf(line: Oud2Line, train: Oud2Train) {
  const order = train.direction === "down" ? line.stations : [...line.stations].reverse();
  return order
    .map((station) => ({ station, entry: train.entries[station.index] }))
    .filter((x) => x.entry.mode === "stop" || x.entry.mode === "pass");
}

export function summarizeTrain(line: Oud2Line, train: Oud2Train, trainIndex: number): TrainSummary {
  const run = runOf(line, train);
  return {
    trainIndex,
    number: train.number,
    direction: train.direction,
    typeName: line.trainTypes[train.typeIndex]?.name ?? "",
    origin: run[0]?.station.name ?? "",
    destination: run[run.length - 1]?.station.name ?? "",
    stopCount: run.length,
    canceled: train.canceled,
    note: train.note,
  };
}

export function listTrains(line: Oud2Line, diaIndex: number): TrainSummary[] {
  const dia = line.diagrams[diaIndex];
  if (!dia) throw new Error(`ダイヤ ${diaIndex} はない（全 ${line.diagrams.length} 件）`);
  return dia.trains.map((t, i) => summarizeTrain(line, t, i));
}

export function toTimetable(
  line: Oud2Line,
  diaIndex: number,
  trainIndex: number,
  opts: ConvertOptions = {},
): ConvertResult {
  const dia = line.diagrams[diaIndex];
  const train = dia?.trains[trainIndex];
  if (!dia || !train) throw new Error(`ダイヤ ${diaIndex} の列車 ${trainIndex} はない`);

  const run = runOf(line, train);
  const kiloposts = opts.kiloposts;
  const stops: StopTime[] = run.map(({ station, entry }) => {
    const { track, platform } = platformOf(station, entry.trackIndex, train.direction);
    const isPass = entry.mode === "pass";
    return {
      id: station.name,
      station: station.name,
      kind: isPass ? "pass" : "stop",
      // 通過駅は着を持たず、通過時刻を発に入れる（駅間時分の計算に使う）
      arrival: isPass ? null : entry.arrival,
      departure: isPass ? (entry.departure ?? entry.arrival) : entry.departure,
      kilopost: kiloposts?.[station.name] ?? station.index * 1000,
      plannedTrack: track,
      platform,
      stopPosition: null,
    };
  });

  const timetable: Timetable = {
    trainNo: train.number,
    version: opts.version ?? 1,
    // 駅順に キロ程が増える下りは 1。仮のキロ程を使うときの上りは -1
    kilopostDirection: train.direction === "down" ? 1 : -1,
    stops,
  };

  return {
    timetable,
    summary: summarizeTrain(line, train, trainIndex),
    kilopostIsPlaceholder: !kiloposts || stops.some((s) => kiloposts[s.station] === undefined),
    issues: validateTimetable(stops),
  };
}

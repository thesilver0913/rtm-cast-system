// ダイヤの JSON（data/master/shin-renshu-24h.json）から TripState を作る。画面を実マスタで試すための入口。
// ponytail: M4 で MasterSource に置き換える。編成・速度制限・停止位置目標・信号・浸水域は JSON にないので空か仮の値
//
// 形: { station: [[駅名, 0, 1], ...], group: { ダイヤ名: { work: { 行路名: [列車番号...] }, train: { 列車番号: 列車 } } } }
// 列車の data の行は [駅名, 番線, 着, 発, 0]。時刻は "HHMMSS" か 0（なし）。
// 番線: -1 は通過。0 以上の数は停車で、0 から順に割り振った番線（0 = 1 番線）。文字列は停車でその着線（"下本" など）。
// 番線は画面に出さないので platform に入れ、着線（plannedTrack）は空にする。
// 列車番号の後ろの括弧（"0582(139)"）は、おそらく行路番号（要確認）。画面の列車番号には括弧より前を使う。

import { validateTimetable } from "../../core/derive.ts";
import type { Formation, Meters, SecondsOfDay, StationMaster, StopTime, TripState } from "../../core/types.ts";
import { fillKiloposts, hideAndPlace, parseKilopostsCsv, tripStateOf } from "../oud2/trip.ts";

type Time = string | 0;
type Row = [station: string, track: string | number, arrival: Time, departure: Time, unknown: number];

export interface DiaTrain {
  cars: number | null;
  type: string;
  note: string;
  ops: string[];
  data: Row[];
}

export interface DiaJson {
  station: [string, number, number][];
  group: Record<string, { work: Record<string, string[]>; train: Record<string, DiaTrain> }>;
}

export interface DiaTripOptions {
  /** ダイヤ名。なければ最初のもの */
  group?: string;
  /** 列車番号（JSON のキー。括弧つきも可）。なければ最初の列車 */
  trainNo?: string;
  /** 現在のキロ程。なければ 4 番目の停車駅の 700 m 手前 */
  kilopost?: Meters;
  /** 編成は WebCTC から取る。仮の値（形式は空で、画面では出さない） */
  formation?: Formation;
}

export interface DiaTrip {
  state: TripState;
  /** 行路名 → 列車番号の並び（spec 3.1 の行路選択に使う） */
  works: Record<string, string[]>;
  type: string;
  estimated: string[];
  hidden: string[];
  issues: string[];
}

const seconds = (t: Time): SecondsOfDay | null =>
  t === 0 ? null : Number(t.slice(0, 2)) * 3600 + Number(t.slice(2, 4)) * 60 + Number(t.slice(4, 6));

export function tripFromDiaJson(json: DiaJson, csvText: string, opts: DiaTripOptions = {}): DiaTrip {
  const groupName = opts.group ?? Object.keys(json.group)[0];
  const group = json.group[groupName];
  if (!group) throw new Error(`ダイヤ ${groupName} がない`);
  const key = opts.trainNo ?? Object.keys(group.train)[0];
  const train = group.train[key];
  if (!train) throw new Error(`列車 ${key} が見つからない`);

  const names = json.station.map(([n]) => n);
  const { kiloposts, estimated } = fillKiloposts(names, parseKilopostsCsv(csvText));
  const stops: StopTime[] = train.data.map(([station, track, arr, dep], i) => {
    const pass = track === -1;
    return {
      id: station,
      station,
      kind: pass ? "pass" : "stop",
      // 発だけの停車（番線 0 の駅に多い）は着を発と同じにする。始発は着を持たない
      arrival: pass || i === 0 ? null : (seconds(arr) ?? seconds(dep)),
      departure: seconds(dep),
      kilopost: kiloposts[station] ?? 0,
      plannedTrack: typeof track === "string" ? track : "",
      platform: typeof track === "number" && track >= 0 ? track + 1 : null,
      stopPosition: null,
    };
  });
  const trainNo = key.replace(/\(\d+\)$/, "");
  const first = stops[0].kilopost;
  const last = stops[stops.length - 1].kilopost;
  const { timetable, hidden, kilopost } = hideAndPlace(
    { trainNo, version: 1, kilopostDirection: last >= first ? 1 : -1, stops },
    estimated,
    opts.kilopost,
  );
  const stations: StationMaster[] = names.map((n) => ({ id: n, name: n, short: n.slice(0, 1), kilopost: kiloposts[n] }));

  return {
    state: tripStateOf({
      trainNo,
      destination: stops[stops.length - 1].station,
      formation: opts.formation ?? (train.cars ? { model: "", carCount: train.cars } : undefined),
      timetable,
      stations,
      kilopost,
    }),
    works: group.work,
    type: train.type,
    estimated,
    hidden,
    issues: validateTimetable(timetable.stops).map((i) => i.message),
  };
}

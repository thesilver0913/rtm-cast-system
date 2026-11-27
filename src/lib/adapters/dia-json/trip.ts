// ダイヤの JSON（static/master/shin-renshu-24h.json）の 1 列車を Timetable にする。組み立ては ../master-source.ts
//
// 形: { station: [[駅名, 0, 1], ...], group: { ダイヤ名: { work: { 行路名: [列車番号...] }, train: { 列車番号: 列車 } } } }
// 列車の data の行は [駅名, 番線, 着, 発, 0]。時刻は "HHMMSS" か 0（なし）。
// 番線: -1 は通過。0 以上の数は停車で、0 から順に割り振った番線（0 = 1 番線）。文字列は停車でその着線（"下本" など）。
// 番線は画面に出さないので platform に入れ、着線（plannedTrack）は空にする。
// 列車番号の後ろの括弧（"0582(139)"）は、おそらく行路番号（要確認）。画面の列車番号には括弧より前を使う。

import type { Meters, SecondsOfDay, StopTime, Timetable } from "../../core/types.ts";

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

export const diaSeconds = (t: Time): SecondsOfDay | null =>
  t === 0 ? null : Number(t.slice(0, 2)) * 3600 + Number(t.slice(2, 4)) * 60 + Number(t.slice(4, 6));

/** 1 列車の時刻表。キロ程は駅名から引く（ない駅は 0） */
export function diaTimetable(key: string, train: DiaTrain, kiloposts: Record<string, Meters>): Timetable {
  const stops: StopTime[] = train.data.map(([station, track, arr, dep], i) => {
    const pass = track === -1;
    return {
      id: station,
      station,
      kind: pass ? "pass" : "stop",
      // 発だけの停車（番線 0 の駅に多い）は着を発と同じにする。始発は着を持たない
      arrival: pass || i === 0 ? null : (diaSeconds(arr) ?? diaSeconds(dep)),
      departure: diaSeconds(dep),
      kilopost: kiloposts[station] ?? 0,
      plannedTrack: typeof track === "string" ? track : "",
      platform: typeof track === "number" && track >= 0 ? track + 1 : null,
      stopPosition: null,
    };
  });
  const first = stops[0].kilopost;
  const last = stops[stops.length - 1].kilopost;
  return { trainNo: key.replace(/\(\d+\)$/, ""), version: 1, kilopostDirection: last >= first ? 1 : -1, stops };
}

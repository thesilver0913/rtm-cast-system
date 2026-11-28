// .oud2 と kiloposts.csv から TripState を生成。時刻表にはダイヤの JSON を使用するため（M4 の MasterSource）、
// これは oud2 のダイヤの試用のためだけに保持（テストあり）。
// kiloposts.csv でキロ程が空の駅は「画面に出さない点」として時刻表から除外（始発・終着は残し、キロ程を補完）

import type { Formation, Meters, Timetable, TripState } from "../../core/types.ts";
import { fillKiloposts, hideEstimated, parseKilopostsCsv, tripStateOf } from "../master-source.ts";
import { buildStationMasters, listTrains, toTimetable, type TrainSummary } from "./convert.ts";
import { parseOud2Line, type Oud2Line } from "./parse.ts";

/** 4 番目の停車駅の 700 m 手前（試し描画の既定の位置） */
function demoKilopost(timetable: Timetable): Meters {
  const stops = timetable.stops.filter((s) => s.kind === "stop");
  return stops[Math.min(3, stops.length - 1)].kilopost - 700 * timetable.kilopostDirection;
}

export interface Oud2TripOptions {
  diaIndex?: number;
  /** 列車番号。なければ最初の運休でない列車 */
  trainNo?: string;
  /** 現在のキロ程。なければ 4 番目の停車駅の 700 m 手前 */
  kilopost?: Meters;
  /** 編成は WebCTC から取得するため、実マスタにはなし。仮の値（形式は空で、画面には非表示） */
  formation?: Formation;
}

export interface Oud2Trip {
  state: TripState;
  summary: TrainSummary;
  trains: TrainSummary[];
  /** キロ程を補完した駅（kiloposts.csv で空） */
  estimated: string[];
  /** キロ程が空のため時刻表から除外した点 */
  hidden: string[];
  issues: string[];
}

export function tripFromOud2(oud2Text: string, csvText: string, opts: Oud2TripOptions = {}): Oud2Trip {
  const line: Oud2Line = parseOud2Line(oud2Text);
  const diaIndex = opts.diaIndex ?? 0;
  const trains = listTrains(line, diaIndex);
  const pick =
    trains.find((t) => t.number === opts.trainNo) ?? trains.find((t) => !t.canceled && t.stopCount > 1);
  if (!pick) throw new Error(`列車 ${opts.trainNo ?? ""} なし`);

  const { kiloposts, estimated } = fillKiloposts(
    line.stations.map((s) => s.name),
    parseKilopostsCsv(csvText),
  );
  const converted = toTimetable(line, diaIndex, pick.trainIndex, { kiloposts });
  const { summary, issues } = converted;
  // kiloposts.csv でキロ程を空にした点（車庫・引上線・信号場など）は画面に非表示。始発・終着は保持
  const { timetable, hidden } = hideEstimated(converted.timetable, estimated);

  return {
    state: tripStateOf({
      trainNo: summary.number,
      destination: summary.destination,
      formation: opts.formation,
      timetable,
      master: {
        stations: buildStationMasters(line, kiloposts),
        speedLimits: [],
        stopTargets: [],
        signals: [],
        hazardZones: [],
        trackMappings: [],
      },
      kilopost: opts.kilopost ?? demoKilopost(timetable),
    }),
    summary,
    trains,
    estimated,
    hidden,
    issues: issues.map((i) => i.message),
  };
}

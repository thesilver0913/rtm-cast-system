// WebCTC の LiveSource（docs/webctc-api.md）。列車は /api/trains のポーリング、駅の位置は /api/waypoints。
// 画面と同じオリジンの /api を使う（開発は Vite の中継、本番は Node の中継。docs/spec.md 7 章）。
//
// 自車の特定（spec 3.1）: TrainData.name が列車番号と一致する編成。同じ番号が複数あれば運転士に選ばせる。
// いちど特定した編成は編成 ID で追い、名前が行路の次の列車番号に変わったら次の列車へ切り替える。

import type { KilopostAnchor } from "../core/derive.ts";
import type { StationMaster } from "../core/types.ts";

/** WebCTC の型のうち使う部分 */
export interface WebctcTrain {
  formation: string | number;
  id: string | number;
  name: string;
  isControlCar: boolean;
  driver: string | null;
  pos: { x: number; y: number; z: number };
}

export interface WebctcWaypoint {
  identifyName: string;
  displayName: string;
  pos: { x: number; y: number; z: number };
}

/** 編成ごとのまとめ */
export interface FormationSummary {
  formationId: string;
  /** 列車番号（RTM の編成の名前欄） */
  name: string;
  carCount: number;
  /** 搭乗者（Minecraft ID）。いなければ空 */
  driver: string;
  pos: { x: number; z: number };
}

/**
 * 駅マスタと WayPoint から、キロ程の基準点を作る。駅の waypointId（kiloposts.csv の WayPoint 列、なければ駅名）が
 * WayPoint の識別名か表示名と一致するもの。キロ程が空の駅（補った値）は waypointId を持たないので使わない。
 */
export function anchorsFrom(stations: StationMaster[], waypoints: WebctcWaypoint[]): KilopostAnchor[] {
  return stations.flatMap((s) => {
    const w = s.waypointId && waypoints.find((p) => p.identifyName === s.waypointId || p.displayName === s.waypointId);
    return w ? [{ kilopost: s.kilopost, x: w.pos.x, z: w.pos.z }] : [];
  });
}

/**
 * 車両を編成ごとにまとめる。位置は運転士の乗る車両、いなければ制御車、なければ先頭の車両。
 * ponytail: 両端が制御車の編成では、進行方向の先頭とは限らない（誤差は編成の長さまで）。FormationData.direction の意味が分かったら先頭を選ぶ
 */
export function summarizeFormations(trains: WebctcTrain[]): FormationSummary[] {
  const groups = new Map<string, WebctcTrain[]>();
  for (const t of trains) {
    const id = String(t.formation);
    groups.set(id, [...(groups.get(id) ?? []), t]);
  }
  return [...groups].map(([formationId, cars]) => {
    const lead = cars.find((c) => c.driver) ?? cars.find((c) => c.isControlCar) ?? cars[0];
    return {
      formationId,
      name: cars.find((c) => c.name && c.name !== "no_name")?.name ?? "",
      carCount: cars.length,
      driver: cars.find((c) => c.driver)?.driver ?? "",
      pos: { x: lead.pos.x, z: lead.pos.z },
    };
  });
}

export type LiveStatus =
  | { kind: "ok" }
  /** WebCTC に列車番号の編成がない */
  | { kind: "notFound" }
  /** 同じ列車番号の編成が複数ある。運転士に選ばせる */
  | { kind: "ambiguous"; candidates: FormationSummary[] }
  /** 追っている編成の名前が、行路の列車番号と食い違う（spec 3.1 の 5） */
  | { kind: "mismatch"; webctc: string }
  | { kind: "error"; message: string };

export interface LiveDecision {
  status: LiveStatus;
  /** 自車の編成（位置と両数に使う） */
  formation: FormationSummary | null;
  /** 次から追う編成 ID */
  lock: string | null;
  /** 名前が行路の次の列車番号に変わった */
  switchToNext: boolean;
}

/** 今の編成の一覧から、自車と状態を決める（純関数） */
export function decideLive(
  list: FormationSummary[],
  s: { lock: string | null; trainNo: string; nextTrainNo: string | null },
): LiveDecision {
  if (s.lock !== null) {
    const f = list.find((x) => x.formationId === s.lock);
    if (!f) return { status: { kind: "notFound" }, formation: null, lock: null, switchToNext: false };
    if (f.name === s.trainNo) return { status: { kind: "ok" }, formation: f, lock: s.lock, switchToNext: false };
    if (s.nextTrainNo !== null && f.name === s.nextTrainNo)
      return { status: { kind: "ok" }, formation: f, lock: s.lock, switchToNext: true };
    return { status: { kind: "mismatch", webctc: f.name }, formation: f, lock: s.lock, switchToNext: false };
  }
  const found = list.filter((x) => x.name === s.trainNo);
  if (found.length === 1) return { status: { kind: "ok" }, formation: found[0], lock: found[0].formationId, switchToNext: false };
  if (found.length > 1) return { status: { kind: "ambiguous", candidates: found }, formation: null, lock: null, switchToNext: false };
  return { status: { kind: "notFound" }, formation: null, lock: null, switchToNext: false };
}

export interface LiveSource {
  waypoints(): Promise<WebctcWaypoint[]>;
  /** 編成の一覧を一定間隔で届ける。止める関数を返す */
  watch(onList: (list: FormationSummary[]) => void, onError: (message: string) => void): () => void;
}

/** ポーリングの間隔。docs/webctc-api.md の初期値 */
export const POLL_INTERVAL_MS = 1000;

export function webctcLiveSource(base = "/api", intervalMs = POLL_INTERVAL_MS): LiveSource {
  const get = async <T>(path: string): Promise<T> => {
    const res = await fetch(`${base}${path}`);
    if (!res.ok) throw new Error(`WebCTC ${path} が ${res.status} を返した`);
    return res.json();
  };
  return {
    waypoints: () => get<WebctcWaypoint[]>("/waypoints"),
    watch(onList, onError) {
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tick = async () => {
        try {
          const trains = await get<WebctcTrain[]>("/trains");
          if (!stopped) onList(summarizeFormations(trains));
        } catch (e) {
          if (!stopped) onError(e instanceof Error ? e.message : String(e));
        }
        if (!stopped) timer = setTimeout(tick, intervalMs);
      };
      tick();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    },
  };
}

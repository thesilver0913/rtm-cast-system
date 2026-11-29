// WebCTC の LiveSource（docs/webctc-api.md）。列車は /api/trains のポーリング、駅の位置は /api/waypoints。
// 画面と同一オリジンの /api を使用（開発は Vite の中継、本番は Node の中継。docs/spec.md 7 章）。
//
// 自車の特定（spec 3.1）: TrainData.name が列車番号と一致する編成。同じ番号が複数あれば運転士が選択。
// 一度特定した編成は編成 ID で追跡し、名前が行路の次の列車番号に変われば次の列車へ切り替え。

import { kilopostFromPos, type KilopostAnchor } from "../core/derive.ts";
import type { Signal, StationMaster } from "../core/types.ts";

/** WebCTC の型のうち使用する部分 */
export interface WebctcTrain {
  formation: string | number;
  id: string | number;
  name: string;
  isControlCar: boolean;
  driver: string | null;
  /** × 72 で km/h（docs/webctc-api.md）。後退で負の可能性 */
  speed: number;
  pos: { x: number; y: number; z: number };
}

export interface WebctcWaypoint {
  identifyName: string;
  displayName: string;
  pos: { x: number; y: number; z: number };
}

/** /api/signals の 1 件（信号機のほか標識・時計なども含む。種別・名前はなし） */
export interface WebctcSignal {
  pos: { x: number; y: number; z: number };
  /** 向き（度）。Minecraft の yaw と同じ規則と推定（0 で +z、90 で -x を向く） */
  rotation: number;
  modelName: string;
}

/** 本線の信号機とみなす機種（中継・進路表示・入換標識・誘導・標識・時計などを除外）。実機の一覧から作成 */
const MAIN_SIGNAL_MODEL = /^(USSignal_T?\d[A-Z]?(_[LR])?|\dcolor[AB]?|pck_HakatanoShio\d?)$/;
/** 信号機の向きの判定の反転。ゲームで向きが逆に出る場合に true。仮の値 */
export const SIGNAL_FACING_FLIP = false;

/**
 * WebCTC の信号機を、キロ程と対象の進行方向へ変換。折れ線から離れたもの（別の路線など）は除外。
 * 信号機は接近する列車の方を向くため、向きの逆が対象の列車の進行方向。同じ位置（5 m 以内）・同じ向きの重複は 1 つに集約。
 */
export function signalsFrom(list: WebctcSignal[], anchors: KilopostAnchor[]): Signal[] {
  const out: Signal[] = [];
  for (const s of list) {
    if (!MAIN_SIGNAL_MODEL.test(s.modelName)) continue;
    const k = kilopostFromPos(anchors, s.pos.x, s.pos.z);
    if (!k) continue;
    const r = (s.rotation * Math.PI) / 180;
    const travel = { x: Math.sin(r), z: -Math.cos(r) }; // 向きの逆
    const dot = travel.x * k.axis.x + travel.z * k.axis.z;
    if (Math.abs(dot) < 0.5) continue; // 線路と直交する向き（別の線路の信号など）
    const facing = ((dot > 0) !== SIGNAL_FACING_FLIP ? 1 : -1) as 1 | -1;
    if (out.some((o) => o.facing === facing && Math.abs(o.kilopost - k.kilopost) <= 5)) continue;
    out.push({ kind: "unknown", kilopost: k.kilopost, stationId: "", facing });
  }
  return out.sort((a, b) => a.kilopost - b.kilopost);
}

/** 編成ごとの集約 */
export interface FormationSummary {
  formationId: string;
  /** 列車番号（RTM の編成の名前欄） */
  name: string;
  carCount: number;
  /** 搭乗者（Minecraft ID）。不在なら空 */
  driver: string;
  pos: { x: number; z: number };
  /** 速度(km/h)。向きは問わず絶対値 */
  speedKmh: number;
}

/**
 * 駅マスタと WayPoint から、キロ程の基準点を生成。駅の waypointId（kiloposts.csv の WayPoint 列、なければ駅名）が
 * WayPoint の識別名か表示名と一致するもの。キロ程が空の駅（補完値）は waypointId を持たないため不使用。
 */
export function anchorsFrom(stations: StationMaster[], waypoints: WebctcWaypoint[]): KilopostAnchor[] {
  return stations.flatMap((s) => {
    const w = s.waypointId && waypoints.find((p) => p.identifyName === s.waypointId || p.displayName === s.waypointId);
    return w ? [{ kilopost: s.kilopost, x: w.pos.x, z: w.pos.z }] : [];
  });
}

/**
 * 車両を編成ごとに集約。位置は運転士の乗る車両、いなければ制御車、なければ先頭の車両。
 * 列車番号も同じ優先順（運転士の車両 → 制御車 → その他）の、名前の付いた車両から取得。
 * 名前は車両ごとのため、折り返しで反対側の車両に前の列車番号が残る場合への対処。
 * ponytail: 両端が制御車の編成では、進行方向の先頭とは限らない（誤差は編成の長さまで）。FormationData.direction の意味の判明後に先頭を選択
 */
export function summarizeFormations(trains: WebctcTrain[]): FormationSummary[] {
  const groups = new Map<string, WebctcTrain[]>();
  for (const t of trains) {
    const id = String(t.formation);
    groups.set(id, [...(groups.get(id) ?? []), t]);
  }
  return [...groups].map(([formationId, cars]) => {
    const lead = cars.find((c) => c.driver) ?? cars.find((c) => c.isControlCar) ?? cars[0];
    const named = cars.filter((c) => c.name && c.name !== "no_name");
    return {
      formationId,
      name: (named.find((c) => c.driver) ?? named.find((c) => c.isControlCar) ?? named[0])?.name ?? "",
      carCount: cars.length,
      driver: cars.find((c) => c.driver)?.driver ?? "",
      pos: { x: lead.pos.x, z: lead.pos.z },
      speedKmh: Math.abs(lead.speed ?? 0) * 72,
    };
  });
}

export type LiveStatus =
  | { kind: "ok" }
  /** WebCTC に列車番号の編成なし */
  | { kind: "notFound" }
  /** 同じ列車番号の編成が複数。運転士が選択 */
  | { kind: "ambiguous"; candidates: FormationSummary[] }
  /** 追跡中の編成の名前と、行路の列車番号の食い違い（spec 3.1 の 5） */
  | { kind: "mismatch"; webctc: string }
  | { kind: "error"; message: string };

export interface LiveDecision {
  status: LiveStatus;
  /** 自車の編成（位置と両数に使用） */
  formation: FormationSummary | null;
  /** 次回から追跡する編成 ID */
  lock: string | null;
  /** 名前が行路の次の列車番号に変化 */
  switchToNext: boolean;
}

/** 現在の編成の一覧から、自車と状態を決定（純関数） */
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
  signals(): Promise<WebctcSignal[]>;
  /** 編成の一覧を一定間隔で通知。停止用の関数を返却 */
  watch(onList: (list: FormationSummary[]) => void, onError: (message: string) => void): () => void;
}

/** ポーリングの間隔。docs/webctc-api.md の初期値 */
export const POLL_INTERVAL_MS = 1000;

export function webctcLiveSource(base = "/api", intervalMs = POLL_INTERVAL_MS): LiveSource {
  const get = async <T>(path: string): Promise<T> => {
    const res = await fetch(`${base}${path}`);
    if (!res.ok) throw new Error(`WebCTC ${path} が ${res.status} を返却`);
    return res.json();
  };
  return {
    waypoints: () => get<WebctcWaypoint[]>("/waypoints"),
    signals: () => get<WebctcSignal[]>("/signals"),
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

// 運転支援タブレット: 型定義
// フレームワーク非依存。UI(Svelte)・アダプタ(WebCTC/マスタ)の双方がこの型を共有する。
// 仕様の根拠は docs/spec.md を参照。

/** 0 時からの経過秒。24 時超を許容する（25:10:00 = 90600）。 */
export type SecondsOfDay = number;

/** メートル。キロ程は m で保持し、表示時に「013 k 232 m」へ変換する。 */
export type Meters = number;

// ---------------------------------------------------------------------------
// マスタ系（サーバーまたは既存マスタから取得し、端末にキャッシュする）
// ---------------------------------------------------------------------------

export interface Formation {
  /** 車両形式。例 "313" */
  model: string;
  /** 編成両数。ヘッダーの大数字と「全車」の算出に使う */
  carCount: number;
}

export interface Train {
  /** 列車番号。例 "2309G"。WebCTC の TrainData.name（RTM の編成の名前欄）と同じ値 */
  trainNo: string;
  /** 終着駅の駅名。例 "亀山" */
  destination: string;
  formation: Formation;
  /** WebCTC の編成 ID（FormationData.id）。突き合わせに使う */
  webctcFormationId?: string;
}

export type StopKind = "stop" | "pass";

/** 停止位置目標。"all" は「全車」 */
export type StopPosition = "all" | "front" | "rear";

export interface StopTime {
  /** 駅コード（駅マスタの id） */
  id: string;
  station: string;
  kind: StopKind;
  /** 着時刻。通過駅・始発駅は null */
  arrival: SecondsOfDay | null;
  /** 発時刻。通過駅では通過時刻を入れる。終着駅は null */
  departure: SecondsOfDay | null;
  kilopost: Meters;
  /** ダイヤ上の着線。例 "上本" */
  plannedTrack: string;
  /** 番線。例 4 */
  platform: number | null;
  stopPosition: StopPosition | null;
}

export interface Timetable {
  trainNo: string;
  /** ダイヤ版。ダイヤ改正で差し替える単位 */
  version: number;
  /** 進行方向にキロ程が増えるなら 1、減るなら -1 */
  kilopostDirection: 1 | -1;
  /** 進行順に並べる */
  stops: StopTime[];
}

export interface StationMaster {
  id: string;
  name: string;
  /** ヘッダーの区間速度で使う略称。例 "名" "河" "亀" */
  short: string;
  kilopost: Meters;
  /** 対応する WebCTC の Waypoint ID（なければ未設定） */
  waypointId?: string;
}

/**
 * 速度制限のマスタ。区間の最高速度（ヘッダーの「名〜河 120 km/h」）と、
 * 個別の速度制限（レーンの速度制限標「70」）を同じ表で持つ。
 * 区間の最高速度は駅のキロ程で区切って入れる（表示では最寄りの駅の略称にする）。
 */
export interface SpeedLimit {
  /** "section" は区間の最高速度、"restriction" は速度制限標で示す制限 */
  kind: "section" | "restriction";
  fromKilopost: Meters;
  toKilopost: Meters;
  kmh: number;
  temporary: boolean;
}

/**
 * 停止位置目標（駅カードの菱形）。編成両数ごとに、どの目標に停めるか。
 * マスタにない組み合わせは編成両数をそのまま目標にする（例 2 両 → 「2」）。
 */
export interface StopTarget {
  stationId: string;
  /** 着線を限るとき（例 "上本"）。なければその駅のすべての着線 */
  track?: string;
  carCount: number;
  /** 菱形に出す文字。例 "4" */
  target: string;
}

export interface Signal {
  kind: "home" | "starting" | "block";
  kilopost: Meters;
  stationId: string;
}

export interface HazardZone {
  id: string;
  kind: "flood";
  fromKilopost: Meters;
  toKilopost: Meters;
}

/** 着線・番線の対応。WebCTC の RailGroup uuid と線名・番線を結ぶ。 */
export interface TrackMapping {
  railGroupUuid: string;
  stationId: string;
  track: string;
  platform: number | null;
}

export interface Master {
  stations: StationMaster[];
  speedLimits: SpeedLimit[];
  stopTargets: StopTarget[];
  signals: Signal[];
  hazardZones: HazardZone[];
  trackMappings: TrackMapping[];
}

// ---------------------------------------------------------------------------
// イベント系（push で受信）
// ---------------------------------------------------------------------------

/** 未受領 / 送信中 / 受領済 */
export type NoticeStatus = "unacked" | "acking" | "acked";

export type NoticeKind =
  | { type: "trackChange"; stationId: string; station: string; track: string }
  | { type: "other"; title: string; body: string };

export interface Notice {
  id: string;
  /** 通告番号。例 2001（画面では「第2001号」） */
  number: number;
  kind: NoticeKind;
  /** ISO 8601 */
  issuedAt: string;
  status: NoticeStatus;
}

// ---------------------------------------------------------------------------
// 端末内状態
// ---------------------------------------------------------------------------

export interface Position {
  kilopost: Meters;
  /** 誤差(m) */
  accuracy: Meters;
  updatedAtMs: number;
  /** 測位不可のとき false */
  valid: boolean;
}

export type ClockSource = "server" | "device";

export interface ClockState {
  source: ClockSource;
  /** サーバー時刻 − 端末時刻 (ms)。最後に同期した値を保持する */
  offsetMs: number;
  lastSyncedAtMs: number | null;
}

/** 走行中 / 停車駅接近 / 停車中 */
export type RunPhase = "running" | "approaching" | "stopped";

export interface Actual {
  stationId: string;
  arrival: SecondsOfDay | null;
  departure: SecondsOfDay | null;
}

/** 浸水域タグの状態。ヒステリシスのため前回値を保持する */
export type HazardState = "outside" | "inside";

export interface TripState {
  train: Train;
  timetable: Timetable;
  master: Master;
  notices: Notice[];
  position: Position;
  clock: ClockState;
  phase: RunPhase;
  actuals: Actual[];
  /** 選択中の通告（UI 状態）。null で未選択 */
  selectedNoticeId: string | null;
  hazard: HazardState;
}

// ---------------------------------------------------------------------------
// コマンド（操作 → 状態）
// ---------------------------------------------------------------------------

export type Command =
  /** 「停車」ボタン。実績の着時刻を記録して stopped へ */
  | { type: "arrive"; atSec: SecondsOfDay }
  /** 「発車」ボタン。実績の発時刻を記録して running へ */
  | { type: "depart"; atSec: SecondsOfDay }
  /** 「戻る」ボタン。直前の実績記録を取り消す */
  | { type: "undo" }
  /** 位置からの駅接近の検知（アダプタ/導出側が発行） */
  | { type: "approach" }
  /** 通告カードのタップ。null で選択解除 */
  | { type: "selectNotice"; id: string | null }
  /** 確認ダイアログで「受領」を押した */
  | { type: "ackNotice"; id: string }
  /** サーバーが受領を確定した */
  | { type: "ackConfirmed"; id: string };

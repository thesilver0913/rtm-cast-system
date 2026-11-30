// 運転支援タブレット: 型定義
// フレームワーク非依存。UI(Svelte)・アダプタ(WebCTC/マスタ)の双方でこの型を共有。
// 仕様の根拠は docs/spec.md。

/** 0 時からの経過秒。24 時超を許容（25:10:00 = 90600）。 */
export type SecondsOfDay = number;

/** メートル。キロ程は m で保持し、表示時に「013 k 232 m」へ変換。 */
export type Meters = number;

// ---------------------------------------------------------------------------
// マスタ系（サーバーまたは既存マスタから取得し、端末にキャッシュ）
// ---------------------------------------------------------------------------

export interface Formation {
  /** 車両形式。例 "313" */
  model: string;
  /** 編成両数。ヘッダーの大数字と「全車」の算出に使用 */
  carCount: number;
}

export interface Train {
  /** 列車番号。例 "2309G"。WebCTC の TrainData.name（RTM の編成の名前欄）と同値 */
  trainNo: string;
  /** 終着駅の駅名。例 "亀山" */
  destination: string;
  formation: Formation;
  /** WebCTC の編成 ID（FormationData.id）。照合に使用 */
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
  /** 発時刻。通過駅では通過時刻を格納。終着駅は null */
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
  /** ダイヤ版。ダイヤ改正での差し替えの単位 */
  version: number;
  /** 進行方向にキロ程が増加なら 1、減少なら -1 */
  kilopostDirection: 1 | -1;
  /** 進行順の並び */
  stops: StopTime[];
}

export interface StationMaster {
  id: string;
  name: string;
  /** ヘッダーの区間速度で使用する略称。例 "名" "河" "亀" */
  short: string;
  kilopost: Meters;
  /** 対応する WebCTC の Waypoint ID（なければ未設定） */
  waypointId?: string;
}

/**
 * 速度制限のマスタ。区間の最高速度（ヘッダーの「名〜河 120 km/h」）と、
 * 個別の速度制限（レーンの速度制限標「70」）を同じ表で保持。
 * 区間の最高速度は駅のキロ程で区切って格納（表示では最寄りの駅の略称）。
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
 * 停止位置目標（駅カードの菱形）。編成両数ごとの停止の目標。
 * マスタにない組み合わせは編成両数をそのまま目標に使用（例 2 両 → 「2」）。
 */
export interface StopTarget {
  stationId: string;
  /** 着線の限定（例 "上本"）。なければその駅のすべての着線 */
  track?: string;
  /** 進行方向の限定（キロ程の増える向きが 1 = 下り、-1 = 上り）。なければ両方向 */
  direction?: 1 | -1;
  carCount: number;
  /** 菱形に出す文字。例 "4" */
  target: string;
}

export interface Signal {
  /** unknown は WebCTC から取得した信号機（種別の情報なし） */
  kind: "home" | "starting" | "block" | "unknown";
  kilopost: Meters;
  stationId: string;
  /** 対象の進行方向（キロ程の増加 1 / 減少 -1）。なしは両方向（自前マスタ） */
  facing?: 1 | -1;
}

export interface HazardZone {
  id: string;
  kind: "flood";
  fromKilopost: Meters;
  toKilopost: Meters;
}

/** 着線・番線の対応。WebCTC の RailGroup uuid と線名・番線を対応。 */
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

/**
 * 通告の種類。受領後は運転台の画面へ常時反映（derive.ts の effectiveTrip）。駅は時刻表の駅の id（= 駅名）で照合
 * - trackChange: 着線変更 / slow: 徐行（区間の両端の駅名と速度） / hold: 運転抑止（指示まで停車）
 * - stopChange: 臨時停車（stop: true）・臨時通過（stop: false） / terminate: 行先変更・打ち切り（その駅を終着に）
 * - other: 自由文
 */
export type NoticeKind =
  | { type: "trackChange"; stationId: string; station: string; track: string }
  | { type: "slow"; from: string; to: string; kmh: number }
  | { type: "hold"; stationId: string; station: string }
  | { type: "stopChange"; stationId: string; station: string; stop: boolean }
  | { type: "terminate"; stationId: string; station: string }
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

/** 通告の宛先。列車、または区間（両端の駅名。区間を通る全列車が対象） */
export type NoticeTarget = { type: "train"; trainNo: string } | { type: "section"; from: string; to: string };

/** バックエンドが保管する通告（指令の画面と運転台の受け渡し）。取り消しは削除 */
export interface ServerNotice {
  id: string;
  number: number;
  target: NoticeTarget;
  kind: NoticeKind;
  /** 通告者（指令者）。名簿（dispatchers.csv）の名前 */
  issuer: string;
  /** ISO 8601 */
  issuedAt: string;
  /** 受領の確定。列車番号 → 時刻（ISO 8601）。区間の通告は列車ごと */
  acks: Record<string, string>;
}

// ---------------------------------------------------------------------------
// 端末内状態
// ---------------------------------------------------------------------------

export interface Position {
  kilopost: Meters;
  /** 誤差(m) */
  accuracy: Meters;
  updatedAtMs: number;
  /** 測位不可時は false */
  valid: boolean;
}

export type ClockSource = "server" | "device";

export interface ClockState {
  source: ClockSource;
  /** サーバー時刻 − 端末時刻 (ms)。最後に同期した値を保持 */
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

/** 浸水域タグの状態。ヒステリシスのため前回値を保持 */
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
  /** 停車（自動記録、または接近中の「次へ」）。実績の着時刻を記録して stopped へ */
  | { type: "arrive"; atSec: SecondsOfDay }
  /** 発車（停車中の「次へ」、または自動送り）。実績の発時刻を記録して running へ */
  | { type: "depart"; atSec: SecondsOfDay }
  /** 「戻る」ボタン。直前の実績記録の取り消し */
  | { type: "undo" }
  /** 位置からの駅接近の検知（アダプタ/導出側が発行） */
  | { type: "approach" }
  /** 通告カードのタップ。null で選択解除 */
  | { type: "selectNotice"; id: string | null }
  /** 確認ダイアログで「受領」の押下 */
  | { type: "ackNotice"; id: string }
  /** サーバーによる受領の確定 */
  | { type: "ackConfirmed"; id: string };

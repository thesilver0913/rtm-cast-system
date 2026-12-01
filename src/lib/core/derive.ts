// 導出値と表示用の整形。すべて純関数（副作用・現在時刻の参照なし）。
// 数値の閾値は調整可能な定数として先頭に集約。値の一覧は docs/tasks.md の「実機で決める調整値」。

import type {
  Actual,
  ClockState,
  HazardState,
  HazardZone,
  Meters,
  Notice,
  RunPhase,
  SecondsOfDay,
  SpeedLimit,
  StationMaster,
  StopTarget,
  StopTime,
  Timetable,
  TripState,
} from "./types.ts";

/** 駅接近とみなす距離。仮の値。実機で調整 */
export const APPROACH_DISTANCE_M: Meters = 500;
/** フォーカスの駅カードの枠と発光を青から橙へ切り替える、次の停車駅までの距離（要望による追加） */
export const NEAR_GLOW_DISTANCE_M: Meters = 300;
/** 浸水域の境界でのタグのちらつきの防止幅。仮の値 */
export const HAZARD_HYSTERESIS_M: Meters = 20;
/** この時間のサーバー同期の途絶で端末時計へ切り替え。仮の値 */
export const CLOCK_STALE_AFTER_MS = 10_000;
/** 列車の座標が、駅を結んだ折れ線からこれ以上の離隔で測位不可（別の線路にいる場合など）。仮の値 */
export const POSITION_MAX_OFFSET_M: Meters = 60;
/** 停車駅のキロ程を過ぎても、この距離まではフォーカス駅に保持（ホームの先での停止）。仮の値 */
export const STOP_OVERRUN_M: Meters = 200;
/** 速度がこの値未満で停止とみなす（WebCTC の画面の四捨五入で 0 km/h）。仮の値 */
export const STOPPED_BELOW_KMH = 0.5;
/** 停車の自動記録の範囲。次の停車駅のキロ程からの距離（前後）。仮の値 */
export const AUTO_ARRIVE_RANGE_M: Meters = 200;
/** 発車の定刻の幅。発時刻からこの秒数未満は「定刻」、以後は遅延。実機の観察 */
export const ON_TIME_WINDOW_SEC = 15;
/** 発車の秒読みの開始。発時刻のこの秒数前から。実機の観察 */
export const COUNTDOWN_FROM_SEC = 60;
/** 発車予告のチャイムの時機。発時刻のこの秒数前（要望による追加） */
export const DEPARTURE_CHIME_SEC = 20;
/** 略図の駅の範囲。駅のキロ程の前後の距離（駅の範囲のマスタがないため）。仮の値 */
export const STATION_HALF_LENGTH_M: Meters = 100;

// ---------------------------------------------------------------------------
// 表示用の整形
// ---------------------------------------------------------------------------

const pad2 = (n: number) => String(n).padStart(2, "0");
const pad3 = (n: number) => String(n).padStart(3, "0");

/** キロ程。13232 → "013 k 232 m" */
export function formatKilopost(m: Meters): string {
  const v = Math.max(0, Math.round(m));
  return `${pad3(Math.floor(v / 1000))} k ${pad3(v % 1000)} m`;
}

/** 大きな時刻。48090 → { hm: "13.41", sec: "30" }（画面の「13.41 30」） */
export function formatClockParts(sec: SecondsOfDay): { hm: string; sec: string } {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return { hm: `${h}.${pad2(m)}`, sec: pad2(sec % 60) };
}

/** 時刻表ストリップの時刻。48090 → { min: ".41", sec: "30" }（時は省略） */
export function formatStripTime(sec: SecondsOfDay): { min: string; sec: string } {
  const m = Math.floor((sec % 3600) / 60);
  return { min: `.${pad2(m)}`, sec: pad2(sec % 60) };
}

/** 駅間時分。195 → { min: "3", sec: "15" }（画面の「3 15」） */
export function formatSegment(sec: number): { min: string; sec: string } {
  return { min: String(Math.floor(sec / 60)), sec: pad2(sec % 60) };
}

/** 時計の表示。サーバー時刻補正後の時刻を 13:08 03 の形に分割 */
export function formatClockHMS(nowMs: number, timeZoneOffsetMin = 540): { hm: string; sec: string } {
  const d = new Date(nowMs + timeZoneOffsetMin * 60_000);
  return {
    hm: `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`,
    sec: pad2(d.getUTCSeconds()),
  };
}

const JST_DATE: Intl.DateTimeFormatOptions = { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" };
const JST_DATE_TIME = new Intl.DateTimeFormat("ja-JP", {
  ...JST_DATE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
/** 日時（ISO 8601）の表示。端末の時間帯によらず日本時間。"2026/12/01 09:05:03" */
export const formatDateTimeJst = (iso: string) => JST_DATE_TIME.format(new Date(iso));
/** 日付の表示。端末の時間帯によらず日本時間。"2026/12/01" */
export const formatDateJst = (iso: string) => new Intl.DateTimeFormat("ja-JP", JST_DATE).format(new Date(iso));

// ---------------------------------------------------------------------------
// 時刻
// ---------------------------------------------------------------------------

/** 補正後の現在時刻(ms) = 端末時刻 + オフセット */
export function correctedNowMs(clock: ClockState, deviceNowMs: number): number {
  return deviceNowMs + clock.offsetMs;
}

/** 補正後の時刻(ms)を 0 時からの秒に変換（停車・発車の実績に使用）。既定は日本時間
 * ponytail: 24 時を過ぎる列車でも 0 時からの秒。遅延の計算の追加時に時刻表の 24 時超へ統一 */
export function secondsOfDayAt(nowMs: number, timeZoneOffsetMin = 540): SecondsOfDay {
  return Math.floor((nowMs / 1000 + timeZoneOffsetMin * 60) % 86400);
}

/** 現在の取得元。同期の途絶中は "device"。オフセットは最後の値を保持 */
export function clockSourceAt(clock: ClockState, deviceNowMs: number): "server" | "device" {
  if (clock.source === "device" || clock.lastSyncedAtMs === null) return "device";
  return deviceNowMs - clock.lastSyncedAtMs > CLOCK_STALE_AFTER_MS ? "device" : "server";
}

// ---------------------------------------------------------------------------
// 時刻表
// ---------------------------------------------------------------------------

/**
 * 駅間時分(秒) = 次駅の着時刻 − 前駅の発時刻。
 * 前駅が通過駅なら、departure に格納した通過時刻を使用。どちらかが欠けていれば null。
 */
export function segmentSeconds(prev: StopTime, next: StopTime): number | null {
  if (prev.departure === null || next.arrival === null) return null;
  return next.arrival - prev.departure;
}

export interface TimetableIssue {
  code: "arrival-after-departure" | "time-reversal" | "pass-has-arrival" | "stop-missing-arrival";
  stationId: string;
  message: string;
}

/**
 * 受信した時刻表の整合性の検証。
 * 「発 ≧ 着」「次駅の着 ≧ 前駅の発」を満たさないものを返却。
 * 返り値が空なら問題なし。問題があっても表示は継続し、警告として扱う。
 */
export function validateTimetable(stops: StopTime[]): TimetableIssue[] {
  const issues: TimetableIssue[] = [];
  stops.forEach((s, i) => {
    if (s.arrival !== null && s.departure !== null && s.arrival > s.departure) {
      issues.push({
        code: "arrival-after-departure",
        stationId: s.id,
        message: `${s.station}: 着が発より後`,
      });
    }
    if (s.kind === "pass" && s.arrival !== null) {
      issues.push({ code: "pass-has-arrival", stationId: s.id, message: `${s.station}: 通過駅に着時刻あり` });
    }
    if (s.kind === "stop" && s.arrival === null && i > 0) {
      issues.push({ code: "stop-missing-arrival", stationId: s.id, message: `${s.station}: 停車駅に着時刻なし` });
    }
    if (i > 0) {
      const gap = segmentSeconds(stops[i - 1], s);
      if (gap !== null && gap < 0) {
        issues.push({
          code: "time-reversal",
          stationId: s.id,
          message: `${stops[i - 1].station}→${s.station}: 前駅の発より前に到着`,
        });
      }
    }
  });
  return issues;
}

// ---------------------------------------------------------------------------
// 位置・フォーカス駅
// ---------------------------------------------------------------------------

/**
 * 次の駅の添字。passIncluded が false なら停車駅のみ（停車・接近の判定用）、true なら通過駅も含む（表示用）。
 * 停車中（着の記録あり・発の未記録）の駅は、位置によらず該当。発車まで次の駅へ移さないため。
 * それ以外は、現在キロ程より進行方向にある最初の駅。停車駅は STOP_OVERRUN_M までの行き過ぎを駅に残留扱い
 * （「停車」の押下前に、駅のキロ程の先で停止した場合）。通過駅はキロ程の通過で次へ。
 * 発の実績がある駅（発車済み）は除外。停止位置が駅のキロ程の手前でも、発車した駅への逆戻りを防ぐため。
 * 該当なし（終着を過ぎた等）は -1。
 */
function nextIndex(tt: Timetable, kilopost: Meters, actuals: Actual[], passIncluded: boolean): number {
  const last = actuals[actuals.length - 1];
  if (last && last.departure === null) {
    const i = tt.stops.findIndex((s) => s.id === last.stationId);
    if (i >= 0) return i;
  }
  const departed = new Set(actuals.filter((a) => a.departure !== null).map((a) => a.stationId));
  return tt.stops.findIndex((s) => {
    if (departed.has(s.id) || (s.kind === "pass" && !passIncluded)) return false;
    return (s.kilopost - kilopost) * tt.kilopostDirection >= (s.kind === "stop" ? -STOP_OVERRUN_M : 0);
  });
}

/** フォーカス駅（画面の拡大カード・ストリップの位置）の添字。通過駅も含む（実機の観察） */
export function focusIndex(tt: Timetable, kilopost: Meters, actuals: Actual[] = []): number {
  return nextIndex(tt, kilopost, actuals, true);
}

/** 次の停車駅の添字。「停車」の記録先と駅接近の判定に使用 */
export function nextStopIndex(tt: Timetable, kilopost: Meters, actuals: Actual[] = []): number {
  return nextIndex(tt, kilopost, actuals, false);
}

/** 次の停車駅までの残り距離(m)。なければ null */
export function distanceToNextStop(tt: Timetable, kilopost: Meters, actuals: Actual[] = []): Meters | null {
  const i = nextStopIndex(tt, kilopost, actuals);
  if (i < 0) return null;
  return Math.abs(tt.stops[i].kilopost - kilopost);
}

/**
 * 停車中のフォーカス駅のカードの補助の文言（実機の観察）。発時刻の COUNTDOWN_FROM_SEC 前から秒読み（それより前は null）、
 * 発時刻から ON_TIME_WINDOW_SEC 未満は「定刻」、以後は 5 秒刻みの遅延。
 * 時刻は 0 時からの秒（24 時超の時刻表とも比較可能なよう、差を ±12 時間に正規化）。
 * ponytail: 1 分以上の遅延の書式は実機で未確認。「N分M秒」で仮置き
 */
export function departureStatus(departure: SecondsOfDay, nowSec: SecondsOfDay): string | null {
  const diff = ((((nowSec - departure) % 86400) + 86400 + 43200) % 86400) - 43200;
  const ms = (sec: number) => (sec < 60 ? `${sec}秒` : `${Math.floor(sec / 60)}分${sec % 60 ? `${sec % 60}秒` : ""}`);
  if (diff < -COUNTDOWN_FROM_SEC) return null;
  if (diff < 0) return `発車時刻まであと${-diff}秒`;
  if (diff < ON_TIME_WINDOW_SEC) return "定刻";
  return `${ms(Math.floor(diff / 5) * 5)}延`;
}

/** 発車予告のチャイムの対象の駅。停車中で、発時刻の DEPARTURE_CHIME_SEC 秒前から発時刻までの間なら駅の id。
 * 1 駅 1 回の再生の管理は画面側（同じ id の間は再生しない） */
export function departureChimeStopId(
  tt: Timetable,
  phase: RunPhase,
  focus: number,
  nowSec: SecondsOfDay,
): string | null {
  const stop = tt.stops[focus];
  if (phase !== "stopped" || !stop || stop.departure === null) return null;
  const left = ((((stop.departure - nowSec) % 86400) + 86400 + 43200) % 86400) - 43200;
  return left >= 0 && left <= DEPARTURE_CHIME_SEC ? stop.id : null;
}

/** 駅接近の判定 */
export function isApproaching(
  tt: Timetable,
  kilopost: Meters,
  actuals: Actual[] = [],
  thresholdM = APPROACH_DISTANCE_M,
): boolean {
  const d = distanceToNextStop(tt, kilopost, actuals);
  return d !== null && d <= thresholdM;
}

/**
 * 自動記録で発行する操作。速度の変化の瞬間のみ（走行 → 停止で「停車」、停止 → 走行で「発車」）。
 * 「停車」は常に自動（実機の観察）で、接近中かつ次の停車駅の近傍（AUTO_ARRIVE_RANGE_M 以内）の場合のみ。
 * 「発車」は autoDepart（自動送り）の場合のみ。手動送りでは「次へ」の押下で記録。
 * 変化の瞬間に限る理由は、「戻る」での取り消し直後の再記録の防止。prevKmh が null（初回）なら発行なし。
 */
export function autoRunCommand(
  state: TripState,
  prevKmh: number | null,
  kmh: number,
  autoDepart = true,
): "arrive" | "depart" | null {
  if (prevKmh === null) return null;
  const was = prevKmh < STOPPED_BELOW_KMH;
  const now = kmh < STOPPED_BELOW_KMH;
  if (!was && now && state.phase === "approaching" && state.position.valid) {
    const d = distanceToNextStop(effectiveTrip(state).trip.timetable, state.position.kilopost, state.actuals);
    return d !== null && d <= AUTO_ARRIVE_RANGE_M ? "arrive" : null;
  }
  if (was && !now && state.phase === "stopped" && autoDepart) return "depart";
  return null;
}

/**
 * 速度制限標に出す制限。現在位置からフォーカス駅までの間の、最も手前の制限。
 * 制限区間の中でも表示。フォーカス駅がなければ null。
 */
export function upcomingSpeedLimit(
  tt: Timetable,
  limits: SpeedLimit[],
  kilopost: Meters,
  actuals: Actual[] = [],
): SpeedLimit | null {
  const i = focusIndex(tt, kilopost, actuals);
  if (i < 0) return null;
  const ahead = (k: Meters) => (k - kilopost) * tt.kilopostDirection;
  const focus = ahead(tt.stops[i].kilopost);
  const near = (l: SpeedLimit) => Math.min(ahead(l.fromKilopost), ahead(l.toKilopost));
  const far = (l: SpeedLimit) => Math.max(ahead(l.fromKilopost), ahead(l.toKilopost));
  const hits = limits
    .filter((l) => l.kind === "restriction" && far(l) >= 0 && near(l) <= focus)
    .sort((a, b) => near(a) - near(b));
  return hits[0] ?? null;
}

/**
 * 臨時の速度制限（徐行）のうち、駅 a のキロ程から進行方向に駅 b のキロ程までの間（a は含まず b は含む）に始まる最初のもの。
 * レーンの駅のカードの間の帯に使用
 */
export function slowLimitStartingBetween(tt: Timetable, limits: SpeedLimit[], aK: Meters, bK: Meters): SpeedLimit | null {
  const d = (k: Meters) => (k - aK) * tt.kilopostDirection;
  const end = d(bK);
  const hits = limits
    .filter((l) => l.kind === "restriction" && l.temporary)
    .map((l) => ({ l, near: Math.min(d(l.fromKilopost), d(l.toKilopost)) }))
    .filter((x) => x.near > 0 && x.near <= end)
    .sort((x, y) => x.near - y.near);
  return hits[0]?.l ?? null;
}

export interface SectionSpeedRow {
  /** 区間の始点・終点の駅の略称（進行方向の順） */
  from: string;
  to: string;
  kmh: number;
}

/**
 * ヘッダーの区間速度の行。現在位置を含む区間から進行方向へ count 区間。
 * 区間の端は最寄りの駅の略称。
 */
export function sectionSpeedRows(
  tt: Timetable,
  limits: SpeedLimit[],
  stations: StationMaster[],
  kilopost: Meters,
  count = 2,
): SectionSpeedRow[] {
  const dir = tt.kilopostDirection;
  const start = (l: SpeedLimit) => (dir === 1 ? lo2(l) : hi2(l));
  const end = (l: SpeedLimit) => (dir === 1 ? hi2(l) : lo2(l));
  const nearest = (k: Meters) =>
    stations.reduce<StationMaster | null>((b, s) => (!b || Math.abs(s.kilopost - k) < Math.abs(b.kilopost - k) ? s : b), null)
      ?.short ?? "";
  return limits
    .filter((l) => l.kind === "section" && (end(l) - kilopost) * dir > 0)
    .sort((a, b) => (start(a) - start(b)) * dir)
    .slice(0, count)
    .map((l) => ({ from: nearest(start(l)), to: nearest(end(l)), kmh: l.kmh }));
}

const lo2 = (l: SpeedLimit) => Math.min(l.fromKilopost, l.toKilopost);
const hi2 = (l: SpeedLimit) => Math.max(l.fromKilopost, l.toKilopost);

/** 駅カードの菱形に出す停止位置目標。マスタになければ編成両数。direction は時刻表の kilopostDirection */
export function stopTargetLabel(
  stop: StopTime,
  track: string,
  carCount: number,
  targets: StopTarget[],
  direction?: 1 | -1,
): string {
  const hit = targets.find(
    (t) =>
      t.stationId === stop.id &&
      t.carCount === carCount &&
      (t.track === undefined || t.track === track) &&
      (t.direction === undefined || t.direction === direction),
  );
  return hit?.target ?? String(carCount);
}

// ---------------------------------------------------------------------------
// 着線の表示（通告）
// ---------------------------------------------------------------------------

export interface DisplayedTrack {
  track: string;
  /** 通告による変更（ハイライト） */
  highlighted: boolean;
}

/** 駅カードに出す着線。通告を反映した時刻表（effectiveTrip）の着線と、通告による変更の印 */
export function displayedTrack(stop: StopTime, marks: Record<string, StopMark>): DisplayedTrack {
  return { track: stop.plannedTrack, highlighted: marks[stop.id]?.track === true };
}

/** その駅に関わる通告の有無（駅カードの「変更あり」の判断に使用。表示は任意） */
export function hasPendingChange(stop: StopTime, notices: Notice[]): boolean {
  return notices.some(
    (n) => n.status !== "acked" && n.kind.type === "trackChange" && n.kind.stationId === stop.id,
  );
}

/** 通告の並び。未受領を先頭に、その中では新しい順 */
export function sortNotices(notices: Notice[]): Notice[] {
  const rank = (n: Notice) => (n.status === "unacked" ? 0 : n.status === "acking" ? 1 : 2);
  return [...notices].sort(
    (a, b) => rank(a) - rank(b) || Date.parse(b.issuedAt) - Date.parse(a.issuedAt),
  );
}

// ---------------------------------------------------------------------------
// 浸水域
// ---------------------------------------------------------------------------

const lo = (z: HazardZone) => Math.min(z.fromKilopost, z.toKilopost);
const hi = (z: HazardZone) => Math.max(z.fromKilopost, z.toKilopost);

/**
 * 浸水域の状態。進入は区間の内側、退出は区間の外側へ margin の離脱後。
 * 境界付近の位置の揺れによるタグのちらつきを防止。
 */
export function nextHazardState(
  prev: HazardState,
  kilopost: Meters,
  zones: HazardZone[],
  marginM: Meters = HAZARD_HYSTERESIS_M,
): HazardState {
  const inside = zones.some((z) => kilopost >= lo(z) && kilopost <= hi(z));
  if (prev === "outside") return inside ? "inside" : "outside";
  const stillNear = zones.some((z) => kilopost >= lo(z) - marginM && kilopost <= hi(z) + marginM);
  return stillNear ? "inside" : "outside";
}

// ---------------------------------------------------------------------------
// 座標 → キロ程
// ---------------------------------------------------------------------------

/** キロ程の基準点（駅の WayPoint）。x, z はワールド座標（1 ブロック = 1 m と見なす） */
export interface KilopostAnchor {
  kilopost: Meters;
  x: number;
  z: number;
}

/**
 * ワールド座標からキロ程への変換。基準点をキロ程の順に結んだ折れ線のうち、最寄りの区間へ射影して内分。
 * axis はその区間の、キロ程の増加方向の単位ベクトル（信号機の向きの判定に使用）。
 * 両端の区間は外へ延長（車庫・引上線など）。折れ線からの距離が maxOffset 超過で null（測位不可）。
 * ponytail: 区間を直線と見なす。曲線で誤差が出る区間は、基準点（WayPoint）の追加で細分化
 */
export function kilopostFromPos(
  anchors: KilopostAnchor[],
  x: number,
  z: number,
  maxOffset = POSITION_MAX_OFFSET_M,
): { kilopost: Meters; offset: Meters; axis: { x: number; z: number } } | null {
  const a = [...anchors].sort((p, q) => p.kilopost - q.kilopost);
  let best: { kilopost: Meters; offset: Meters; axis: { x: number; z: number } } | null = null;
  for (let i = 1; i < a.length; i++) {
    const p = a[i - 1];
    const q = a[i];
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const len2 = dx * dx + dz * dz;
    if (len2 === 0) continue;
    let t = ((x - p.x) * dx + (z - p.z) * dz) / len2;
    if (i > 1) t = Math.max(t, 0);
    if (i < a.length - 1) t = Math.min(t, 1);
    const offset = Math.hypot(x - (p.x + t * dx), z - (p.z + t * dz));
    if (!best || offset < best.offset) {
      const len = Math.sqrt(len2);
      best = { kilopost: Math.round(p.kilopost + t * (q.kilopost - p.kilopost)), offset, axis: { x: dx / len, z: dz / len } };
    }
  }
  return best && best.offset <= maxOffset ? best : null;
}

/** 駅名のキロ程。駅マスタ、なければ時刻表の駅。どちらにもなければ null */
function stationKilopost(tt: Timetable, stations: StationMaster[], name: string): Meters | null {
  return stations.find((s) => s.name === name)?.kilopost ?? tt.stops.find((s) => s.station === name)?.kilopost ?? null;
}

/**
 * 区間の通告の対象の列車か。区間（両端の駅のキロ程の間）と、時刻表の始発〜終着のキロ程の範囲が、長さを持って重なれば対象。
 * キロ程の不明な駅を含む区間は対象外
 */
export function sectionApplies(tt: Timetable, from: string, to: string, stations: StationMaster[]): boolean {
  const a = stationKilopost(tt, stations, from);
  const b = stationKilopost(tt, stations, to);
  if (a === null || b === null || tt.stops.length === 0) return false;
  const ks = tt.stops.map((s) => s.kilopost);
  return Math.min(Math.max(a, b), Math.max(...ks)) > Math.max(Math.min(a, b), Math.min(...ks));
}

// ---------------------------------------------------------------------------
// 通告の反映
// ---------------------------------------------------------------------------

/** 通告による駅の変更の印（画面の強調） */
export interface StopMark {
  track?: true;
  kind?: true;
  hold?: true;
  terminal?: true;
}

/** 駅の変更の印の文言。運転抑止は要対応（赤）、他は青 */
export function markTags(m: StopMark | undefined, kind: StopTime["kind"]): { text: string; alert: boolean }[] {
  if (!m) return [];
  return [
    ...(m.hold ? [{ text: "抑止", alert: true }] : []),
    ...(m.kind ? [{ text: kind === "stop" ? "臨時停車" : "臨時通過", alert: false }] : []),
    ...(m.terminal ? [{ text: "行先変更", alert: false }] : []),
  ];
}

/**
 * 通告を反映した状態。受領済みの通告（と、previewId の選択中の通告）を通告番号の順に反映（後の番号が優先）。
 * 着線変更は着線、臨時停車は着発とも通過時刻で停車、臨時通過は通過時刻（発、なければ着）で通過（始発・終着は対象外）、
 * 行先変更はその駅を終着に（以降の駅の除去と行先の変更。始発は対象外）、徐行は速度制限（臨時）の追加、運転抑止は印のみ。
 * 時刻表にない駅・キロ程の不明な駅の通告は無視。停車・接近の判定（reduce.ts）も受領済みの反映後の時刻表を使用
 */
export function effectiveTrip(state: TripState, previewId: string | null = null): { trip: TripState; marks: Record<string, StopMark> } {
  const applied = state.notices
    .filter((n) => n.kind.type !== "other" && (n.status === "acked" || n.id === previewId))
    .sort((a, b) => a.number - b.number);
  if (applied.length === 0) return { trip: state, marks: {} };
  const tt = state.timetable;
  let stops = [...tt.stops];
  let destination = state.train.destination;
  const speedLimits = [...state.master.speedLimits];
  const marks: Record<string, StopMark> = {};
  const mark = (id: string, m: StopMark) => (marks[id] = { ...marks[id], ...m });
  for (const { kind: k } of applied) {
    if (k.type === "other") continue;
    if (k.type === "slow") {
      const a = stationKilopost(tt, state.master.stations, k.from);
      const b = stationKilopost(tt, state.master.stations, k.to);
      if (a !== null && b !== null)
        speedLimits.push({ kind: "restriction", fromKilopost: Math.min(a, b), toKilopost: Math.max(a, b), kmh: k.kmh, temporary: true });
      continue;
    }
    const i = stops.findIndex((s) => s.id === k.stationId);
    if (i < 0) continue;
    const s = stops[i];
    const inner = i > 0 && i < stops.length - 1;
    if (k.type === "trackChange") {
      stops[i] = { ...s, plannedTrack: k.track };
      mark(s.id, { track: true });
    } else if (k.type === "hold") {
      mark(s.id, { hold: true });
    } else if (k.type === "stopChange" && inner && (s.kind === "stop") !== k.stop) {
      stops[i] = k.stop
        ? { ...s, kind: "stop", arrival: s.departure }
        : { ...s, kind: "pass", arrival: null, departure: s.departure ?? s.arrival };
      mark(s.id, { kind: true });
    } else if (k.type === "terminate" && i > 0) {
      stops = [...stops.slice(0, i), { ...s, kind: "stop", arrival: s.arrival ?? s.departure, departure: null }];
      destination = s.station;
      mark(s.id, { terminal: true });
    }
  }
  return {
    trip: {
      ...state,
      timetable: { ...tt, stops },
      train: { ...state.train, destination },
      master: { ...state.master, speedLimits },
    },
    marks,
  };
}

/** 現在時刻以降に始発を出る列車を、発時刻の早い順に返却（行路の選択の「いまから」）。
 * 発時刻は 24 時超を許容するため、24 時を引いた値が現在時刻以降なら翌 0 時以降の発として扱う */
export function departingAfter<T extends { departure: SecondsOfDay | null }>(trains: T[], nowSec: SecondsOfDay): T[] {
  const wait = (d: number) => (d - 86400 >= nowSec ? d - 86400 : d) - nowSec;
  return trains
    .filter((t) => t.departure !== null && (t.departure >= nowSec || t.departure - 86400 >= nowSec))
    .sort((a, b) => wait(a.departure!) - wait(b.departure!));
}

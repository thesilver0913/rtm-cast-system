// OuDiaSecond（.oud2）の読み取り。テキスト → 木構造 → 型付きの路線データ。
// 形式は非公式なので、このファイルで確認できた範囲だけを扱う。確認した内容は docs/oud2-format.md にまとめてある。
// フレームワーク非依存の純関数。ファイルの読み込みは呼び出し側で行い、文字列を渡す。

export interface Oud2Node {
  /** ブロック名。`Eki.` なら "Eki" */
  name: string;
  /** `キー=値` の行。同じキーが複数あれば最初のものを採る */
  props: Record<string, string>;
  children: Oud2Node[];
}

/** 木構造へ。`名前.` でブロックを開き、`.` だけの行で閉じる。BOM と CRLF を許容する */
export function parseOud2Tree(text: string): Oud2Node {
  const root: Oud2Node = { name: "(root)", props: {}, children: [] };
  const stack: Oud2Node[] = [root];
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    if (raw === ".") {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const eq = raw.indexOf("=");
    if (eq < 0) {
      if (raw.endsWith(".") && raw.length > 1) {
        const node: Oud2Node = { name: raw.slice(0, -1), props: {}, children: [] };
        stack[stack.length - 1].children.push(node);
        stack.push(node);
      }
      continue;
    }
    const key = raw.slice(0, eq);
    const props = stack[stack.length - 1].props;
    if (!(key in props)) props[key] = raw.slice(eq + 1);
  }
  return root;
}

const kids = (n: Oud2Node, name: string) => n.children.filter((c) => c.name === name);

// ---------------------------------------------------------------------------
// 型付きの路線データ
// ---------------------------------------------------------------------------

export interface Oud2Track {
  /** 例 "上本"、"1番線" */
  name: string;
  /** 略称。例 "1" */
  short: string;
}

export interface Oud2Station {
  /** 路線内の並び順（0 始まり）。時刻の添字と対応する */
  index: number;
  name: string;
  tracks: Oud2Track[];
  /** 下り・上りの本線の番線の添字。着線の指定がないときに使う */
  downMain: number;
  upMain: number;
}

export interface Oud2TrainType {
  index: number;
  name: string;
  short: string;
}

/** 駅ごとの運転方法。0 運行なし / 1 停車 / 2 通過 / 3 経由なし */
export type Oud2StopMode = "none" | "stop" | "pass" | "skip";

export interface Oud2StopEntry {
  mode: Oud2StopMode;
  /** 0 時からの秒。24 時超を含む（起点時刻より前の時刻は +24 時間） */
  arrival: number | null;
  departure: number | null;
  /** 駅の番線リストの添字。指定なしは null */
  trackIndex: number | null;
}

export interface Oud2Train {
  direction: "down" | "up";
  /** 種別の添字。未指定は 0 */
  typeIndex: number;
  /** 列車番号。未設定の列車は "" */
  number: string;
  note: string;
  canceled: boolean;
  /** 路線の駅順（Oud2Line.stations）に揃えた配列。上りも駅順に直してある */
  entries: Oud2StopEntry[];
  /** 運用の生データ（`Operation*`）。意味の解釈はしない */
  operations: Record<string, string>;
}

export interface Oud2Diagram {
  name: string;
  trains: Oud2Train[];
}

export interface Oud2Line {
  name: string;
  /** 起点時刻（秒）。1 日の始まり。これより前の時刻は翌日として +24 時間する */
  kitenSec: number;
  kijunDiaIndex: number;
  stations: Oud2Station[];
  trainTypes: Oud2TrainType[];
  diagrams: Oud2Diagram[];
  comment: string;
}

/** 時刻の文字列 → 秒。"1930"、"195910"、"530"（5:30）、"50730"（5:07:30）に対応 */
export function parseOud2Time(s: string, kitenSec: number): number | null {
  if (!/^\d{3,6}$/.test(s)) return null;
  const t = s.length % 2 === 1 ? "0" + s : s; // 先頭の 0 が落ちた 3 桁・5 桁を揃える
  const h = Number(t.slice(0, 2));
  const m = Number(t.slice(2, 4));
  const sec = t.length === 6 ? Number(t.slice(4, 6)) : 0;
  if (m > 59 || sec > 59) return null;
  const v = h * 3600 + m * 60 + sec;
  return v < kitenSec ? v + 86400 : v;
}

const MODE: Record<string, Oud2StopMode> = { "0": "none", "1": "stop", "2": "pass", "3": "skip" };

/** `1;1930/1931$2` の 1 駅分。空文字は「その駅に触れない」（null）。 */
export function parseOud2StopEntry(raw: string, kitenSec: number): Oud2StopEntry | null {
  if (raw === "") return null;
  const [head, trackPart] = raw.split("$");
  const [modeStr, timePart] = head.split(";");
  const mode = MODE[modeStr] ?? "none";
  let arrival: number | null = null;
  let departure: number | null = null;
  if (timePart !== undefined && timePart !== "") {
    const slash = timePart.indexOf("/");
    if (slash >= 0) {
      arrival = parseOud2Time(timePart.slice(0, slash), kitenSec);
      departure = parseOud2Time(timePart.slice(slash + 1), kitenSec);
    } else {
      // 時刻が 1 つだけのとき。起終点の判断は後段（toEntries）で行う
      arrival = departure = parseOud2Time(timePart, kitenSec);
    }
  }
  const trackIndex = trackPart !== undefined && /^\d+$/.test(trackPart) ? Number(trackPart) : null;
  return { mode, arrival, departure, trackIndex };
}

/**
 * 列車の時刻（EkiJikoku）→ 駅順の配列。
 * 上りの時刻は、路線の最後の駅から数えた順に並んでいるので、駅順に直す。
 * 末尾の空の要素は省略されていることがある。
 */
export function parseEkiJikoku(
  raw: string,
  direction: "down" | "up",
  stationCount: number,
  kitenSec: number,
): Oud2StopEntry[] {
  const parts = raw.split(",");
  const entries: Oud2StopEntry[] = Array.from({ length: stationCount }, () => ({
    mode: "none" as Oud2StopMode,
    arrival: null,
    departure: null,
    trackIndex: null,
  }));
  const parsed = parts.map((p) => parseOud2StopEntry(p, kitenSec));
  const touched = parsed.flatMap((e, i) => (e && (e.mode === "stop" || e.mode === "pass") ? [i] : []));
  const first = touched[0];
  const last = touched[touched.length - 1];
  parsed.forEach((e, i) => {
    if (!e || i >= stationCount) return;
    const si = direction === "down" ? i : stationCount - 1 - i;
    const copy = { ...e };
    // 時刻が 1 つだけの停車駅: 起点なら発、終点なら着、途中なら着=発
    if (copy.mode === "stop" && copy.arrival !== null && copy.arrival === copy.departure) {
      if (i === first && i !== last) copy.arrival = null;
      else if (i === last && i !== first) copy.departure = null;
    }
    entries[si] = copy;
  });
  return entries;
}

export function parseOud2Line(text: string): Oud2Line {
  const tree = parseOud2Tree(text);
  const rosen = kids(tree, "Rosen")[0];
  if (!rosen) throw new Error("Rosen ブロックがない。.oud2 ではない可能性がある");

  const kitenRaw = rosen.props["KitenJikoku"] ?? "300";
  const kitenSec = parseOud2Time(kitenRaw.padStart(4, "0"), 0) ?? 3 * 3600;

  const stations: Oud2Station[] = kids(rosen, "Eki").map((e, index) => ({
    index,
    name: e.props["Ekimei"] ?? `駅${index}`,
    tracks: kids(e, "EkiTrack2Cont").flatMap((c) =>
      kids(c, "EkiTrack2").map((t) => ({ name: t.props["TrackName"] ?? "", short: t.props["TrackRyakusyou"] ?? "" })),
    ),
    downMain: Number(e.props["DownMain"] ?? 0),
    upMain: Number(e.props["UpMain"] ?? 0),
  }));

  const trainTypes: Oud2TrainType[] = kids(rosen, "Ressyasyubetsu").map((s, index) => ({
    index,
    name: s.props["Syubetsumei"] ?? "",
    short: s.props["Ryakusyou"] ?? "",
  }));

  const diagrams: Oud2Diagram[] = kids(rosen, "Dia").map((d) => {
    const trains: Oud2Train[] = [];
    for (const dir of ["down", "up"] as const) {
      const block = kids(d, dir === "down" ? "Kudari" : "Nobori")[0];
      if (!block) continue;
      for (const r of kids(block, "Ressya")) {
        trains.push({
          direction: dir,
          typeIndex: Number(r.props["Syubetsu"] ?? 0),
          number: r.props["Ressyabangou"] ?? "",
          note: r.props["Bikou"] ?? "",
          canceled: r.props["Canceled"] === "1",
          entries: parseEkiJikoku(r.props["EkiJikoku"] ?? "", dir, stations.length, kitenSec),
          operations: Object.fromEntries(Object.entries(r.props).filter(([k]) => k.startsWith("Operation"))),
        });
      }
    }
    return { name: d.props["DiaName"] ?? "", trains };
  });

  return {
    name: rosen.props["Rosenmei"] ?? "",
    kitenSec,
    kijunDiaIndex: Number(rosen.props["KijunDiaIndex"] ?? 0),
    stations,
    trainTypes,
    diagrams,
    comment: (rosen.props["Comment"] ?? "").replace(/\\n/g, "\n"),
  };
}

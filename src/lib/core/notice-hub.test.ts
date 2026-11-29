import { expect, test } from "vitest";
import { ackServerNotice, addNotice, cancelServerNotice, matchNotice, noticeText, parseNoticeInput } from "./notice-hub.ts";

const other = { type: "other", title: "運転規制", body: "25 km/h 以下" } as const;

test("通告の入力の検査（宛先・種別・通告者の必須項目、区間はその他のみ）", () => {
  expect(
    parseNoticeInput({ target: { type: "train", trainNo: " 7001 " }, kind: { type: "trackChange", station: "水神", track: "下1" }, issuer: "葛城ひなた" }),
  ).toEqual({
    target: { type: "train", trainNo: "7001" },
    kind: { type: "trackChange", stationId: "水神", station: "水神", track: "下1" },
    issuer: "葛城ひなた",
  });
  expect(parseNoticeInput({ target: { type: "section", from: "寺坂", to: "桂" }, kind: other, issuer: "a" })?.target.type).toBe("section");
  expect(parseNoticeInput({ target: { type: "section", from: "寺坂", to: "桂" }, kind: { type: "trackChange", station: "桂", track: "1" }, issuer: "a" })).toBe(null);
  expect(parseNoticeInput({ target: { type: "section", from: "桂", to: "桂" }, kind: other, issuer: "a" })).toBe(null); // 同じ駅の区間は不可
  expect(parseNoticeInput({ target: { type: "train", trainNo: "7001" }, kind: other, issuer: "" })).toBe(null); // 通告者なし
  expect(parseNoticeInput({ target: { type: "train", trainNo: "" }, kind: other, issuer: "a" })).toBe(null);
  expect(parseNoticeInput({ target: { type: "train", trainNo: "7001" }, kind: { ...other, body: "x".repeat(401) }, issuer: "a" })).toBe(null);
  expect(parseNoticeInput(null)).toBe(null);
});

test("追加の種類の入力の検査（徐行は区間あて可で範囲は宛先の区間、速度は 5〜160 の整数）", () => {
  const train = { type: "train", trainNo: "7001" };
  const section = { type: "section", from: "寺坂", to: "桂" };
  expect(parseNoticeInput({ target: section, kind: { type: "slow", from: "x", to: "y", kmh: 25 }, issuer: "a" })?.kind).toEqual({
    type: "slow",
    from: "寺坂",
    to: "桂",
    kmh: 25,
  });
  expect(parseNoticeInput({ target: train, kind: { type: "slow", from: "寺坂", to: "桂", kmh: 4 }, issuer: "a" })).toBe(null);
  expect(parseNoticeInput({ target: train, kind: { type: "slow", from: "寺坂", to: "桂", kmh: 25.5 }, issuer: "a" })).toBe(null);
  expect(parseNoticeInput({ target: train, kind: { type: "hold", station: " 水神 " }, issuer: "a" })?.kind).toEqual({
    type: "hold",
    stationId: "水神",
    station: "水神",
  });
  expect(parseNoticeInput({ target: train, kind: { type: "stopChange", station: "水神", stop: "yes" }, issuer: "a" })).toBe(null);
  expect(parseNoticeInput({ target: train, kind: { type: "stopChange", station: "水神", stop: false }, issuer: "a" })?.kind.type).toBe("stopChange");
  expect(parseNoticeInput({ target: section, kind: { type: "terminate", station: "水神" }, issuer: "a" })).toBe(null); // 区間あては不可
  expect(noticeText({ type: "terminate", stationId: "水神", station: "水神" })).toEqual({ title: "行先変更", body: "水神止まり" });
});

test("通告の作成・受領・取り消し（番号は連番で取り消した番号は再利用なし、受領は列車ごとに冪等）", () => {
  const train = { target: { type: "train", trainNo: "7001" }, kind: other, issuer: "a" } as const;
  const section = { target: { type: "section", from: "寺坂", to: "桂" }, kind: other, issuer: "a" } as const;
  let list = addNotice([], 0, train, "x", "2026-06-22T03:00:00.000Z");
  list = addNotice(list, 1, section, "y", "2026-06-22T03:01:00.000Z");
  expect(addNotice(cancelServerNotice(list, "y"), 2, train, "z", "2026-06-22T03:05:00.000Z")[1].number).toBe(3);
  expect(list.map((n) => n.number)).toEqual([1, 2]);
  expect(ackServerNotice(list, "x", "7003", "2026-06-22T03:02:00.000Z")).toBe(list); // 別の列車あては不変
  list = ackServerNotice(list, "x", "7001", "2026-06-22T03:02:00.000Z");
  expect(ackServerNotice(list, "x", "7001", "2026-06-22T03:09:00.000Z")).toBe(list); // 二重の受領は不変
  list = ackServerNotice(ackServerNotice(list, "y", "7001", "2026-06-22T03:03:00.000Z"), "y", "7003", "2026-06-22T03:04:00.000Z");
  expect(Object.keys(list[1].acks)).toEqual(["7001", "7003"]); // 区間の通告は列車ごと
  expect(cancelServerNotice(list, "x").map((n) => n.id)).toEqual(["y"]);
});

test("通告の検索（空白区切りの全語が、番号・種別・宛先・通告者・本文のどれかに含まれる）", () => {
  const [n] = addNotice([], 0, { target: { type: "section", from: "寺坂", to: "桂" }, kind: other, issuer: "葛城ひなた" }, "x", "2026-06-22T03:00:00.000Z");
  expect(matchNotice(n, "")).toBe(true);
  expect(matchNotice(n, "寺坂 25")).toBe(true);
  expect(matchNotice(n, "葛城")).toBe(true);
  expect(matchNotice(n, "規制 7001")).toBe(false);
});

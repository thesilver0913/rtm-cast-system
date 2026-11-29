import { expect, test } from "vitest";
import { ackServerNotice, addNotice, cancelServerNotice, parseNoticeInput } from "./notice-hub.ts";

test("通告の入力の検査（種別ごとの必須項目、空文字・長すぎる値は不可）", () => {
  expect(parseNoticeInput({ trainNo: " 7001 ", kind: { type: "trackChange", station: "水神", track: "下1" } })).toEqual({
    trainNo: "7001",
    kind: { type: "trackChange", stationId: "水神", station: "水神", track: "下1" },
  });
  expect(parseNoticeInput({ trainNo: "7001", kind: { type: "other", title: "徐行", body: "25 km/h" } })?.kind.type).toBe("other");
  expect(parseNoticeInput({ trainNo: "", kind: { type: "other", title: "a", body: "b" } })).toBe(null);
  expect(parseNoticeInput({ trainNo: "7001", kind: { type: "trackChange", station: "水神" } })).toBe(null);
  expect(parseNoticeInput({ trainNo: "7001", kind: { type: "other", title: "a", body: "x".repeat(401) } })).toBe(null);
  expect(parseNoticeInput(null)).toBe(null);
});

test("通告の作成・受領・取り消し（番号は連番、受領は冪等）", () => {
  const input = { trainNo: "7001", kind: { type: "other", title: "a", body: "b" } } as const;
  let list = addNotice([], input, "x", "2026-06-22T03:00:00.000Z");
  list = addNotice(list, input, "y", "2026-06-22T03:01:00.000Z");
  expect(list.map((n) => n.number)).toEqual([1, 2]);
  list = ackServerNotice(list, "x", "2026-06-22T03:02:00.000Z");
  expect(ackServerNotice(list, "x", "2026-06-22T03:09:00.000Z")).toBe(list); // 二重の受領は不変
  expect(list[0].ackedAt).toBe("2026-06-22T03:02:00.000Z");
  expect(cancelServerNotice(list, "x").map((n) => n.id)).toEqual(["y"]);
});

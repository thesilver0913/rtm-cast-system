import { expect, test, vi } from "vitest";
import { pollWhileVisible } from "./poll.ts";

test("定期取得: 表示中は間隔ごとに実行、非表示中は停止、再表示で即時に再開、停止後は実行なし", async () => {
  vi.useFakeTimers();
  const doc = new EventTarget() as EventTarget & { visibilityState: string };
  doc.visibilityState = "visible";
  let n = 0;
  const stop = pollWhileVisible(() => void n++, 1000, doc as unknown as Document);
  await vi.advanceTimersByTimeAsync(0);
  expect(n).toBe(1);
  await vi.advanceTimersByTimeAsync(2000);
  expect(n).toBe(3);

  doc.visibilityState = "hidden";
  doc.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(10000);
  expect(n).toBe(3); // 予約済みの回も非表示なら実行なし

  doc.visibilityState = "visible";
  doc.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(n).toBe(4);

  stop();
  await vi.advanceTimersByTimeAsync(10000);
  expect(n).toBe(4);
  vi.useRealTimers();
});

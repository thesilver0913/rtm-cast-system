// ポーリングの共通処理。画面の非表示中（裏のタブ、端末のスリープ）は停止し、再表示で即時に再開。
// 見ていない端末からのサーバーへのリクエストの抑制が目的（2026-11-30 決定）。

/** 画面の表示中のみ、tick を間隔ごとに実行（前回の完了後に次を予約）。停止用の関数を返却 */
export function pollWhileVisible(tick: () => Promise<void> | void, intervalMs: number, doc = globalThis.document): () => void {
  let stopped = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hidden = () => doc?.visibilityState === "hidden";
  const run = async () => {
    clearTimeout(timer);
    timer = undefined;
    if (stopped || running || hidden()) return;
    running = true;
    try {
      await tick();
    } finally {
      running = false;
    }
    if (!stopped && !hidden()) timer = setTimeout(run, intervalMs);
  };
  const onVisibility = () => {
    if (!hidden()) void run();
  };
  doc?.addEventListener("visibilitychange", onVisibility);
  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    doc?.removeEventListener("visibilitychange", onVisibility);
  };
}

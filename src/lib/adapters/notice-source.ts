// NoticeSource。通告の受け渡しのバックエンド（デモ版は worker/demo.ts の /notices）との接続。
// 運転台: 自車あて（と全区間）の一覧の定期取得と、受領の送信。受領は未送信キュー（localStorage）を経由し、送信の成功まで再送。
//   受領の送信は通告 id と列車番号で冪等（二重の送信も無害）なため、冪等キーは通告 id と列車番号の組。
// 指令: 全件の取得・作成・取り消し（合言葉）。
// ponytail: 配信は定期取得（3 秒）。WebSocket / SSE は本番のバックエンド（M6）で

import type { NoticeInput } from "../core/notice-hub.ts";
import type { ServerNotice } from "../core/types.ts";

export const NOTICE_POLL_MS = 3000;
const QUEUE_KEY = "ackQueue";

export interface DriverNoticeSource {
  /** 自車あての一覧を一定間隔で通知（自車の受領の送信待ちの id を添える）。停止用の関数を返却 */
  watch(trainNo: string, onList: (list: ServerNotice[], pending: string[]) => void, onError: (message: string) => void): () => void;
  /** 受領の送信（キューへ追加し、即時に送信を試行） */
  ack(id: string, trainNo: string): void;
}

type Pending = { id: string; trainNo: string };

export function driverNoticeSource(base = "/notices", intervalMs = NOTICE_POLL_MS): DriverNoticeSource {
  // 旧形式（id のみ）の残りは破棄
  const queue = (): Pending[] =>
    (JSON.parse(globalThis.localStorage?.getItem(QUEUE_KEY) ?? "[]") as unknown[]).filter(
      (p): p is Pending => typeof p === "object" && p !== null && "trainNo" in p,
    );
  const setQueue = (items: Pending[]) => localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  const same = (a: Pending) => (b: Pending) => a.id === b.id && a.trainNo === b.trainNo;
  const flush = async () => {
    for (const p of queue()) {
      const res = await fetch(`${base}/${encodeURIComponent(p.id)}/ack?train=${encodeURIComponent(p.trainNo)}`, { method: "POST" }).catch(
        () => null,
      );
      if (res?.ok) setQueue(queue().filter((x) => !same(p)(x)));
    }
  };
  return {
    watch(trainNo, onList, onError) {
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tick = async () => {
        try {
          await flush();
          const res = await fetch(`${base}?train=${encodeURIComponent(trainNo)}`);
          if (!res.ok) throw new Error(`通告の取得が ${res.status} を返却`);
          const list: ServerNotice[] = await res.json();
          // 受領の確定した通告はキューから除去（送信の応答の喪失時）
          setQueue(queue().filter((p) => !(p.trainNo === trainNo && list.some((n) => n.id === p.id && n.acks[trainNo]))));
          if (!stopped) onList(list, queue().filter((p) => p.trainNo === trainNo).map((p) => p.id));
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
    ack(id, trainNo) {
      if (!queue().some(same({ id, trainNo }))) setQueue([...queue(), { id, trainNo }]);
      void flush();
    },
  };
}

/** 合言葉の不一致（再入力が必要） */
export class UnauthorizedError extends Error {}

export interface DispatchNoticeSource {
  list(): Promise<ServerNotice[]>;
  create(input: NoticeInput): Promise<ServerNotice>;
  cancel(id: string): Promise<void>;
}

export function dispatchNoticeSource(token: string, base = "/notices"): DispatchNoticeSource {
  const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const res = await fetch(base + path, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
    if (res.status === 401) throw new UnauthorizedError("合言葉の不一致");
    if (!res.ok) throw new Error(`通告の操作が ${res.status} を返却`);
    return res.json();
  };
  return {
    list: () => call<ServerNotice[]>(""),
    create: (input) => call<ServerNotice>("", { method: "POST", body: JSON.stringify(input) }),
    cancel: async (id) => {
      await call(`/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
  };
}

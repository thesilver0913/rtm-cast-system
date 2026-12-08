// 使用中のダイヤの取得と切り替え（自前のサーバーの /dia。server/index.ts）。
// 取得は認証なし（運転台・指令）、切り替えは指令のパスワード。ダイヤの一覧は dias.csv（master-source.ts）。
// デモ版の Worker と開発サーバーには /dia がないため、取得結果は null（dias.csv の先頭を使用。切り替えは非表示）。
import { UnauthorizedError } from "./notice-source.ts";

/**
 * サーバーの使用中のダイヤ。id は未設定なら null。
 * /dia のないサーバー（切り替え不可）・取得不可なら null
 */
export async function diaStatus(): Promise<{ id: string | null } | null> {
  try {
    const res = await fetch("/dia", { cache: "no-store" });
    if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) return null;
    const body = (await res.json()) as { id?: unknown };
    return { id: typeof body.id === "string" ? body.id : null };
  } catch {
    return null;
  }
}

/** 使用中のダイヤの ID。未設定・/dia のないサーバー・取得不可なら null */
export const activeDiaId = async (): Promise<string | null> => (await diaStatus())?.id ?? null;

/** ダイヤの切り替え（指令）。失敗なら例外（理由の文言） */
export async function switchDia(token: string, id: string): Promise<void> {
  const res = await fetch("/dia", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (res.status === 401) throw new UnauthorizedError("パスワードの不一致");
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `ダイヤの切り替えの失敗（${res.status}）`);
}

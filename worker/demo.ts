// デモ版の Worker。画面は静的アセット（build/）で配信し、/api/* と /notices* のみここで処理。
// /api/*: WebCTC へ中継（同一オリジン化）。WebCTC の URL は secret（WEBCTC_URL）に格納し、リポジトリには不掲載。GET のみ。
// /notices*: 通告の受け渡し（M6 の代わりのデモ用の保管。Durable Object 1 つに全件を保管）。規則は src/lib/core/notice-hub.ts。
//   GET  /notices?train=7001  運転台。自車あてと全区間の通告（認証なし。区間は運転台が自車の時刻表で絞り込み）
//   POST /notices/:id/ack?train=7001  運転台。その列車の受領（認証なし、冪等）
//   GET  /notices             指令。全件（パスワード）
//   POST /notices             指令。作成（パスワード）
//   DELETE /notices/:id       指令。取り消し（パスワード）
// パスワードは secret（DISPATCH_TOKEN）。Authorization: Bearer <パスワード>
import { DurableObject } from 'cloudflare:workers';
import { ackServerNotice, addNotice, cancelServerNotice, isForTrain, parseNoticeInput } from '../src/lib/core/notice-hub.ts';
import type { ServerNotice } from '../src/lib/core/types.ts';

interface Env {
	WEBCTC_URL?: string;
	DISPATCH_TOKEN?: string;
	NOTICES: { getByName(name: string): { fetch(req: Request): Promise<Response> } };
}

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export class NoticeHub extends DurableObject {
	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url);
		const [, , id, action] = url.pathname.split('/'); // /notices/:id/ack
		// 本文は保管の読み出しの前に取得（読み出しから書き込みまでの間に他の要求を挟まないため）
		const body = req.method === 'POST' && !id ? await req.json().catch(() => null) : null;
		// 旧形式（宛先・列車ごとの受領なし。b8f5999 まで）の通告は破棄
		const list = ((await this.ctx.storage.get<ServerNotice[]>('notices')) ?? []).filter((n) => n.target && n.acks);
		const save = (next: ServerNotice[]) => (next === list ? Promise.resolve() : this.ctx.storage.put('notices', next));
		const now = new Date().toISOString();

		if (req.method === 'GET') {
			const train = url.searchParams.get('train');
			return json(train === null ? list : list.filter((n) => isForTrain(n, train)));
		}
		if (req.method === 'POST' && id && action === 'ack') {
			const train = url.searchParams.get('train');
			if (!train) return json({ error: '列車番号なし' }, 400);
			await save(ackServerNotice(list, id, train, now));
			return json({ ok: true });
		}
		if (req.method === 'POST' && !id) {
			const input = parseNoticeInput(body);
			if (!input) return json({ error: '入力の不備' }, 400);
			const next = addNotice(list, (await this.ctx.storage.get<number>('lastNumber')) ?? 0, input, crypto.randomUUID(), now);
			await this.ctx.storage.put('lastNumber', next[next.length - 1].number);
			await save(next);
			return json(next[next.length - 1], 201);
		}
		if (req.method === 'DELETE' && id) {
			await save(cancelServerNotice(list, id));
			return json({ ok: true });
		}
		return json({ error: '不明な操作' }, 404);
	}
}

/** 指令の操作（全件の取得・作成・取り消し）か */
const needsToken = (req: Request, url: URL) =>
	!(req.method === 'GET' && url.searchParams.has('train')) && !(req.method === 'POST' && url.pathname.endsWith('/ack'));

export default {
	async fetch(req: Request, env: Env): Promise<Response> {
		const url = new URL(req.url);
		if (url.pathname === '/notices' || url.pathname.startsWith('/notices/')) {
			if (needsToken(req, url)) {
				if (!env.DISPATCH_TOKEN) return json({ error: 'DISPATCH_TOKEN 未設定' }, 503);
				if (req.headers.get('authorization') !== `Bearer ${env.DISPATCH_TOKEN}`) return json({ error: 'パスワードの不一致' }, 401);
			}
			return env.NOTICES.getByName('all').fetch(req);
		}
		if (req.method !== 'GET') return new Response('GET のみ', { status: 405 });
		if (!env.WEBCTC_URL) return new Response('WEBCTC_URL 未設定', { status: 503 });
		return fetch(new URL(url.pathname + url.search, env.WEBCTC_URL));
	}
};

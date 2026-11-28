// デモ版の Worker。画面は静的アセット（build/）で配信し、/api/* のみここで WebCTC へ中継（同一オリジン化）。
// WebCTC の URL は Worker の secret（WEBCTC_URL）に格納し、リポジトリには不掲載。読み取りの GET のみ許可。
export default {
	async fetch(req: Request, env: { WEBCTC_URL?: string }): Promise<Response> {
		if (req.method !== 'GET') return new Response('GET のみ', { status: 405 });
		if (!env.WEBCTC_URL) return new Response('WEBCTC_URL 未設定', { status: 503 });
		const url = new URL(req.url);
		return fetch(new URL(url.pathname + url.search, env.WEBCTC_URL));
	}
};

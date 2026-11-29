<!--
	指令の画面の入口（/dispatch。docs/tasks.md の M6b）。合言葉の入力の後、通告の一覧を定期取得（NoticeSource）。
	宛先の候補は WebCTC の走行中の列車（LiveSource）とダイヤの列車（MasterSource）、着変の駅の候補はその列車の停車駅。
	合言葉は端末に保存（localStorage）。不一致の応答で消去し、再入力
-->
<script lang="ts">
	import { httpMasterSource, type RouteMaster } from '#lib/adapters/master-source.ts';
	import { dispatchNoticeSource, NOTICE_POLL_MS, UnauthorizedError } from '#lib/adapters/notice-source.ts';
	import { webctcLiveSource } from '#lib/adapters/webctc.ts';
	import type { NoticeInput } from '#lib/core/notice-hub.ts';
	import type { ServerNotice } from '#lib/core/types.ts';
	import DispatchScreen from '#lib/ui/DispatchScreen.svelte';
	import NoticeDetailDialog from '#lib/ui/NoticeDetailDialog.svelte';
	import NoticeFormDialog from '#lib/ui/NoticeFormDialog.svelte';

	const TOKEN_KEY = 'dispatchToken';
	let token = $state(globalThis.localStorage?.getItem(TOKEN_KEY) ?? '');
	let input = $state('');
	let notices = $state.raw<ServerNotice[]>([]);
	let error = $state('');
	let route = $state.raw<RouteMaster | null>(null);
	let running = $state.raw<string[]>([]);
	let creating = $state(false);
	let opened = $state.raw<ServerNotice | null>(null);

	const source = $derived(token ? dispatchNoticeSource(token) : null);

	function logout(message = '') {
		localStorage.removeItem(TOKEN_KEY);
		token = '';
		notices = [];
		error = message;
	}
	function login(e: SubmitEvent) {
		e.preventDefault();
		localStorage.setItem(TOKEN_KEY, input.trim());
		token = input.trim();
		input = '';
		error = '';
	}
	const fail = (e: unknown) => (e instanceof UnauthorizedError ? logout('合言葉の不一致') : (error = e instanceof Error ? e.message : String(e)));

	async function refresh() {
		if (!source) return;
		try {
			notices = await source.list();
			error = '';
		} catch (e) {
			fail(e);
		}
	}
	$effect(() => {
		if (!source) return;
		refresh();
		const id = setInterval(refresh, NOTICE_POLL_MS);
		return () => clearInterval(id);
	});

	// 宛先の候補（取得の失敗は候補なしで継続）
	$effect(() => {
		httpMasterSource().load().then((r) => (route = r), () => {});
	});
	$effect(() => {
		if (!token) return;
		return webctcLiveSource().watch(
			(list) => (running = [...new Set(list.map((f) => f.name).filter((n) => n && n !== 'no_name'))].sort()),
			() => {}
		);
	});
	/** 列車番号 → ダイヤの列車のキー */
	const keys = $derived(new Map(route?.works.flatMap((w) => w.trains.map((t) => [t.trainNo, t.key] as const)) ?? []));
	const trains = $derived([...new Set([...running, ...[...keys.keys()].sort()])]);
	const stationsOf = (trainNo: string): string[] => {
		const key = keys.get(trainNo);
		const tt = key ? route?.train(key)?.timetable : null;
		return tt ? tt.stops.filter((s) => s.kind === 'stop').map((s) => s.station) : (route?.master.stations.map((s) => s.name) ?? []);
	};

	async function create(n: NoticeInput) {
		if (!source) return;
		try {
			await source.create(n);
		} catch (e) {
			if (e instanceof UnauthorizedError) logout('合言葉の不一致');
			throw e;
		}
		await refresh();
	}
	async function cancel(id: string) {
		if (!source) return;
		await source.cancel(id);
		await refresh();
	}
</script>

<svelte:head><title>運転通告（指令）</title></svelte:head>

{#if !token}
	<main class="login">
		<form onsubmit={login}>
			<h1>運転通告</h1>
			<label>
				<span>合言葉</span>
				<input type="password" bind:value={input} autocomplete="current-password" required />
			</label>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button type="submit" disabled={!input.trim()}>開始</button>
		</form>
	</main>
{:else}
	<DispatchScreen {notices} {error} onnew={() => (creating = true)} onopen={(n) => (opened = n)} onlogout={() => logout()} />
	<NoticeFormDialog open={creating} {trains} {stationsOf} onsubmit={create} onclose={() => (creating = false)} />
	<NoticeDetailDialog notice={opened} oncancel={cancel} onclose={() => (opened = null)} />
{/if}

<style>
	.login {
		display: grid;
		place-items: center;
		min-height: 100dvh;
		background: var(--color-dispatch-side);
		color: var(--color-text);
	}
	form {
		display: grid;
		gap: 24px;
		width: 360px;
	}
	h1,
	span,
	.error,
	button {
		margin: 0;
		text-box: trim-both cap alphabetic;
	}
	h1 {
		font-size: 34px;
		font-weight: 700;
	}
	label {
		display: grid;
		gap: 12px;
	}
	span {
		display: block;
		font-size: 16px;
		font-weight: 600;
	}
	input {
		box-sizing: border-box;
		width: 100%;
		padding: 14px;
		border: none;
		border-radius: 8px;
		background: var(--color-text);
		color: var(--color-bg);
		font: inherit;
		font-size: 18px;
	}
	.error {
		font-size: 15px;
		font-weight: 600;
		color: var(--color-text);
	}
	button {
		height: 54px;
		border: none;
		border-radius: 10px;
		background: var(--color-blue);
		color: var(--color-text);
		font: inherit;
		font-size: 18px;
		font-weight: 700;
	}
	button:disabled {
		background: var(--color-surface-2);
		color: var(--color-text-secondary);
	}
</style>

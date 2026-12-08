<!--
	指令の画面の入口（/dispatch。docs/tasks.md の M6b）。パスワードの入力の後、通告の一覧を定期取得（NoticeSource）。
	宛先の候補は WebCTC の走行中の列車（LiveSource）とダイヤの列車（MasterSource）、着変の駅の候補はその列車の停車駅。
	通告者は指令者の名簿（dispatchers.csv）から選択し、端末に保存。
	パスワードは端末に保存（localStorage）。不一致の応答で消去し、再入力
	稼働中のバージョンと最新のリリースを取得（UpdateSource。1 分ごと、アップデート中は 3 秒ごと）。再起動でバージョンが変われば再読み込み
	使用中のダイヤ（/dia）とダイヤの一覧（dias.csv）を取得し、切り替え（DiaDialog）。切り替えの後は宛先の候補のマスタも読み直し
-->
<script lang="ts">
	import { diaStatus, switchDia } from '#lib/adapters/dia-source.ts';
	import { httpDias, httpDispatchers, httpMasterSource, type DiaEntry, type RouteMaster } from '#lib/adapters/master-source.ts';
	import DiaDialog from '#lib/ui/DiaDialog.svelte';
	import { dispatchNoticeSource, NOTICE_POLL_MS, UnauthorizedError } from '#lib/adapters/notice-source.ts';
	import { pollWhileVisible } from '#lib/adapters/poll.ts';
	import { updateSource } from '#lib/adapters/update-source.ts';
	import type { VersionInfo } from '#lib/core/release.ts';
	import UpdateDialog from '#lib/ui/UpdateDialog.svelte';
	import { webctcLiveSource } from '#lib/adapters/webctc.ts';
	import { targetText, type NoticeInput } from '#lib/core/notice-hub.ts';
	import type { ServerNotice } from '#lib/core/types.ts';
	import DispatchScreen from '#lib/ui/DispatchScreen.svelte';
	import NoticeDetailDialog from '#lib/ui/NoticeDetailDialog.svelte';
	import NoticeFormDialog from '#lib/ui/NoticeFormDialog.svelte';

	const TOKEN_KEY = 'dispatchToken';
	const ISSUER_KEY = 'dispatcher';
	let dispatchers = $state.raw<string[]>([]);
	let issuer = $state(globalThis.localStorage?.getItem(ISSUER_KEY) ?? '');
	function setIssuer(name: string) {
		issuer = name;
		localStorage.setItem(ISSUER_KEY, name);
	}
	let token = $state(globalThis.localStorage?.getItem(TOKEN_KEY) ?? '');
	let input = $state('');
	let notices = $state.raw<ServerNotice[]>([]);
	let error = $state('');
	let route = $state.raw<RouteMaster | null>(null);
	let running = $state.raw<string[]>([]);
	let creating = $state(false);
	let opened = $state.raw<ServerNotice | null>(null);

	const source = $derived(token ? dispatchNoticeSource(token) : null);

	// アップデート（自前のサーバーのみ。他は version が null で非表示）
	const updater = $derived(token ? updateSource(token) : null);
	let version = $state.raw<VersionInfo | null>(null);
	let updating = $state(false);
	const busy = $derived(version?.update.state === 'running' || version?.update.state === 'restarting');
	async function checkVersion() {
		if (!updater) return;
		const before = version?.current;
		try {
			const v = await updater.version();
			// 再起動の後、バージョンが変われば新しい画面を読み込み
			if (before && v && v.current !== before) location.reload();
			version = v;
		} catch (e) {
			if (e instanceof UnauthorizedError) logout('パスワードの不一致');
			// アップデート中の再起動の間は接続不可が正常のため、表示を維持
		}
	}
	$effect(() => {
		if (!updater) return;
		return pollWhileVisible(checkVersion, busy ? 3000 : 60_000);
	});
	async function startUpdate(tag: string) {
		if (!updater) return;
		await updater.start(tag);
		await checkVersion();
	}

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
	const fail = (e: unknown) => (e instanceof UnauthorizedError ? logout('パスワードの不一致') : (error = e instanceof Error ? e.message : String(e)));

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
		// 画面の非表示中は停止（pollWhileVisible）
		return pollWhileVisible(refresh, NOTICE_POLL_MS);
	});

	// ダイヤの切り替え（/dia のあるサーバーのみ。ほかは dias が空で非表示）
	let dias = $state.raw<DiaEntry[]>([]);
	let switchingDia = $state(false);
	const activeDia = $derived(route?.dia?.id ?? null);
	const loadRoute = () => httpMasterSource().load().then((r) => (route = r), () => {});
	$effect(() => {
		Promise.all([diaStatus(), httpDias()]).then(
			([status, list]) => (dias = status ? list : []),
			() => (dias = [])
		);
	});
	async function changeDia(id: string) {
		try {
			await switchDia(token, id);
		} catch (e) {
			if (e instanceof UnauthorizedError) logout('パスワードの不一致');
			throw e;
		}
		await loadRoute();
	}

	// 宛先の候補（取得の失敗は候補なしで継続）
	$effect(() => {
		loadRoute();
		httpDispatchers().then(
			(list) => {
				dispatchers = list;
				// 未選択・名簿にない名前は名簿の先頭
				if (!list.includes(issuer) && list.length) setIssuer(list[0]);
			},
			(e) => (error = e instanceof Error ? e.message : String(e))
		);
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
	const allStations = $derived(route?.master.stations.map((s) => s.name) ?? []);
	const stationsOf = (trainNo: string): string[] => {
		const key = keys.get(trainNo);
		const tt = key ? route?.train(key)?.timetable : null;
		return tt ? tt.stops.map((s) => s.station) : allStations;
	};

	/** 宛先ごとに 1 件ずつ作成（指令番号は連番）。途中の失敗では、作成済みの宛先と未作成の宛先を示して中断 */
	async function create(inputs: NoticeInput[]) {
		if (!source) return;
		const done: string[] = [];
		try {
			for (const n of inputs) {
				await source.create(n);
				done.push(targetText(n.target));
			}
		} catch (e) {
			if (e instanceof UnauthorizedError) logout('パスワードの不一致');
			const rest = inputs.map((n) => targetText(n.target)).filter((t) => !done.includes(t));
			throw new Error(`${e instanceof Error ? e.message : String(e)}。未作成: ${rest.join('、')}${done.length ? `（作成済み: ${done.join('、')}）` : ''}`);
		} finally {
			await refresh();
		}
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
				<span>パスワード</span>
				<input type="password" bind:value={input} autocomplete="current-password" required />
			</label>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button type="submit" disabled={!input.trim()}>開始</button>
		</form>
	</main>
{:else}
	<DispatchScreen
		{notices}
		{error}
		{dispatchers}
		{issuer}
		onissuer={setIssuer}
		onnew={() => (creating = true)}
		onopen={(n) => (opened = n)}
		onlogout={() => logout()}
		{version}
		onupdate={() => (updating = true)}
		dia={dias.length ? (route?.dia?.name ?? '読み込み中') : null}
		ondia={() => loadRoute().then(() => (switchingDia = true))}
	/>
	<DiaDialog open={switchingDia} {dias} active={activeDia} onswitch={changeDia} onclose={() => (switchingDia = false)} />
	<UpdateDialog open={updating} {version} onstart={startUpdate} onclose={() => (updating = false)} />
	<NoticeFormDialog open={creating} {trains} {stationsOf} {allStations} {issuer} onsubmit={create} onclose={() => (creating = false)} />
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

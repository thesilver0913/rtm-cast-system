<!--
	行路の選択（spec 3.1）。行路の選択でその行路の列車の一覧へ、列車の選択で運転の画面へ移行。
	行路の一覧の上の検索欄で、列車番号からの逆引き（部分一致。全角・小文字も可）。結果の選択で運転の画面へ直行。
	WebCTC との照合（自車の特定・折り返しの自動切り替え）はルート側（M5）。
-->
<script lang="ts">
	import { formatClockParts } from '../core/derive.ts';
	import type { WorkSummary } from '../adapters/master-source.ts';

	let {
		works,
		current,
		onpick,
		oncancel
	}: {
		works: WorkSummary[];
		/** 運転中の行路と列車（再選択時）。初回は null */
		current: { work: string; train: string } | null;
		onpick: (work: WorkSummary, trainKey: string) => void;
		/** 再選択を中止して運転の画面へ復帰。初回はなし */
		oncancel?: () => void;
	} = $props();

	let opened = $state<string | null>(null);
	$effect.pre(() => {
		opened = current?.work ?? null;
	});
	const work = $derived(works.find((w) => w.name === opened) ?? null);

	let query = $state('');
	const norm = (s: string) => s.normalize('NFKC').toUpperCase().trim();
	const hits = $derived.by(() => {
		const q = norm(query);
		if (!q) return [];
		return works
			.flatMap((w) => w.trains.filter((t) => norm(t.trainNo).includes(q)).map((t) => ({ w, t })))
			.sort((a, b) => a.t.trainNo.localeCompare(b.t.trainNo, 'ja', { numeric: true }));
	});

	const time = (sec: number | null) => (sec === null ? '' : formatClockParts(sec).hm);
	const span = (w: WorkSummary) => `${w.trains[0].origin} 〜 ${w.trains.at(-1)!.destination}`;
</script>

<main class="picker">
	<header class="bar">
		{#if work}
			<button type="button" class="back" onclick={() => (opened = null)}>行路の一覧</button>
		{/if}
		<h1>{work ? `${work.name} の列車` : '行路の選択'}</h1>
		{#if oncancel}
			<button type="button" class="back cancel" onclick={oncancel}>運転に戻る</button>
		{/if}
	</header>

	{#if !work}
		<input class="search" type="search" bind:value={query} placeholder="列車番号で検索" aria-label="列車番号で検索" autocomplete="off" />
	{/if}

	<ul class="list">
		{#if !work && query.trim()}
			{#each hits as { w, t } (t.key)}
				{@const here = current?.work === w.name && current.train === t.key}
				<li>
					<button type="button" class="row" class:here aria-current={here} onclick={() => onpick(w, t.key)}>
						<span class="name">{t.trainNo}　<small>{w.name}</small></span>
						<span class="sub">{time(t.departure)} 発　{t.origin} 〜 {t.destination}</span>
					</button>
				</li>
			{:else}
				<li><p class="empty">該当の列車なし</p></li>
			{/each}
		{:else if work}
			{#each work.trains as t (t.key)}
				{@const here = current?.work === work.name && current.train === t.key}
				<li>
					<button type="button" class="row" class:here aria-current={here} onclick={() => onpick(work, t.key)}>
						<span class="name">{t.trainNo}</span>
						<span class="sub">{time(t.departure)} 発　{t.origin} 〜 {t.destination}</span>
					</button>
				</li>
			{/each}
		{:else}
			{#each works as w (w.name)}
				{@const here = current?.work === w.name}
				<li>
					<button type="button" class="row" class:here aria-current={here} onclick={() => (opened = w.name)}>
						<span class="name">{w.name}</span>
						<span class="sub">{span(w)}　{w.trains.length} 本</span>
					</button>
				</li>
			{/each}
		{/if}
	</ul>
</main>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		height: 100dvh;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 20px;
		padding: calc(28px + env(safe-area-inset-top)) 24px 24px;
	}
	h1 {
		margin: 0;
		text-box: trim-both cap alphabetic;
		font-size: 28px;
		font-weight: 700;
	}
	.back {
		height: 48px;
		padding: 0 18px;
		text-box: trim-both cap alphabetic;
		border: none;
		border-radius: 10px;
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-size: 17px;
		font-weight: 600;
	}
	.cancel {
		margin-left: auto;
	}
	.search {
		margin: 0 24px 16px;
		height: 56px;
		padding: 0 20px;
		box-sizing: border-box;
		border: 3px solid transparent;
		border-radius: 12px;
		background: var(--color-surface-1);
		color: var(--color-text);
		font: inherit;
		font-size: 20px;
	}
	.search::placeholder {
		color: var(--color-text-secondary);
	}
	.search:focus {
		outline: none;
		border-color: var(--color-blue);
	}
	.empty {
		margin: 8px 0 0;
		text-box: trim-both cap alphabetic;
		font-size: 17px;
		color: var(--color-text-secondary);
	}
	.list {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		margin: 0;
		padding: 0 24px 24px;
		list-style: none;
	}
	li + li {
		margin-top: 10px;
	}
	.row {
		display: block;
		width: 100%;
		box-sizing: border-box;
		padding: 20px 24px;
		border: 3px solid transparent;
		border-radius: 12px;
		background: var(--color-surface-1);
		color: var(--color-text);
		font: inherit;
		text-align: left;
	}
	.row.here {
		border-color: var(--color-blue);
	}
	.name,
	.sub {
		display: block;
		text-box: trim-both cap alphabetic;
	}
	.name {
		font-size: 24px;
		font-weight: 600;
	}
	.name small {
		font-size: 18px;
		color: var(--color-text-secondary);
	}
	.sub {
		margin-top: 12px;
		font-size: 16px;
		color: var(--color-text-secondary);
	}
</style>

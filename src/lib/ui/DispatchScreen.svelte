<!--
	指令の画面（/dispatch。docs/spec.md 6 章）。参考画像（docs/assets/reference-dispatch.png）に準じ、
	左に濃紺の帯（題名・新規通告作成）、右に白基調の通告の一覧（状態の印・指令番号・通告種別・通告詳細・通告作成日時）。
	行の押下で詳細（onopen）。データの取得・操作はルートがアダプタ経由で実施
-->
<script lang="ts">
	import type { ServerNotice } from '../core/types.ts';
	import { checkTextInsets } from './text-inset.ts';

	let {
		notices,
		error = '',
		onnew,
		onopen,
		onlogout
	}: {
		notices: ServerNotice[];
		/** 取得の失敗などの文言。なければ非表示 */
		error?: string;
		onnew: () => void;
		onopen: (notice: ServerNotice) => void;
		/** 合言葉の再入力 */
		onlogout: () => void;
	} = $props();

	// __checkTextInsets() は文字の余白の検査（src/lib/ui/text-inset.ts）
	$effect(() => {
		if (import.meta.env.DEV || import.meta.env.MODE === 'demo') Object.assign(globalThis, { __checkTextInsets: checkTextInsets });
	});

	const sorted = $derived([...notices].sort((a, b) => a.number - b.number));
	const kindText = (n: ServerNotice) => (n.kind.type === 'trackChange' ? '着変' : n.kind.title);
	const pad = (v: number) => String(v).padStart(2, '0');
	const dateText = (iso: string) => {
		const d = new Date(iso);
		return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
	};
</script>

<div class="dispatch">
	<nav class="side">
		<h1>運転通告</h1>
		<button type="button" class="new" onclick={onnew}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="3" /><path d="M12 7v10M7 12h10" /></svg>
			<span>新規通告作成</span>
		</button>
		<button type="button" class="logout" onclick={onlogout}>合言葉の再入力</button>
	</nav>

	<main class="main">
		<header class="head">
			<h2>通告の一覧</h2>
			<p class="count">全{notices.length}件</p>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
		</header>
		<div class="table" role="table" aria-label="通告の一覧">
			<div class="row labels" role="row">
				<span role="columnheader" aria-label="状態"></span>
				<span class="label" role="columnheader">指令番号</span>
				<span class="label" role="columnheader">通告種別</span>
				<span class="label" role="columnheader">通告詳細</span>
				<span class="label" role="columnheader">通告作成日時</span>
			</div>
			{#each sorted as n (n.id)}
				<button type="button" class="row item" role="row" onclick={() => onopen(n)}>
					<span class="mark" role="cell">
						{#if n.ackedAt}
							<svg class="acked" viewBox="0 0 24 24" role="img" aria-label="受領済"><circle cx="12" cy="12" r="12" /><path d="M6.5 12.5l3.5 3.5 7.5-8" /></svg>
						{:else}
							<svg class="unacked" viewBox="0 0 24 24" role="img" aria-label="未受領"><circle cx="12" cy="12" r="12" /><path d="M12 6v8M12 17.5v.5" /></svg>
						{/if}
					</span>
					<span class="cell" role="cell">{n.number}</span>
					<span class="cell" role="cell">{kindText(n)}</span>
					<span class="detail" role="cell">
						<svg class="train" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="4" /><rect x="7" y="5" width="10" height="10" rx="2" /><path d="M7 11h10M9 18l-1 2M15 18l1 2" /></svg>
						<span class="cell">{n.trainNo}</span>
					</span>
					<span class="cell" role="cell">{dateText(n.issuedAt)}</span>
					<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
				</button>
			{:else}
				<p class="empty">通告なし</p>
			{/each}
		</div>
	</main>
</div>

<style>
	.dispatch {
		display: grid;
		grid-template-columns: 340px 1fr;
		min-height: 100dvh;
		background: var(--color-dispatch-bg);
		color: var(--color-bg);
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: 32px;
		padding: calc(env(safe-area-inset-top) + 40px) 24px 24px;
		background: var(--color-dispatch-side);
		color: var(--color-text);
	}
	h1,
	h2,
	.count,
	.error,
	.empty,
	.label,
	.cell,
	.new span,
	.logout {
		margin: 0;
		text-box: trim-both cap alphabetic;
	}
	h1 {
		font-size: 34px;
		font-weight: 700;
	}
	.new {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 36px 22px;
		border: none;
		border-radius: 8px;
		background: var(--color-text);
		color: var(--color-bg);
		font: inherit;
		font-size: 20px;
		font-weight: 700;
	}
	.new svg {
		width: 36px;
		height: 36px;
	}
	.new rect {
		fill: var(--color-blue);
	}
	.new path {
		stroke: var(--color-text);
		stroke-width: 2;
		stroke-linecap: round;
	}
	.logout {
		margin-top: auto;
		align-self: flex-start;
		padding: 12px 0;
		border: none;
		background: none;
		color: var(--color-text);
		font: inherit;
		font-size: 15px;
		text-decoration: underline;
	}

	.main {
		min-width: 0;
		padding-top: env(safe-area-inset-top);
	}
	.head {
		display: grid;
		gap: 22px;
		padding: 44px 28px 34px;
	}
	h2 {
		font-size: 32px;
		font-weight: 700;
	}
	.count {
		font-size: 18px;
		color: var(--color-ink-secondary);
	}
	.error {
		font-size: 16px;
		color: var(--color-red);
		font-weight: 600;
	}
	.row {
		display: grid;
		grid-template-columns: 56px 80px minmax(0, 1.3fr) minmax(0, 1fr) 210px 32px;
		align-items: center;
		column-gap: 12px;
		padding: 0 16px 0 28px;
	}
	.labels {
		height: 44px;
		border-bottom: 1px solid var(--color-text-secondary);
	}
	.label {
		font-size: 15px;
		font-weight: 700;
	}
	.item {
		width: 100%;
		height: 76px;
		border: none;
		background: var(--color-text);
		color: inherit;
		font: inherit;
		text-align: left;
	}
	.item:nth-of-type(even) {
		background: var(--color-dispatch-row);
	}
	.cell {
		display: block;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 19px;
	}
	.mark svg {
		display: block;
		width: 30px;
		height: 30px;
	}
	.mark path {
		fill: none;
		stroke: var(--color-text);
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.acked circle {
		fill: var(--color-green);
	}
	.unacked circle {
		fill: var(--color-red);
	}
	.detail {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.train {
		flex: none;
		width: 30px;
		height: 30px;
		fill: none;
		stroke: var(--color-bg);
		stroke-width: 1.5;
		stroke-linecap: round;
	}
	.chevron {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: var(--color-bg);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.empty {
		padding: 32px 28px;
		font-size: 17px;
		color: var(--color-ink-secondary);
	}
</style>

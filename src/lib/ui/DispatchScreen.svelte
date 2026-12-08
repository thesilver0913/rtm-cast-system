<!--
	指令の画面（/dispatch。docs/spec.md 6 章）。参考画像（docs/assets/reference-dispatch.png）に準じ、
	左に濃紺の帯（題名・通告者の選択・一覧と検索の切り替え・新規通告作成）、右に白基調の通告の一覧
	（状態の印・指令番号・通告種別・通告詳細（列車番号か区間）・通告者・通告作成日時）。
	検索は自由文（matchNotice）。行の押下で詳細（onopen）。データの取得・操作はルートがアダプタ経由で実施
	左の帯の下端に稼働中のバージョン。新しいリリースがあれば「新しいバージョン」のボタン（押すとアップデートのダイアログ。onupdate）
	通告者の下に使用中のダイヤ（押すと切り替えのダイアログ。ondia）。切り替えのできないサーバーでは非表示
-->
<script lang="ts">
	import { formatDateTimeJst } from '../core/derive.ts';
	import { kindText, matchNotice, targetText } from '../core/notice-hub.ts';
	import type { VersionInfo } from '../core/release.ts';
	import type { ServerNotice } from '../core/types.ts';
	import { checkTextInsets } from './text-inset.ts';

	let {
		notices,
		error = '',
		dispatchers,
		issuer,
		onissuer,
		onnew,
		onopen,
		onlogout,
		version = null,
		onupdate,
		dia = null,
		ondia
	}: {
		notices: ServerNotice[];
		/** 取得の失敗などの文言。なければ非表示 */
		error?: string;
		/** 指令者の名簿（dispatchers.csv） */
		dispatchers: string[];
		/** 選択中の通告者 */
		issuer: string;
		onissuer: (name: string) => void;
		onnew: () => void;
		onopen: (notice: ServerNotice) => void;
		/** パスワードの再入力 */
		onlogout: () => void;
		/** 稼働中のバージョンと最新のリリース（アップデートの仕組みのないサーバーでは null で非表示） */
		version?: VersionInfo | null;
		/** アップデートのダイアログの表示 */
		onupdate?: () => void;
		/** 使用中のダイヤの名前（切り替えのできないサーバーでは null で非表示） */
		dia?: string | null;
		/** ダイヤの切り替えのダイアログの表示 */
		ondia?: () => void;
	} = $props();

	// __checkTextInsets() は文字の余白の検査（src/lib/ui/text-inset.ts）
	$effect(() => {
		if (import.meta.env.DEV || import.meta.env.MODE === 'demo') Object.assign(globalThis, { __checkTextInsets: checkTextInsets });
	});

	// 一覧と検索の切り替え、検索語（画面だけの一時状態）
	let view = $state<'list' | 'search'>('list');
	let query = $state('');
	const shown = $derived(
		[...notices].sort((a, b) => a.number - b.number).filter((n) => view === 'list' || matchNotice(n, query))
	);

	const ackCount = (n: ServerNotice) => Object.keys(n.acks).length;
</script>

<div class="dispatch">
	<nav class="side">
		<h1>運転通告</h1>
		<label class="issuer">
			<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" /></svg>
			<span class="visually-hidden">通告者</span>
			<select value={issuer} onchange={(e) => onissuer(e.currentTarget.value)}>
				{#if !dispatchers.includes(issuer)}<option value={issuer}>{issuer || '通告者の選択'}</option>{/if}
				{#each dispatchers as d (d)}<option value={d}>{d}</option>{/each}
			</select>
		</label>
		{#if dia !== null}
			<button type="button" class="dia" onclick={ondia} aria-label="ダイヤの切り替え（使用中: {dia}）">
				<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M3 9h18M9 9v12" /></svg>
				<span>{dia}</span>
			</button>
		{/if}
		<ul class="nav">
			<li>
				<button type="button" class:on={view === 'list'} aria-current={view === 'list' ? 'page' : undefined} onclick={() => (view = 'list')}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.5M3.5 12h.5M3.5 18h.5" /></svg>
					<span>通告の一覧</span>
				</button>
			</li>
			<li>
				<button type="button" class:on={view === 'search'} aria-current={view === 'search' ? 'page' : undefined} onclick={() => (view = 'search')}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></svg>
					<span>検索</span>
				</button>
			</li>
		</ul>
		<button type="button" class="new" onclick={onnew} disabled={!issuer}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="3" /><path d="M12 7v10M7 12h10" /></svg>
			<span>新規通告作成</span>
		</button>
		<button type="button" class="logout" onclick={onlogout}>パスワードの再入力</button>
		{#if version}
			{#if version.newer && version.latest}
				<button type="button" class="update" onclick={onupdate}>新しいバージョン {version.latest.tag}</button>
			{:else}
				<button type="button" class="version" onclick={onupdate}>v{version.current}</button>
			{/if}
		{/if}
	</nav>

	<main class="main">
		<header class="head">
			<h2>{view === 'list' ? '通告の一覧' : '検索'}</h2>
			{#if view === 'search'}
				<input
					class="query"
					type="search"
					bind:value={query}
					placeholder="指令番号・種別・列車番号・区間・通告者・本文"
					aria-label="検索語"
				/>
			{/if}
			<p class="count">{view === 'list' ? `全${notices.length}件` : `${shown.length}件（全${notices.length}件）`}</p>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
		</header>
		<div class="table" role="table" aria-label="通告の一覧">
			<div class="row labels" role="row">
				<span role="columnheader" aria-label="状態"></span>
				<span class="label" role="columnheader">指令番号</span>
				<span class="label" role="columnheader">通告種別</span>
				<span class="label" role="columnheader">通告詳細</span>
				<span class="label" role="columnheader">通告者</span>
				<span class="label" role="columnheader">通告作成日時</span>
			</div>
			{#each shown as n (n.id)}
				<button type="button" class="row item" role="row" onclick={() => onopen(n)}>
					<span class="mark" role="cell">
						{#if n.target.type === 'section'}
							<!-- 区間の通告は受領の数が不定のため、周知の印（受領の列車は詳細） -->
							<svg class="section" viewBox="0 0 24 24" role="img" aria-label="区間の通告（受領 {ackCount(n)} 列車）">
								<circle cx="12" cy="12" r="12" /><path class="fill" d="M6 10h2.5L12 7v10l-3.5-3H6Z" /><path d="M14.5 9.5a3.5 3.5 0 0 1 0 5M16.5 7.5a6.3 6.3 0 0 1 0 9" />
							</svg>
						{:else if n.acks[n.target.trainNo]}
							<svg class="acked" viewBox="0 0 24 24" role="img" aria-label="受領済"><circle cx="12" cy="12" r="12" /><path d="M6.5 12.5l3.5 3.5 7.5-8" /></svg>
						{:else}
							<svg class="unacked" viewBox="0 0 24 24" role="img" aria-label="未受領"><circle cx="12" cy="12" r="12" /><path d="M12 6v8M12 17.5v.5" /></svg>
						{/if}
					</span>
					<span class="cell" role="cell">{n.number}</span>
					<span class="cell" role="cell">{kindText(n.kind)}</span>
					<span class="detail" role="cell">
						{#if n.target.type === 'train'}
							<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="4" /><rect x="7" y="5" width="10" height="10" rx="2" /><path d="M7 11h10M9 18l-1 2M15 18l1 2" /></svg>
						{:else}
							<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="4" /><path d="M9 5v14M15 5v14M7 8h10M7 12h10M7 16h10" /></svg>
						{/if}
						<span class="cell">{targetText(n.target)}</span>
					</span>
					<span class="cell" role="cell">{n.issuer}</span>
					<span class="cell date" role="cell">{formatDateTimeJst(n.issuedAt)}</span>
					<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
				</button>
			{:else}
				<p class="empty">{view === 'search' && query.trim() ? '該当なし' : '通告なし'}</p>
			{/each}
		</div>
	</main>
</div>

<style>
	.dispatch {
		display: grid;
		grid-template-columns: 320px 1fr;
		min-height: 100dvh;
		background: var(--color-dispatch-bg);
		color: var(--color-bg);
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: 28px;
		padding: calc(env(safe-area-inset-top) + 40px) 22px 24px;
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
	.nav span,
	.dia span,
	.new span,
	.logout,
	.version,
	.update {
		margin: 0;
		text-box: trim-both cap alphabetic;
	}
	h1 {
		font-size: 34px;
		font-weight: 700;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.issuer {
		position: relative;
		display: flex;
		align-items: center;
	}
	.issuer svg {
		position: absolute;
		left: 16px;
		width: 24px;
		height: 24px;
		pointer-events: none;
		fill: none;
		stroke: var(--color-text);
		stroke-width: 1.6;
	}
	.issuer select {
		width: 100%;
		height: 56px;
		padding: 0 16px 0 52px;
		border: none;
		border-radius: 8px;
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-size: 19px;
	}
	.dia {
		display: flex;
		align-items: center;
		gap: 12px;
		height: 56px;
		margin-top: -16px;
		padding: 0 16px;
		border: none;
		border-radius: 8px;
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-size: 19px;
		text-align: left;
	}
	.dia svg {
		flex: none;
		width: 24px;
		height: 24px;
		fill: none;
		stroke: var(--color-text);
		stroke-width: 1.6;
	}
	.dia span {
		display: block;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.nav {
		display: grid;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.nav button {
		display: flex;
		align-items: center;
		gap: 18px;
		width: 100%;
		padding: 18px 20px;
		border: none;
		border-radius: 8px;
		background: none;
		color: var(--color-text);
		font: inherit;
		font-size: 20px;
		font-weight: 700;
	}
	.nav button.on {
		background: var(--color-surface-1);
	}
	.nav svg {
		width: 24px;
		height: 24px;
		fill: none;
		stroke: var(--color-text);
		stroke-width: 1.8;
		stroke-linecap: round;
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
	.new:disabled {
		background: var(--color-surface-2);
		color: var(--color-text-secondary);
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

	.version {
		align-self: flex-start;
		padding: 4px 0;
		border: none;
		background: none;
		color: var(--color-text);
		font: inherit;
		font-size: 14px;
	}
	.update {
		height: 48px;
		padding: 0 18px;
		border: none;
		border-radius: 8px;
		background: var(--color-blue);
		color: var(--color-text);
		font: inherit;
		font-size: 17px;
		font-weight: 700;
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
	.query {
		box-sizing: border-box;
		width: 100%;
		padding: 14px 16px;
		border: 1px solid var(--color-ink-secondary);
		border-radius: 8px;
		background: var(--color-text);
		color: var(--color-bg);
		font: inherit;
		font-size: 18px;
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
		grid-template-columns: 34px 70px minmax(0, 1fr) minmax(0, 1.2fr) 104px 172px 18px;
		align-items: center;
		column-gap: 12px;
		padding: 0 14px 0 24px;
	}
	.labels {
		height: 44px;
		border-bottom: 1px solid var(--color-text-secondary);
	}
	.label {
		white-space: nowrap;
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
	.cell.date {
		font-size: 16px;
		font-variant-numeric: tabular-nums;
	}
	.mark svg {
		display: block;
		width: 30px;
		height: 30px;
	}
	.mark path {
		fill: none;
		stroke: var(--color-text);
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.mark path.fill {
		fill: var(--color-text);
		stroke-width: 1;
	}
	.acked circle {
		fill: var(--color-green);
	}
	.unacked circle {
		fill: var(--color-red);
	}
	.section circle {
		fill: var(--color-blue);
	}
	.detail {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.icon {
		flex: none;
		width: 30px;
		height: 30px;
		fill: none;
		stroke: var(--color-bg);
		stroke-width: 1.5;
		stroke-linecap: round;
	}
	.chevron {
		width: 18px;
		height: 18px;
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

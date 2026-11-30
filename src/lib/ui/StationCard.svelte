<script lang="ts">
	import { formatClockParts, markTags, type DisplayedTrack, type StopMark } from '../core/derive.ts';
	import type { StopPosition, StopTime } from '../core/types.ts';

	let {
		stop,
		focused,
		track,
		target,
		stopped = false,
		near = false,
		status,
		mark
	}: {
		stop: StopTime;
		focused: boolean;
		track?: DisplayedTrack;
		target?: string;
		/** 停車中。停チップ・着線・菱形・停止位置を隠し、発時刻を駅名の横へ（実機の観察） */
		stopped?: boolean;
		/** 次の停車駅まで NEAR_GLOW_DISTANCE_M 以内。枠と発光を青から橙へ（要望による追加） */
		near?: boolean;
		/** 停車中の補助の文言（発車の秒読み・定刻・遅延。departureStatus） */
		status?: string;
		/** 通告による変更の印（抑止・臨時停車・臨時通過・行先変更） */
		mark?: StopMark;
	} = $props();

	const tags = $derived(markTags(mark, stop.kind));

	const POSITION: Record<StopPosition, string> = { all: '全車', front: '前寄', rear: '後寄' };
	// フォーカス駅の駅名の文字の大きさ。駅名以外（停チップ・着線・菱形・間隔）の幅を除いた残りに、
	// 駅名を最大 2 行で収める大きさ（上限 44 px）。1 行に収まる駅名は 1 行のまま
	// ponytail: 字幅は全角 1em・半角 0.6em の概算
	const em = (t: string) => [...t].reduce((n, c) => n + (c.charCodeAt(0) < 0x80 ? 0.6 : 1), 0);
	// 停車中は駅名の横が時刻のみ（ponytail: 時刻の幅は 36px の数字 4 字と小さい文字の概算）
	const others = $derived(
		stopped ? 14 + 220 : 56 + 14 + (track ? em(track.track) * 40 + 12 + 14 : 0) + (target ? 96 + 14 : 0)
	);
	const nameFit = $derived(`calc((100cqw - ${others}px) / ${Math.max(Math.ceil(em(stop.station) / 2), 1)})`);
	const time = $derived(
		stop.kind === 'pass' && stop.departure !== null
			? { ...formatClockParts(stop.departure), label: '通' }
			: stopped && stop.departure !== null
			? { ...formatClockParts(stop.departure), label: '発' }
			: stop.arrival === null
				? null
				: { ...formatClockParts(stop.arrival), label: '着' }
	);
</script>

<article
	class="card"
	class:focused
	class:pass={stop.kind === 'pass'}
	class:stopped={focused && stopped}
	class:near={focused && near}
	aria-current={focused ? 'location' : undefined}
>
	<span class="name" style:--fit={nameFit}>{stop.station}</span>
	{#if focused && stopped}
		{#if time}
			<span class="arrival">{time.hm}<small>{time.sec}</small><small>{time.label}</small></span>
		{/if}
		{#if status}
			<span class="status">{status}</span>
		{/if}
	{:else if stop.kind === 'stop'}
		<span class="chip">停</span>
	{:else}
		<svg class="chip pass" viewBox="0 0 36 36" role="img" aria-label="通過">
			<path d="M18 27V10M11 16l7-7 7 7" />
		</svg>
	{/if}
	{#if focused && !stopped}
		{#if track}
			<span class="track" class:highlighted={track.highlighted}>{track.track}</span>
		{/if}
		{#if target}
			<!-- 編成両数ごとの停止位置目標（番線ではない） -->
			<svg class="target" viewBox="0 0 100 100" role="img" aria-label="停止位置目標 {target}">
				<path d="M50 5 95 50 50 95 5 50Z" />
				<text x="50" y="52">{target}</text>
			</svg>
		{/if}
		{#if time}
			<span class="arrival">{time.hm}<small>{time.sec}</small><small>{time.label}</small></span>
		{/if}
		{#if stop.stopPosition}
			<span class="stop-position" aria-label="停止位置 {POSITION[stop.stopPosition]}">
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<circle cx="12" cy="12" r="11" />
					<path d="M5 17 17 5M8 19 19 8" />
				</svg>
				<span class="label">{POSITION[stop.stopPosition]}</span>
			</span>
		{/if}
	{/if}
	{#if tags.length}
		<span class="tags">
			{#each tags as t (t.text)}<span class="tag" class:alert={t.alert}>{t.text}</span>{/each}
		</span>
	{/if}
</article>

<style>
	.card {
		display: grid;
		grid-template-columns: 1fr auto 1.3fr;
		align-items: center;
		height: 84px;
		margin: 0 4%;
		padding: 0 24px;
		box-sizing: border-box;
		border-radius: 14px;
		background: var(--color-surface-1);
	}
	.name,
	.chip,
	.track,
	.arrival,
	.status {
		text-box: trim-both cap alphabetic;
	}
	.name {
		white-space: nowrap;
		font-size: 26px;
		font-weight: 600;
		color: var(--color-text-secondary);
	}
	.chip {
		width: 36px;
		padding: 10px 0;
		text-align: center;
		border-radius: 5px;
		background: var(--color-blue);
		font-size: 28px;
		font-weight: 700;
	}
	/* 通過（灰色の座布団に上向きの矢印） */
	.chip.pass {
		box-sizing: border-box;
		height: 36px;
		padding: 0;
		background: var(--color-gray);
	}
	.chip.pass path {
		fill: none;
		stroke: var(--color-text);
		stroke-width: 3.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.card.focused {
		container-type: inline-size;
		grid-template-columns: minmax(0, 1fr) auto auto auto;
		grid-template-rows: auto auto;
		column-gap: 14px;
		row-gap: 18px;
		height: auto;
		min-height: 200px;
		margin: 0;
		padding: 18px 24px;
		border: 4px solid var(--color-blue);
		background: var(--color-surface-1);
		animation: glow 2.4s ease-in-out infinite;
	}
	/* フォーカスの駅カードの定期的な発光（実機の観察） */
	@keyframes glow {
		50% {
			box-shadow: 0 0 28px 2px color-mix(in srgb, var(--color-blue) 70%, transparent);
		}
	}
	/* 駅の手前 300 m からは橙の枠と発光。停車で青に戻す（通過駅・停車中を除く。要望による追加） */
	.card.focused.near:not(.pass, .stopped) {
		border-color: var(--color-orange);
		animation-name: glow-near;
	}
	@keyframes glow-near {
		50% {
			box-shadow: 0 0 28px 2px color-mix(in srgb, var(--color-orange) 70%, transparent);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.card.focused {
			animation: none;
		}
	}
	/* 通過駅のフォーカスは灰色の枠、発光なし（実機の観察） */
	.card.focused.pass {
		border-color: var(--color-gray);
		animation: none;
	}
	/* 停車中は駅名の横に発時刻、下段に秒読み。発光なし（実機の観察） */
	.card.focused.stopped {
		grid-template-columns: auto 1fr;
		align-content: center;
		animation: none;
	}
	.stopped .arrival {
		grid-column: auto;
	}
	.focused .name {
		font-size: min(44px, var(--fit));
		white-space: normal;
		text-wrap: balance;
		line-height: 1.1;
		font-weight: 700;
		color: var(--color-text);
	}
	.focused .chip {
		width: 56px;
		padding: 14px 0;
		font-size: 44px;
	}
	.focused .chip.pass {
		height: 56px;
		padding: 0;
	}
	.status {
		grid-column: 1 / -1;
		font-size: 22px;
		font-weight: 600;
	}
	.track {
		padding: 10px 6px;
		white-space: nowrap;
		border-radius: 6px;
		font-size: 40px;
		font-weight: 700;
	}
	.track.highlighted {
		background: var(--color-blue);
	}
	.target {
		width: 96px;
		height: 96px;
	}
	.target path {
		fill: var(--color-text);
		stroke: var(--color-red);
		stroke-width: 5;
		stroke-linejoin: round;
	}
	.target text {
		fill: var(--color-bg);
		font-size: 44px;
		font-weight: 700;
		text-anchor: middle;
		dominant-baseline: middle;
	}
	.arrival {
		grid-column: 1 / 3;
		font-size: 36px;
		font-weight: 700;
	}
	.arrival small {
		margin-left: 8px;
		font-size: 22px;
	}
	.stop-position {
		grid-column: 3 / 5;
		justify-self: end;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 6px 12px 6px 18px;
		border-radius: 4px;
		background: var(--color-orange);
		color: var(--color-bg);
	}
	.stop-position svg {
		width: 38px;
		height: 38px;
	}
	.stop-position circle {
		fill: var(--color-bg);
	}
	.stop-position path {
		stroke: var(--color-orange);
		stroke-width: 1.5;
	}
	/* 通告による変更の印。小さいカードは右端、フォーカスのカードは最下段 */
	.tags {
		grid-column: 3;
		justify-self: end;
		display: flex;
		gap: 8px;
	}
	.focused .tags {
		grid-column: 1 / -1;
		justify-self: start;
	}
	.tag {
		padding: 8px 10px;
		border-radius: 6px;
		text-box: trim-both cap alphabetic;
		background: var(--color-blue);
		font-size: 20px;
		font-weight: 700;
	}
	.focused .tag {
		font-size: 24px;
	}
	.tag.alert {
		background: var(--color-red);
	}
	.label {
		writing-mode: vertical-rl;
		font-size: 18px;
		font-weight: 700;
		line-height: 1;
	}
</style>

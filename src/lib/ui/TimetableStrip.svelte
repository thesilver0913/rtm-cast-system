<script lang="ts">
	import { formatSegment, formatStripTime, markTags, segmentSeconds, type StopMark } from '../core/derive.ts';
	import type { SecondsOfDay, Timetable } from '../core/types.ts';

	// timetable: 通告を反映した時刻表（effectiveTrip）。marks: 通告による駅の変更の印
	let { timetable, marks, focus }: { timetable: Timetable; marks: Record<string, StopMark>; focus: number } = $props();

	const stops = $derived(timetable.stops);
	// 進行方向が上のため、終着を先頭に描画
	const order = $derived(stops.map((_, i) => i).reverse());
	const time = (s: SecondsOfDay | null) => (s === null ? null : formatStripTime(s));

	// 進行方向が上。フォーカス駅の一つ手前の駅（直下の行）まで表示。駅の送りは滑らかに（動きを減らす設定では即時）
	let rows: HTMLElement[] = $state([]);
	let first = true;
	$effect(() => {
		const smooth = !first && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		rows[Math.max(focus - 1, 0)]?.scrollIntoView({ block: 'end', behavior: smooth ? 'smooth' : 'auto' });
		first = false;
	});
</script>

<ol class="strip" aria-label="時刻表">
	{#each order as i (stops[i].id)}
		{@const stop = stops[i]}
		{#if i < stops.length - 1}
			{@const seg = segmentSeconds(stop, stops[i + 1])}
			<li class="segment" aria-label="駅間時分">
				{#if seg !== null}{formatSegment(seg).min}<small>{formatSegment(seg).sec}</small>{/if}
			</li>
		{/if}
		{@const past = focus < 0 || i < focus}
		{@const arr = time(stop.arrival)}
		{@const dep = time(stop.departure)}
		<li bind:this={rows[i]} class="row {stop.kind}" class:past>
			<span class="name">{stop.station}</span>
			{#each markTags(marks[stop.id], stop.kind) as t (t.text)}<span class="tag" class:alert={t.alert}>{t.text}</span>{/each}
			<span class="times">
				<span class="t" aria-label="着">
					{#if stop.kind === 'pass' || !arr}--{:else}{arr.min}<small>{arr.sec}</small>{/if}
				</span>
				<span class="t" aria-label={stop.kind === 'pass' ? '通過' : '発'}>
					{#if dep}{dep.min}<small>{dep.sec}</small>{/if}
				</span>
			</span>
		</li>
	{/each}
</ol>

<style>
	.strip {
		display: flex;
		flex-direction: column;
		height: 100%;
		margin: 0;
		padding: 0 12px 16px 26px;
		scroll-padding-bottom: 16px;
		box-sizing: border-box;
		list-style: none;
		overflow-y: auto;
		scrollbar-width: none;
		/* 縦の軸線。情報を持たない区切り線のため参考画面どおりの暗さ（3:1 の対象外） */
		background: linear-gradient(var(--color-surface-2), var(--color-surface-2)) no-repeat 66px 0 / 2px 100%;
		background-attachment: local;
	}
	.row {
		flex: none;
		display: grid;
		gap: 8px;
		padding: 8px 10px 10px;
		border: 2px solid var(--color-blue);
		border-radius: 6px;
		background: var(--color-surface-1);
	}
	.row.pass {
		margin-left: 44px;
		padding: 6px 8px;
		border-color: var(--color-gray);
	}
	.row.past,
	.row.pass {
		color: var(--color-text-secondary);
	}
	.row.past {
		border-color: var(--color-gray);
	}
	.tag {
		justify-self: start;
		padding: 5px 6px;
		border-radius: 4px;
		text-box: trim-both cap alphabetic;
		background: var(--color-blue);
		color: var(--color-text);
		font-size: 14px;
		font-weight: 700;
	}
	.tag.alert {
		background: var(--color-red);
	}
	.name {
		font-size: 19px;
		font-weight: 600;
	}
	.times {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
		font-size: 19px;
		font-weight: 600;
	}
	.t {
		min-width: 3.2em;
		text-align: right;
	}
	.pass .times {
		gap: 8px;
	}
	.pass .t {
		min-width: 0;
	}
	small,
	.segment small {
		margin-left: 3px;
		font-size: 0.65em;
	}
	.segment {
		flex: none;
		padding: 18px 0 18px 0;
		margin-left: -14px;
		font-size: 24px;
		font-weight: 700;
	}
</style>

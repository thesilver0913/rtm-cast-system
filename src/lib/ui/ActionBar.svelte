<script lang="ts">
	import { clockSourceAt, correctedNowMs, formatClockHMS, secondsOfDayAt } from '../core/derive.ts';
	import type { ClockState, Command, RunPhase } from '../core/types.ts';

	let {
		clock,
		phase,
		canUndo,
		canAct,
		dispatch
	}: {
		clock: ClockState;
		phase: RunPhase;
		canUndo: boolean;
		canAct: boolean;
		dispatch: (cmd: Command) => void;
	} = $props();

	// 実績の時刻は押下時の補正後の時刻
	const act = () =>
		dispatch({ type: phase === 'stopped' ? 'depart' : 'arrive', atSec: secondsOfDayAt(correctedNowMs(clock, Date.now())) });

	// 端末の時刻は画面側で計時（コアは時刻を引数で受理）
	let now = $state(Date.now());
	$effect(() => {
		const id = setInterval(() => (now = Date.now()), 250);
		return () => clearInterval(id);
	});

	const shown = $derived(formatClockHMS(correctedNowMs(clock, now)));
	const fromDevice = $derived(clockSourceAt(clock, now) === 'device');
</script>

<div class="bar">
	<time class="clock">
		{shown.hm}<small>{shown.sec}</small>
		{#if fromDevice}<span class="source" title="サーバーと未同期">端末</span>{/if}
	</time>
	<button type="button" class="undo" disabled={!canUndo} onclick={() => dispatch({ type: 'undo' })}>戻る</button>
	<!-- 「次へ」: 停車中は発車、接近中は停車（停車は通常は自動。WebCTC の不使用時の手動の記録用） -->
	<button type="button" class="act" disabled={!canAct} onclick={act}>次へ</button>
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 16px;
		height: 100%;
		padding: 0 24px 0 50px;
		box-sizing: border-box;
		background: var(--color-surface-1);
	}
	.clock {
		margin-right: auto;
		white-space: nowrap;
		text-box: trim-both cap alphabetic;
		font-size: 62px;
		font-weight: 700;
		line-height: 1;
	}
	.clock small {
		margin-left: 10px;
		font-size: 36px;
	}
	.source {
		margin-left: 10px;
		white-space: nowrap;
		font-size: 12px;
		font-weight: 400;
		color: var(--color-text-secondary);
	}
	button {
		height: 54px;
		text-box: trim-both cap alphabetic;
		border: none;
		border-radius: 10px;
		font: inherit;
		font-size: 18px;
		font-weight: 600;
		color: var(--color-text);
	}
	.undo {
		width: 112px;
		background: var(--color-surface-2);
	}
	.act {
		width: 160px;
		background: var(--color-blue);
	}
	button:disabled {
		background: var(--color-surface-2);
		color: var(--color-text-secondary);
	}
</style>

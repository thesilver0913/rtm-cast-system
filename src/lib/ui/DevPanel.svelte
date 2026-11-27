<!--
	開発用の操作（開発サーバーでだけ出す）。位置・時計・サーバーの受領確定を、アダプタの代わりに流す。
	接近・停車・発車・浸水域の入退・時計の取得元・受領の確定を画面で確かめるためのもの。
-->
<script lang="ts">
	import { formatKilopost } from '../core/derive.ts';
	import type { TripStore } from '../state/trip.svelte.ts';

	let { store }: { store: TripStore } = $props();

	const trip = $derived(store.state);
	const ks = $derived(trip.timetable.stops.map((s) => s.kilopost));
	const acking = $derived(trip.notices.filter((n) => n.status === 'acking'));

	const move = (kilopost: number, valid = true) =>
		store.updatePosition({ kilopost, accuracy: 0, updatedAtMs: Date.now(), valid });
</script>

<details class="dev">
	<summary>開発</summary>
	<div class="body">
		<label class="row">
			<span class="label">キロ程 {formatKilopost(trip.position.kilopost)}</span>
			<input
				type="range"
				min={Math.min(...ks)}
				max={Math.max(...ks)}
				step="10"
				value={trip.position.kilopost}
				oninput={(e) => move(Number(e.currentTarget.value))}
			/>
		</label>
		<label class="check">
			<input
				type="checkbox"
				checked={trip.position.valid}
				onchange={(e) => move(trip.position.kilopost, e.currentTarget.checked)}
			/>
			<span class="label">測位できている</span>
		</label>
		<div class="buttons">
			<button
				type="button"
				onclick={() => store.updateClock({ type: 'sync', serverNowMs: Date.now(), deviceNowMs: Date.now() })}
				>時計を同期</button
			>
			<button type="button" onclick={() => store.updateClock({ type: 'lost' })}>同期の途絶</button>
			{#each acking as n (n.id)}
				<button type="button" onclick={() => store.dispatch({ type: 'ackConfirmed', id: n.id })}
					>第{n.number}号の受領を確定</button
				>
			{/each}
		</div>
	</div>
</details>

<style>
	.dev {
		position: fixed;
		left: 8px;
		bottom: 8px;
		z-index: 10;
		max-width: 320px;
		border-radius: 10px;
		background: var(--color-surface-2);
		font-size: 14px;
	}
	summary {
		padding: 10px 14px;
		text-box: trim-both cap alphabetic;
		color: var(--color-text-secondary);
		cursor: pointer;
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 4px 14px 14px;
	}
	.row {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.label {
		display: block;
		text-box: trim-both cap alphabetic;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	button {
		padding: 10px 12px;
		text-box: trim-both cap alphabetic;
		border: none;
		border-radius: 8px;
		font: inherit;
		color: var(--color-text);
		background: var(--color-surface-1);
	}
</style>

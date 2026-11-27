<!-- 同じ列車番号の編成が WebCTC に複数あるとき、自車を選ぶダイアログ（spec 3.1） -->
<script lang="ts">
	import type { FormationSummary } from '../adapters/webctc.ts';

	let {
		trainNo,
		candidates,
		onchoose,
		onclose
	}: {
		trainNo: string;
		/** 空なら閉じる */
		candidates: FormationSummary[];
		onchoose: (formationId: string) => void;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement;
	$effect(() => {
		if (candidates.length && !dialog.open) dialog.showModal();
		if (!candidates.length && dialog.open) dialog.close();
	});
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="formation-title">
	<h2 id="formation-title">{trainNo} の列車が {candidates.length} 本あります</h2>
	<p class="body">自車を選んでください</p>
	<ul>
		{#each candidates as c (c.formationId)}
			<li>
				<button type="button" class="choice" onclick={() => onchoose(c.formationId)}>
					<span class="name">運転士 {c.driver || 'なし'}</span>
					<span class="sub">{c.carCount} 両　編成 {c.formationId}</span>
				</button>
			</li>
		{/each}
	</ul>
	<div class="buttons">
		<button type="button" class="close" onclick={() => dialog.close()}>閉じる</button>
	</div>
</dialog>

<style>
	dialog {
		width: 480px;
		box-sizing: border-box;
		padding: 28px;
		border: none;
		border-radius: 16px;
		background: var(--color-surface-1);
		color: var(--color-text);
	}
	dialog::backdrop {
		background: color-mix(in srgb, var(--color-bg) 70%, transparent);
	}
	h2 {
		margin: 0;
		text-box: trim-both cap alphabetic;
		font-size: 22px;
		font-weight: 700;
	}
	.body {
		margin: 20px 0 0;
		text-box: trim-both cap alphabetic;
		font-size: 17px;
		color: var(--color-text-secondary);
	}
	ul {
		margin: 24px 0 0;
		padding: 0;
		list-style: none;
	}
	li + li {
		margin-top: 10px;
	}
	.choice {
		display: block;
		width: 100%;
		box-sizing: border-box;
		padding: 18px 20px;
		border: none;
		border-radius: 12px;
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		text-align: left;
	}
	.name,
	.sub {
		display: block;
		text-box: trim-both cap alphabetic;
	}
	.name {
		font-size: 20px;
		font-weight: 600;
	}
	.sub {
		margin-top: 12px;
		font-size: 15px;
		color: var(--color-text-secondary);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		margin-top: 24px;
	}
	.close {
		width: 112px;
		height: 54px;
		text-box: trim-both cap alphabetic;
		border: none;
		border-radius: 10px;
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-size: 18px;
		font-weight: 600;
	}
</style>

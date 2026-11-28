// UI バインディングの検査。画面部品は TripState の読み取りのみ、書き換えは dispatch(Command) のみ。
// 規則は CLAUDE.md の「制作の必須事項」。ここでの検査は機械的に判別できる違反のみで、
// spec.md 6 章の「バインディング」の表と実装の一致は目視で確認。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const src = fileURLToPath(new URL('./', import.meta.url));
const svelteFiles = readdirSync(src, { recursive: true, encoding: 'utf8' })
	.filter((f) => f.endsWith('.svelte'))
	.map((f) => ({ file: f.replaceAll('\\', '/'), code: readFileSync(join(src, f), 'utf8') }));

/** [規則, 違反の形] */
const RULES: [string, RegExp][] = [
	['状態遷移は dispatch を経由（core/reduce の直接使用は禁止）', /from\s+['"][^'"]*core\/reduce(\.ts)?['"]/],
	['状態への直接代入の禁止', /\b(state|trip|tripState)(\.\w+|\[[^\]]+\])+\s*(=(?!=)|\+=|-=|\+\+|--)/],
	['データはアダプタから受理（画面での fetch / WebSocket / EventSource の使用は禁止）', /\bfetch\s*\(|\bnew\s+(WebSocket|EventSource)\b/]
];

test('.svelte の存在（検査対象あり）', () => {
	expect(svelteFiles.length).toBeGreaterThan(0);
});

test.each(RULES)('%s', (_rule, pattern) => {
	expect(svelteFiles.filter(({ code }) => pattern.test(code)).map(({ file }) => file)).toEqual([]);
});

test('コアは純関数（Svelte・DOM・現在時刻の参照なし）', () => {
	const core = join(src, 'lib/core');
	const offenders = readdirSync(core)
		.filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
		.filter((f) =>
			/from\s+['"]svelte|\$state|\$derived|\$effect|\b(window|document|localStorage)\b|Date\.now\(|new Date\(\)|performance\.now\(/.test(
				readFileSync(join(core, f), 'utf8')
			)
		);
	expect(offenders).toEqual([]);
});

test('検査の形による違反の検出', () => {
	const samples = [
		"import { reduceTrip } from '#lib/core/reduce';",
		'trip.phase = "stopped";',
		'state.notices[0] = n;',
		"const r = await fetch('/api/trains');",
		"const ws = new WebSocket('ws://x');"
	];
	for (const s of samples) expect(RULES.some(([, p]) => p.test(s)), s).toBe(true);
	expect(RULES.some(([, p]) => p.test('if (trip.phase === "stopped") dispatch({ type: "depart" });'))).toBe(false);
});

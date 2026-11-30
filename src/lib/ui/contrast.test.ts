// コントラストの検査。基準は CLAUDE.md の「制作の必須事項」。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { contrastRatio, parseColorVars } from './contrast.ts';

/** 基準: 主情報 7、その他の文字 4.5、大きい文字（24px 以上）・図形・枠 3 */
const MAIN = 7;
const TEXT = 4.5;
const LARGE = 3;

/** 文字（または図形）の色・背景の色・基準。色や組み合わせの追加時はここにも追加 */
const PAIRS: [fg: string, bg: string, min: number][] = [
	['color-text', 'color-bg', MAIN],
	['color-text', 'color-surface-1', MAIN],
	['color-text', 'color-surface-2', MAIN],
	// 補助の文字（通告カード、通過駅、単位、無効なボタン）
	['color-text-secondary', 'color-bg', TEXT],
	['color-text-secondary', 'color-surface-1', TEXT],
	['color-text-secondary', 'color-surface-2', TEXT],
	// 図形と枠（通過駅の枠、略図の線、平常の浸水域タグ、選択・フォーカスの枠、ヘッダーのアイコン）。
	// 情報を持たない区切り線と面の境（時刻表の軸線、道の面と切れ目）は対象外（spec.md の「デザイン言語」）
	// 枠は外側の面に対して計測。通告カードの選択の枠は、外側のストリップ（surface-1）と 3.54:1。
	// 内側のカードの地（surface-2）とは 2.90:1 だが、外側で充足するため可（ユーザー確認済み）
	['color-gray', 'color-bg', LARGE],
	['color-gray', 'color-surface-1', LARGE],
	['color-blue', 'color-bg', LARGE],
	['color-blue', 'color-surface-1', LARGE],
	// 駅の手前 300 m のフォーカスの駅カードの橙の枠
	['color-orange', 'color-bg', LARGE],
	// 通過の座布団（灰色の面に白い矢印）
	['color-text', 'color-gray', LARGE],
	// 色の面の上の文字（「次へ」ボタン、停チップ、着線のハイライト、未受領バッジ、停止位置）
	['color-text', 'color-blue', TEXT],
	['color-text', 'color-red', TEXT],
	['color-bg', 'color-orange', TEXT],
	// 白基調の画面（スタフの停車場名・見出し、指令の画面の地・偶数行・左の帯・件数）。白地に黒は「標識」と同じ組み合わせ
	['color-bg', 'color-staff-name', MAIN],
	['color-ink-secondary', 'color-text', TEXT],
	['color-ink-secondary', 'color-dispatch-bg', TEXT],
	['color-bg', 'color-dispatch-bg', MAIN],
	['color-bg', 'color-dispatch-row', MAIN],
	['color-text', 'color-dispatch-side', MAIN],
	// 指令の一覧の状態の印（未受領の赤、受領済みの緑の円に白の印）。偶数行の地でも 3:1
	['color-red', 'color-dispatch-row', LARGE],
	['color-green', 'color-dispatch-row', LARGE],
	['color-text', 'color-green', LARGE],
	['color-blue', 'color-dispatch-bg', LARGE],
	// 区間の通告の印（青の円に白の拡声器）
	['color-blue', 'color-dispatch-row', LARGE],
	// 指令の画面の文言（無効なボタンの文字、誤りの赤い文字）
	['color-ink-secondary', 'color-dispatch-row', TEXT],
	['color-red', 'color-dispatch-bg', TEXT],
	['color-red', 'color-text', TEXT],
	// 徐行（黄色の円に黒の数字、通告カードの黄色の枠、レーンと略図の黄色の帯）
	['color-bg', 'color-yellow', MAIN],
	['color-yellow', 'color-surface-1', LARGE],
	['color-yellow', 'color-bg', LARGE],
	// 標識（白地に黒の数字、赤縁の白い菱形）
	['color-bg', 'color-text', MAIN],
	['color-red', 'color-text', LARGE]
];

const vars = parseColorVars(readFileSync(new URL('./colors.css', import.meta.url), 'utf8'));

test('コントラスト比の計算（白と黒は 21、同じ色は 1）', () => {
	expect(contrastRatio('#fff', '#000')).toBeCloseTo(21);
	expect(contrastRatio('#777777', '#777777')).toBe(1);
	expect(contrastRatio('#767676', '#ffffff')).toBeGreaterThanOrEqual(4.5); // WCAG の境界の例
});

test.each(PAIRS)('%s と %s の組み合わせの基準 %d:1 の充足', (fg, bg, min) => {
	expect(vars[fg], `colors.css に --${fg} なし`).toBeDefined();
	expect(vars[bg], `colors.css に --${bg} なし`).toBeDefined();
	expect(contrastRatio(vars[fg], vars[bg])).toBeGreaterThanOrEqual(min);
});

test('colors.css の全色の PAIRS での検査', () => {
	const used = new Set(PAIRS.flatMap(([fg, bg]) => [fg, bg]));
	expect(Object.keys(vars).filter((v) => !used.has(v))).toEqual([]);
});

test('.svelte への色の直書きなし（色は colors.css の変数から使用）', () => {
	const src = fileURLToPath(new URL('../../', import.meta.url));
	const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.svelte'));
	const offenders = files.filter((f) =>
		/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(readFileSync(join(src, f), 'utf8'))
	);
	expect(offenders).toEqual([]);
});

// WCAG 2.x のコントラスト比。色は #rgb または #rrggbb。

function luminance(hex: string): number {
	const h = hex.replace('#', '');
	const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
	if (!/^[0-9a-fA-F]{6}$/.test(full)) throw new Error(`色の形式が不正: ${hex}`);
	const [r, g, b] = [0, 2, 4].map((i) => {
		const c = parseInt(full.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 2 色のコントラスト比（1〜21） */
export function contrastRatio(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** CSS から `--名前: #色;` を取り出す */
export function parseColorVars(css: string): Record<string, string> {
	const vars: Record<string, string> = {};
	for (const m of css.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\b/g)) vars[m[1]] = m[2];
	return vars;
}

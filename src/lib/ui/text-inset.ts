// 文字の余白の検査（開発用。ブラウザで実行）。面か枠を持つ要素について、
// 文字の墨（実際に塗られる部分）と要素の内側の端との距離を計測し、次を確認。
// - 文字を直に入れている要素: 上下（左右の padding が等しい場合は左右も）の均衡
// - 文字を含むすべての要素: 文字の左右の padding への非侵入
// フォントの上下の余白は書体ごとに相違するため（Noto Sans JP は上が広い）、CSS の値だけでは判断不可。
// 使用法: 開発サーバーの画面でコンソールから __checkTextInsets() を実行。

export interface InsetIssue {
	problem: '不均衡' | 'padding への食い込み';
	element: string;
	text: string;
	top: number;
	bottom: number;
	left: number;
	right: number;
}

interface Box {
	l: number;
	r: number;
	t: number;
	b: number;
}

const union = (a: Box | null, b: Box): Box =>
	a ? { l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), t: Math.min(a.t, b.t), b: Math.max(a.b, b.b) } : b;

/** 要素の中の文字の墨の外接矩形 */
function inkBox(el: Element, ctx: CanvasRenderingContext2D): Box | null {
	const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
	let box: Box | null = null;
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		const text = n.textContent?.trim();
		if (!text || !n.parentElement) continue;
		const cs = getComputedStyle(n.parentElement);
		const range = document.createRange();
		range.selectNodeContents(n);
		if (cs.writingMode.startsWith('vertical')) {
			// 縦書きの矩形の幅はフォントの上下の高さを含むため、横方向は中心から 1em の幅で判定
			const r = range.getBoundingClientRect();
			const half = parseFloat(cs.fontSize) / 2;
			const cx = (r.left + r.right) / 2;
			box = union(box, { l: cx - half, r: cx + half, t: r.top, b: r.bottom });
			continue;
		}
		ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
		const m = ctx.measureText(text);
		for (const r of range.getClientRects()) {
			// 文字の矩形の上端 + フォントの上の高さ = ベースライン
			const base = r.top + m.fontBoundingBoxAscent;
			box = union(box, {
				l: r.left,
				r: r.right,
				t: base - m.actualBoundingBoxAscent,
				b: base + m.actualBoundingBoxDescent
			});
		}
	}
	return box;
}

const visible = (c: string) => c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c);

function hasOwnBox(cs: CSSStyleDeclaration): boolean {
	return visible(cs.backgroundColor) || (parseFloat(cs.borderTopWidth) > 0 && visible(cs.borderTopColor));
}

const hasDirectText = (el: Element) =>
	[...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());

/** 問題のある要素を返却。空なら問題なし */
export function checkTextInsets(root: ParentNode = document, tolerancePx = 2): InsetIssue[] {
	const ctx = document.createElement('canvas').getContext('2d');
	if (!ctx) return [];
	const issues: InsetIssue[] = [];
	for (const el of root.querySelectorAll('body *')) {
		const cs = getComputedStyle(el);
		if (!hasOwnBox(cs)) continue;
		const ink = inkBox(el, ctx);
		if (!ink) continue;
		const r = el.getBoundingClientRect();
		const bw = (side: string) => parseFloat(cs.getPropertyValue(`border-${side}-width`));
		const gap = {
			top: ink.t - (r.top + bw('top')),
			bottom: r.bottom - bw('bottom') - ink.b,
			left: ink.l - (r.left + bw('left')),
			right: r.right - bw('right') - ink.r
		};
		const checkX = cs.paddingLeft === cs.paddingRight || cs.textAlign === 'center';
		const unbalanced =
			hasDirectText(el) &&
			(Math.abs(gap.top - gap.bottom) > tolerancePx || (checkX && Math.abs(gap.left - gap.right) > tolerancePx));
		// 横に送る要素（通告の欄など）は、見えていない先の文字が端を越えるため、左右の食い込みは対象外
		const scrollsX = el.scrollWidth > el.clientWidth && /auto|scroll/.test(cs.overflowX);
		const intrudes =
			!scrollsX &&
			(gap.left < parseFloat(cs.paddingLeft) - tolerancePx || gap.right < parseFloat(cs.paddingRight) - tolerancePx);
		if (unbalanced || intrudes) {
			const round = (v: number) => Math.round(v * 10) / 10;
			issues.push({
				problem: unbalanced ? '不均衡' : 'padding への食い込み',
				element: `${el.tagName.toLowerCase()}.${[...el.classList].filter((c) => !c.startsWith('svelte-')).join('.')}`,
				text: (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 20),
				top: round(gap.top),
				bottom: round(gap.bottom),
				left: round(gap.left),
				right: round(gap.right)
			});
		}
	}
	return issues;
}

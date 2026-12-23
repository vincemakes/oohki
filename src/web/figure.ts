// Oohki's body: a head, a trunk and two short arms that melt into each other, drawn as one outline. It stands on y = 0 and
// is about 190 wide. Only the arms and the head move, so one pose is a few numbers.
type Limb = readonly [x: number, y: number, r: number, toX: number, toY: number, toR: number];

export interface Pose {
	/** How far the head is to one side. */
	readonly lean: number;
	/** Where a hand is: 0 down, 1 beside the head, 2 straight up. */
	readonly left: number;
	readonly right: number;
}

/** How softly two parts melt, and the field the outline is looked for in. */
const SOFT = 22, X = -135, Y = -210, WIDTH = 270, HEIGHT = 231;

const melt = (a: number, b: number): number => { const h = Math.max(SOFT - Math.abs(a - b), 0) / SOFT; return Math.min(a, b) - h * h * SOFT / 4; };
/** How far a point is from a limb: below 0 it is inside. */
function from([ax, ay, ra, bx, by, rb]: Limb, x: number, y: number): number {
	const dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
	return Math.hypot(x - ax - dx * u, y - ay - dy * u) - (ra + (rb - ra) * u);
}

/** Shoulder, how thick it is, and wrist, for the hand down, beside the head and up. */
const ARM = [[44, -62, 26, 84, -44], [44, -74, 22, 96, -112], [50, -82, 21, 104, -170]] as const;
function arm(side: 1 | -1, at: number): Limb {
	const v = Math.max(0, Math.min(1.999, at)), a = ARM[Math.floor(v)]!, b = ARM[Math.floor(v) + 1]!, n = (i: 0 | 1 | 2 | 3 | 4): number => a[i] + (b[i] - a[i]) * (v % 1);
	return [side * n(0), n(1), n(2), side * n(3), n(4), 13];
}

/** For every way an outline can cross a square of the field: the edges it comes from and goes to. */
const CROSS: readonly string[] = ["", "BL", "RB", "RL", "TR", "TLBR", "TB", "TL", "LT", "BT", "LBRT", "RT", "LR", "BR", "LB", ""];

const drawn = new Map<string, string>();
/** `step`: how fine it is; less is finer and slower. */
export function outline({ lean, left, right }: Pose, step = 1.5): string {
	const WIDE = Math.ceil(WIDTH / step), HIGH = Math.ceil(HEIGHT / step), key = [lean, left, right, step].map((n) => n.toFixed(2)).join(), known = drawn.get(key);
	if (known) return known;
	const limbs: readonly Limb[] = [[lean, -112, 66, 0, -68, 69], arm(-1, left), arm(1, right)], field = new Float32Array((WIDE + 1) * (HIGH + 1));
	for (let j = 0; j <= HIGH; j++) for (let i = 0; i <= WIDE; i++) field[j * (WIDE + 1) + i] = limbs.reduce((d, l) => melt(d, from(l, X + i * step, Y + j * step)), 1e3);
	const at = (i: number, j: number): number => field[j * (WIDE + 1) + i]!, next = new Map<string, { x: number; y: number; to: string }>();
	const across = (i: number, j: number) => ({ id: `h${i},${j}`, x: X + (i + at(i, j) / (at(i, j) - at(i + 1, j))) * step, y: Y + j * step });
	const down = (i: number, j: number) => ({ id: `v${i},${j}`, x: X + i * step, y: Y + (j + at(i, j) / (at(i, j) - at(i, j + 1))) * step });
	for (let j = 0; j < HIGH; j++) for (let i = 0; i < WIDE; i++) {
		const edge = { T: () => across(i, j), B: () => across(i, j + 1), L: () => down(i, j), R: () => down(i + 1, j) } as const;
		const cross = CROSS[(at(i, j) < 0 ? 8 : 0) | (at(i + 1, j) < 0 ? 4 : 0) | (at(i + 1, j + 1) < 0 ? 2 : 0) | (at(i, j + 1) < 0 ? 1 : 0)]!;
		for (let c = 0; c < cross.length; c += 2) { const a = edge[cross[c] as "T"](), b = edge[cross[c + 1] as "T"](); next.set(a.id, { x: a.x, y: a.y, to: b.id }); }
	}
	let d = "";
	while (next.size) {
		const raw: { x: number; y: number }[] = [];
		for (let id = next.keys().next().value!; next.has(id);) { const n = next.get(id)!; next.delete(id); raw.push(n); id = n.to; }
		const n = raw.length, of = <T>(list: readonly T[], i: number): T => list[(i + n) % n]!;
		const p = raw.map((q, i) => ({ x: (of(raw, i - 1).x + 2 * q.x + of(raw, i + 1).x) / 4, y: (of(raw, i - 1).y + 2 * q.y + of(raw, i + 1).y) / 4 })), f = (v: number): string => v.toFixed(1);
		d += `M${f(p[0]!.x)} ${f(p[0]!.y)}`;
		for (let i = 0; i < n; i++) { const a = of(p, i - 1), b = of(p, i), c = of(p, i + 1), e = of(p, i + 2); d += `C${f(b.x + (c.x - a.x) / 6)} ${f(b.y + (c.y - a.y) / 6)} ${f(c.x - (e.x - b.x) / 6)} ${f(c.y - (e.y - b.y) / 6)} ${f(c.x)} ${f(c.y)}`; }
		d += "Z";
	}
	if (drawn.size < 400) drawn.set(key, d);
	return d;
}

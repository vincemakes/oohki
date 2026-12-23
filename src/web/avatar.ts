// <oohki-avatar state size>: Oohki, standing. Body and eyes take --body and --eyes from the page.
import { outline, type Pose } from "./figure.ts";

export type AvatarState = "idle" | "working" | "sleep" | "done" | "ask" | "hello";

/** `look`: where the eyes are. */
interface Stand extends Pose { readonly x: number; readonly y: number; readonly eyes: "open" | "glad" | "shut" }
const REST: Stand = { lean: 0, left: 0, right: 0, x: 13, y: 0, eyes: "open" };
const STAND: Readonly<Record<AvatarState, Stand>> = {
	idle: REST,
	working: { ...REST, x: 4, y: 12 },
	sleep: { ...REST, x: 6, y: 8, eyes: "shut" },
	done: { ...REST, eyes: "glad" },
	ask: { ...REST, lean: 4, right: 2, x: 10, y: -3 },
	hello: { ...REST, lean: 5, right: 1, x: 18, y: -1 },
};

const sheet = new CSSStyleSheet();
sheet.replaceSync(`
:host { display:inline-block; line-height:0; }
svg { display:block; overflow:visible; }
.body { fill:var(--body, #0a0a0a); }
.eye * { fill:var(--eyes, #fff); }
.eye path { fill:none; stroke:var(--eyes, #fff); stroke-width:6.5; stroke-linecap:round; stroke-linejoin:round; }
.eye > * { display:none; } .open .o, .glad .g, .shut .s { display:block; }
.lid { transition:transform .08s; } .blink .lid { transform:scaleY(.12); }
/* Small, it would have dots for eyes. */
.small .pair { transform:scale(1.4); }
:host([state=working]) .scan { animation:scan 3.2s ease-in-out infinite; }
@keyframes scan { 0%, 100% { transform:translateX(-8px); } 45%, 55% { transform:translateX(12px); } }
:host([state=sleep]) .breath { animation:breath 3.8s ease-in-out infinite; }
@keyframes breath { 50% { transform:scale(1.012, .975); } }
@media (prefers-reduced-motion:reduce) { * { animation:none !important; transition:none !important; } }
`);

const eye = (x: number): string => `<g class="eye" transform="translate(${x} 0)"><g class="o"><ellipse class="lid" rx="7.5" ry="12"/></g><path class="g" d="M-9 5q9 -14 18 0"/><path class="s" d="M-9 -1q9 9 18 0"/></g>`;
const FIGURE = `<svg viewBox="-118 -186 236 188" aria-hidden="true"><g class="breath"><path class="body"/><g class="look"><g class="scan"><g class="pair">${eye(-14)}${eye(14)}</g></g></g></g></svg>`;

const still = matchMedia("(prefers-reduced-motion: reduce)");

class OohkiAvatar extends HTMLElement {
	static readonly observedAttributes = ["size", "state"];
	readonly #svg: SVGSVGElement;
	readonly #body: SVGPathElement;
	readonly #look: SVGGElement;
	#now: Stand | null = null;
	#frame = 0;
	#blink = 0;

	constructor() {
		super();
		const root = this.attachShadow({ mode: "open" });
		// A sheet and not a <style>: the page allows no inline styles.
		root.adoptedStyleSheets = [sheet];
		root.innerHTML = FIGURE;
		this.#svg = root.querySelector("svg")!;
		this.#body = root.querySelector(".body")!;
		this.#look = root.querySelector(".look")!;
	}

	connectedCallback(): void {
		if (!this.#now) this.#go();
		const later = (): void => { this.#blink = window.setTimeout(() => { this.#svg.classList.add("blink"); setTimeout(() => this.#svg.classList.remove("blink"), 130); later(); }, 2400 + Math.random() * 3200); };
		later();
	}
	disconnectedCallback(): void { clearTimeout(this.#blink); cancelAnimationFrame(this.#frame); }

	attributeChangedCallback(name: string, before: string | null, now: string | null): void {
		if (name === "size") { const high = Number(now ?? 64); this.#svg.classList.toggle("small", high < 48); this.#svg.setAttribute("height", String(high)); this.#svg.setAttribute("width", String(Math.round(high * 236 / 188))); }
		else if (before !== now) this.#go();
	}

	/** Coarser while it moves, where nobody can see it. */
	#draw(s: Stand, moving = false): void {
		this.#now = s;
		this.#body.setAttribute("d", outline(s, moving ? 4 : undefined));
		this.#look.setAttribute("transform", `translate(${(s.x + s.lean * 0.8).toFixed(1)} ${(s.y - 123).toFixed(1)})`);
		this.#look.setAttribute("class", `look ${s.eyes}`);
	}

	/** From the way it stands to the way of its state now. A greeting waves a few times and leaves the hand up. */
	#go(): void {
		cancelAnimationFrame(this.#frame);
		const state = (this.getAttribute("state") ?? "idle") as AvatarState, to = STAND[state], was = this.#now ?? to, waves = state === "hello";
		if (still.matches || !this.#now && !waves) { this.#draw(to); return; }
		let began = 0;
		const step = (time: number): void => {
			began ||= time;
			const ms = time - began, u = Math.min(1, ms / 360), e = 1 - (1 - u) ** 3, mix = (k: "lean" | "left" | "right" | "x" | "y"): number => was[k] + (to[k] - was[k]) * e;
			const wave = waves && ms < 2400 ? 0.24 * Math.sin(ms / 110) * Math.min(1, ms / 300, (2400 - ms) / 500) : 0;
			this.#draw({ lean: mix("lean"), left: mix("left"), right: mix("right") + wave, x: mix("x"), y: mix("y"), eyes: u < 0.4 ? was.eyes : to.eyes }, true);
			if (u < 1 || waves && ms < 2400) this.#frame = requestAnimationFrame(step); else this.#draw(to);
		};
		if (!this.#now) this.#draw(to);
		this.#frame = requestAnimationFrame(step);
	}
}
customElements.define("oohki-avatar", OohkiAvatar);

declare module "react" {
	namespace JSX { interface IntrinsicElements { "oohki-avatar": { state?: AvatarState; size: number } } }
}

// <oohki-avatar state size follow>: Oohki, sitting. Head and eyes take --head and --face from the page.
// `follow`: the eyes follow the pointer while idle.
const sheet = new CSSStyleSheet();
sheet.replaceSync(`
:host { display:inline-block; line-height:0; --head:#0a0a0a; --face:#ffffff; }
svg { display:block; overflow:visible; }
.headfill { fill:var(--head); }
.feat { fill:var(--face); stroke:var(--face); }
.body { transform-origin:100px 200px; transition:transform .7s cubic-bezier(.34,1.56,.64,1); }
:host([state=working]) .body { transform:scale(1.02,.97); }
:host([state=sleep]) .body { transform:scale(1.05,.84); transition-duration:1.4s; transition-timing-function:cubic-bezier(.45,0,.3,1); }
:host([state=done]) .body { transform:scale(.99,1.02); }
:host([state=ask]) .body { transform:scale(.96,1.09); }
.breath { transform-box:fill-box; transform-origin:50% 100%; }
:host([state=sleep]) .breath { animation:breathe 3.6s ease-in-out infinite; }
@keyframes breathe { 0%,100%{transform:scaleY(1)} 50%{transform:scaleY(1.035)} }
:host([state=done]) .hop { animation:hop .9s cubic-bezier(.3,0,.3,1) 1; }
@keyframes hop { 0%{transform:translateY(0)} 30%{transform:translateY(-18px)} 55%{transform:translateY(0)} 72%{transform:translateY(-6px)} 100%{transform:translateY(0)} }
:host([state=ask]) .hop { animation:nudge 1.6s ease-in-out infinite; }
@keyframes nudge { 0%,60%,100%{transform:translateY(0)} 70%{transform:translateY(-8px)} 80%{transform:translateY(0)} 88%{transform:translateY(-4px)} }
.ear { transform-box:fill-box; transform-origin:50% 100%; transition:transform .45s cubic-bezier(.34,1.56,.64,1); }
.earL { --dir:-1; } .earR { --dir:1; }
.twitchL .earL, .twitchR .earR { transform:rotate(calc(var(--dir) * -16deg)); transition-duration:.12s; }
:host([state=working]) .ear { animation:earwork 2.4s ease-in-out infinite; }
:host([state=working]) .earR { animation-delay:-1.2s; }
@keyframes earwork { 0%,100%{transform:rotate(calc(var(--dir) * 6deg))} 50%{transform:rotate(calc(var(--dir) * -8deg))} }
:host([state=sleep]) .ear { transform:rotate(calc(var(--dir) * 38deg)) scaleY(.82); transition-duration:1.2s; }
:host([state=done]) .ear { animation:earwiggle .28s ease-in-out 4; }
:host([state=done]) .earR { animation-delay:.14s; }
@keyframes earwiggle { 0%,100%{transform:rotate(0)} 50%{transform:rotate(calc(var(--dir) * -18deg))} }
:host([state=ask]) .ear { transform:rotate(calc(var(--dir) * -14deg)) scaleY(1.14); }
.look { transition:transform .25s ease-out; }
.eye .open, .eye .closed, .eye .happy { transition:opacity .2s; }
.eye .closed, .eye .happy { opacity:0; fill:none; stroke-width:7; stroke-linecap:round; }
:host([state=sleep]) .eye .open, :host([state=done]) .eye .open { opacity:0; }
:host([state=sleep]) .eye .closed { opacity:1; }
:host([state=done]) .eye .happy { opacity:1; }
.blinker { transform-box:fill-box; transform-origin:50% 50%; transition:transform .08s; }
.blink .blinker { transform:scaleY(.12); }
:host([state=ask]) .open { transform-box:fill-box; transform-origin:50% 50%; transform:scale(1.18); }
:host([state=working]) .look { animation:scan 2.4s ease-in-out infinite; }
@keyframes scan { 0%,100%{transform:translate(-7px,2px)} 45%,50%{transform:translate(7px,2px)} 95%{transform:translate(-7px,2px)} }
@media (prefers-reduced-motion: reduce) { * { animation:none !important; transition:none !important; } }
`);

const EAR = "M-21 14 L-21 -10 A21 21 0 0 1 21 -10 L21 14 Z";
const eye = (x: number, y: number): string => `
	<g class="eye" transform="translate(${x} ${y}) rotate(-14)">
		<g class="blinker"><rect class="open feat" x="-8" y="-20" width="16" height="40" rx="8"/></g>
		<path class="closed feat" d="M-11 -2 Q0 10 11 -2"/>
		<path class="happy feat" d="M-11 4 Q0 -10 11 4"/>
	</g>`;
const BODY = `
	<svg viewBox="0 0 200 200" aria-hidden="true">
		<g class="body"><g class="hop"><g class="breath"><g transform="translate(0 -21)">
			<g transform="translate(46 120) rotate(-24)"><path class="ear earL headfill" d="${EAR}"/></g>
			<g transform="translate(156 114) rotate(22)"><path class="ear earR headfill" d="${EAR}"/></g>
			<path class="headfill" d="M12 162 C12 120 50 96 102 96 C154 96 190 118 190 160 C190 203 160 221 101 221 C42 221 12 204 12 162 Z"/>
			<g class="look">${eye(90, 146)}${eye(132, 138)}</g>
		</g></g></g></g>
	</svg>`;

export type AvatarState = "idle" | "working" | "sleep" | "done" | "ask";

class OohkiAvatar extends HTMLElement {
	static readonly observedAttributes = ["size", "state"];
	readonly #svg: SVGSVGElement;
	readonly #look: SVGGElement;
	#timers: number[] = [];
	#leave = new AbortController();

	constructor() {
		super();
		const root = this.attachShadow({ mode: "open" });
		// A sheet and not a <style>: the page allows no inline styles.
		root.adoptedStyleSheets = [sheet];
		root.innerHTML = BODY;
		this.#svg = root.querySelector("svg")!;
		this.#look = root.querySelector(".look")!;
	}

	get #state(): string { return this.getAttribute("state") ?? "idle"; }

	connectedCallback(): void {
		this.#leave = new AbortController();
		this.#nowAndThen(0, 2200, 2800, () => { if (["idle", "working", "ask"].includes(this.#state)) this.#briefly("blink", 130); });
		this.#nowAndThen(1, 1600, 2600, () => {
			if (this.#state !== "idle") return;
			const ear = Math.random() < 0.5 ? "twitchL" : "twitchR";
			this.#briefly(ear, 140);
			if (Math.random() < 0.4) setTimeout(() => this.#briefly(ear, 140), 280);
		});
		if (this.hasAttribute("follow")) addEventListener("pointermove", (e) => {
			if (this.#state !== "idle") return;
			const r = this.getBoundingClientRect(), dx = e.clientX - (r.left + r.width * 0.55), dy = e.clientY - (r.top + r.height * 0.68), d = Math.hypot(dx, dy) || 1, far = Math.min(1, d / 300);
			this.#look.style.transform = `translate(${dx / d * 8 * far}px, ${dy / d * 6 * far}px)`;
		}, { signal: this.#leave.signal, passive: true });
	}

	disconnectedCallback(): void { this.#timers.forEach(clearTimeout); this.#leave.abort(); }

	attributeChangedCallback(name: string): void {
		if (name === "size") { for (const side of ["width", "height"]) this.#svg.setAttribute(side, this.getAttribute("size") ?? "64"); return; }
		this.#look.style.transform = "";
	}

	#briefly(what: string, ms: number): void { this.#svg.classList.add(what); setTimeout(() => this.#svg.classList.remove(what), ms); }
	#nowAndThen(slot: number, base: number, jitter: number, act: () => void): void {
		this.#timers[slot] = window.setTimeout(() => { act(); this.#nowAndThen(slot, base, jitter, act); }, base + Math.random() * jitter);
	}
}
customElements.define("oohki-avatar", OohkiAvatar);

declare module "react" {
	namespace JSX { interface IntrinsicElements { "oohki-avatar": { state?: AvatarState; size: number; follow?: boolean } } }
}

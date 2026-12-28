// What one scrolls through: it grows at its end, and is loaded at its beginning.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons.tsx";
import { t } from "./texts.ts";

/** So close to the end one is at it. */
const NEAR = 60;
const sizeOf = (v: HTMLElement): string => `${v.clientWidth} ${v.clientHeight}`;

interface Props {
	/** The number of what stands first. */
	readonly first: number | undefined;
	/** And of the last that the person said: whoever says something wants to see what comes of it. */
	readonly said: number | undefined;
	/** It may be longer whenever one of these is another. */
	readonly parts: readonly unknown[];
	/** There is something before the first. */
	readonly more: boolean;
	/** Loads it. `before` is called when it is here and not yet shown. */
	readonly older: (before: () => void) => Promise<void>;
	/** An element that is looked for, and how to load as far back as it is. */
	readonly find?: string | undefined;
	readonly reach?: () => Promise<void>;
	/** What goes on, for whoever is not at the end: somebody works, or waits for them. */
	readonly now: "working" | "needsYou" | undefined;
	readonly children: ReactNode;
}

export function Grows({ first, said = 0, parts, more, older, find, reach, now, children }: Props): ReactNode {
	const view = useRef<HTMLDivElement>(null), atEnd = useRef(true), top = useRef(0), before = useRef({ first, said, height: 0 }), loading = useRef(false), size = useRef(""), [away, setAway] = useState(false);
	const below = (): number => { const v = view.current!; return v.scrollHeight - v.scrollTop - v.clientHeight; }, look = (): void => setAway(!atEnd.current && below() >= NEAR);
	// Where it is set to is noted too, or a small turn of the wheel in the same moment would not be seen as one upwards.
	const toEnd = (): void => { const v = view.current!; v.scrollTop = v.scrollHeight; top.current = v.scrollTop; };
	// The end stays in view while it grows, unless the person has scrolled away from it; what is loaded above moves nothing. It is
	// counted from where it stood before: by now the browser may have made up for some of it by itself.
	useLayoutEffect(() => {
		const v = view.current!, was = before.current;
		if (first !== undefined && was.first !== undefined && first < was.first) { v.scrollTop = top.current + v.scrollHeight - was.height; top.current = v.scrollTop; }
		else if (atEnd.current || said > was.said) toEnd();
		before.current = { first, said, height: v.scrollHeight }; look();
	}, parts);
	// Also when the window or the box below changes its size. What scrolls because of that was not scrolled by the person. It ends in
	// the same moment as the conversation leaves the page: a little later, and it could still be told of a size, with nothing there.
	useLayoutEffect(() => {
		const v = view.current!, sized = new ResizeObserver(() => { size.current = sizeOf(v); if (atEnd.current) toEnd(); look(); });
		sized.observe(v);
		return () => sized.disconnect();
	}, []);
	useEffect(() => {
		let on = find !== undefined;
		if (on) void reach!().catch(() => {}).then(() => requestAnimationFrame(() => {
			const there = on && document.getElementById(find!);
			if (there) { atEnd.current = false; there.scrollIntoView({ block: "center" }); }
		}));
		return () => { on = false; };
	}, [find]);
	// The height of the last change is no longer right once the window or an opened step has changed it.
	const measure = (): void => { const v = view.current!; before.current.height = v.scrollHeight; top.current = v.scrollTop; };
	const load = async (): Promise<void> => { if (!loading.current) { loading.current = true; await older(measure).catch(() => {}); loading.current = false; } };
	// A window that is not full cannot be scrolled up in.
	useEffect(() => { const v = view.current!; if (more && v.scrollHeight <= v.clientHeight) void load(); }, [first, more]);
	// Whoever scrolls up, however little, leaves the end at once: held there until some way off, they would be pulled back with
	// every word that comes. On the way down it is reached a little before it. What only became shorter was not scrolled, and
	// being told that it stands where it was set to says nothing.
	const scrolled = (): void => {
		const v = view.current!, by = v.scrollTop - top.current, near = below();
		top.current = v.scrollTop;
		if (sizeOf(v) !== size.current) return;
		if (by > 0 || v.scrollHeight < before.current.height) atEnd.current = near < NEAR; else if (by < 0 && near >= 2) atEnd.current = false;
		look();
		// What was before is there by the time they come to it.
		if (more && by < 0 && v.scrollTop < v.clientHeight) void load();
	};
	// The wheel is heard before anything has moved: a browser begins slowly, and a word that comes just then would undo it.
	const wheeled = ({ deltaY }: React.WheelEvent): void => { const v = view.current!; if (deltaY < 0 && v.scrollTop > 0) atEnd.current = false; else if (deltaY > 0 && below() < 2) atEnd.current = true; };
	// Whoever opens something at the end wants to read it from its beginning. How long it is shows with the next picture, or once it was
	// asked for; a word that comes before that must not take them to the end of it.
	const opened = ({ target }: React.MouseEvent): void => {
		const button = (target as Element).closest("summary, [aria-expanded]"), was = atEnd.current;
		if (!button) return;
		const there = (): void => { if (!view.current) return; if (button.isConnected && button.closest("[aria-busy]")) { requestAnimationFrame(there); return; } atEnd.current = was && below() < NEAR; look(); };
		atEnd.current = false; requestAnimationFrame(there);
	};
	const back = (): void => { atEnd.current = true; toEnd(); look(); }, label = now ? `${t[now]}. ${t.latest}` : t.latest;
	return (
		<>
			<div className="thread" ref={view} onScroll={scrolled} onWheel={wheeled} onClick={opened}>
				<div className="col">
					{more && <button className="btn older" onClick={() => void load()}>{t.older}</button>}
					{children}
				</div>
			</div>
			{away && <div className="latest"><button className={now} aria-label={label} title={t.latest} onClick={back}>{now === "needsYou" && <span>{t.needsYou}</span>}{now === "working" && <i className="dots"><b /><b /><b /></i>}<Icon name="down" /></button></div>}
		</>
	);
}

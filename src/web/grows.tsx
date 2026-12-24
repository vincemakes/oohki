// What one scrolls through: it grows at its end, and is loaded at its beginning.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { t } from "./texts.ts";

const sizeOf = (v: HTMLElement): string => `${v.clientWidth} ${v.clientHeight}`;

interface Props {
	/** The numbers of what stands first and last. */
	readonly first: number | undefined;
	readonly last: number | undefined;
	/** It may be longer whenever one of these is another. */
	readonly parts: readonly unknown[];
	/** There is something before the first. */
	readonly more: boolean;
	/** Loads it. `before` is called when it is here and not yet shown. */
	readonly older: (before: () => void) => Promise<void>;
	/** An element that is looked for, and how to load as far back as it is. */
	readonly find?: string | undefined;
	readonly reach?: () => Promise<void>;
	readonly children: ReactNode;
}

export function Grows({ first, last, parts, more, older, find, reach, children }: Props): ReactNode {
	const view = useRef<HTMLDivElement>(null), atEnd = useRef(true), before = useRef({ first, last, height: 0 }), loading = useRef(false), size = useRef("");
	// The end stays in view while it grows, unless the person has scrolled away from it; what is loaded above moves nothing.
	useLayoutEffect(() => {
		const v = view.current!, was = before.current;
		if (first !== undefined && was.first !== undefined && first < was.first) v.scrollTop += v.scrollHeight - was.height;
		else if (atEnd.current || last !== was.last) v.scrollTop = v.scrollHeight;
		before.current = { first, last, height: v.scrollHeight };
	}, parts);
	// Also when the window or the box below changes its size. What scrolls because of that was not scrolled by the person.
	useEffect(() => {
		const v = view.current!, sized = new ResizeObserver(() => { size.current = sizeOf(v); if (atEnd.current) v.scrollTop = v.scrollHeight; });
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
	const measure = (): void => { before.current.height = view.current!.scrollHeight; };
	const load = async (): Promise<void> => { if (!loading.current) { loading.current = true; await older(measure).catch(() => {}); loading.current = false; } };
	return (
		<div className="thread" ref={view} onScroll={(e) => { const v = e.currentTarget; if (sizeOf(v) === size.current) atEnd.current = v.scrollHeight - v.scrollTop - v.clientHeight < 60; }}>
			<div className="col">
				{more && <button className="btn older" onClick={() => void load()}>{t.older}</button>}
				{children}
			</div>
		</div>
	);
}

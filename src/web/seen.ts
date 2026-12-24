// Which answers the person has seen: the others get a dot in the list.
import { useEffect, useSyncExternalStore } from "react";
import type { PageBot } from "../app/api.ts";

const KEPT = "oohki-seen";
let seen = JSON.parse(localStorage.getItem(KEPT) ?? "{}") as Readonly<Record<string, number>>;
const watchers = new Set<() => void>();
/** That there was nothing to tell needs nobody to look. */
const ended = ({ turns }: PageBot): number => turns.findLast((x) => x.state !== "queued" && x.state !== "working" && x.state !== "waiting" && !x.timed?.quiet)?.id ?? 0;

/** What the Bot in view has said is seen, as long as the window is. */
export function useSeen(inView: PageBot | undefined): (bot: PageBot) => boolean {
	const now = useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => seen), last = inView && ended(inView);
	useEffect(() => {
		const look = (): void => {
			if (!inView || !last || document.hidden || last <= (seen[inView.id] ?? 0)) return;
			seen = { ...seen, [inView.id]: last };
			localStorage.setItem(KEPT, JSON.stringify(seen));
			for (const w of watchers) w();
		};
		look();
		document.addEventListener("visibilitychange", look);
		return () => document.removeEventListener("visibilitychange", look);
	}, [inView?.id, last]);
	return (bot) => ended(bot) <= (now[bot.id] ?? 0);
}

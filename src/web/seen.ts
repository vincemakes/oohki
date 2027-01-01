// Which answers the person has seen: the others get a dot in the list.
import { useEffect, useSyncExternalStore } from "react";
import type { PageBot, PageChat } from "../app/api.ts";

const KEPT = "oohki-seen";
let seen = JSON.parse(localStorage.getItem(KEPT) ?? "{}") as Readonly<Record<string, number>>;
const watchers = new Set<() => void>();
/** The last that a Bot has ended. What is seen in the team chat is news there and not here as well, what another team has done is news with that one, and that there was nothing to tell needs nobody to look. */
export const lastOf = ({ turns }: PageBot): number => turns.findLast((x) => !x.chat && !x.receipt && x.state !== "queued" && x.state !== "working" && x.state !== "waiting" && !x.timed?.quiet)?.id ?? 0;
/** The last that somebody else has put into the chat. */
export const lastIn = ({ posts }: PageChat): number => posts.findLast((p) => p.kind !== "said")?.id ?? 0;

/** What is last in the place in view is seen, as long as the window is. */
export function useSeen(at: string | undefined, last: number): (place: string, last: number) => boolean {
	const now = useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => seen);
	useEffect(() => {
		const look = (): void => {
			if (at === undefined || !last || document.hidden || last <= (seen[at] ?? 0)) return;
			seen = { ...seen, [at]: last };
			localStorage.setItem(KEPT, JSON.stringify(seen));
			for (const w of watchers) w();
		};
		look();
		document.addEventListener("visibilitychange", look);
		return () => document.removeEventListener("visibilitychange", look);
	}, [at, last]);
	return (place, its) => its <= (now[place] ?? 0);
}

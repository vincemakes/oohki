// What the Bots have made: a short list to open from, and the files that they name in what they say.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Answers, PageFile, PageMade, PageNamed } from "../app/api.ts";
import { partsOf } from "../app/names.ts";
import { Icon } from "./icons.tsx";
import { ask, look, watch } from "./live.ts";
import { when } from "./mood.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

/** The list is asked for again at most so often. */
const EVERY = 3_000;
/** Another one whenever a Bot has done something. */
const beat = (): string => look().bots.map(({ turns, works }) => { const last = turns.at(-1); return `${last?.id}.${last?.state}.${last?.steps.length}.${works.length}`; }).join(" ");

/** What came of the last click, if there is something to say. `why`: what a server printed that did not start. */
interface Came { readonly of?: "opening" | "gone" | "wrong"; readonly why?: string }
function useOpen({ bot, goal, path, how }: PageFile): Came & { readonly open: (() => void) | undefined } {
	const [came, setCame] = useState<Came>({});
	return { ...came, open: how && (() => {
		// A site takes its time. Everything else is there before this can be read.
		const slow = setTimeout(() => setCame({ of: "opening" }), 300);
		void ask("open", { path, ...(goal === undefined ? bot === undefined ? {} : { bot } : { goal }) }).then(({ ok, wrong }) => setCame(ok ? {} : wrong === undefined ? { of: "gone" } : { of: "wrong", why: wrong }), () => setCame({})).finally(() => clearTimeout(slow));
	}) };
}

function One({ thing }: { readonly thing: PageMade }): ReactNode {
	const { title, path, at, how } = thing, { of, why, open } = useOpen(thing);
	const inside = <><span className="ic"><Icon name={how === "window" ? "play" : how === "program" ? "file" : "folder"} /></span><span className="what"><b>{plain(title)}</b><small role={of && (of === "opening" ? "status" : "alert")}>{of ? t.made[of] : `${when(at)}${path === "." ? "" : ` \u00b7 ${plain(path)}`}`}</small></span></>;
	return open ? <button className="item" title={why === undefined ? t.made.how[how!] : plain(why)} onClick={open}>{inside}</button> : <div className="item">{inside}</div>;
}

/** `few`: so many are seen at once. `over`: nobody works on it any more, so it stays as it is. */
export function Made({ goal, bot, few, over = false, head }: Pick<PageFile, "goal" | "bot"> & { readonly few: number; readonly over?: boolean; readonly head: (n: number) => ReactNode }): ReactNode {
	const [all, setMade] = useState<Answers["made"]>({ made: [], papers: [], more: { made: 0, papers: 0 } }), now = useSyncExternalStore(watch, () => over ? "" : beat()), [asked] = useState({ at: 0 });
	useEffect(() => {
		const timer = setTimeout(() => { asked.at = Date.now(); void ask("made", { ...(goal === undefined ? {} : { goal }), ...(bot === undefined ? {} : { bot }) }).then(setMade).catch(() => {}); }, Math.max(0, asked.at + EVERY - Date.now()));
		return () => clearTimeout(timer);
	}, [goal, bot, now, asked]);
	const row = (x: PageMade): ReactNode => <One key={`${x.goal ?? ""} ${x.path}`} thing={x} />;
	// Where there is nothing but papers, they are what was made.
	const only = !all.made.length, made = only ? all.papers : all.made, more = only ? all.more.papers : all.more.made, papers = only ? [] : all.papers, older = (n: number): ReactNode => n > 0 && <p>{t.made.beyond(n)}</p>;
	return made.length > 0 && (
		<section className="made" aria-label={t.made.title}>
			{head(made.length + more)}{made.slice(0, few).map(row)}
			{made.length > few && <details><summary>{t.made.all(made.length + more - few)}</summary>{made.slice(few).map(row)}{older(more)}</details>}
			{papers.length > 0 && <details><summary>{t.made.papers(papers.length + all.more.papers)}</summary>{papers.map(row)}{older(all.more.papers)}</details>}
		</section>
	);
}

/** A name in what a Bot says, of a file that is there. No <button>: that would break the line like a picture. */
export function Named({ of, children }: { readonly of: PageNamed; readonly children: ReactNode }): ReactNode {
	const { of: came, why, open } = useOpen(of);
	return open && came !== "gone" ? <a className="named" role="button" tabIndex={0} title={came ? `${t.made[came]}${why === undefined ? "" : `\n${plain(why)}`}` : `${t.made.how[of.how!]}: ${plain(of.path)}`} onClick={open} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}>{children}</a> : <span title={came && t.made.gone}>{children}</span>;
}
/** The words of a text, with the names in it to be clicked. */
export const withNames = (text: string, names: ReadonlyMap<string, PageNamed>): ReactNode => partsOf(text).map((p, i) => { const of = p.name ? names.get(p.text) : undefined; return of ? <Named key={i} of={of}>{p.text}</Named> : p.text; });

// What a Bot does by itself: before the yes, in the list beside the conversation, and where a run begins in it.
import type { ReactNode } from "react";
import type { PageBot, PageStep, PageTime, PageTimed, PageWhen } from "../app/api.ts";
import { Do, SEEN } from "./chat.tsx";
import { Icon } from "./icons.tsx";
import { ask } from "./live.ts";
import { when } from "./mood.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
/** The fourth of January 2027 is a Monday. */
const dayName = (day: string): string => new Date(2027, 0, 4 + WEEK.indexOf(day)).toLocaleDateString(t.lang, { weekday: "long" });
/** "Every weekday at 09:00". */
export function rhythm({ time, days, date, until, every }: PageWhen): string {
	const s = t.times, day = (of: string): Date => { const [y, m, d] = of.split("-").map(Number) as [number, number, number]; return new Date(y, m - 1, d); };
	if (date !== null) return s.once(day(date).toLocaleDateString(t.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), time);
	const often = every !== undefined ? s.every(every) : !days.length ? s.daily(time) : days.join() === WEEK.slice(0, 5).join() ? s.weekdays(time) : s.some(new Intl.ListFormat(t.lang).format(days.map(dayName)), time);
	if (until === undefined) return often;
	// Short, for it stands in a list too. The year only where one could take it for another.
	const last = day(until);
	return s.until(often, last.toLocaleDateString(t.lang, { weekday: "short", day: "numeric", month: "short", ...(last.getTime() - Date.now() > 300 * 86_400_000 ? { year: "numeric" } : {}) }));
}

/** Before the yes: what will be done, how often, and what a yes to that means. */
export function Timed({ step, card, bot, name }: { readonly step: PageStep; readonly card: string; readonly bot: string; readonly name: string }): ReactNode {
	const { command, prints, title, task, was, next, ...at } = { command: undefined, prints: undefined, ...(step.sets ?? step.watches!) }, s = t.times, lines = task.split("\n").length;
	return (
		<div className="card">
			<header><b>{(was ? s.changes : command === undefined ? s.asks : s.watches)(name)}<small>{command === undefined ? s.means : s.watchesMeans}</small></b><em className="ask">{t.needsYou}</em></header>
			<div className="body">
				<p><b>{plain(title)}</b></p>
				<p>{rhythm(at)}{next !== undefined && at.date === null && <><br /><small>{s.first(when(next))}</small></>}</p>
				{was && rhythm(was) !== rhythm(at) && <p><small>{t.insteadOf} {rhythm(was)}</small></p>}
				{command !== undefined && <><p><small>{s.command}</small></p><pre>{plain(command)}</pre></>}
				{prints !== undefined && <><p><small>{s.prints}</small></p><pre className="task">{plain(prints) || s.nothing}</pre></>}
				{command !== undefined && <p><small>{s.then}</small></p>}
				<pre className="task">{plain(task)}</pre>
				{lines > SEEN && <p><small>{t.lines(lines)}</small></p>}
			</div>
			<footer><Do acc what={() => ask("answer", { bot, card, yes: true })}>{t.yes}</Do><Do what={() => ask("answer", { bot, card, yes: false })}>{t.no}</Do></footer>
		</div>
	);
}

/** One day that it has set itself. Nobody was asked, so it can be taken off right here. */
export const ComesBack = ({ back: { id, title, at, state }, bot }: { readonly back: NonNullable<PageStep["back"]>; readonly bot: string }): ReactNode => {
	const s = t.times, off = state === "removed";
	return (
		<div className={`step ${off ? "undone" : ""}`}>
			<Icon name="clock" /><span>{s.back(when(at))} <q>{plain(title)}</q></span>
			{off ? <em>{s.off}</em> : (state === "on" || state === "paused") && at > Date.now() && <Do what={() => ask("time", { bot, id, what: "remove" })}>{s.takeOff}</Do>}
		</div>
	);
};

const LIVE = new Set<PageTime["runs"][number]["state"]>(["queued", "working", "waiting", "failed"]);
/** All it does at a set time, for the list of what comes next. Nothing at all when there is nothing. */
export function Times({ bot: { id: bot, holds: { times } }, go }: { readonly bot: PageBot; readonly go: (bot: string, line?: number) => void }): ReactNode {
	const s = t.times;
	return times.length > 0 && <>
		{times.map(({ id, title, task, command, blind, paused, chat, next, runs, ...at }) => {
			const set = (what: "run" | "on" | "pause" | "remove") => () => ask("time", { bot, id, what });
			return (
				<details key={id} className="time">
					<summary className="item"><span className="ic"><Icon name={paused ? "stopped" : "clock"} /></span><span className="what"><b>{plain(title)}</b><small>{(paused || blind) && `${paused ? s.paused : s.blind} \u00b7 `}{at.date !== null && next !== undefined ? when(next) : rhythm(at)}</small></span></summary>
					<div>
						{!paused && at.date === null && at.every === undefined && next !== undefined && next > Date.now() && <p>{s.next(when(next))}</p>}
						{command !== undefined && <pre>{plain(command)}</pre>}
						<pre className="task">{plain(task)}</pre>
						{runs.map((r) => <button key={r.line} className="run" onClick={() => go(bot, r.line)}>{when(r.at)} {"\u00b7"} {r.quiet ? s.quiet : t.states[r.state]}</button>)}
						{!runs.length && <p>{s.never}</p>}
						{chat && <p>{s.chat}</p>}
						<footer><Do off={runs.some((r) => LIVE.has(r.state))} what={set("run")}>{s.run}</Do><Do off={paused && next === undefined} what={set(paused ? "on" : "pause")}>{paused ? s.on : s.pause}</Do><Do what={set("remove")}>{s.remove}</Do></footer>
					</div>
				</details>
			);
		})}
		<p>{s.how}</p>
	</>;
}

/** Nobody has said anything: it was time, or something has changed. */
export const Due = ({ timed: { title, due, late, missed, quiet, look } }: { readonly timed: PageTimed }): ReactNode => {
	const s = t.times, more = [look ? s[look] : due === null ? s.wanted : late ? s.late(when(due)) : "", missed ? s.missed(missed) : "", quiet ? s.quiet : ""].filter(Boolean);
	return <><Icon name="clock" /><span>{[plain(title), ...more].join(" \u00b7 ")}</span></>;
};

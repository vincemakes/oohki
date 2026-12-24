// Work that was handed to another program: before the yes, while it runs, and when it has ended.
import { useEffect, useState, type ReactNode } from "react";
import type { Answers, PageBot, PageRunning, PageStep, PageWork } from "../app/api.ts";
import { AnySite, Do, Leaves, Said, SEEN } from "./chat.tsx";
import { ask } from "./live.ts";
import { lasted } from "./mood.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

const Long = ({ text }: { readonly text: string }): ReactNode => { const lines = text.split("\n").length; return <><pre>{plain(text)}</pre>{lines > SEEN && <p><small>{t.lines(lines)}</small></p>}</>; };

/** The card before it begins. A yes has to wait until it says what the yes is to. */
export function HandOver({ step, line, bot, name }: { readonly step: PageStep; readonly line: number; readonly bot: string; readonly name: string }): ReactNode {
	const [look, setLook] = useState<Answers["look"]["look"] | undefined>(undefined), card = step.card!, w = t.work;
	useEffect(() => {
		let on = true;
		void ask("look", { bot, line, step: step.id }).then((a) => { if (on) setLook(a.look); }).catch(() => { if (on) setLook(null); });
		return () => { on = false; };
	}, [bot, line, step.id, card]);
	const place = plain(look?.place ?? "");
	return (
		<div className="card">
			<header><b>{look ? w.asks(name, look.by) : w.asksElse(name)}<small>{w.plan}</small></b><em className="ask">{t.needsYou}</em></header>
			<div className="body">
				<p><b>{plain(step.place ?? "")}</b></p>
				{look && <><p>{look.continues !== undefined && `${w.goesOn} `}{look.ground === "copy" ? w.copy(place) : look.together ? w.together(plain(look.together)) : look.ground === "own" ? w.own(name) : w.theirs(place)}</p>
					{look.unsaved > 0 && <p>{w.unsaved(look.unsaved)}</p>}
					{look.brings && <p>{w.brings(look.by)}</p>}</>}
				{look === null && <p>{w.cannot}</p>}
				<Long text={String(step.input["task"] ?? "")} />
			</div>
			<footer>{look !== null && <Do acc off={!look} what={() => ask("answer", { bot, card, yes: true })}>{t.yes}</Do>}<Do what={() => ask("answer", { bot, card, yes: false })}>{t.no}</Do></footer>
		</div>
	);
}

/** Under way: one quiet line, and what it waits for. */
export function UnderWay({ bot, work }: { readonly bot: PageBot; readonly work: PageRunning }): ReactNode {
	const { id, by, title, doing, asks } = work, w = t.work;
	return (
		<div className="oo"><oohki-avatar size={26} state={asks.length ? "ask" : "working"} /><div className="stack">
			<div className="card work">
				<header><b>{plain(title)}<small className={asks.length ? "" : "busy"}>{by} · {work.halted ? w.stopping : asks.length ? w.waits : w.doing[doing.kind](plain(doing.what))}</small></b>{!work.halted && <Do what={() => ask("halt", { bot: bot.id, work: id })}>{t.stop}</Do>}</header>
			</div>
			{asks.map((a) => {
				const what = plain(a.what), answer = (yes: boolean, once = false) => () => ask("allow", { bot: bot.id, work: id, ask: a.id, yes, once });
				return (
					<div key={a.id} className="card">
						<header><b>{a.kind === "run" ? w.run(by) : a.kind === "change" ? w.change(by, what) : a.kind === "reach" ? w.reach(by, what) : w.other(by, what)}<small>{[w.forWork(plain(title)), a.loose ? `${w.loose} ${t.asks.untilDoneWhy}` : a.net ? w.net : a.kind === "reach" ? w.reachWhy : ""].filter(Boolean).join(" ")}</small></b><em className="ask">{t.needsYou}</em></header>
						<div className="body">
							{a.kind === "run" && <Long text={a.what} />}
							{a.before !== undefined && <pre><del>{plain(a.before)}</del></pre>}{a.after !== undefined && <Long text={a.after} />}
							{a.input !== undefined && <Long text={a.input} />}
						</div>
						<footer>{a.loose ? <Leaves yes={(once) => answer(true, once)()} /> : <Do acc what={answer(true)}>{t.yes}</Do>}{a.kind === "reach" && <AnySite />}<Do what={answer(false)}>{t.no}</Do></footer>
					</div>
				);
			})}
		</div></div>
	);
}

/** Where the Bot is told of its end. The Bot's own words come below. */
export function Ended({ bot, work, canReveal }: { readonly bot: string; readonly work: PageWork; readonly canReveal: boolean }): ReactNode {
	const { id, by, title, state, says, problem, changed, used, branch, folder, byHand } = work, w = t.work, files = (changed?.files.length ?? 0) + (changed?.more ?? 0);
	return (
		<div className="card work ended">
			<header><b>{plain(title)}<small>{[by, state === "running" ? "" : t.states[state], work.ended ? lasted(work.ended - work.begun) : ""].filter(Boolean).join(" · ")}</small></b>{canReveal && <Do what={() => ask("show", { bot, work: id })}>{w.show}</Do>}</header>
			<div className="body">
				{problem && <p>{w.problem[problem.code]?.(by) ?? plain(problem.message)}</p>}
				{changed && <p>{files ? w.changed(files) : w.nothing} {branch ? <>{w.on} <code>{branch}</code>, {plain(folder)}. {files > 0 && w.kept(changed.commits, changed.loose)}</> : <>{plain(folder)}.</>}</p>}
				{(says || files > 0 || byHand) && <details><summary>{w.more}</summary>
					{says && <Said>{says}</Said>}
					{files > 0 && <pre>{changed!.files.map(plain).join("\n")}{changed!.more > 0 && `\n${w.andMore(changed!.more)}`}</pre>}
					{used && used.steps > 0 && <p><small>{w.used(used.steps, used.read + used.written, used.kept)}</small></p>}
					{byHand && <><p><small>{w.byHand}</small></p><pre>{plain(byHand)}</pre></>}
				</details>}
			</div>
		</div>
	);
}

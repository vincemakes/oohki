import { Fragment, memo, useState, type ReactNode } from "react";
import Markdown, { RuleType } from "markdown-to-jsx/react";
import type { PageBot, PageGoal, PageNamed, PageStep, PageTurn, Problem } from "../app/api.ts";
import type { Shown } from "../bot/index.ts";
import { apart } from "../bot/turns.ts";
import { Copy } from "./copy.tsx";
import { Aim, Back, Given, GoalEnd, Goals, HandedOver, HandsOver } from "./goal.tsx";
import { Grows } from "./grows.tsx";
import { Icon } from "./icons.tsx";
import { ask, older, reach } from "./live.ts";
import { Named, withNames } from "./made.tsx";
import { when } from "./mood.ts";
import { Mine, Shot } from "./pictures.tsx";
import { plain } from "./plain.ts";
import { Settled } from "./questions.tsx";
import { isAnswer, isLong, isTold, staysBefore, str, whyNot, over } from "./said.ts";
import { OneStep, Some, together, What } from "./steps.tsx";
import { t } from "./texts.ts";
import { ComesBack, Due, Timed } from "./times.tsx";
import { Ended, HandOver, UnderWay } from "./work.tsx";

const HOUR = 3_600_000;
/** Several kept facts, each in a line of its own. */
const eachOf = (facts: string | undefined): string[] => facts ? facts.split("\n") : [];
type Go = (bot: string, line?: number) => void;

/** It stopped at the limit of what may be spent. */
export const isSpent = (code: string | undefined): boolean => code?.startsWith("spent_") ?? false;

/** `line`: one that is looked for. `goals`: open, and this Bot leads them. */
export function Thread({ bot, goals, line, canReveal, choose, settings, go }: { readonly bot: PageBot; readonly goals: readonly PageGoal[]; readonly go: Go; readonly line: number | undefined; readonly canReveal: boolean; readonly choose: () => void; readonly settings: () => void }): ReactNode {
	const { id, turns, works } = bot, asks = turns.some((x) => x.state === "waiting");
	return <>
		<Goals goals={goals} halted={turns.some((x) => x.state === "failed" && x.problem?.again === undefined)} canReveal={canReveal} settings={settings} go={go} />
		<Grows first={turns[0]?.id} said={turns.findLast((x) => x.news === undefined)?.id} now={asks || works.some((w) => w.asks.length) ? "needsYou" : works.length || turns.some((x) => x.state === "working") ? "working" : undefined} parts={[turns, works]} more={bot.more} older={(before) => older(id, before)} find={line === undefined ? undefined : `line-${line}`} reach={() => reach(id, line!)}>
			{turns.map((turn, i) => {
				const last = turns[i - 1];
				return <Fragment key={turn.id}>{(!last || turn.at - last.at > HOUR) && <div className="when">{when(turn.at)}</div>}<OneTurn turn={turn} found={turn.id === line} bot={id} name={bot.name} canReveal={canReveal} choose={choose} settings={settings} go={go} /></Fragment>;
			})}
			{works.map((w) => <UnderWay key={`work ${w.id}`} bot={bot} work={w} />)}
		</Grows>
	</>;
}

const OneTurn = memo(function OneTurn({ turn, found, bot, name, canReveal, choose, settings, go }: { readonly go: Go; readonly turn: PageTurn; readonly found: boolean; readonly bot: string; readonly name: string; readonly canReveal: boolean; readonly choose: () => void; readonly settings: () => void }): ReactNode {
	const { state, steps, reply, problem } = turn, line = turn.id, busy = state === "working" || state === "waiting";
	// The way to the answer is beside the conversation, not in it. Where no answer came, the last that was said stands for it.
	const last = busy || reply ? undefined : steps.findLast((s) => s.before), isSaid = (s: PageStep): boolean => staysBefore(s) || s === last || isAnswer(turn, s), isHere = (s: PageStep): boolean => isTold(s) || isSaid(s);
	/** What came of it, cut where the person has said something meanwhile. */
	const meanwhile = turn.meanwhile ?? [], cuts = [...new Set(meanwhile.map((m) => m.steps))], from = cuts.at(-1) ?? 0, here = steps.slice(from).filter(isHere);
	const one = (s: PageStep): ReactNode => <Told key={s.id} step={s} line={line} bot={bot} name={name} canReveal={canReveal} go={go} />;
	const shown = (some: readonly PageStep[]): ReactNode => together(some, isSaid).map((x) => <Fragment key={x[0]!.id}>{isSaid(x[0]!) && <Said names={turn.names} shows={turn.shows}>{x[0]!.before!}</Said>}<Some steps={x.filter(isTold)} one={one} /></Fragment>);
	return (
		<>
			{turn.timed ? <div id={`line-${line}`} className="sys"><Due timed={turn.timed} /></div>
				: turn.work ? <div id={`line-${line}`}><Ended bot={bot} work={turn.work} canReveal={canReveal} /></div>
				: turn.given ? <div id={`line-${line}`} className="told"><Given given={turn.given} found={found} /></div>
				: turn.handed ? <div id={`line-${line}`}><HandedOver handed={turn.handed} found={found} /></div>
				: turn.receipt ? <button id={`line-${line}`} className={`sys over ${turn.receipt.by.colour}`} title={t.team.open(plain(turn.receipt.by.name))} onClick={() => go(turn.receipt!.by.bot, turn.receipt!.line)}><oohki-avatar size={18} />{over(turn)}<Icon name="more" /></button>
				: turn.back ? <div id={`line-${line}`} className="told"><Back tasks={turn.back} go={go} found={found} /></div>
				: turn.goes !== undefined ? <div id={`line-${line}`} className="sys">{t.goal[turn.byItself ?? "goes"](plain(turn.goes))}</div> : <Mine id={`line-${line}`} found={found} pictures={turn.pictures} files={turn.files} question={turn.question}>{turn.said}</Mine>}
			{turn.chat && turn.news === undefined && <div className="sys mine">{t.team.here}</div>}
			<Settled of={turn.settled} />
			{state === "queued" && (turn.news === undefined || turn.given || turn.timed) && <div className="sys mine">{turn.soon ? t.soon : t.queued}<Do what={() => ask("drop", { line })}>{t.takeBack}</Do></div>}
			{state === "queued" && turn.handed && <div className="sys">{t.queued}</div>}
			{cuts.map((cut, i) => {
				const before = steps.slice(cuts[i - 1] ?? 0, cut).filter(isHere);
				return <Fragment key={`cut ${cut}`}>
					{before.length > 0 && <div className="oo"><oohki-avatar size={26} state="idle" /><div className="stack">{shown(before)}</div></div>}
					{meanwhile.filter((m) => m.steps === cut).map((m) => <Fragment key={m.line}><Mine id={`line-${m.line}`} pictures={m.pictures} files={m.files} question={m.question}>{m.said}</Mine>{m.chat && <div className="sys mine">{t.team.here}</div>}<Settled of={m.settled} /></Fragment>)}
				</Fragment>;
			})}
			{(busy || here.length > 0 || reply || problem) && (
				<div className="oo"><oohki-avatar size={26} state={state === "working" ? "working" : state === "waiting" ? "ask" : "idle"} /><div className="stack">
					{shown(here)}
					{/* A few words may still turn out to be said on the way. Right after the person's they are for them. */}
					{reply && (!busy || isLong(reply) || cuts.at(-1) === steps.length) && <Said names={turn.names} shows={turn.shows}>{reply}</Said>}
					{state === "working" && <div className="sys busy" role="img" aria-label={t.working}><i className="dots"><b /><b /><b /></i>{turn.trying && t.trying}</div>}
					{problem && <Trouble problem={problem} bot={bot} line={line} own={turn.news === undefined || !!turn.given || !!turn.timed} choose={choose} settings={settings} />}
				</div></div>
			)}
			{state === "stopped" && <div className="sys">{turn.given?.moved !== undefined ? t.over.gone(plain(turn.given.moved)) : turn.given?.instead === undefined ? t.stopped : t.goal.instead(plain(turn.given.by.name), plain(turn.given.instead))}</div>}
			{state === "limit" && <div className="sys">{t.limit}</div>}
		</>
	);
});

/** What a Bot writes is text with marks. Never markup that runs, and no link into this page. The pictures and videos in it that are
 *  kept here stand under it. Any other is a link: loading it would tell its server. `names`: the files in it that are there, which can be opened. */
export const Said = memo(({ names, shows, children }: { readonly names?: readonly PageNamed[] | undefined; readonly shows?: readonly Shown[] | undefined; readonly children: string }) => {
	const known = new Map((names ?? []).map((n) => [n.said, n])), kept = new Map((shows ?? []).map((x) => [x.said, x.name])), { words, shown } = apart(children, (said) => kept.has(said));
	return <>
		{words && <div className="t"><Markdown options={{
			disableParsingRawHTML: true, forceBlock: true,
			...(known.size ? { renderRule: (next, node, inner, state) => {
				if (node.type === RuleType.text) return <Fragment key={state.key}>{withNames(node.text, known)}</Fragment>;
				const of = node.type === RuleType.codeInline ? known.get(node.text) : node.type === RuleType.link || node.type === RuleType.image ? known.get(node.target ?? "") : undefined;
				return of ? <Named key={state.key} of={of}>{node.type === RuleType.link ? inner(node.children, state) : node.type === RuleType.image ? node.alt || of.path : next()}</Named> : next();
			} } : {}),
			overrides: {
				a: ({ href, children: c }: { href?: string; children?: ReactNode }) => /^(https?|mailto):/i.test(href ?? "") ? <a href={href} title={href} target="_blank" rel="noopener noreferrer">{c}</a> : <span>{c}</span>,
				img: ({ src, alt }: { src?: string; alt?: string }) => /^https?:/i.test(src ?? "") ? <a href={src} title={src} target="_blank" rel="noopener noreferrer">{alt || src}</a> : <span>{alt || src}</span>,
			},
		}}>{words}</Markdown><Copy says={words} /></div>}
		{shown.length > 0 && <div className="shown">{shown.map(({ said, what }, i) => { const of = known.get(said), called = what || said; return <Shot key={`${i} ${said}`} name={kept.get(said)!} what={what} instead={<div className="t">{of ? <Named of={of}>{called}</Named> : called}</div>} />; })}</div>}
	</>;
});

/** A button for something the server does. It cannot be pressed twice; what comes of it is seen in the conversation. `off`: not yet. */
export function Do({ what, acc, off: not = false, children }: { readonly what: () => Promise<unknown>; readonly acc?: boolean; readonly off?: boolean; readonly children: string }): ReactNode {
	const [off, setOff] = useState(false);
	return <button className={acc ? "btn acc" : "btn"} disabled={off || not} onClick={() => { setOff(true); void what().catch(() => {}).finally(() => setOff(false)); }}>{children}</button>;
}

/** How many lines are seen without scrolling. */
export const SEEN = 12;

/** What came of it is in the message: when a limit ends, or what the program said. */
const SAYS_MORE = new Set(["spent_day", "spent_month", "limit", "ended", "other"]);

/** Why a line could not go on, and what one can do about it. `own`: it can be taken back. */
export function Trouble({ problem, bot, line, own, choose, settings }: { readonly problem: Problem; readonly bot: string; readonly line: number; readonly own: boolean; readonly choose: () => void; readonly settings: () => void }): ReactNode {
	const { code, message, again } = problem, why = whyNot(problem), retry = (acc: boolean): ReactNode => <Do acc={acc} what={() => ask("retry", { bot })}>{t.tryAgain}</Do>;
	return (
		<div className="card"><header><b>{why ?? t.problemElse}{(!why || SAYS_MORE.has(code)) && <small>{message}</small>}{again !== undefined && <small>{t.again(when(again))}</small>}</b></header>
			<footer>
				{code === "no_model" ? <button className="btn acc" onClick={choose}>{t.chooseModel}</button> : isSpent(code) ? <><button className="btn acc" onClick={settings}>{t.changeLimit}</button>{retry(false)}</> : <>{retry(true)}<button className="btn" onClick={choose}>{t.chooseModel}</button></>}
				{own && <Do what={() => ask("drop", { line })}>{t.takeBack}</Do>}
			</footer>
		</div>
	);
}

/** Beside a yes for one site: for all of them, so that nobody is asked again and again. */
export const AnySite = (): ReactNode => <Do what={() => ask("web", { on: true })}>{t.asks.anySite}</Do>;
/** A step that belongs into the conversation. */
export const Told = memo(function Told({ step, line, bot, name, canReveal, go }: { readonly go: Go; readonly step: PageStep; readonly canReveal: boolean; readonly line: number; readonly bot: string; readonly name: string }): ReactNode {
	const { tool, input, card, memory } = step, inMemory = tool === "remember" || tool === "forget", about = eachOf(step.concerns);
	if (card && (step.sets || step.watches)) return <Timed step={step} card={card} bot={bot} name={name} />;
	if (card && step.plan) return <Aim plan={step.plan} card={card} bot={bot} name={name} />;
	if (step.hands) return <HandsOver hands={step.hands} card={card} bot={bot} name={name} go={go} />;
	if (step.ended) return <GoalEnd end={step.ended} canReveal={canReveal} />;
	if (step.back) return <ComesBack back={step.back} bot={bot} />;
	if (card && tool === "hand_over") return <HandOver step={step} line={line} bot={bot} name={name} />;
	if (card) {
		const place = plain(step.place ?? ""), lines = Math.max(...(tool === "use_service" ? Object.values((input["input"] ?? {}) as object) : [input["content"] ?? input["command"] ?? input["how"]]).map((x) => str(x).split("\n").length), 0), toSite = tool === "read_page" || tool === "reach" || tool === "run" && input["network"] === true && !step.changes, [title, why] = step.folder ? [t.asks.open(name, plain(step.folder)), t.asks.openWhy] : tool === "write_file" ? [(step.replaces ? t.asks.replace : t.asks.write)(name, place), ""] : tool === "edit_file" ? [t.asks.change(name, place), ""]
			: tool === "read_page" ? [t.asks.read(name, step.site ?? place), t.asks.readWhy]
			: tool === "run" ? [t.asks.run(name), [step.changes ? t.asks.runChanges(plain(step.changes.join(", "))) : "", input["network"] === true ? t.asks.runNetwork : ""].filter(Boolean).join(" ")]
			: tool === "reach" ? [t.asks.reach(name, place), t.asks.reachWhy]
			: tool === "upload" ? [t.asks.upload(name, place), t.asks.uploadWhy(step.isPublic)]
			: tool === "keep_skill" ? [t.asks.skill(name, place, !!step.replaces), t.asks.skillWhy(!!step.replaces)]
			: tool === "use_service" ? step.first ? [t.asks.serviceFirst(name, plain(str(input["service"]))), t.asks.serviceFirstWhy] : [t.asks.service(name, place), t.asks.serviceWhy]
			: tool === "hire_bot" ? step.leads === undefined ? [t.asks.hire(name, place), t.asks.hireWhy] : [t.asks.team(name, plain(step.leads)), t.asks.teamWhy(place)]
			: tool === "remember" ? [(input["for_all"] === true ? t.asks.rememberAll : t.asks.remember)(name), step.inLong ? t.asks.rememberLong : t.asks.rememberWhy] : tool === "forget" ? [t.asks.forget(name, about.length > 1), t.asks.forgetWhy] : [t.asks.other(name, tool === "use_tool" ? place : tool), ""];
		return (
			<div className="card">
				<header><b>{title}{why && <small>{why}{toSite && ` ${t.asks.anySiteWhy}`}</small>}</b><em className="ask">{t.needsYou}</em></header>
				<div className="body">
					{tool === "remember" && <><q>{str(input["quote"])}</q>{str(input["note"]) && <p><small>{t.itsNote}</small> {str(input["note"])}</p>}</>}
					{about.map((q, i) => <p key={i}>{tool === "remember" && i === 0 && <small>{about.length > 1 ? t.insteadOfThese : t.insteadOf} </small>}<q>{q}</q></p>)}
					{str(input["why"]) && t.did[tool] && <p><small>{t.itsWords}</small> {str(input["why"])}</p>}
					{step.folder ? step.place !== step.folder && <pre>{place}</pre> : !inMemory && <What tool={tool} input={input} />}
					{lines > SEEN && <p><small>{t.lines(lines)}</small></p>}
				</div>
				<footer><Do acc what={() => ask("answer", { bot, card, yes: true })}>{t.yes}</Do>{toSite && <AnySite />}{tool === "upload" && <Do what={() => ask("always", { bot, card })}>{t.asks.always}</Do>}<Do what={() => ask("answer", { bot, card, yes: false })}>{t.no}</Do></footer>
			</div>
		);
	}
	if (memory) {
		const gone = eachOf(memory.removed), word = !memory.added ? t.forgot : gone.length ? memory.all ? t.keptForAllInstead : t.keptInstead : memory.all ? t.keptForAll : t.kept;
		return (
			<div className={`step ${memory.undone ? "undone" : ""}`}>
				<Icon name="keep" /><span>{word} {gone.map((q, i) => <Fragment key={i}>{i > 0 && ", "}<q>{q}</q></Fragment>)}{memory.added && <>{gone.length > 0 && ": "}<q>{memory.added}</q></>}</span>
				{memory.undone ? <em>{t.undone}</em> : memory.undoable && <Do what={() => ask("undo", { line, execution: step.execution! })}>{t.undo}</Do>}
			</div>
		);
	}
	return <OneStep step={step} />;
});

import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Markdown from "markdown-to-jsx/react";
import type { PageBot, PageGoal, PageHolds, PageStep, PageTurn } from "../app/api.ts";
import { Aim, Back, Given, Goal, GoalEnd } from "./goal.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { ask, older, reach } from "./live.ts";
import { when } from "./mood.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";
import { Ended, HandOver, UnderWay } from "./work.tsx";

const HOUR = 3_600_000;
type Go = (bot: string, line?: number) => void;

const sizeOf = (v: HTMLElement): string => `${v.clientWidth} ${v.clientHeight}`;

/** It stopped at the limit of what may be spent. */
export const isSpent = (code: string | undefined): boolean => code?.startsWith("spent_") ?? false;

/** `line`: one that is looked for. `goals`: open, and this Bot leads them. */
export function Thread({ bot, goals, line, canReveal, choose, settings, go }: { readonly bot: PageBot; readonly goals: readonly PageGoal[]; readonly go: Go; readonly line: number | undefined; readonly canReveal: boolean; readonly choose: () => void; readonly settings: () => void }): ReactNode {
	const { id, turns, works } = bot, view = useRef<HTMLDivElement>(null), atEnd = useRef(true), before = useRef({ first: turns[0]?.id, last: turns.at(-1)?.id, height: 0 }), loading = useRef(false), size = useRef("");
	// The end stays in view while it grows, unless the person has scrolled away from it; what is loaded above moves nothing.
	useLayoutEffect(() => {
		const v = view.current!, was = before.current, first = turns[0]?.id, last = turns.at(-1)?.id;
		if (first !== undefined && was.first !== undefined && first < was.first) v.scrollTop += v.scrollHeight - was.height;
		else if (atEnd.current || last !== was.last) v.scrollTop = v.scrollHeight;
		before.current = { first, last, height: v.scrollHeight };
	}, [turns, works, goals]);
	// Also when the window or the box below changes its size. What scrolls because of that was not scrolled by the person.
	useEffect(() => {
		const v = view.current!, sized = new ResizeObserver(() => { size.current = sizeOf(v); if (atEnd.current) v.scrollTop = v.scrollHeight; });
		sized.observe(v);
		return () => sized.disconnect();
	}, []);
	useEffect(() => {
		let on = line !== undefined;
		if (on) void reach(id, line!).catch(() => {}).then(() => requestAnimationFrame(() => {
			const there = on && document.getElementById(`line-${line}`);
			if (there) { atEnd.current = false; there.scrollIntoView({ block: "center" }); }
		}));
		return () => { on = false; };
	}, [id, line]);
	// The height of the last change is no longer right once the window or an opened step has changed it.
	const measure = (): void => { before.current.height = view.current!.scrollHeight; };
	const more = async (): Promise<void> => { if (!loading.current) { loading.current = true; await older(id, measure).catch(() => {}); loading.current = false; } };
	return (
		<div className="thread" ref={view} onScroll={(e) => { const v = e.currentTarget; if (sizeOf(v) === size.current) atEnd.current = v.scrollHeight - v.scrollTop - v.clientHeight < 60; }}>
			<div className="col">
				{bot.more && <button className="btn older" onClick={() => void more()}>{t.older}</button>}
				{turns.map((turn, i) => {
					const last = turns[i - 1];
					return <Fragment key={turn.id}>{(!last || turn.at - last.at > HOUR) && <div className="when">{when(turn.at)}</div>}<OneTurn turn={turn} found={turn.id === line} bot={id} name={bot.name} holds={bot.holds} canReveal={canReveal} choose={choose} settings={settings} go={go} /></Fragment>;
				})}
				{goals.map((g) => <Goal key={`goal ${g.id}`} goal={g} halted={turns.some((x) => x.state === "failed")} canReveal={canReveal} settings={settings} go={go} />)}
				{works.map((w) => <UnderWay key={`work ${w.id}`} bot={bot} work={w} />)}
			</div>
		</div>
	);
}

const OneTurn = memo(function OneTurn({ turn, found, bot, name, holds, canReveal, choose, settings, go }: { readonly go: Go; readonly turn: PageTurn; readonly found: boolean; readonly bot: string; readonly name: string; readonly holds: PageHolds; readonly canReveal: boolean; readonly choose: () => void; readonly settings: () => void }): ReactNode {
	const { state, steps, reply, problem } = turn, line = turn.id, busy = state === "working" || state === "waiting";
	const one = (s: PageStep): ReactNode => <OneStep key={s.id} step={s} last={s === steps.findLast((x) => x.site === s.site)} line={line} bot={bot} name={name} holds={holds} canReveal={canReveal} />;
	return (
		<>
			{turn.work ? <div id={`line-${line}`}><Ended bot={bot} work={turn.work} canReveal={canReveal} /></div>
				: turn.given ? <div id={`line-${line}`} className="told"><Given given={turn.given} found={found} /></div>
				: turn.back ? <div id={`line-${line}`} className="told"><Back tasks={turn.back} go={go} found={found} /></div>
				: turn.goes !== undefined ? <div id={`line-${line}`} className="sys">{t.goal.goes(plain(turn.goes))}</div> : <div id={`line-${line}`} className={found ? "me found" : "me"}>{turn.said}</div>}
			{state === "queued" && (turn.news === undefined || turn.given) && <div className="sys mine">{t.queued}<Do what={() => ask("drop", { line })}>{t.takeBack}</Do></div>}
			{(busy || steps.length > 0 || reply || problem) && (
				<div className="oo"><oohki-avatar size={26} state={state === "working" ? "working" : state === "waiting" ? "ask" : "idle"} /><div className="stack">
					{together(steps).map((some) => <Fragment key={some[0]!.id}>{some[0]!.before && <Said>{some[0]!.before}</Said>}{some.length < MANY
							? some.map(one)
							: <details className="step"><summary><Icon name="more" /><span>{inShort(some)}</span></summary><div className="all">{some.map(one)}</div></details>}</Fragment>)}
					{reply && <Said>{reply}</Said>}
					{state === "working" && (turn.trying || steps.at(-1)?.state !== "running") && <div className="sys busy"><i className="dots"><b /><b /><b /></i>{turn.trying ? t.trying : `${t.working}\u2026`}</div>}
					{problem && (
							<div className="card"><header><b>{t.problem[problem.code] ?? t.problemElse}{(!t.problem[problem.code] || SAYS_MORE.has(problem.code)) && <small>{problem.message}</small>}</b></header>
								<footer>
									{problem.code === "no_model" ? <button className="btn acc" onClick={choose}>{t.chooseModel}</button> : isSpent(problem.code) ? <><button className="btn acc" onClick={settings}>{t.changeLimit}</button><Do what={() => ask("retry", { bot })}>{t.tryAgain}</Do></> : <><Do acc what={() => ask("retry", { bot })}>{t.tryAgain}</Do><button className="btn" onClick={choose}>{t.chooseModel}</button></>}
									{(turn.news === undefined || turn.given) && <Do what={() => ask("drop", { line })}>{t.takeBack}</Do>}
								</footer>
							</div>
						)}
				</div></div>
			)}
			{state === "stopped" && <div className="sys">{t.stopped}</div>}
			{state === "limit" && <div className="sys">{t.limit}</div>}
		</>
	);
});

/** What a Bot writes is text with marks. Never markup that runs, no link into this page, and a picture is a link: loading it would
 *  tell its server. */
export const Said = memo(({ children }: { readonly children: string }) => (
	<div className="t"><Markdown options={{
		disableParsingRawHTML: true, forceBlock: true,
		overrides: {
			a: ({ href, children: c }: { href?: string; children?: ReactNode }) => /^(https?|mailto):/i.test(href ?? "") ? <a href={href} title={href} target="_blank" rel="noopener noreferrer">{c}</a> : <span>{c}</span>,
			img: ({ src, alt }: { src?: string; alt?: string }) => src ? <a href={src} title={src} target="_blank" rel="noopener noreferrer">{alt || src}</a> : <span>{alt}</span>,
		},
	}}>{children}</Markdown></div>
));

/** A button for something the server does. It cannot be pressed twice; what comes of it is seen in the conversation. `off`: not yet. */
export function Do({ what, acc, off: not = false, children }: { readonly what: () => Promise<unknown>; readonly acc?: boolean; readonly off?: boolean; readonly children: string }): ReactNode {
	const [off, setOff] = useState(false);
	return <button className={acc ? "btn acc" : "btn"} disabled={off || not} onClick={() => { setOff(true); void what().catch(() => {}).finally(() => setOff(false)); }}>{children}</button>;
}

const str = (v: unknown): string => typeof v === "string" ? plain(v) : v === undefined ? "" : JSON.stringify(v);

/** How many lines are seen without scrolling. */
export const SEEN = 12;

const ICON: Readonly<Record<string, IconName>> = { read_file: "file", write_file: "change", edit_file: "change", open_folder: "folder", run: "run", read_page: "web", recall: "back", remember: "keep", forget: "keep", hand_over: "give", give_task: "give", begin_goal: "aim", end_goal: "aim", hire_bot: "plus", search_web: "web", reach: "web", helper: "give" };

/** What came of it is in the message: when a limit ends, or what the program said. */
const SAYS_MORE = new Set(["spent_day", "spent_month", "limit", "ended", "other"]);

/** From so many steps in a row that went well and ask for nothing, one line says them all. */
const MANY = 3;
const QUIET = new Set(["read_file", "write_file", "edit_file", "run", "read_page", "recall", "search_web"]);
const isQuiet = (s: PageStep): boolean => s.state === "done" && QUIET.has(s.tool) && !s.folder;
/** Steps that can stand in one line. What was said on the way begins a new one: it belongs before what followed. */
function together(steps: readonly PageStep[]): PageStep[][] {
	const all: PageStep[][] = [];
	for (const s of steps) { const last = all.at(-1); if (last && !s.before && isQuiet(s) && isQuiet(last[0]!)) last.push(s); else all.push([s]); }
	return all;
}
function inShort(steps: readonly PageStep[]): string {
	const things = new Map<string, Set<string | number>>();
	for (const s of steps) { const seen = things.get(s.tool) ?? new Set(); seen.add(s.place ?? s.id); things.set(s.tool, seen); }
	const said = [...things].map(([tool, seen]) => t.many[tool]!(seen.size)).join(", ");
	return said[0]!.toUpperCase() + said.slice(1);
}

/** What a tool was given, as far as one wants to read it. */
function What({ tool, input }: { readonly tool: string; readonly input: PageStep["input"] }): ReactNode {
	const edits = tool === "edit_file" && Array.isArray(input["edits"]) ? input["edits"] as { oldText?: unknown; newText?: unknown }[] : undefined;
	if (edits) return edits.map((e, i) => <pre key={i}><del>{str(e?.oldText)}</del>{"\n"}<ins>{str(e?.newText)}</ins></pre>);
	return <pre>{tool === "write_file" ? str(input["content"]) : tool === "run" ? str(input["command"]) : tool === "read_page" ? str(input["url"]) : tool === "hand_over" || tool === "helper" ? str(input["task"]) : tool === "reach" ? str(input["host"]) : tool === "search_web" ? str(input["query"]) : tool === "give_task" ? str(input["task"]) : tool === "hire_bot" ? str(input["does"]) : JSON.stringify(input, null, 2)}</pre>;
}

/** `last`: no later step of its line is about the same site. */
function OneStep({ step, last, line, bot, name, holds, canReveal }: { readonly step: PageStep; readonly last: boolean; readonly canReveal: boolean; readonly line: number; readonly bot: string; readonly name: string; readonly holds: PageHolds }): ReactNode {
	const { tool, input, state, card, memory } = step, inMemory = tool === "remember" || tool === "forget";
	if (card && step.plan) return <Aim plan={step.plan} card={card} bot={bot} name={name} />;
	if (step.ended) return <GoalEnd end={step.ended} canReveal={canReveal} />;
	if (card && tool === "hand_over") return <HandOver step={step} line={line} bot={bot} name={name} />;
	if (card) {
		const place = plain(step.place ?? ""), lines = str(input["content"] ?? input["command"]).split("\n").length, [title, why] = step.folder ? [t.asks.open(name, plain(step.folder)), t.asks.openWhy] : tool === "write_file" ? [(step.replaces ? t.asks.replace : t.asks.write)(name, place), ""] : tool === "edit_file" ? [t.asks.change(name, place), ""]
			: tool === "read_page" ? [t.asks.read(name, step.site ?? place), t.asks.readWhy]
			: tool === "run" ? [t.asks.run(name), [step.changes ? t.asks.runChanges(plain(step.changes.join(", "))) : "", input["network"] === true ? t.asks.runNetwork : "", input["loose"] === true ? t.asks.runLoose : ""].filter(Boolean).join(" ")]
			: tool === "reach" ? [t.asks.reach(name, place), t.asks.reachWhy]
			: tool === "hire_bot" ? [t.asks.hire(name, place), t.asks.hireWhy]
			: tool === "remember" ? [t.asks.remember(name), t.asks.rememberWhy] : tool === "forget" ? [t.asks.forget(name), t.asks.forgetWhy] : [t.asks.other(name, tool === "use_tool" ? place : tool), ""];
		return (
			<div className="card">
				<header><b>{title}{why && <small>{why}</small>}</b><em className="ask">{t.needsYou}</em></header>
				<div className="body">
					{tool === "remember" && <><q>{str(input["quote"])}</q>{str(input["note"]) && <p><small>{t.itsNote}</small> {str(input["note"])}</p>}</>}
					{step.concerns && <p>{tool === "remember" && <small>{t.insteadOf} </small>}<q>{step.concerns}</q></p>}
					{str(input["why"]) && t.did[tool] && <p><small>{t.itsWords}</small> {str(input["why"])}</p>}
					{step.folder ? step.place !== step.folder && <pre>{place}</pre> : !inMemory && <What tool={tool} input={input} />}
					{lines > SEEN && <p><small>{t.lines(lines)}</small></p>}
				</div>
				<footer><Do acc what={() => ask("answer", { bot, card, yes: true })}>{t.yes}</Do><Do what={() => ask("answer", { bot, card, yes: false })}>{t.no}</Do></footer>
			</div>
		);
	}
	if (memory) {
		const word = memory.added && memory.removed ? t.keptInstead : memory.added ? t.kept : t.forgot;
		return (
			<div className={`step ${memory.undone ? "undone" : ""}`}>
				<Icon name="keep" /><span>{word} {memory.added && memory.removed && <><q>{memory.removed}</q>: </>}<q>{memory.added ?? memory.removed}</q></span>
				{memory.undone ? <em>{t.undone}</em> : memory.undoable && <Do what={() => ask("undo", { line, execution: step.execution! })}>{t.undo}</Do>}
			</div>
		);
	}
	const did = t.did[tool]?.[state === "done" ? 0 : state === "running" ? 2 : 1], icon = <Icon name={ICON[tool] ?? "more"} />;
	const word = did && (tool === "hand_over" || tool === "begin_goal" || tool === "end_goal") ? `${did} \u201c${plain(step.place ?? "")}\u201d` : did ? `${did} ${step.place !== undefined ? plain(step.place) : str(input["command"]).split("\n")[0]}` : tool === "recall" ? `${t.lookedFor} “${str(input["query"])}”` : tool === "remember" && state === "failed" ? t.notKept : tool === "remember" ? t.kept : tool === "forget" ? t.forgot : `${t.used} ${tool}`;
	const end = state === "refused" ? t.refused : state === "stopped" ? t.cut : state === "unknown" ? t.unknown : state === "failed" ? t.failed : "";
	const said = `${inMemory && end && state !== "failed" ? `${tool === "remember" ? t.notKept : tool}: “${str(input["quote"])}”` : word}${end && !(inMemory && state === "failed") ? `. ${end}` : ""}`;
	const opened = step.folder && <div className="step"><Icon name="folder" /><span>{t.did["open_folder"]![0]} {plain(step.folder)}</span>{holds.open.includes(step.folder) ? <Do what={() => ask("close", { bot, line, folder: step.folder! })}>{t.closeAgain}</Do> : <em>{t.closed}</em>}</div>;
	if (tool === "open_folder" && opened) return opened;
	const read = tool === "read_page", all = step.result || !inMemory && tool !== "recall"
		? <details className={`step ${state}`}><summary>{icon}<span>{said}</span></summary>{!inMemory && tool !== "recall" && tool !== "read_file" && !(read && step.result) && <What tool={tool} input={input} />}{step.result && <pre>{step.result}</pre>}</details>
		: <div className={`step ${state}`}>{icon}<span>{said}</span></div>;
	if (opened) return <>{opened}{all}</>;
	return read && last && holds.sites.includes(step.site!) ? <div className="beside">{all}<Do what={() => ask("close", { bot, line, site: step.site! })}>{t.closeAgain}</Do></div> : all;
}

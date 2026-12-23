import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Markdown from "markdown-to-jsx/react";
import type { PageStep, PageTurn } from "../app/api.ts";
import { ask, older, type Known } from "./live.ts";
import { t } from "./texts.ts";

const HOUR = 3_600_000;

const sizeOf = (v: HTMLElement): string => `${v.clientWidth} ${v.clientHeight}`;

export function Thread({ known, choose }: { readonly known: Known; readonly choose: () => void }): ReactNode {
	const { turns } = known, view = useRef<HTMLDivElement>(null), atEnd = useRef(true), before = useRef({ first: turns[0]?.id, last: turns.at(-1)?.id, height: 0 }), loading = useRef(false), size = useRef("");
	// The end stays in view while it grows, unless the person has scrolled away from it; what is loaded above moves nothing.
	useLayoutEffect(() => {
		const v = view.current!, was = before.current, first = turns[0]?.id, last = turns.at(-1)?.id;
		if (first !== undefined && was.first !== undefined && first < was.first) v.scrollTop += v.scrollHeight - was.height;
		else if (atEnd.current || last !== was.last) v.scrollTop = v.scrollHeight;
		before.current = { first, last, height: v.scrollHeight };
	}, [turns]);
	// Also when the window or the box below changes its size. What scrolls because of that was not scrolled by the person.
	useEffect(() => {
		const v = view.current!, sized = new ResizeObserver(() => { size.current = sizeOf(v); if (atEnd.current) v.scrollTop = v.scrollHeight; });
		sized.observe(v);
		return () => sized.disconnect();
	}, []);
	// The height of the last change is no longer right once the window or an opened step has changed it.
	const measure = (): void => { before.current.height = view.current!.scrollHeight; };
	const more = async (): Promise<void> => { if (!loading.current) { loading.current = true; await older(measure).catch(() => {}); loading.current = false; } };
	return (
		<div className="thread" ref={view} onScroll={(e) => { const v = e.currentTarget; if (sizeOf(v) === size.current) atEnd.current = v.scrollHeight - v.scrollTop - v.clientHeight < 60; }}>
			<div className="col">
				{known.more && <button className="btn older" onClick={() => void more()}>{t.older}</button>}
				{!turns.length && <div className="hello"><h1>{t.hello(known.name)}</h1><p>{t.helloMore}</p>{!known.model && <button className="btn acc" onClick={choose}>{t.chooseModel}</button>}</div>}
				{turns.map((turn, i) => {
					const last = turns[i - 1];
					return <Fragment key={turn.id}>{(!last || turn.at - last.at > HOUR) && <div className="when">{when(turn.at)}</div>}<OneTurn turn={turn} name={known.name} choose={choose} /></Fragment>;
				})}
			</div>
		</div>
	);
}

function when(at: number): string {
	const d = new Date(at), day = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), ago = Math.round((day(new Date()) - day(d)) / (24 * HOUR));
	const time = d.toLocaleTimeString(t.lang, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
	return `${ago === 0 ? t.today : ago === 1 ? t.yesterday : d.toLocaleDateString(t.lang, { day: "numeric", month: "long", ...(ago > 300 ? { year: "numeric" } : {}) })} ${time}`;
}

const OneTurn = memo(function OneTurn({ turn, name, choose }: { readonly turn: PageTurn; readonly name: string; readonly choose: () => void }): ReactNode {
	const { state, steps, reply, problem } = turn, line = turn.id, busy = state === "working" || state === "waiting";
	return (
		<>
			<div className="me">{turn.said}</div>
			{state === "queued" && <div className="sys mine">{t.queued}<Do what={() => ask("drop", { line })}>{t.takeBack}</Do></div>}
			{(busy || steps.length > 0 || reply || problem) && (
				<div className="oo">
					<oohki-avatar size={28} state={state === "waiting" ? "ask" : state === "working" ? "working" : "idle"} />
					<div className="stack">
						{steps.map((s) => <Fragment key={s.id}>{s.before && <Said>{s.before}</Said>}<OneStep step={s} line={line} name={name} /></Fragment>)}
						{reply && <Said>{reply}</Said>}
						{state === "working" && <div className="sys"><i className="dots"><b /><b /><b /></i>{turn.trying ? t.trying : t.working}</div>}
						{problem && (
							<div className="card"><header><b>{t.problem[problem.code] ?? t.problemElse}{!t.problem[problem.code] && <small>{problem.message}</small>}</b></header>
								<footer>
									{problem.code === "no_model" ? <button className="btn acc" onClick={choose}>{t.chooseModel}</button> : <><Do acc what={() => ask("retry", {})}>{t.tryAgain}</Do><button className="btn" onClick={choose}>{t.chooseModel}</button></>}
									<Do what={() => ask("drop", { line })}>{t.takeBack}</Do>
								</footer>
							</div>
						)}
					</div>
				</div>
			)}
			{state === "stopped" && <div className="sys">{t.stopped}</div>}
			{state === "limit" && <div className="sys">{t.limit}</div>}
		</>
	);
});

/** What a Bot writes is text with marks. Never markup that runs, no link into this page, and a picture is a link: loading it would
 *  tell its server. */
const Said = memo(({ children }: { readonly children: string }) => (
	<div className="t"><Markdown options={{
		disableParsingRawHTML: true, forceBlock: true,
		overrides: {
			a: ({ href, children: c }: { href?: string; children?: ReactNode }) => /^(https?|mailto):/i.test(href ?? "") ? <a href={href} title={href} target="_blank" rel="noopener noreferrer">{c}</a> : <span>{c}</span>,
			img: ({ src, alt }: { src?: string; alt?: string }) => src ? <a href={src} title={src} target="_blank" rel="noopener noreferrer">{alt || src}</a> : <span>{alt}</span>,
		},
	}}>{children}</Markdown></div>
));

/** A button for something the server does. It cannot be pressed twice; what comes of it is seen in the conversation. */
function Do({ what, acc, children }: { readonly what: () => Promise<unknown>; readonly acc?: boolean; readonly children: string }): ReactNode {
	const [off, setOff] = useState(false);
	return <button className={acc ? "btn acc" : "btn"} disabled={off} onClick={() => { setOff(true); void what().catch(() => {}).finally(() => setOff(false)); }}>{children}</button>;
}

/** Marks one does not see, and that can make a text read as another: shown as what they are. */
const plain = (s: string): string => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
const str = (v: unknown): string => typeof v === "string" ? plain(v) : v === undefined ? "" : JSON.stringify(v);

/** How many lines are seen without scrolling. */
const SEEN = 12;

/** What a tool was given, as far as one wants to read it. */
function What({ tool, input }: { readonly tool: string; readonly input: PageStep["input"] }): ReactNode {
	const edits = tool === "edit_file" && Array.isArray(input["edits"]) ? input["edits"] as { oldText?: unknown; newText?: unknown }[] : undefined;
	if (edits) return edits.map((e, i) => <pre key={i}><del>{str(e?.oldText)}</del>{"\n"}<ins>{str(e?.newText)}</ins></pre>);
	return <pre>{tool === "write_file" ? str(input["content"]) : tool === "run" ? str(input["command"]) : JSON.stringify(input, null, 2)}</pre>;
}

function OneStep({ step, line, name }: { readonly step: PageStep; readonly line: number; readonly name: string }): ReactNode {
	const { tool, input, state, card, memory } = step, inMemory = tool === "remember" || tool === "forget";
	if (card) {
		const place = plain(step.place ?? ""), lines = str(input["content"] ?? input["command"]).split("\n").length, [title, why] = tool === "open_folder" ? [t.asks.open(name, place), t.asks.openWhy] : tool === "write_file" ? [(step.replaces ? t.asks.replace : t.asks.write)(name, place), ""] : tool === "edit_file" ? [t.asks.change(name, place), ""]
			: tool === "run" ? [t.asks.run(name), [step.changes ? t.asks.runChanges(plain(step.changes.join(", "))) : "", input["network"] === true ? t.asks.runNetwork : ""].filter(Boolean).join(" ")]
			: tool === "remember" ? [t.asks.remember(name), t.asks.rememberWhy] : tool === "forget" ? [t.asks.forget(name), t.asks.forgetWhy] : [t.asks.other(name, tool), ""];
		return (
			<div className="card">
				<header><b>{title}{why && <small>{why}</small>}</b><span className="tag out">{t.needsYou}</span></header>
				<div className="body">
					{tool === "remember" && <><q>{str(input["quote"])}</q>{str(input["note"]) && <p><small>{t.itsNote}</small> {str(input["note"])}</p>}</>}
					{step.concerns && <p>{tool === "remember" && <small>{t.insteadOf} </small>}<q>{step.concerns}</q></p>}
					{str(input["why"]) && t.did[tool] && <p><small>{t.itsWords}</small> {str(input["why"])}</p>}
					{!inMemory && tool !== "open_folder" && <What tool={tool} input={input} />}
					{lines > SEEN && <p><small>{t.lines(lines)}</small></p>}
				</div>
				<footer><Do acc what={() => ask("answer", { card, yes: true })}>{t.yes}</Do><Do what={() => ask("answer", { card, yes: false })}>{t.no}</Do></footer>
			</div>
		);
	}
	if (memory) {
		const word = memory.added && memory.removed ? t.keptInstead : memory.added ? t.kept : t.forgot;
		return (
			<div className={`step ${memory.undone ? "undone" : ""}`}>
				<span>{word} {memory.added && memory.removed && <><q>{memory.removed}</q>: </>}<q>{memory.added ?? memory.removed}</q></span>
				{memory.undone ? <em>{t.undone}</em> : memory.undoable && <Do what={() => ask("undo", { line, execution: step.execution! })}>{t.undo}</Do>}
			</div>
		);
	}
	const did = t.did[tool]?.[state === "done" ? 0 : 1];
	const word = did ? `${did} ${step.place !== undefined ? plain(step.place) : str(input["command"]).split("\n")[0]}` : tool === "recall" ? `${t.lookedFor} “${str(input["query"])}”` : tool === "remember" && state === "failed" ? t.notKept : tool === "remember" ? t.kept : tool === "forget" ? t.forgot : `${t.used} ${tool}`;
	const end = state === "refused" ? t.refused : state === "stopped" ? t.cut : state === "unknown" ? t.unknown : state === "failed" ? t.failed : "";
	const said = `${inMemory && end && state !== "failed" ? `${tool === "remember" ? t.notKept : tool}: “${str(input["quote"])}”` : word}${end && !(inMemory && state === "failed") ? `. ${end}` : ""}`;
	if (tool === "open_folder" && state === "done") return <div className="step"><span>{said}</span>{step.open ? <Do what={() => ask("close", { line, folder: step.place! })}>{t.closeAgain}</Do> : <em>{t.closed}</em>}</div>;
	return step.result || !inMemory && tool !== "recall"
		? <details className="step"><summary>{said}</summary>{!inMemory && tool !== "recall" && tool !== "read_file" && <What tool={tool} input={input} />}{step.result && <pre>{step.result}</pre>}</details>
		: <div className="step"><span>{said}</span></div>;
}

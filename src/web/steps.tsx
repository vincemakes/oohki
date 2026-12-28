// What a Bot did for a line, step by step.
import { Fragment, memo, useEffect, useRef, useState, type ReactNode } from "react";
import type { PageStep, PageTurn } from "../app/api.ts";
import { Icon, type IconName } from "./icons.tsx";
import { ask } from "./live.ts";
import { plain } from "./plain.ts";
import { bare, says, str } from "./said.ts";
import { t } from "./texts.ts";

export const ICON: Readonly<Record<string, IconName>> = { read_file: "file", write_file: "change", edit_file: "change", open_folder: "folder", run: "run", xcode: "run", read_page: "web", try_page: "aim", recall: "back", remember: "keep", forget: "keep", hand_over: "give", give_task: "give", begin_goal: "aim", end_goal: "aim", hire_bot: "plus", set_model: "settings", search_web: "web", reach: "web", upload: "send", helper: "give", see_service: "plug", use_service: "plug", read_skill: "file", keep_skill: "keep" };
/** Those that show nothing more than their one line says. */
const PLAIN = new Set(["set_model", "remember", "forget", "recall", "read_file"]);

/** What a tool was given, as far as one wants to read it. */
export function What({ tool, input }: { readonly tool: string; readonly input: PageStep["input"] }): ReactNode {
	const edits = tool === "edit_file" && Array.isArray(input["edits"]) ? input["edits"] as { oldText?: unknown; newText?: unknown }[] : undefined;
	if (edits) return edits.map((e, i) => <pre key={i}><del>{str(e?.oldText)}</del>{"\n"}<ins>{str(e?.newText)}</ins></pre>);
	// Each by itself: nothing that is written into one can look like another.
	if (tool === "keep_skill") return ["when", "how"].map((name) => <div key={name} className="part"><small>{t.asks.skillParts[name]}</small><pre>{str(input[name])}</pre></div>);
	if (tool === "use_service") return Object.entries((input["input"] ?? {}) as object).map(([name, value]) => <div key={name} className="part"><small>{plain(name)}</small><pre>{str(value)}</pre></div>);
	return <pre>{tool === "write_file" ? str(input["content"]) : (tool === "run" || tool === "xcode") && input["command"] !== undefined ? str(input["command"]) : tool === "read_page" ? str(input["url"]) : tool === "hand_over" || tool === "helper" ? str(input["task"]) : tool === "reach" ? str(input["host"]) : tool === "search_web" ? str(input["query"]) : tool === "give_task" ? str(input["task"]) : tool === "hire_bot" ? str(input["does"]) : tool === "upload" ? `${t.asks.uploadWhat(str(input["folder"]), str(input["into"]))}\n\u201c${str(input["message"])}\u201d` : tool === "see_service" ? str(input["find"] ?? input["service"]) : JSON.stringify(input, null, 2)}</pre>;
}

/** What is behind the line is there once somebody looks: of hundreds of steps nearly all stay shut. `fetch`: it has to be asked for first.
 *  When that fails, it is asked for with the next click. */
function Fold({ className, line, fetch, children }: { readonly className: string; readonly line: ReactNode; readonly fetch?: (() => Promise<void>) | undefined; readonly children: () => ReactNode }): ReactNode {
	const [seen, setSeen] = useState(false), [busy, setBusy] = useState(false);
	const look = (): void => { if (seen || busy) return; if (!fetch) { setSeen(true); return; } setBusy(true); void fetch().then(() => setSeen(true), () => {}).finally(() => setBusy(false)); };
	return <details className={className} aria-busy={busy || undefined}><summary onClick={look}>{line}</summary>{seen && children()}</details>;
}
const isPlain = ({ tool, result }: PageStep): boolean => PLAIN.has(tool) || tool === "read_page" && !!result;
/** One line, and behind it what came of the step. */
export const OneStep = memo(function OneStep({ step, bot, line, waits = false }: { readonly step: PageStep; readonly bot: string; readonly line: number; readonly waits?: boolean }): ReactNode {
	// Whoever reads in it when the line comes to its end goes on reading.
	const all = useRef(step), { tool, state, result, more } = step;
	if (!more) all.current = step;
	const title = <><Icon name={ICON[tool] ?? "more"} /><span>{says(step, { waits })}</span></>;
	return result || more || !isPlain(step) ? (
		<Fold className={`step ${state}`} line={title} fetch={all.current.more && (async () => { all.current = (await ask("steps", { bot, line, step: step.id })).steps[0] ?? step; })}>
			{() => <>{!isPlain(all.current) && <What tool={tool} input={all.current.input} />}{all.current.result && <pre>{all.current.result}</pre>}</>}
		</Fold>
	) : <div className={`step ${state}`}>{title}</div>;
});

/** From so many steps in a row that went well and ask for nothing, one line says them all. */
const MANY = 3;
const isQuiet = (s: PageStep): boolean => s.state === "done" && !!t.many[s.tool];
/** Steps that can stand in one line. What was said on the way begins a new one: it belongs before what followed. */
export function together(steps: readonly PageStep[], isSaid: (s: PageStep) => boolean): PageStep[][] {
	const all: PageStep[][] = [];
	for (const s of steps) { const last = all.at(-1); if (last && !isSaid(s) && isQuiet(s) && isQuiet(last[0]!)) last.push(s); else all.push([s]); }
	return all;
}
function inShort(steps: readonly PageStep[]): string {
	const things = new Map<string, Set<string | number>>();
	for (const s of steps) { const seen = things.get(s.tool) ?? new Set(); seen.add(s.place ?? s.id); things.set(s.tool, seen); }
	// The folder that was looked into on the way to its files is not one of them.
	const files = (seen: Set<string | number>): number => { const above = new Set([...seen].flatMap((p) => String(p).split("/").map((_, i, all) => all.slice(0, i).join("/")))); return [...seen].filter((p) => !above.has(String(p))).length; };
	const said = [...things].map(([tool, seen]) => t.many[tool]!(tool === "read_file" ? files(seen) : seen.size)).join(", ");
	return said[0]!.toUpperCase() + said.slice(1);
}
/** `one`: how a step is drawn. */
export const Some = ({ steps, one }: { readonly steps: readonly PageStep[]; readonly one: (s: PageStep) => ReactNode }): ReactNode => steps.length < MANY ? steps.map(one) : <Fold className="step" line={<><Icon name="more" /><span>{inShort(steps)}</span></>}>{() => <div className="all">{steps.map(one)}</div>}</Fold>;

/** What was seen last. When a line comes to its end it goes to another place in the list, and that must not be empty for a moment. */
let seen: { readonly line: number; readonly steps: readonly PageStep[] } | undefined;
/** All of them, with what the Bot said between them. Once the line is over they are asked for. */
export const Steps = memo(function Steps({ turn, bot }: { readonly turn: PageTurn; readonly bot: string }): ReactNode {
	const { id: line, all } = turn, [asked, setAsked] = useState<readonly PageStep[]>(() => seen?.line === line ? seen.steps : []), steps = all === undefined ? turn.steps : asked;
	useEffect(() => { seen = { line, steps }; }, [line, steps]);
	useEffect(() => {
		let on = all !== undefined;
		if (on) void ask("steps", { bot, line }).then((a) => { if (on) setAsked(a.steps); }, () => {});
		return () => { on = false; };
	}, [turn, bot]);
	return <div className="steps">{together(steps, (s) => !!s.before).map((some) => <Fragment key={some[0]!.id}>{some[0]!.before && <p>{bare(some[0]!.before)}</p>}<Some steps={some} one={(s) => <OneStep key={s.id} step={s} bot={bot} line={line} waits={turn.state === "waiting"} />} /></Fragment>)}</div>;
});

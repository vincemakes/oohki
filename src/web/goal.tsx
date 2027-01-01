// What Bots do together, or the chief alone: a goal before the yes, while they work on it and at its end, and the tasks they give each other.
import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { PageEnd, PageGiven, PageGoal, PageParcel, PagePlan, PageStep, PageTask, PageTurn } from "../app/api.ts";
import { Do, isSpent, Said } from "./chat.tsx";
import { Job } from "./hire.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { ask, look, watch } from "./live.ts";
import { Made, Named } from "./made.tsx";
import { RunsOn } from "./model.tsx";
import { when } from "./mood.ts";
import { plain } from "./plain.ts";
import { Questions } from "./questions.tsx";
import { t } from "./texts.ts";

type Go = (bot: string, line?: number) => void;
/** Of the tasks that have ended, so many are seen at once. */
const FEW = 5;
/** Of what was made, too. */
const MADE = 3;
const made = (n: number): ReactNode => <h4>{t.made.title} · {n}</h4>;
const WANTS = new Set<PageTask["state"]>(["waiting", "failed"]), OPEN = new Set<PageTask["state"]>(["queued", "working", "waiting", "failed"]);
/** What could not go on and is tried again by itself does not need them. */
const wantsThem = (x: PageTask): boolean => WANTS.has(x.state) && x.again === undefined;
const FACE = { queued: "idle", working: "working", waiting: "ask", failed: "ask", done: "idle", stopped: "sleep", limit: "sleep" } as const satisfies Record<PageTurn["state"], string>;

const Conditions = ({ of, marks = [], names = [] }: { readonly of: readonly string[]; readonly marks?: PageEnd["checks"]; readonly names?: PageEnd["names"] }): ReactNode => (
	<ul className="conditions">{of.map((c, i) => { const m = marks[i], file = names.find((n) => n.said === m?.file), icon: IconName = m ? m.met ? "check" : "wrong" : "aim"; return <li key={i} className={m && !m.met ? "not" : ""}><Icon name={icon} /><span>{plain(c)}{m && <small>{m.met ? "" : `${t.goal.notMet} `}{plain(m.how)}{m.file && <> {file ? <Named of={file}><code>{plain(m.file)}</code></Named> : <code>{plain(m.file)}</code>}</>}</small>}</span></li>; })}</ul>
);

/** A text that is longer than this, in bytes or in lines, is seen by its beginning first. */
const LONG = 900, MANY = 12;
const isPoint = /^\s*([-*\u2022]|\d+[.)])\s/, HEADED = /^(\u3010[^\u3011]{1,30}\u3011)(.*)$/;
/** What it is about, in the paragraphs, lines and points in which it was written. Nothing in it is hidden or made into something else: they agree to it. `fold`: a long one opens when they want to read it. */
function About({ text, fold = false }: { readonly text: string; readonly fold?: boolean }): ReactNode {
	const lines = text.trim().split("\n");
	return <Cut text={text} fold={fold}>{lines.map((x, i) => { const [, head, rest] = HEADED.exec(x) ?? []; return x.trim() ? <p key={i} className={isPoint.test(x) ? "point" : i > 0 && !lines[i - 1]!.trim() ? "next" : ""}>{head ? <><b>{plain(head)}</b>{plain(rest!)}</> : plain(x)}</p> : null; })}</Cut>;
}
/** `text`: what is in it. */
function Cut({ text, fold = true, children }: { readonly text: string; readonly fold?: boolean; readonly children: ReactNode }): ReactNode {
	const [whole, setWhole] = useState(false), long = fold && (text.trim().split("\n").length > MANY || new TextEncoder().encode(text).length > LONG);
	return <>
		<div className={`about ${long && !whole ? "cut" : ""}`}>{children}</div>
		{long && <button className="more" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? t.goal.less : t.goal.whole}</button>}
	</>;
}

/** Before it begins: what is wanted, how one will know, who does it and on what, and how far a yes goes. */
export function Aim({ plan, card, bot, name }: { readonly plan: PagePlan; readonly card: string; readonly bot: string; readonly name: string }): ReactNode {
	const g = t.goal, known = useSyncExternalStore(watch, look), alone = plan.team.length ? undefined : name;
	return (
		<div className="card aim">
			<header><b>{g.asks(name)}<small>{plan.hours === null ? g.means(plan.most, alone) : g.meansFor(plan.hours, plan.most, alone)}</small></b><em className="ask">{t.needsYou}</em></header>
			<div className="body">
				<p><b>{plain(plan.title)}</b></p><About text={plan.what} fold />
				{(plan.instead !== undefined || plan.beside) && <><h4>{g.others}</h4><ul className="conditions">
					{plan.instead !== undefined && <li><Icon name="stopped" /><span>{plain(plan.instead)}<small>{g.ends}</small></span></li>}
					{plan.beside?.map((x, i) => <li key={i}><Icon name="aim" /><span>{plain(x)}<small>{g.stays}</small></span></li>)}
				</ul></>}
				<h4>{g.reached}</h4><Conditions of={plan.doneWhen} />
				{!alone && <><h4>{g.who}</h4><ul className="crew">{plan.team.map((b) => <li key={b.name} className={b.colour}><oohki-avatar size={22} /><span><span className="member"><b>{plain(b.name)}</b><Job of={b} />{b.fresh && <em>{g.fresh}</em>}<RunsOn known={known} now={b.model ?? known.model} own={!!b.model} whose={plain(b.name)} whom={{ bot, card, name: b.name }} /></span><small>{plain(b.does) || t.doesNothing}</small></span></li>)}</ul></>}
				{plan.folders.length > 0 && <><h4>{g.folders}</h4><ul className="conditions">{plan.folders.map((f) => <li key={f}><Icon name="folder" /><span>{plain(f)}</span></li>)}</ul><p><small>{g.foldersWhy}</small></p></>}
				{plan.sites.length > 0 && <><h4>{g.sites}</h4><p>{plan.sites.map(plain).join(", ")}<br /><small>{g.sitesWhy}</small></p></>}
			</div>
			<footer><Do acc what={() => ask("answer", { bot, card, yes: true })}>{t.yes}</Do><Do what={() => ask("answer", { bot, card, yes: false })}>{t.no}</Do></footer>
		</div>
	);
}

export const Row = ({ task, go }: { readonly task: PageTask; readonly go: Go }): ReactNode => (
	<button className={`item ${task.colour} ${wantsThem(task) ? "wants" : ""}`} onClick={() => go(task.bot, task.line)}>
		<oohki-avatar size={26} state={task.again === undefined ? FACE[task.state] : "sleep"} /><span className="what"><b>{plain(task.title)}</b><small>{plain(task.name)} · {task.again !== undefined ? t.goesOn(when(task.again)) : isSpent(task.problem) ? t.goal.atLimit : t.states[task.state]}</small></span>
	</button>
);

/** How it stands, in a few words. `stuck`: who leads it could not go on. */
export const standing = ({ state, rests, aside, comes, tasks, used, most, until, team, questions: { length: asked } }: PageGoal, stuck = false): string => {
	const g = t.goal, open = tasks.filter((x) => OPEN.has(x.state)), wants = open.filter(wantsThem).length, isOver = until !== null && until <= Date.now();
	const calm = aside ? g.aside : comes && (comes.at === undefined ? g.looks(plain(comes.title)) : t.goesOn(when(comes.at)));
	return state !== "open" ? g.states[state] : calm ? [calm, ...(asked ? [g.questions(asked)] : [])].join(" \u00b7 ") : rests ? isOver ? g.isOver : used >= most ? g.usedUp(most) : asked ? g.questions(asked) : g.rests : [open.length ? g.busy(open.length) : stuck ? g.stuck : team.length ? g.thinks : g.onIt, ...(wants ? [g.wants(wants)] : []), ...(asked ? [g.questions(asked)] : [])].join(" \u00b7 ");
};

/** Those that were opened stay so while the page is there: one goes to a Bot from here and comes back. */
const opened = new Set<number>(), /** Where those stand together that ask for nothing: no goal has this number. */ ASIDE = 0;

/** The open ones stand above the conversation and not in it: what was said last is at its end, however much goes on. */
export function Goals({ goals, ...rest }: { readonly goals: readonly PageGoal[] } & Omit<Parameters<typeof Goal>[0], "goal">): ReactNode {
	const [all, setAll] = useState(opened.has(ASIDE)), aside = goals.filter((x) => x.aside), folds = aside.length > 1, row = (x: PageGoal): ReactNode => <Goal key={x.id} goal={x} {...rest} />;
	return goals.length > 0 && <div className="goals">
		{(folds ? goals.filter((x) => !x.aside) : goals).map(row)}
		{folds && <button className="fold aside" aria-expanded={all} onClick={() => { opened[all ? "delete" : "add"](ASIDE); setAll(!all); }}><Icon name="more" /><span>{t.goal.atRest(aside.length)}</span></button>}
		{folds && all && aside.map(row)}
	</div>;
}

/** While it is open: how it stands, in one line; opened, who is on what, and what it waits for. `few`: so many of the tasks that have ended are seen at once. */
function Goal({ goal, halted, canReveal, settings, go, few = FEW }: { readonly few?: number; readonly settings: () => void; readonly goal: PageGoal; readonly halted: boolean; readonly canReveal: boolean; readonly go: Go }): ReactNode {
	const { id, title, what, doneWhen, rests, aside, comes, tasks, used, most, until, questions } = goal, [whole, setWhole] = useState(opened.has(id)), g = t.goal, open = tasks.filter((x) => OPEN.has(x.state)), over = tasks.filter((x) => !OPEN.has(x.state)), stuck = new Set(open.filter((x) => x.state === "failed").map((x) => x.bot));
	const spent = open.some((x) => isSpent(x.problem)), ends = rests || aside, still = ends || !!comes, asks = rests && !aside || !still && halted || open.some(wantsThem);
	return (
		<section className="card goal" aria-label={plain(title)}>
			<header><button className="fold" aria-expanded={whole} onClick={() => { opened[whole ? "delete" : "add"](id); setWhole(!whole); }}><Icon name="more" /><b>{plain(title)}</b><small className={asks || still ? "" : "busy"}>{standing(goal, halted)}</small></button>{asks && !whole && <em className="ask">{t.needsYou}</em>}<Do what={() => ask(ends ? "callOff" : "hold", { goal: id })}>{ends ? g.end : t.stop}</Do></header>
			{whole && <div className="body">
				{questions.length > 0 && <Questions of={questions} />}
				{open.map((x) => <Row key={x.id} task={x} go={go} />)}
				{over.toReversed().slice(0, few).map((x) => <Row key={x.id} task={x} go={go} />)}
				<Made goal={id} few={MADE} head={made} />
				<details><summary>{until === null ? g.more(used, most) : g.moreUntil(used, most, when(until))}</summary><About text={what} /><Conditions of={doneWhen} />{over.toReversed().slice(few).map((x) => <Row key={x.id} task={x} go={go} />)}</details>
			</div>}
			{whole && (still || stuck.size > 0 || canReveal && used > 0) && <footer>
				{still && <Do acc={ends && !questions.length} what={() => ask("further", { goal: id })}>{g.further}</Do>}
				{spent && <button className="btn acc" onClick={settings}>{t.changeLimit}</button>}
				{stuck.size > 0 && <Do acc={!spent} what={() => Promise.all([...stuck].map((bot) => ask("retry", { bot })))}>{t.tryAgain}</Do>}
				{canReveal && <Do what={() => ask("showGoal", { goal: id })}>{t.work.show}</Do>}
			</footer>}
		</section>
	);
}

/** Where it was ended. */
export function GoalEnd({ end, canReveal }: { readonly end: PageEnd; readonly canReveal: boolean }): ReactNode {
	return (
		<div className="card goal">
			<header><b>{plain(end.title)}<small>{t.goal.states[end.state]}</small></b>{canReveal && <Do what={() => ask("showGoal", { goal: end.id })}>{t.work.show}</Do>}</header>
			<div className="body"><Conditions of={end.doneWhen} marks={end.checks} names={end.names} />{end.unanswered && <><h4>{t.goal.unanswered}</h4><ul className="conditions">{end.unanswered.map((q) => <li key={q.ask}><Icon name="hand" /><span>{plain(q.ask)}<small>{plain(q.note)}</small></span></li>)}</ul></>}<Made goal={end.id} few={MADE} over head={made} /></div>
		</div>
	);
}

/** In the conversation of the Bot whose task it is. */
export function Given({ given: { by, title, task, goal }, found }: { readonly given: PageGiven; readonly found: boolean }): ReactNode {
	return (
		<div className={`card given ${by.colour} ${found ? "found" : ""}`}>
			<header><oohki-avatar size={26} /><b>{plain(title)}<small>{t.goal.from(plain(by.name), goal && plain(goal))}</small></b></header>
			<div className="body"><details><summary>{t.goal.all}</summary><Said>{task}</Said></details></div>
		</div>
	);
}

/** What goes over to another team, as its chief is told. */
const Parcel = ({ of: { title, task, goal }, came = false, children }: { readonly of: PageParcel; readonly came?: boolean; readonly children: ReactNode }): ReactNode => (
	<><p><b>{plain(title)}</b></p><Cut text={task}><Said>{task}</Said></Cut>{children}{goal !== undefined && <p className="along"><Icon name="aim" /><span>{t.over[came ? "goalCame" : "goal"](plain(goal))}</span></p>}</>
);
/** Work for another team, where it is given away: the card when the person has not said so themselves, and a way to it once it is there. */
export function HandsOver({ hands, card, bot, name, go }: { readonly hands: NonNullable<PageStep["hands"]>; readonly card: string | undefined; readonly bot: string; readonly name: string; readonly go: Go }): ReactNode {
	const { to, line, title, files, fate } = hands, w = t.over, other = plain(to.name);
	return card ? (
		<div className="card over">
			<header><b>{w.asks(name, other)}<small>{w.means(name, other)}</small></b><em className="ask">{t.needsYou}</em></header>
			<div className="body"><Parcel of={hands}>{files.length > 0 && <div className="files">{files.map((f) => <span key={f}>{plain(f)}</span>)}</div>}</Parcel></div>
			<footer><Do acc what={() => ask("answer", { bot, card, yes: true })}>{t.yes}</Do><Do what={() => ask("answer", { bot, card, yes: false })}>{t.no}</Do></footer>
		</div>
	) : <button className={`card gone ${to.colour}`} title={t.team.open(other)} onClick={() => go(to.bot, line)}><oohki-avatar size={32} /><span><b>{w.gone(other)}</b><small>{plain(title)}{fate && fate !== "waits" && ` \u00b7 ${w.fates[fate]}`}</small></span>{fate === "waits" && <em className="ask">{t.needsYou}</em>}<Icon name="more" /></button>;
}
/** And where it has come to. */
export const HandedOver = ({ handed, found }: { readonly handed: NonNullable<PageTurn["handed"]>; readonly found: boolean }): ReactNode => (
	<div className={`oo ${handed.by.colour}`}><oohki-avatar size={26} state="idle" /><div className="stack"><div className={`card over ${found ? "found" : ""}`}>
		<header><b>{t.over.came(plain(handed.by.name))}</b></header>
		<div className="body"><Parcel of={handed} came>{handed.files.length > 0 && <div className="files">{handed.files.map((f) => <Named key={`${f.goal} ${f.path}`} of={f}>{plain(f.said)}</Named>)}</div>}</Parcel></div>
	</div></div></div>
);

/** In the conversation of who gave them: what came of it. */
export function Back({ tasks, go, found }: { readonly tasks: readonly PageTask[]; readonly go: Go; readonly found: boolean }): ReactNode {
	return (
		<div className={`card given ${found ? "found" : ""}`}>
			{tasks.map((x) => <div key={x.id} className="body"><Row task={x} go={go} />{x.says && <details><summary>{t.goal.says(plain(x.name))}</summary><Said names={x.names}>{x.says}</Said></details>}</div>)}
		</div>
	);
}

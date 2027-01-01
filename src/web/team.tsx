// The team chat: what the person says to several Bots, what they answer there, and who is at what.
import { Fragment, memo, useCallback, useEffect, useState, type ReactNode } from "react";
import type { PageBot, PageHand, PagePost, PageTask, PageTurn } from "../app/api.ts";
import { named } from "../bot/named.ts";
import type { AvatarState } from "./avatar.ts";
import { Do, Said, Told, Trouble } from "./chat.tsx";
import { Composer } from "./composer.tsx";
import { GoalEnd, Goals, Row } from "./goal.tsx";
import { Grows } from "./grows.tsx";
import { Icon } from "./icons.tsx";
import { ask, olderPosts, type Known, type OfTeam } from "./live.ts";
import { when } from "./mood.ts";
import { Mine } from "./pictures.tsx";
import { plain } from "./plain.ts";
import { bare, doing, isAnswer, onlyCard, staysBefore } from "./said.ts";
import { t } from "./texts.ts";
import { Due } from "./times.tsx";
import { UnderWay } from "./work.tsx";

const HOUR = 3_600_000;
type Go = (bot: string, line?: number) => void;
const SHOWN = new Set<PageTurn["state"]>(["working", "waiting", "failed"]);

/** Whether somebody waits there for the person, */
export const asksIn = ({ bots }: Known): boolean => bots.some((b) => b.turns.some((x) => x.chat && x.state === "waiting") || b.works.some((w) => w.chat && w.asks.length > 0));
/** and how many are at work. */
export const busyIn = ({ bots }: Known): number => bots.filter((b) => b.turns.some((x) => x.chat && x.state === "working") || b.works.some((w) => w.chat)).length;
/** Those that belong to Oohki are in none. */
export const isTeam = ({ teams }: Known, id: string): boolean => id !== teams[0]!.id;
/** What a team is called: by its chief, until it has a name of its own. */
export const nameOf = ({ team, bots }: OfTeam): string => team.name || t.teams.of(bots[0]!.name);
/** What a chief said last when it was told what the others have done. It says so to nobody in particular, and there one sees how far they are. */
const word = ({ turns }: PageBot, from: number, until = Infinity): PageTurn | undefined => turns.findLast((x) => x.back && !x.chat && x.state === "done" && x.reply && x.at >= from && x.at < until);
/** The last thing there, in one line. */
export function lastSaid({ chat: { posts }, bots }: OfTeam): string {
	const p = posts.at(-1), g = t.team;
	switch (p?.kind) {
		case undefined: return g.nothing;
		case "said": return `${t.you}: ${bare(p.text)}`;
		case "answer": return `${plain(p.by.name)}: ${bare(p.text) || t.states[p.state]}`;
		case "work": { const { reply } = word(bots[0]!, p.at) ?? {}; return reply ? `${plain(bots[0]!.name)}: ${bare(reply)}` : `${g.pieces(p.done || p.left)} ${p.done ? g.done : g.notDone}`; }
		case "begun": return g.began(plain(p.by.name), plain(p.title));
		case "ended": return g.ended(plain(p.end.title), t.goal.states[p.end.state]);
	}
}
export const Pair = ({ bots, size }: { readonly bots: readonly PageBot[]; readonly size: number }): ReactNode => <span className="pair">{bots.slice(0, 2).map((b) => <span key={b.id} className={b.colour}><oohki-avatar size={size} /></span>)}</span>;

/** Something of a Bot's, under its name. The name leads to its own conversation. */
const By = ({ hand, chief, line, state = "idle", go, children }: { readonly hand: PageHand; readonly chief: boolean; readonly line: number; readonly state?: AvatarState; readonly go: Go; readonly children: ReactNode }): ReactNode => (
	<div className={`oo ${hand.colour}`}><oohki-avatar size={26} state={state} /><div className="stack">
		<button className="by" title={t.team.open(plain(hand.name))} onClick={() => go(hand.bot, line)}>{plain(hand.name)}{chief && <em>{t.chief}</em>}</button>{children}
	</div></div>
);

/** Whether what was said has been read. Of what is at its end nothing is told: the answer does. */
type Read = "waits" | "soon" | "read";
function readBy(bots: readonly PageBot[]): ReadonlyMap<number, Read> {
	const how = new Map<number, Read>();
	for (const { turns } of bots) for (const { id, state, soon, meanwhile } of turns) {
		if (state === "queued") how.set(id, soon ? "soon" : "waits");
		if (state === "working" || state === "waiting") for (const m of meanwhile ?? []) how.set(m.line, "read");
	}
	return how;
}

/** What they did between two things said, in one line; opened, each piece of it, which leads to where it was done. */
function Work({ post: { id, by, done, left, last }, since, go }: { readonly post: Extract<PagePost, { kind: "work" }>; /** Something was said before it. */ readonly since: boolean; readonly go: Go }): ReactNode {
	const g = t.team, [open, setOpen] = useState(false), [tasks, setTasks] = useState<readonly PageTask[]>([]);
	useEffect(() => { let on = open; if (open) void ask("pieces", { post: id }).then((a) => { if (on) setTasks(a.tasks); }, () => {}); return () => { on = false; }; }, [open, id, last, done, left]);
	return (
		<div id={`post-${id}`} className="worked">
			<button aria-expanded={open} onClick={() => setOpen(!open)}><span className="faces">{by.slice(0, 4).map((b) => <span key={b.bot} className={b.colour}><oohki-avatar size={22} /></span>)}</span><span><b>{g.pieces(done || left)}</b> {!done ? g.notDone : since ? g.since : g.done}{done > 0 && left > 0 && ` · ${g.left(left)}`}</span><Icon name="more" /></button>
			{open && <div className="pieces">{tasks.map((x) => <Row key={x.id} task={x} go={go} />)}</div>}
		</div>
	);
}

/** `read`: how it is with each it was said to, as one text: so it is drawn anew only when that is another. */
const One = memo(function One({ post, since, chief, read, canReveal, go }: { readonly post: PagePost; readonly since: boolean; readonly chief: string; readonly read: string; readonly canReveal: boolean; readonly go: Go }): ReactNode {
	const g = t.team, id = `post-${post.id}`;
	switch (post.kind) {
		case "said": return (
			<>
				<Mine id={id} pictures={post.pictures} files={post.files}>{post.text}</Mine>
				{post.goal !== undefined && <div className="sys mine">{g.for(plain(post.goal))}</div>}
				{post.to.map((x, i) => { const how = read.split(" ")[i] as Read | ""; return how && <div key={x.line} className="sys mine">{g[how](plain(x.name))}{how !== "read" && <Do what={() => ask("drop", { line: x.line })}>{t.takeBack}</Do>}</div>; })}
			</>
		);
		case "answer": return <>{post.timed && <div className="sys"><Due timed={post.timed} /></div>}<By hand={post.by} chief={post.by.bot === chief} line={post.line} state={post.state === "stopped" ? "sleep" : "idle"} go={go}>{post.text && <Said names={post.names} shows={post.shows}>{post.text}</Said>}{(post.state === "stopped" || post.state === "limit") && <div className="sys">{t[post.state]}</div>}</By></>;
		case "work": return <Work post={post} since={since} go={go} />;
		case "begun": return <div id={id} className="sys">{g.began(plain(post.by.name), plain(post.title))}</div>;
		case "ended": return post.end.checks.length ? <div id={id} className="told"><GoalEnd end={post.end} canReveal={canReveal} /></div> : <div id={id} className="sys">{g.ended(plain(post.end.title), t.goal.states[post.end.state])}</div>;
	}
});

const Word = ({ of, chief, go }: { readonly of: PageTurn | undefined; readonly chief: PageBot; readonly go: Go }): ReactNode => of && <By hand={{ ...chief, bot: chief.id }} chief line={of.id} go={go}><Said names={of.names} shows={of.shows}>{of.reply}</Said></By>;
const endOf = (p: PagePost): number => p.kind === "work" ? p.last : p.at;

export function TeamChat({ known, choose, settings, go }: { readonly known: OfTeam; readonly choose: (bot: PageBot) => void; readonly settings: () => void; readonly go: Go }): ReactNode {
	const { bots, chat: { posts, more }, canReveal } = known, chief = bots[0]!, goals = known.goals.filter((g) => g.state === "open"), now = bots.flatMap((bot) => bot.turns.flatMap((turn) => turn.chat && SHOWN.has(turn.state) ? [{ bot, turn }] : [])).sort((a, b) => a.turn.id - b.turn.id);
	const how = readBy(bots), older = useCallback((before: () => void) => olderPosts(chief.id, before), [chief.id]);
	return <>
		<Goals goals={goals} halted={chief.turns.some((x) => x.state === "failed" && x.problem?.again === undefined)} canReveal={canReveal} settings={settings} go={go} few={0} />
		<Grows first={posts[0]?.id} said={posts.findLast((p) => p.kind === "said")?.id} now={asksIn(known) ? "needsYou" : busyIn(known) ? "working" : undefined} parts={[posts, bots]} more={more} older={older}>
			{posts.map((p, i) => <Fragment key={p.id}>{(!i || p.at - endOf(posts[i - 1]!) > HOUR) && <div className="when">{when(p.at)}</div>}<One post={p} since={i > 0} chief={chief.id} read={p.kind === "said" ? p.to.map((x) => how.get(x.line) ?? "").join(" ") : ""} canReveal={canReveal} go={go} />{p.kind === "work" && <Word of={word(chief, p.at, posts[i + 1]?.at)} chief={chief} go={go} />}</Fragment>)}
			{now.map(({ bot, turn }) => {
				const { state, steps, problem } = turn;
				return (
					<Fragment key={turn.id}>{turn.timed && <div className="sys"><Due timed={turn.timed} /></div>}<By hand={{ ...bot, bot: bot.id }} chief={bot === chief} line={turn.id} state={state === "working" ? "working" : "ask"} go={go}>
						{state === "working" && <div className="sys busy" role="status"><i className="dots"><b /><b /><b /></i><span>{doing(turn)}</span><Do what={() => ask("stop", { bot: bot.id, line: turn.id })}>{t.stop}</Do></div>}
						{steps.filter((s) => s.card || s.instead).map((s) => <Fragment key={s.id}>{staysBefore(s) && !isAnswer(turn, s) && <Said names={turn.names} shows={turn.shows}>{s.before!}</Said>}<Told step={s} line={turn.id} bot={bot.id} name={bot.name} canReveal={canReveal} go={go} /></Fragment>)}
						{problem && <Trouble problem={problem} bot={bot.id} line={turn.id} own={turn.news === undefined || !!turn.given || !!turn.timed} choose={() => choose(bot)} settings={settings} />}
					</By></Fragment>
				);
			})}
			{bots.map((b) => b.works.filter((w) => w.chat).map((w) => <div key={`work ${w.id}`} className={`of ${b.colour}`}><UnderWay bot={b} work={w} /></div>))}
		</Grows>
	</>;
}

/** Before anything is said there. */
export const NoTalk = ({ known, known: { bots } }: { readonly known: OfTeam }): ReactNode => (
	<div className="hello"><div className="shelf row">{bots.slice(0, 4).map((b) => <span key={b.id} className={b.colour}><oohki-avatar size={96} /></span>)}</div><h1>{nameOf(known)}</h1><p>{t.team.more(bots[0]!.name)}</p></div>
);

/** Before it is sent one sees who will be asked, and for which goal. */
export function ToTeam({ known }: { readonly known: OfTeam }): ReactNode {
	const { bots, goals, team, place } = known, g = t.team, asked = (text: string): readonly PageBot[] => named(text, bots);
	/** Undefined: as it is proposed. Null: for none. */
	const [picked, pick] = useState<number | null>();
	const fits = (text: string): typeof goals => { const who = asked(text); return goals.filter((x) => x.state === "open" && who.some((b) => x.team.includes(b.id))); };
	const goalOf = (text: string): number | undefined => { const some = fits(text); return picked === undefined ? some.length === 1 ? some[0]!.id : undefined : some.find((x) => x.id === picked)?.id; };
	return (
		<Composer id={place} known={known} label={t.placeholder(nameOf(known))} colours={known.bots.map((b) => b.colour)}
			card={onlyCard(bots, true)} send={async (said) => { const goal = goalOf(said.text); await ask("post", { team: team.id, ...said, ...(goal === undefined ? {} : { goal }) }); pick(undefined); }}
			hint={(text) => { const who = asked(text); return who.length ? g.goes(who.map((b) => plain(b.name))) : g.toChief(plain(bots[0]!.name)); }}
			above={(text, put) => {
				const who = asked(text), goal = goalOf(text);
				return (
					<div className="chips">
						{bots.map((b) => <button key={b.id} type="button" className={`chip ${b.colour}`} aria-pressed={who.includes(b)} onClick={() => put(who.includes(b) ? "" : `@${b.name} `)}><oohki-avatar size={16} />@{plain(b.name)}</button>)}
						{fits(text).map((x) => <button key={`goal ${x.id}`} type="button" className="chip goal" aria-pressed={x.id === goal} onClick={() => pick(x.id === goal ? null : x.id)}>{g.for(plain(x.title))}</button>)}
					</div>
				);
			}} />
	);
}

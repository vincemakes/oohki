// Beside the conversation: what the Bot is at, what it may do, and who it is.
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { LONGEST, type PageBot, type PageFace, type PageGoal, type PageHolds, type PageStep, type PageTurn, type PageWork } from "../app/api.ts";
import { Do, isSpent } from "./chat.tsx";
import { standing } from "./goal.tsx";
import { Job, Swatches } from "./hire.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { ask, RefusedError, type Known } from "./live.ts";
import { Made } from "./made.tsx";
import { from, inShort } from "./model.tsx";
import { dayOf, justNow, moodOf, news, when, type Mood } from "./mood.ts";
import { plain } from "./plain.ts";
import { called, says, wants } from "./said.ts";
import { Figure } from "./side.tsx";
import { ICON, Steps } from "./steps.tsx";
import { isTeam } from "./team.tsx";
import { t } from "./texts.ts";
import { Times } from "./times.tsx";

type Go = (bot: string, line?: number) => void;
type Fact = PageHolds["kept"][number];
const TABS = ["work", "access", "who"] as const;
export type Tab = (typeof TABS)[number];
/** How many lines of its work are listed. */
const FEW = 12;
/** And how many of the things that were made. */
const MADE = 5;

export function Panel({ known, bot, mood, over, tab, setTab, go, choose }: { readonly known: Known; readonly bot: PageBot; readonly mood: Mood; readonly over: boolean; readonly tab: Tab; readonly setTab: (tab: Tab) => void; readonly go: Go; readonly choose: () => void }): ReactNode {
	const chief = bot.id === known.bots[0]!.id, asking = bot.turns.filter((x) => x.state === "waiting"), stuck = bot.works.filter((w) => w.asks.length), leads = plain(known.teams.find((x) => x.id === bot.id)?.name ?? "");
	return (
		<aside className={`panel ${over ? "over" : ""}`} aria-label={t.about(bot.name)}>
			<div className="band" />
			<div className="who">
				<div className="tile"><Figure mood={mood} size={86} /></div>
				<h2>{bot.name}</h2>{chief ? <p>{!isTeam(known, bot.id) ? t.oohkiDoes : leads ? t.leads(leads) : t.chief}</p> : <Job of={bot} />}
				<span className={`stat ${mood}`} title={justNow(mood, bot)}><i /><span>{justNow(mood, bot)}</span></span>
			</div>
			<div className="tabs" role="tablist">
				{TABS.map((k) => <button key={k} role="tab" aria-selected={k === tab} aria-label={t.tabs[k]} title={t.tabs[k]} onClick={() => setTab(k)}>
					{k === "work" ? <Icon name="activity" /> : k === "access" ? <Icon name="shield" /> : <oohki-avatar size={22} />}
					{k === "access" && asking.length + stuck.length > 0 && <em>{asking.length + stuck.length}</em>}
				</button>)}
			</div>
			<div className="inside" role="tabpanel" aria-label={t.tabs[tab]}>
				{tab === "work" ? <Work known={known} bot={bot} chief={chief} go={go} /> : tab === "access" ? <Access web={known.web} bot={bot} goals={known.goals.filter((g) => g.state === "open" && (chief || g.team.includes(bot.id)))} asking={asking} stuck={stuck} go={go} /> : <Who known={known} bot={bot} chief={chief} choose={choose} />}
			</div>
		</aside>
	);
}

const Head = ({ children, end }: { readonly children: string; readonly end?: string | number }): ReactNode => <h3>{children}{end !== undefined && <small>{end}</small>}</h3>;
/** `open`: whether what belongs to it is seen below. */
const Item = ({ icon, title, more, does, open }: { readonly icon: ReactNode; readonly title: string; readonly more: string; readonly does?: () => void; readonly open?: boolean | undefined }): ReactNode => {
	const inside = <><span className="ic">{icon}</span><span className="what"><b>{title}</b><small>{more}</small></span></>;
	return does ? <button className="item" aria-expanded={open} onClick={does}>{inside}</button> : <div className="item">{inside}</div>;
};

const STATE: Readonly<Record<PageTurn["state"], IconName>> = { queued: "clock", working: "play", waiting: "hand", failed: "wrong", done: "check", stopped: "stopped", limit: "stopped" };
/** What one line has come to. */
const standsAt = (x: PageTurn): string => `${x.problem?.code === "no_model" ? t.waitsForModel : x.problem?.again !== undefined ? t.goesOn(when(x.problem.again)) : isSpent(x.problem?.code) ? t.goal.atLimit : t.states[x.state]} \u00b7 ${when(x.at)}`;
const NOW = new Set<PageTurn["state"]>(["working", "waiting", "failed"]);
function Work({ known, bot, chief, go }: { readonly known: Known; readonly bot: PageBot; readonly chief: boolean; readonly go: Go }): ReactNode {
	const { turns, works, holds: { times } } = bot, now = turns.filter((x) => NOW.has(x.state)), next = turns.filter((x) => x.state === "queued"), done = turns.filter((x) => !NOW.has(x.state) && x.state !== "queued" && !x.receipt).slice(-FEW).reverse();
	const others = known.bots.slice(1), newest = turns.at(-1)?.id, [chosen, setChosen] = useState<number>();
	// The steps of one line are seen: of the one it is at, or else of the newest, until the person chooses another.
	useEffect(() => setChosen(undefined), [newest]);
	const open = chosen ?? now.find((x) => x.state !== "failed")?.id ?? done[0]?.id;
	const row = (x: PageTurn): ReactNode => <Fragment key={x.id}>
		<Item icon={<Icon name={x.problem && (x.problem.code === "no_model" || x.problem.again !== undefined) ? "clock" : STATE[x.state]} />} title={plain(x.said)} more={x.state === "done" ? when(x.at) : x.state === "queued" && !x.problem && now.length > 0 ? t.afterThis : standsAt(x)} open={x.steps.length ? x.id === open : undefined} does={() => { setChosen(x.id === open && x.steps.length ? 0 : x.id); go(bot.id, x.id); }} />
		{x.id === open && x.steps.length > 0 && <Steps turn={x} />}
	</Fragment>;
	return (
		<>
			{chief && known.goals.length > 0 && <><Head end={known.goals.length}>{t.goal.title}</Head>{known.goals.toReversed().map((g) => <Item key={g.id} icon={<Icon name={g.state === "open" ? "aim" : g.state === "done" ? "check" : "stopped"} />} title={plain(g.title)} more={g.state === "open" ? standing(g, turns.some((x) => x.state === "failed" && x.problem?.again === undefined)) : `${standing(g)} \u00b7 ${when(g.endedAt!)}`} does={() => go(bot.id, g.line)} />)}</>}
			{now.length + works.length > 0 && <><Head>{t.now}</Head>{now.map(row)}{works.map((w) => <Item key={`work ${w.id}`} icon={<Icon name={w.asks.length ? "hand" : "give"} />} title={plain(w.title)} more={`${w.by} \u00b7 ${w.asks.length ? t.work.waits : t.work.doing[w.doing.kind](w.doing.kind === "run" ? called(plain(w.doing.what)) : plain(w.doing.what))}`} />)}</>}
			{next.length + times.length > 0 && <><Head end={next.length + times.length}>{t.next}</Head>{next.map(row)}<Times bot={bot} go={go} /></>}
			<Made key={bot.id} bot={bot.id} few={MADE} head={(n) => <Head end={n}>{t.made.title}</Head>} />
			{done.length > 0 && <><Head>{t.done}</Head>{done.map(row)}</>}
			{turns.length + works.length + times.length === 0 && <p>{t.nothingYet}</p>}
			{known.canReveal && <><Head>{t.itsFiles}</Head><Item icon={<Icon name="folder" />} title={t.itsFolder} more={t.itsFolderMore} does={() => void ask("files", { bot: bot.id }).catch(() => {})} /></>}
			{chief && others.length > 0 && <><Head end={others.length}>{t.bots}</Head>{others.map((b) => { const its = moodOf(known, b); return <div key={b.id} className={b.colour}><Item icon={<Figure mood={its} size={28} />} title={b.name} more={its === "working" ? justNow(its, b) : news(b)} does={() => go(b.id)} /></div>; })}</>}
		</>
	);
}

/** What the person said yes to, the newest first: once each, with how often, and all websites as one, for there can be hundreds. */
function agreed(turns: readonly PageTurn[]): { readonly step: PageStep; readonly at: number; readonly line: number; readonly times: number; readonly sites: ReadonlySet<string> }[] {
	const all = new Map<string, ReturnType<typeof agreed>[number]>();
	for (const { id: line, at, steps } of turns.toReversed()) for (const step of steps.toReversed()) {
		if (!step.agreed) continue;
		const isSite = step.tool === "read_page" || step.tool === "reach", key = isSite ? "" : says(step, { asked: true }), had = all.get(key), sites = new Set(had?.sites).add(isSite ? step.site ?? step.place ?? "" : "");
		all.set(key, had ? { ...had, times: had.times + 1, sites } : { step, at, line, times: 1, sites });
	}
	return [...all.values()];
}
/** How far that yes went, for a goal: who and what came with it. */
const reach = ({ tool, input }: PageStep): string => tool === "begin_goal" ? (["team", "folders", "sites"] as const).flatMap((k) => Array.isArray(input[k]) && input[k].length ? [t.cameWith[k](input[k].length)] : []).join(", ") : "";

function Access({ web, bot, goals, asking, stuck, go }: { /** Any site is open to all Bots. */ readonly web: boolean; readonly bot: PageBot; /** Those it is in on. */ readonly goals: readonly PageGoal[]; readonly asking: readonly PageTurn[]; readonly stuck: readonly PageWork[]; readonly go: Go }): ReactNode {
	const { open, sites, uploads, services } = bot.holds, yes = agreed(bot.turns), closes = open.length + (web ? 0 : sites.length) + uploads.length + services.length > 0, lent = goals.flatMap((g) => [...g.folders, ...g.sites]).length;
	const row = (icon: IconName, name: string, more: string, close: () => Promise<unknown>): ReactNode => <div key={name} className="item"><span className="ic"><Icon name={icon} /></span><span className="what"><b title={name}>{plain(name)}</b><small>{more}</small></span><button className="btn" aria-label={t.closeIt(name)} onClick={() => void close().catch(() => {})}>{t.close}</button></div>;
	return (
		<>
			{asking.length + stuck.length > 0 && <><Head end={asking.length + stuck.length}>{t.waitsForYou}</Head>{stuck.map((w) => <Item key={`work ${w.id}`} icon={<Icon name="hand" />} title={t.work.wants(w.by)} more={plain(w.title)} />)}{asking.map((x) => <Item key={x.id} icon={<Icon name="hand" />} title={wants(x)} more={plain(x.said)} does={() => go(bot.id, x.id)} />)}</>}
			<Head>{t.opened}</Head>
			{open.map((folder) => row("folder", folder, t.openedMore, () => ask("close", { bot: bot.id, folder })))}
			{web ? <Item icon={<Icon name="web" />} title={t.anySite} more={t.anySiteMore} /> : sites.map((site) => row("web", site, t.sitesMore, () => ask("close", { bot: bot.id, site })))}
			{uploads.map((name) => row("send", name, t.uploadsMore, () => ask("close", { bot: bot.id, upload: name })))}
			{services.map((name) => row("plug", name, t.servicesMore, () => ask("close", { bot: bot.id, service: name })))}
			{goals.map((g) => <Fragment key={g.id}>
				{g.folders.map((f) => <Item key={f} icon={<Icon name="folder" />} title={plain(f)} more={t.lentRead} />)}
				{!web && g.sites.length > 0 && <details className="time"><summary className="item"><span className="ic"><Icon name="web" /></span><span className="what"><b>{t.lentSites(g.sites.length)}</b><small>{t.lentRead}</small></span></summary><div><p>{g.sites.map(plain).join(", ")}</p></div></details>}
			</Fragment>)}
			{closes ? <p>{t.openedHow}</p> : !web && !lent && <p>{t.openedNone}</p>}
			{yes.length > 0 && <><Head end={yes.length}>{t.saidYes}</Head>{yes.slice(0, FEW).map(({ step, at, line, times, sites }) => <Item key={step.id} icon={<Icon name={ICON[step.tool] ?? "check"} />} title={sites.size > 1 ? t.readSites(sites.size) : says(step, { asked: true })} more={[when(at), times > 1 && sites.size === 1 ? t.times.often(times) : "", reach(step)].filter(Boolean).join(" \u00b7 ")} does={() => go(bot.id, line)} />)}{bot.more && <p>{t.saidYesMore}</p>}</>}
		</>
	);
}

function Memory({ bot }: { readonly bot: PageBot }): ReactNode {
	const { kept } = bot.holds, [dropped, setDropped] = useState<readonly Fact[]>([]);
	// What was dropped just now stays where it was, so that it can be had again.
	const shown = [...kept, ...dropped.filter((f) => !kept.some((k) => k.n === f.n))].sort((a, b) => b.n - a.n);
	const list = (all: boolean, head: string): ReactNode => {
		const its = shown.filter((f) => !!f.all === all), count = its.filter((f) => kept.includes(f)).length;
		return (its.length > 0 || !all) && <>
			<Head {...(count ? { end: count } : {})}>{head}</Head>
			{its.map((f) => kept.includes(f)
				? <Kept key={f.n} bot={bot.id} fact={f} drop={async () => { if ((await ask("forget", { bot: bot.id, fact: f.n })).ok) setDropped((all) => [...all.filter((x) => x.n !== f.n), f]); }} />
				: <div key={f.n} className="kept"><div><s>{plain(f.quote)}</s><small>{t.forgot}</small></div><Do what={() => ask("restore", { bot: bot.id, fact: f.n })}>{t.undo}</Do></div>)}
		</>;
	};
	return <>{list(true, t.allKnow)}{list(false, t.keeps)}<p>{kept.length ? t.keepsHow : t.keepsNone}</p></>;
}

const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();
function Kept({ bot, fact: { n, quote, note, said, ...fact }, drop }: { readonly bot: string; readonly fact: Fact; readonly drop: () => Promise<void> }): ReactNode {
	const all = fact.all === true, [words, setWords] = useState<string>(), [more, setMore] = useState(""), [forAll, setForAll] = useState<boolean>(all);
	const save = async (): Promise<void> => {
		if (!words?.trim()) return;
		if (oneLine(words) === quote && oneLine(more) === (note ?? "") && forAll === all) setWords(undefined);
		// It stays until this fact is gone and the new one there. Closed before that, the old words would be seen once more.
		else await ask("correct", { bot, fact: n, quote: words, note: more, all: forAll });
	};
	const key = (e: React.KeyboardEvent): void => {
		if (e.nativeEvent.isComposing) return;
		if (e.key === "Enter" && e.target instanceof HTMLTextAreaElement) { e.preventDefault(); void save().catch(() => {}); }
		// Only the writing is left, not all that lies over the conversation.
		if (e.key === "Escape") { e.stopPropagation(); setWords(undefined); }
	};
	if (words === undefined) return (
		<div className="kept"><div><q>{plain(quote)}</q>{note && <small>{plain(note)}</small>}<small>{t.youSaid(dayOf(said))}</small></div>
			<button aria-label={t.changeIt(plain(quote))} title={t.change} onClick={() => { setWords(quote); setMore(note ?? ""); setForAll(all); }}><Icon name="change" /></button>
			<button aria-label={t.dropIt(plain(quote))} title={t.dropKept} onClick={() => void drop().catch(() => {})}><Icon name="close" /></button></div>
	);
	return (
		<div className="kept open" onKeyDown={key}>
			<label className="field">{t.inYourWords}<textarea autoFocus value={words} maxLength={LONGEST} onFocus={(e) => e.target.setSelectionRange(words.length, words.length)} onChange={(e) => setWords(e.target.value)} /></label>
			{note && <label className="field">{t.itsNote}<textarea value={more} maxLength={LONGEST} onChange={(e) => setMore(e.target.value)} /></label>}
			<div className="all">{t.forAll}<button type="button" className="switch" role="switch" aria-checked={forAll} aria-label={t.forAll} onClick={() => setForAll(!forAll)} /></div>
			<footer><button className="btn" onClick={() => setWords(undefined)}>{t.cancel}</button><Do acc off={!words.trim()} what={save}>{t.save}</Do></footer>
		</div>
	);
}

/** Colour, name, what it is there for, what it keeps and what it runs on: all that makes it this Bot. */
function Who({ known, bot, chief, choose }: { readonly known: Known; readonly bot: PageBot; readonly chief: boolean; readonly choose: () => void }): ReactNode {
	const called = bot.name === bot.job ? "" : bot.name, [name, setName] = useState(called), [does, setDoes] = useState(bot.does), [wrong, setWrong] = useState("");
	const save = (change: Partial<PageFace>): void => {
		const now = { id: bot.id, name: name.trim() || bot.job, does, colour: bot.colour, ...change };
		setName(now.name === bot.job ? "" : now.name); setWrong("");
		// Another has this name: it keeps its own, and says why.
		if (now.name !== bot.name || now.does !== bot.does || now.colour !== bot.colour) void ask("change", now).catch((e: unknown) => { if (e instanceof RefusedError) { setWrong(e.message); setName(called); } });
	};
	const enter = (e: React.KeyboardEvent<HTMLElement>): void => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } };
	return (
		<>
			<Head>{t.colour}</Head><Swatches colour={bot.colour} pick={(colour) => save({ colour })} />
			<label className="field">{t.nickname}<input value={name} maxLength={30} placeholder={bot.job} onChange={(e) => setName(e.target.value)} onBlur={() => save({})} onKeyDown={enter} /></label>
			{wrong && <p role="alert">{wrong}</p>}
			{!chief && <label className="field">{t.isFor}<textarea rows={3} value={does} maxLength={400} placeholder={t.doesHint} onChange={(e) => setDoes(e.target.value)} onBlur={() => save({})} onKeyDown={enter} /></label>}
			<Memory key={bot.id} bot={bot} />
			<Head>{t.runsOn}</Head><Item icon={<Icon name="model" />} title={bot.model ?? known.model ? inShort((bot.model ?? known.model)!, known) : t.noModel} more={bot.model ? known.providers.find((p) => from(p, bot.model))?.name ?? "" : t.model.usual} does={choose} />
		</>
	);
}

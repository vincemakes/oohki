// The column on the left: Oohki with the Bots of its own, then the teams, each by its chief; and what was said anywhere.
import { useEffect, useState, type ReactNode } from "react";
import type { PageBot, PageFound } from "../app/api.ts";
import { Job } from "./hire.tsx";
import { Icon } from "./icons.tsx";
import { ALL, ask, inTeam, type Known, type OfTeam } from "./live.ts";
import { asked, brief, moodOf, news, useFace, type Mood } from "./mood.ts";
import { plain } from "./plain.ts";
import { lastIn, lastOf } from "./seen.ts";
import { More, type Way } from "./more.tsx";
import { asksIn, isTeam, lastSaid, nameOf } from "./team.tsx";
import { t } from "./texts.ts";

export const Figure = ({ mood, size }: { readonly mood: Mood; readonly size: number }): ReactNode => <oohki-avatar size={size} state={useFace(mood)} />;

interface Props {
	readonly known: Known;
	/** The Bot in view, or the chat. */
	readonly at: string;
	readonly over: boolean;
	readonly seen: (place: string, last: number) => boolean;
	readonly go: (bot: string, line?: number) => void;
	/** For this team. */
	readonly hire: (team: string) => void;
	/** Another team, or another name for this one. */
	readonly form: (team?: string) => void;
	/** Who a Bot is, beside its conversation. */
	readonly edit: (bot: string) => void;
	/** A Bot, or with its chief a team. */
	readonly drop: (bot: string) => void;
	readonly settings: () => void;
}

/** The teams of which more than the chief is seen, and ALL while the teams themselves are put away. */
const SHOWN = "oohki-teams-shown";

export function Side({ known, at, over, seen, go, hire, form, edit, drop, settings }: Props): ReactNode {
	const [wanted, setWanted] = useState(""), [shown, setShown] = useState(() => JSON.parse(localStorage.getItem(SHOWN) ?? "[]") as readonly string[]), looking = wanted.trim() !== "", [first, ...teams] = known.teams.map((x) => inTeam(known, x.id)), [oohki, ...own] = first!.bots, away = shown.includes(ALL);
	const fold = (id: string): void => { const now = shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id]; setShown(now); localStorage.setItem(SHOWN, JSON.stringify(now)); };
	return (
		<aside className={`side ${over ? "over" : ""}`} aria-label={t.bots}>
			<div className="band" />
			<label className="search"><Icon name="back" /><input type="search" value={wanted} placeholder={t.search} aria-label={t.search} onChange={(e) => setWanted(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && wanted) { e.stopPropagation(); setWanted(""); } }} /></label>
			<div className="list">
				{looking ? <Found known={known} wanted={wanted} go={go} /> : <>
					<Row known={first!} bot={oohki!} on={oohki!.id === at} seen={seen} go={go} always ways={[{ icon: "bot", says: t.newBot, does: () => hire(oohki!.id) }, { icon: "team", says: t.teams.make, does: () => form() }]} />
					{own.map((b) => <Row key={b.id} known={first!} bot={b} on={b.id === at} seen={seen} go={go} ways={[change(edit, b), leave(drop, b.id)]} />)}
					{teams.length > 0 && <Heading teams={teams} at={at} away={away} seen={seen} go={go} fold={() => fold(ALL)} />}
					{!away && teams.map((x) => <Group key={x.team.id} mine={x} at={at} shown={shown.includes(x.team.id)} seen={seen} go={go} fold={() => fold(x.team.id)} hire={() => hire(x.team.id)} edit={edit} drop={drop} form={() => form(x.team.id)} />)}
				</>}
			</div>
			<footer><button className="go" onClick={settings}><Icon name="gear" /><span>{t.settings.title}</span>{!known.model && <small>{t.noModel}</small>}</button></footer>
		</aside>
	);
}
const change = (edit: Props["edit"], { id }: PageBot): Way => ({ icon: "change", says: t.edit, does: () => edit(id) }), leave = (drop: Props["drop"], id: string): Way => ({ icon: "bin", says: t.delete, does: () => drop(id) });

/** The word leads to all teams at once, and its arrow puts them away. Then it says here who of them waits for the person, or is at work. */
function Heading({ teams, at, away, seen, go, fold }: Pick<Props, "at" | "seen" | "go"> & { readonly teams: readonly OfTeam[]; readonly away: boolean; readonly fold: () => void }): ReactNode {
	const all = teams.flatMap((x) => x.bots.map((bot) => ({ bot, mood: moodOf(x, bot) }))), who = (mood: Mood): PageBot | undefined => all.find((x) => x.mood === mood)?.bot, on = at === ALL || away && teams.some((x) => x.place === at || x.bots.some((b) => b.id === at));
	return (
		<div className="grp">
			<button className={on ? "on" : ""} aria-current={on} title={t.teams.all} onClick={() => go(ALL)}>{t.teams.title}</button>
			<button className="fold" aria-expanded={!away} aria-label={t.teams.fold(away)} title={t.teams.fold(away)} onClick={fold}><Icon name="more" /></button>
			{away && <End asks={who("needsYou")} works={who("working")} isNew={all.some(({ bot }) => !seen(bot.id, lastOf(bot))) || teams.some((x) => !seen(x.place, lastIn(x.chat)))} at={undefined} />}
		</div>
	);
}

interface Its extends Pick<Props, "at" | "seen" | "go" | "edit" | "drop"> { readonly mine: OfTeam }

/** A team is its chief, with whom one talks. Its Bots and their chat are only seen when one wants to; that somebody in there waits for the person, or is at work, always is. */
function Group({ mine, at, shown, seen, go, fold, hire, form, edit, drop }: Its & { readonly shown: boolean; readonly fold: () => void; readonly hire: () => void; readonly form: () => void }): ReactNode {
	const { bots, place, team } = mine, name = nameOf(mine), [chief, ...others] = bots, inside = at === place || others.some((b) => b.id === at), within = shown ? [] : others, waits = within.find((b) => moodOf(mine, b) === "needsYou");
	return (
		<section className="group" aria-label={name}>
			<Row known={mine} bot={chief!} note={plain(team.name)} on={chief!.id === at || !shown && inside} fresh={!shown && (!seen(place, lastIn(mine.chat)) || others.some((b) => !seen(b.id, lastOf(b))))} waits={waits} works={within.find((b) => moodOf(mine, b) === "working")} seen={seen} go={go} ways={[{ icon: "plus", says: t.teams.hire, does: hire }, change(edit, chief!), { icon: "name", says: t.teams.rename, does: form }, { ...leave(drop, chief!.id), says: t.teams.delete }]}>
				{others.length > 0 && <button className="fold" aria-expanded={shown} aria-label={t.teams.inside(name)} title={t.teams.inside(name)} onClick={fold}><Icon name="more" /></button>}
			</Row>
			{shown && others.length > 0 && <>
				<Together mine={mine} at={at} seen={seen} go={go} />
				{others.map((b) => <Row key={b.id} known={mine} bot={b} on={b.id === at} seen={seen} go={go} ways={[change(edit, b), leave(drop, b.id)]} />)}
			</>}
		</section>
	);
}

/** A Bot within a team is small: one talks with its chief. Oohki, its own Bots and the chiefs are large. */
const isSmall = (known: Known, bot: PageBot): boolean => isTeam(known, bot.team) && bot.team !== bot.id;
const Face = ({ known, bot }: { readonly known: Known; readonly bot: PageBot }): ReactNode => <span className="av"><Figure mood={moodOf(known, bot)} size={isSmall(known, bot) ? 18 : 34} /></span>;

/** How it stands, at the end of a row. One thing at a time, and first what waits for the person. */
const End = ({ asks, works, isNew, at }: { readonly asks?: Pick<PageBot, "colour"> | false | undefined; readonly works?: Pick<PageBot, "colour"> | false | undefined; readonly isNew: boolean; readonly at: number | undefined }): ReactNode =>
	<span className="end">{asks ? <em className={`ask ${asks.colour}`}>{t.needsYou}</em> : works ? <i className={`dot works ${works.colour}`} role="img" aria-label={t.working} /> : isNew ? <i className="dot" role="img" aria-label={t.unread} /> : at !== undefined && <time>{brief(at)}</time>}</span>;

/** `note`: the name of its team, beside that of a chief. `waits`, `works`: somebody who is not seen here waits for the person, or is at work; `fresh`: or has something new. `children`: what stands behind the name. */
function Row({ known, bot, note, on, waits, works, fresh = false, seen, go, always = false, ways, children }: Pick<Props, "seen" | "go"> & { readonly known: Known; readonly bot: PageBot; readonly note?: string; readonly on: boolean; readonly waits?: PageBot | undefined; readonly works?: PageBot | undefined; readonly fresh?: boolean; readonly always?: boolean; readonly ways: readonly Way[]; readonly children?: ReactNode }): ReactNode {
	const mood = moodOf(known, bot), small = isSmall(known, bot), other = mood === "needsYou" ? undefined : waits, says = other ? `${plain(other.name)}: ${news(other)}` : news(bot, asked(known.goals, bot));
	return (
		<div className={`row ${always ? "always" : ""}`}>
			<button className={`bot ${small ? "one" : ""} ${bot.colour} ${on ? "on" : ""}`} aria-current={on} title={small ? says : undefined} onClick={() => go(other?.id ?? bot.id)}>
				<Face known={known} bot={bot} />
				<span className="what"><b><span><em>{bot.name}</em>{note ? <i className="job">{note}</i> : bot.team !== bot.id && <Job of={bot} />}</span></b>{!small && <small>{says}</small>}</span>
				<End asks={other ?? (mood === "needsYou" && bot)} works={mood === "working" ? bot : works} isNew={fresh || !seen(bot.id, lastOf(bot))} at={bot.turns.at(-1)?.at} />
			</button>
			{children}
			<More of={bot.name} ways={ways} />
		</div>
	);
}

/** Where all of them talk: the chief in front, and one of the others. */
function Together({ mine, at, seen, go }: Omit<Its, "edit" | "drop">): ReactNode {
	const { bots, chat, place } = mine, on = at === place;
	return (
		<div className="row"><button className={`bot one ${bots[0]!.colour} ${on ? "on" : ""}`} aria-current={on} title={lastSaid(mine)} onClick={() => go(place)}>
			<span className="av faces">{bots.slice(0, 2).map((b, n) => <span key={b.id} className={b.colour}><oohki-avatar size={n ? 14 : 17} /></span>)}</span><span className="what"><b>{t.team.title}</b></span>
			<End asks={asksIn(mine) && bots[0]} isNew={!seen(place, lastIn(chat))} at={chat.posts.at(-1)?.at} />
		</button></div>
	);
}

/** Bots by their name, and lines by their words. */
function Found({ known, wanted, go }: { readonly known: Known; readonly wanted: string; readonly go: Props["go"] }): ReactNode {
	const [found, setFound] = useState<readonly PageFound[] | null>(null), its = (b: PageBot): ReactNode => isTeam(known, b.team) && <i className="job">{nameOf(inTeam(known, b.team))}</i>, word = wanted.trim(), named = known.bots.filter((b) => b.name.toLowerCase().includes(word.toLowerCase()));
	useEffect(() => {
		let on = true;
		const soon = setTimeout(() => void ask("find", { text: word }).then((a) => { if (on) setFound(a.found); }).catch(() => {}), 150);
		return () => { on = false; clearTimeout(soon); };
	}, [word]);
	return (
		<>
			{named.map((b) => <button key={b.id} className={`bot ${b.colour}`} onClick={() => go(b.id)}><Face known={known} bot={b} /><span className="what"><b>{b.name}{its(b)}</b><small>{news(b)}</small></span></button>)}
			{found?.map((f) => {
				const b = known.bots.find((x) => x.id === f.bot), at = f.text.toLowerCase().indexOf(word.toLowerCase());
				return b && <button key={`${f.line} ${f.byBot}`} className={`bot line ${b.colour}`} onClick={() => go(b.id, f.line)}>
					<Face known={known} bot={b} />
					<span className="what"><b>{f.byBot ? b.name : t.toBot(b.name)}{its(b)}</b><small>{at < 0 ? plain(f.text) : <>{plain(f.text.slice(0, at))}<mark>{plain(f.text.slice(at, at + word.length))}</mark>{plain(f.text.slice(at + word.length))}</>}</small></span>
					<span className="end"><time>{brief(f.at)}</time></span>
				</button>;
			})}
			{found && !found.length && !named.length && <p className="none">{t.foundNone}</p>}
		</>
	);
}

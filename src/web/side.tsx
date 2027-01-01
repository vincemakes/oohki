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
import { asksIn, isTeam, lastSaid, nameOf, Pair } from "./team.tsx";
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

/** The teams of which more than the chief is seen. */
const SHOWN = "oohki-teams-shown";

export function Side({ known, at, over, seen, go, hire, form, edit, drop, settings }: Props): ReactNode {
	const [wanted, setWanted] = useState(""), [shown, setShown] = useState(() => JSON.parse(localStorage.getItem(SHOWN) ?? "[]") as readonly string[]), looking = wanted.trim() !== "", [first, ...teams] = known.teams.map((x) => inTeam(known, x.id)), [oohki, ...own] = first!.bots;
	const fold = (id: string): void => { const now = shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id]; setShown(now); localStorage.setItem(SHOWN, JSON.stringify(now)); };
	return (
		<aside className={`side ${over ? "over" : ""}`} aria-label={t.bots}>
			<div className="band" />
			<label className="search"><Icon name="back" /><input type="search" value={wanted} placeholder={t.search} aria-label={t.search} onChange={(e) => setWanted(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && wanted) { e.stopPropagation(); setWanted(""); } }} /></label>
			<div className="list">
				{looking ? <Found known={known} wanted={wanted} go={go} /> : <>
					<Row known={first!} bot={oohki!} big on={oohki!.id === at} seen={seen} go={go} ways={[change(edit, oohki!)]}>
						<More icon="plus" says={t.add} ways={[{ icon: "bot", says: t.newBot, does: () => hire(oohki!.id) }, { icon: "team", says: t.teams.make, does: () => form() }]} />
					</Row>
					{own.map((b) => <Row key={b.id} known={first!} bot={b} on={b.id === at} seen={seen} go={go} ways={[change(edit, b), away(drop, b.id)]} />)}
					{teams.length > 0 && <button className={`grp ${at === ALL ? "on" : ""}`} aria-current={at === ALL} title={t.teams.all} onClick={() => go(ALL)}>{t.teams.title}<Icon name="more" /></button>}
					{teams.map((x) => <Group key={x.team.id} mine={x} at={at} shown={shown.includes(x.team.id)} seen={seen} go={go} fold={() => fold(x.team.id)} hire={() => hire(x.team.id)} edit={edit} drop={drop} form={() => form(x.team.id)} />)}
				</>}
			</div>
			<footer><button className="go" onClick={settings}><Icon name="gear" /><span>{t.settings.title}</span>{!known.model && <small>{t.noModel}</small>}</button></footer>
		</aside>
	);
}
const change = (edit: Props["edit"], { id }: PageBot): Way => ({ icon: "change", says: t.edit, does: () => edit(id) }), away = (drop: Props["drop"], id: string): Way => ({ icon: "bin", says: t.delete, does: () => drop(id) });

interface Its extends Pick<Props, "at" | "seen" | "go" | "edit" | "drop"> { readonly mine: OfTeam }

/** A team is its chief, with whom one talks. Its Bots and their chat are only seen when one wants to; that somebody in there waits for the person always is. */
function Group({ mine, at, shown, seen, go, fold, hire, form, edit, drop }: Its & { readonly shown: boolean; readonly fold: () => void; readonly hire: () => void; readonly form: () => void }): ReactNode {
	const { bots, place, team } = mine, name = nameOf(mine), [chief, ...others] = bots, inside = at === place || others.some((b) => b.id === at), waits = shown ? undefined : others.find((b) => moodOf(mine, b) === "needsYou");
	return (
		<section className="group" aria-label={name}>
			<Row known={mine} bot={chief!} big note={plain(team.name)} on={chief!.id === at || !shown && inside} fresh={!shown && (!seen(place, lastIn(mine.chat)) || others.some((b) => !seen(b.id, lastOf(b))))} waits={waits} seen={seen} go={go} ways={[{ icon: "plus", says: t.newBot, does: hire }, change(edit, chief!), { icon: "team", says: t.rename, does: form }, away(drop, chief!.id)]}>
				<button className="fold" aria-expanded={shown} aria-label={t.teams.inside(name)} title={t.teams.inside(name)} onClick={fold}>{others.length > 0 && <i>{others.length}</i>}<Icon name="more" /></button>
			</Row>
			{shown && <div className="in">
				{others.length > 0 && <Together mine={mine} at={at} seen={seen} go={go} />}
				{others.map((b) => <Row key={b.id} known={mine} bot={b} on={b.id === at} seen={seen} go={go} ways={[change(edit, b), away(drop, b.id)]} />)}
				<button className="add" onClick={hire}><Icon name="plus" />{t.newBot}</button>
			</div>}
		</section>
	);
}

/** `note`: beside the name of a chief. `waits`: somebody who is not seen here waits for the person; `fresh`: or has something new. `children`: a button that is always there. */
function Row({ known, bot, big = false, note, on, waits, fresh = false, seen, go, ways, children }: Pick<Props, "seen" | "go"> & { readonly known: Known; readonly bot: PageBot; readonly big?: boolean; readonly note?: string; readonly on: boolean; readonly waits?: PageBot | undefined; readonly fresh?: boolean; readonly ways: readonly Way[]; readonly children?: ReactNode }): ReactNode {
	const mood = moodOf(known, bot), last = bot.turns.at(-1), other = mood === "needsYou" ? undefined : waits, isNew = fresh || !seen(bot.id, lastOf(bot));
	return (
		<div className={`row ${children ? "wide" : ""}`}>
			<button className={`bot ${note === undefined ? "" : "leads"} ${bot.colour} ${on ? "on" : ""}`} aria-current={on} onClick={() => go(other?.id ?? bot.id)}>
				<span className="av"><Figure mood={mood} size={big ? 44 : 36} /></span>
				<span className="what"><b>{bot.name}{note === undefined ? !big && <Job of={bot} /> : <><em>{t.chief}</em>{note && <i className="job">{note}</i>}</>}</b>{last && !note && <time>{brief(last.at)}</time>}<small>{other ? `${plain(other.name)}: ${news(other)}` : news(bot, asked(known.goals, bot))}</small>{other ? <em className={`ask ${other.colour}`}>{t.needsYou}</em> : mood === "needsYou" ? <em className="ask">{t.needsYou}</em> : isNew && <i className="dot" aria-label={t.unread} />}</span>
			</button>
			<More of={bot.name} ways={ways} />
			{children}
		</div>
	);
}

/** Where all of them talk. */
function Together({ mine, at, seen: seenAt, go }: Omit<Its, "edit" | "drop">): ReactNode {
	const { bots, chat, place } = mine, last = chat.posts.at(-1), asks = asksIn(mine), on = at === place, seen = seenAt(place, lastIn(chat));
	return (
		<button className={`bot ink ${on ? "on" : ""}`} aria-current={on} onClick={() => go(place)}>
			<span className="av"><Pair bots={bots} size={24} /></span>
			<span className="what"><b>{t.team.title}</b>{last && <time>{brief(last.at)}</time>}<small>{lastSaid(mine)}</small>{asks ? <em className="ask">{t.needsYou}</em> : !seen && <i className="dot" aria-label={t.unread} />}</span>
		</button>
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
			{named.map((b) => <button key={b.id} className={`bot ${b.colour}`} onClick={() => go(b.id)}><span className="av"><Figure mood={moodOf(known, b)} size={34} /></span><span className="what"><b>{b.name}{its(b)}</b><small>{news(b)}</small></span></button>)}
			{found?.map((f) => {
				const b = known.bots.find((x) => x.id === f.bot), at = f.text.toLowerCase().indexOf(word.toLowerCase());
				return b && <button key={`${f.line} ${f.byBot}`} className={`bot line ${b.colour}`} onClick={() => go(b.id, f.line)}>
					<span className="av"><oohki-avatar size={26} /></span>
					<span className="what"><b>{f.byBot ? b.name : t.toBot(b.name)}{its(b)}</b><time>{brief(f.at)}</time><small>{at < 0 ? plain(f.text) : <>{plain(f.text.slice(0, at))}<mark>{plain(f.text.slice(at, at + word.length))}</mark>{plain(f.text.slice(at + word.length))}</>}</small></span>
				</button>;
			})}
			{found && !found.length && !named.length && <p className="none">{t.foundNone}</p>}
		</>
	);
}

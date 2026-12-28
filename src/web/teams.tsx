// Several teams: all of them at once, and the form for a new one.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { COLOURS, type Colour } from "../app/api.ts";
import { Swatches } from "./hire.tsx";
import { Icon } from "./icons.tsx";
import { ask, inTeam, RefusedError, type Known, type OfTeam } from "./live.ts";
import { asked, moodOf, news } from "./mood.ts";
import { Figure } from "./side.tsx";
import { nameOf } from "./team.tsx";
import { t } from "./texts.ts";

/** Who waits for the person, and who is at work. */
export function standing(known: Known, of: Known["bots"]): string {
	const moods = of.map((b) => moodOf(known, b)), count = (m: (typeof moods)[number]): number => moods.filter((x) => x === m).length, waits = count("needsYou"), busy = count("working"), g = t.teams;
	return [...waits ? [g.waits(waits)] : [], ...busy ? [g.busy(busy)] : []].join(" \u00b7 ") || t.ready;
}

/** A line for each of the first three, with its Bots looking over it. */
export const Lines = ({ known, size }: { readonly known: Known; readonly size: number }): ReactNode => (
	<svg className="lines" width={size} height={size * .8} viewBox="0 0 40 32" aria-hidden="true">
		{known.teams.slice(0, 3).map((x, i) => <g key={x.id} transform={`translate(0 ${known.teams.length === 2 ? 14 + i * 12 : 9 + i * 10})`}>
			{inTeam(known, x.id).bots.slice(0, 4).map((b, n) => <path key={b.id} className={b.colour} d={`M${3 + n * 9} 0v-2.500a3.500 3.500 0 0 1 7 0v2.500z`} />)}<path d="M0 .8h40" />
		</g>)}
	</svg>
);

/** All of them stand on the line of their team. */
export function Teams({ known, go, hire }: { readonly known: Known; readonly go: (place: string) => void; readonly hire: (team: string) => void }): ReactNode {
	return (
		<div className="thread"><div className="col teams">
			{known.teams.map((x) => {
				const mine = inTeam(known, x.id), { bots, place } = mine, [chief] = bots;
				return (
					<section key={x.id} aria-label={nameOf(mine)}>
						<header><h2>{nameOf(mine)}</h2><small>{standing(known, bots)}</small>{bots.length > 1 && <button className="btn" onClick={() => go(place)}>{t.team.title}</button>}</header>
						<div className="ledge">
							{bots.map((b) => { const mood = moodOf(known, b); return <button key={b.id} className={b.colour} title={news(b, asked(known.goals, b))} onClick={() => go(b.id)}>{mood === "needsYou" && <em className="ask">{t.needsYou}</em>}<Figure mood={mood} size={b === chief ? 104 : 76} /><b>{b === chief && <Icon name="star" />}<span>{b.name}</span></b></button>; })}
							<button className="free" onClick={() => hire(x.id)}><i><Icon name="plus" /></i><b>{t.newBot}</b></button>
						</div>
					</section>
				);
			})}
		</div></div>
	);
}

/** A new one, or another name for one that is there. */
export function TeamForm({ known, team, close, made }: { readonly known: Known; readonly team?: OfTeam | undefined; readonly close: () => void; readonly made: (id: string) => void }): ReactNode {
	const g = t.teams, dialog = useRef<HTMLDialogElement>(null), chiefs = known.teams.map((x) => known.bots.find((b) => b.id === x.id)!), free = COLOURS.find((c) => !chiefs.some((b) => b.colour === c)) ?? "blue";
	const [name, setName] = useState(team?.team.name ?? ""), [chief, setChief] = useState(() => g.chiefs.find((n) => !known.bots.some((b) => b.name === n)) ?? ""), [colour, setColour] = useState<Colour>(team?.bots[0]!.colour ?? free), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	useEffect(() => { dialog.current!.showModal(); }, []);
	const keep = async (): Promise<void> => {
		setBusy(true); setWrong("");
		try { if (team) await ask("nameTeam", { team: team.team.id, name }); else made((await ask("team", { name, chief, colour })).id); close(); } catch (e) { setWrong(e instanceof RefusedError ? e.message : t.gone); setBusy(false); }
	};
	return (
		<dialog className={`dlg ${colour}`} ref={dialog} onClose={close} aria-label={team ? g.change : g.make}>
			<form onSubmit={(e) => { e.preventDefault(); void keep(); }}>
				<h2>{team ? g.change : g.make}</h2>{!team && <p>{g.makeMore}</p>}
				{!team && <div className="stage"><oohki-avatar size={112} state="hello" /></div>}
				<label className="field">{g.name}<input value={name} maxLength={30} autoFocus placeholder={team ? nameOf(team) : g.nameHint} onChange={(e) => setName(e.target.value)} /></label>
				{!team && <><label className="field">{g.chief}<input value={chief} maxLength={30} onFocus={(e) => e.target.select()} onChange={(e) => setChief(e.target.value)} /></label><div className="field">{g.colour}<Swatches colour={colour} pick={setColour} /></div></>}
				{wrong && <p className="wrong">{wrong}</p>}
				<footer><button type="button" className="btn" onClick={close}>{t.cancel}</button><button className="btn acc" disabled={busy || !team && !(name.trim() && chief.trim())}>{team ? t.save : t.create}</button></footer>
			</form>
		</dialog>
	);
}

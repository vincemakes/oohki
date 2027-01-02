// A new Bot: a name, a colour, and what it is there for.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { COLOURS, type Colour, type PageBot, type PageFace } from "../app/api.ts";
import { ask, RefusedError } from "./live.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

/** What it was made as, where it is called something else. */
export const Job = ({ of }: { readonly of: Pick<PageFace, "name" | "job"> }): ReactNode => of.job !== of.name && <i className="job">{plain(of.job)}</i>;

export function Swatches({ colour, pick }: { readonly colour: Colour; readonly pick: (colour: Colour) => void }): ReactNode {
	return <div className="swatches" role="radiogroup" aria-label={t.colour}>{COLOURS.map((c) => <button key={c} type="button" role="radio" aria-checked={c === colour} aria-label={t.colours[c]} title={t.colours[c]} className={`swatch ${c}`} onClick={() => pick(c)} />)}</div>;
}

/** `to`: what the team is called; Oohki's own Bots are in none. */
export function Hire({ team, to, bots, close, hired }: { readonly team: string; readonly to: string | undefined; readonly bots: readonly PageBot[]; readonly close: () => void; readonly hired: (id: string) => void }): ReactNode {
	const title = to === undefined ? t.newBot : t.teams.hireTo(to), dialog = useRef<HTMLDialogElement>(null), free = COLOURS.find((c) => c !== "ink" && !bots.some((b) => b.colour === c)) ?? "blue";
	const [job, setJob] = useState(""), [name, setName] = useState(""), [does, setDoes] = useState(""), [colour, setColour] = useState<Colour>(free), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	useEffect(() => { dialog.current!.showModal(); }, []);
	const make = async (): Promise<void> => {
		setBusy(true); setWrong("");
		try { const { id } = await ask("hire", { team, name, job, does, colour }); hired(id); close(); } catch (e) { setWrong(e instanceof RefusedError ? e.message : t.gone); setBusy(false); }
	};
	return (
		<dialog className={`dlg ${colour}`} ref={dialog} onClose={close} aria-label={title}>
			<form onSubmit={(e) => { e.preventDefault(); void make(); }}>
				<h2>{title}</h2><p>{t.newBotMore}</p>
				<div className="stage"><oohki-avatar size={112} state="hello" /></div>
				<div className="ideas">{t.ideas.filter((i) => !bots.some((b) => b.job === i.job)).map((i) => <button key={i.job} type="button" className={`idea ${i.colour}`} aria-pressed={i.job === job} onClick={() => { setJob(i.job); setDoes(i.does); setColour(i.colour); }}><oohki-avatar size={18} />{i.job}</button>)}</div>
				<label className="field">{t.job}<input value={job} maxLength={30} autoFocus placeholder={t.jobHint} onChange={(e) => setJob(e.target.value)} /></label>
				<label className="field">{t.nickname}<input value={name} maxLength={30} placeholder={job.trim() || t.nicknameHint} onChange={(e) => setName(e.target.value)} /></label>
				<label className="field">{t.does}<textarea rows={2} value={does} maxLength={400} placeholder={t.doesHint} onChange={(e) => setDoes(e.target.value)} /></label>
				<div className="field">{t.colour}<Swatches colour={colour} pick={setColour} /></div>
				{wrong && <p className="wrong">{wrong}</p>}
				<footer><button type="button" className="btn" onClick={close}>{t.cancel}</button><button className="btn acc" disabled={busy || !(job.trim() || name.trim())}>{t.create}</button></footer>
			</form>
		</dialog>
	);
}

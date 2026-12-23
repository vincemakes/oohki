// A new Bot: a name, a colour, and what it is there for.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { COLOURS, type Colour, type PageBot } from "../app/api.ts";
import { ask, RefusedError } from "./live.ts";
import { t } from "./texts.ts";

export function Swatches({ colour, pick }: { readonly colour: Colour; readonly pick: (colour: Colour) => void }): ReactNode {
	return <div className="swatches" role="radiogroup" aria-label={t.colour}>{COLOURS.map((c) => <button key={c} type="button" role="radio" aria-checked={c === colour} aria-label={t.colours[c]} title={t.colours[c]} className={`swatch ${c}`} onClick={() => pick(c)} />)}</div>;
}

export function Hire({ bots, close, hired }: { readonly bots: readonly PageBot[]; readonly close: () => void; readonly hired: (id: string) => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), free = COLOURS.find((c) => c !== "ink" && !bots.some((b) => b.colour === c)) ?? "blue";
	const [name, setName] = useState(""), [does, setDoes] = useState(""), [colour, setColour] = useState<Colour>(free), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	useEffect(() => { dialog.current!.showModal(); }, []);
	const make = async (): Promise<void> => {
		setBusy(true); setWrong("");
		try { const { id } = await ask("hire", { name, does, colour }); hired(id); close(); } catch (e) { setWrong(e instanceof RefusedError ? e.message : t.gone); setBusy(false); }
	};
	return (
		<dialog className={`dlg ${colour}`} ref={dialog} onClose={close} aria-label={t.newBot}>
			<form onSubmit={(e) => { e.preventDefault(); void make(); }}>
				<h2>{t.newBot}</h2><p>{t.newBotMore}</p>
				<div className="stage"><oohki-avatar size={112} state="hello" /></div>
				<div className="ideas">{t.ideas.filter((i) => !bots.some((b) => b.name === i.name)).map((i) => <button key={i.name} type="button" className={`idea ${i.colour}`} aria-pressed={i.name === name} onClick={() => { setName(i.name); setDoes(i.does); setColour(i.colour); }}><oohki-avatar size={18} />{i.name}</button>)}</div>
				<label className="field">{t.name}<input value={name} maxLength={30} autoFocus onChange={(e) => setName(e.target.value)} /></label>
				<label className="field">{t.does}<textarea rows={2} value={does} maxLength={400} placeholder={t.doesHint} onChange={(e) => setDoes(e.target.value)} /></label>
				<div className="field">{t.colour}<Swatches colour={colour} pick={setColour} /></div>
				{wrong && <p className="wrong">{wrong}</p>}
				<footer><button type="button" className="btn" onClick={close}>{t.cancel}</button><button className="btn acc" disabled={busy || !name.trim()}>{t.create}</button></footer>
			</form>
		</dialog>
	);
}

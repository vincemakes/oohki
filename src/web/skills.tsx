// How the Bots do some things: what there is, what it says, and away with it.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PageSkill } from "../app/api.ts";
import { ask, type Known } from "./live.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

const s = t.skills;

function One({ of: { name, when } }: { readonly of: PageSkill }): ReactNode {
	const [text, setText] = useState(""), [busy, setBusy] = useState(false);
	return (
		<li>
			<div className="set"><span className="what"><b>{plain(name)}</b><small>{plain(when)}</small></span>
				<button type="button" className="btn" disabled={busy} aria-label={s.removeOne(name)} onClick={() => { setBusy(true); void ask("removeSkill", { name }).catch(() => {}).finally(() => setBusy(false)); }}>{s.remove}</button></div>
			<details onToggle={(e) => { if (e.currentTarget.open) void ask("skill", { name }).then((r) => setText(r.text), () => setText(t.gone)); }}><summary>{s.says(name)}</summary><pre>{plain(text)}</pre></details>
		</li>
	);
}

export function Skills({ known: { skills: { there, broken }, canReveal }, close }: { readonly known: Known; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null);
	useEffect(() => { dialog.current!.showModal(); void ask("skills", {}).catch(() => {}); }, []);
	return (
		<dialog className="dlg ink services" ref={dialog} onClose={close} aria-label={s.title}>
			<h2>{s.title}</h2><p>{s.why}</p>
			{there.length > 0 && <ul>{there.map((x) => <One key={x.name} of={x} />)}</ul>}
			{broken.map((b) => <p key={b.dir} className="small">{s.broken(plain(b.dir), plain(b.reason))}</p>)}
			<footer>{canReveal && <button type="button" className="btn" onClick={() => void ask("showSkills", {}).catch(() => {})}>{s.folder}</button>}<button type="button" className="btn" onClick={close}>{t.settings.close}</button></footer>
		</dialog>
	);
}

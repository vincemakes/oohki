// What holds for all of Oohki and not for one Bot.
import { useEffect, useRef, type ReactNode } from "react";
import type { Known } from "./live.ts";
import { t } from "./texts.ts";
import { THEMES, useTheme } from "./theme.ts";

const s = t.settings;

export function Settings({ known, choose, close }: { readonly known: Known; readonly choose: () => void; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), [theme, setTheme] = useTheme(), { model } = known, source = known.sources.find((x) => x.id === model?.source);
	useEffect(() => { dialog.current!.showModal(); }, []);
	return (
		<dialog className="dlg ink" ref={dialog} onClose={close} aria-label={s.title}>
			<h2>{s.title}</h2>
			<div className="set"><span className="what"><b>{s.look}</b></span>
				<div className="tabs" role="radiogroup" aria-label={s.look}>{THEMES.map((x) => <button key={x} type="button" role="radio" aria-checked={x === theme} onClick={() => setTheme(x)}>{s.looks[x]}</button>)}</div></div>
			<div className="set"><span className="what"><b>{s.model}</b><small>{model ? [model.model, source?.label].filter(Boolean).join(" · ") : t.noModel}</small></span>
				<button type="button" className={model ? "btn" : "btn acc"} onClick={choose}>{model ? s.another : t.chooseModel}</button></div>
			<footer><button type="button" className="btn" onClick={close}>{s.close}</button></footer>
		</dialog>
	);
}

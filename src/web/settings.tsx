// What holds for all of Oohki and not for one Bot.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Known } from "./live.ts";
import { atLogin, type AtLogin } from "./login.ts";
import { inWords } from "./model.tsx";
import { t } from "./texts.ts";
import { THEMES, useTheme } from "./theme.ts";

const s = t.settings;

function Login({ of }: { readonly of: NonNullable<typeof atLogin> }): ReactNode {
	const [now, setNow] = useState<AtLogin | "refused">();
	useEffect(() => { void of.get().then(setNow); }, [of]);
	const on = now === "on", turn = async (): Promise<void> => { const then = await of.set(!on); setNow(!on && then === "off" ? "refused" : then); };
	return now && <div className="set"><span className="what"><b>{s.login}</b><small>{now === "asks" ? s.loginAsks : now === "refused" ? s.loginRefused : s.loginMore}</small></span>
		<button type="button" className="switch" role="switch" aria-checked={on} aria-label={s.login} onClick={() => void turn()} /></div>;
}

export function Settings({ known, choose, close }: { readonly known: Known; readonly choose: () => void; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), [theme, setTheme] = useTheme(), { model } = known;
	useEffect(() => { dialog.current!.showModal(); }, []);
	return (
		<dialog className="dlg ink" ref={dialog} onClose={close} aria-label={s.title}>
			<h2>{s.title}</h2>
			<div className="set"><span className="what"><b>{s.look}</b></span>
				<div className="tabs" role="radiogroup" aria-label={s.look}>{THEMES.map((x) => <button key={x} type="button" role="radio" aria-checked={x === theme} onClick={() => setTheme(x)}>{s.looks[x]}</button>)}</div></div>
			<div className="set"><span className="what"><b>{s.model}</b><small>{model ? inWords(model, known) : t.noModel}</small></span>
				<button type="button" className={model ? "btn" : "btn acc"} onClick={choose}>{model ? s.another : t.chooseModel}</button></div>
			{atLogin && <Login of={atLogin} />}
			<footer><button type="button" className="btn" onClick={close}>{s.close}</button></footer>
		</dialog>
	);
}

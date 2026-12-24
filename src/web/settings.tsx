// What holds for all of Oohki and not for one Bot.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { GUESS, MOST_DOLLARS, type Limits, type PageMoney } from "../app/api.ts";
import { ask, type Known } from "./live.ts";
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

const inDollars = (n: number): string => n > 0 && n < 0.01 ? s.underACent : n.toLocaleString("en", { style: "currency", currency: "USD" });
/** What was typed as an amount. Null: nothing, so no limit. Undefined: not an amount. */
function amountIn(typed: string): number | null | undefined {
	const plain = typed.replace("$", "").trim(), thousands = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(plain), n = Number(thousands ? plain.replaceAll(",", "") : plain.replace(",", "."));
	return plain === "" ? null : n > 0 && n <= MOST_DOLLARS ? n : undefined;
}

/** Saved on Enter or when the field is left. What is not an amount gives way to what holds. */
function Most({ money, of, name, sum }: { readonly money: PageMoney; readonly of: keyof Limits; readonly name: string; readonly sum: string }): ReactNode {
	const holds = money.limits[of], [typed, setTyped] = useState<string>();
	// What was typed stays until it holds. Put away before that, the old limit would be seen once more; and what was typed since
	// then is not what has come to hold.
	useEffect(() => setTyped((now) => now !== undefined && amountIn(now) !== holds ? now : undefined), [holds]);
	const save = (): void => {
		const wanted = typed === undefined ? undefined : amountIn(typed);
		if (wanted === undefined || wanted === holds) setTyped(undefined); else void ask("limit", { ...money.limits, [of]: wanted }).catch(() => setTyped(undefined));
	};
	return <label className="set"><span className="what"><b>{name}</b><small>{sum}</small></span>
		<span className="amount">$<input inputMode="decimal" autoComplete="off" value={typed ?? holds ?? ""} placeholder={s.noLimit} aria-label={name} onChange={(e) => setTyped(e.target.value)} onBlur={save}
			onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape" && typed !== undefined) { e.preventDefault(); setTyped(undefined); } }} /></span></label>;
}

export function Settings({ known, choose, close }: { readonly known: Known; readonly choose: () => void; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), [theme, setTheme] = useTheme(), { model, money } = known;
	useEffect(() => { dialog.current!.showModal(); }, []);
	return (
		<dialog className="dlg ink" ref={dialog} onClose={close} aria-label={s.title}>
			<h2>{s.title}</h2>
			<div className="set"><span className="what"><b>{s.look}</b></span>
				<div className="tabs" role="radiogroup" aria-label={s.look}>{THEMES.map((x) => <button key={x} type="button" role="radio" aria-checked={x === theme} onClick={() => setTheme(x)}>{s.looks[x]}</button>)}</div></div>
			<div className="set"><span className="what"><b>{s.model}</b><small>{model ? inWords(model, known) : t.noModel}</small></span>
				<button type="button" className={model ? "btn" : "btn acc"} onClick={choose}>{model ? s.another : t.chooseModel}</button></div>
			{atLogin && <Login of={atLogin} />}
			<Most money={money} of="day" name={s.mostInDay} sum={s.today(inDollars(money.today))} />
			<Most money={money} of="month" name={s.mostInMonth} sum={s.month(inDollars(money.month))} />
			<p className="small">{s.money}{money.guessed.length > 0 && <b>{s.guessed(money.guessed.join(", "), GUESS.read, GUESS.written)}</b>}</p>
			<footer><button type="button" className="btn" onClick={close}>{s.close}</button></footer>
		</dialog>
	);
}

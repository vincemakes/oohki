// The phones that may use Oohki from outside: letting them in, connecting one by what it reads from the screen, and taking one away.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import qrcode from "qrcode-generator";
import type { Answers, PagePhone, PagePhones } from "../app/api.ts";
import { ask, RefusedError } from "./live.ts";
import { when } from "./mood.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

const s = t.phone;
type Offer = Answers["pairPhone"];

/** So much of its middle is left out for the figure, as a part of its side. A fifth of the area could be missing, and this is a twentieth. */
const HOLE = 0.23;
/** Dots, and the three corners as rings. The level that bears the most missing. */
function drawn(link: string): { readonly side: number; readonly dots: string; readonly corners: readonly (readonly [number, number])[] } {
	const code = qrcode(0, "H");
	code.addData(link);
	code.make();
	const side = code.getModuleCount(), corners = [[0, 0], [side - 7, 0], [0, side - 7]] as const, half = side * HOLE / 2, mid = side / 2;
	const left = (x: number, y: number): boolean => corners.some(([a, b]) => x >= a && x < a + 7 && y >= b && y < b + 7) || Math.abs(x + 0.5 - mid) < half && Math.abs(y + 0.5 - mid) < half;
	let dots = "";
	for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (code.isDark(y, x) && !left(x, y)) dots += `M${x + 0.04} ${y + 0.5}a.46.46 0 1 0 .92 0a.46.46 0 1 0-.92 0`;
	return { side, dots, corners };
}

function Code({ of: { link, until }, fresh }: { readonly of: Offer; readonly fresh: () => void }): ReactNode {
	const { side, dots, corners } = useMemo(() => drawn(link), [link]), [over, setOver] = useState(false);
	useEffect(() => { setOver(false); const end = setTimeout(() => setOver(true), until - Date.now()); return () => clearTimeout(end); }, [link, until]);
	return (
		<div className="code">
			<div className={over ? "qr over" : "qr"}>
				<svg viewBox={`0 0 ${side} ${side}`} role="img" aria-label={s.scan} fill="currentColor"><path d={dots} />
					{corners.map(([x, y]) => <g key={`${x} ${y}`}><rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={1.9} fill="none" stroke="currentColor" /><rect x={x + 2} y={y + 2} width={3} height={3} rx={0.9} /></g>)}</svg>
				<oohki-avatar state="hello" size={34} />
			</div>
			<p><b>{over ? s.over : s.scan}</b><small>{s.scanMore}</small>{over && <button type="button" className="btn acc" onClick={fresh}>{s.fresh}</button>}</p>
		</div>
	);
}

function One({ of: { id, name, seen } }: { readonly of: PagePhone }): ReactNode {
	const [sure, setSure] = useState(false);
	return <li className="set"><span className="what"><b>{plain(name)}</b><small>{sure ? s.sure : s.seen(when(seen))}</small></span>
		{sure ? <><button type="button" className="btn" onClick={() => setSure(false)}>{t.cancel}</button><button type="button" className="btn acc" onClick={() => void ask("removePhone", { id }).catch(() => {})}>{s.remove}</button></> : <button type="button" className="btn" aria-label={s.removeIt(plain(name))} onClick={() => setSure(true)}>{s.remove}</button>}</li>;
}

export function Phones({ of: { on, way, phones } }: { readonly of: PagePhones }): ReactNode {
	const [offer, setOffer] = useState<Offer>(), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
	const act = (what: () => Promise<unknown>): void => { setBusy(true); setWrong(""); void what().catch((e: unknown) => setWrong(e instanceof RefusedError ? plain(e.message) : t.gone)).finally(() => setBusy(false)); };
	const show = (): void => act(async () => setOffer(await ask("pairPhone", {}))), open = on && way && "address" in way;
	// What stood in the way may be gone since the last time. And the phone that has read the code is there now.
	useEffect(() => { if (on) void ask("lookPhones", {}).catch(() => {}); }, []);
	useEffect(() => setOffer(undefined), [phones.length, on]);
	return <>
		<section><p>{s.why}</p>
			<div className="sets">
				<div className="set"><span className="what"><b>{s.allow}</b><small>{s.allowMore}</small></span>
					<button type="button" className="switch" role="switch" aria-checked={on} aria-label={s.allow} disabled={busy} onClick={() => act(() => ask("phones", { on: !on }))} /></div>
				{on && !open && <div><div className="set"><span className="what"><small>{way && "problem" in way ? s.stands[way.problem] : s.looking}</small></span>{way && <button type="button" className="btn" disabled={busy} onClick={() => act(() => ask("lookPhones", {}))}>{s.again}</button>}</div>
					{way && "problem" in way && way.command && <div className="command"><code>{way.command}</code></div>}</div>}
				{open && (offer ? <Code of={offer} fresh={show} /> : <div className="set"><span className="what"><b>{phones.length ? s.another : s.connect}</b></span><button type="button" className="btn acc" disabled={busy} onClick={show}>{s.show}</button></div>)}
			</div>
			{wrong && <p className="wrong" role="alert">{wrong}</p>}
		</section>
		{phones.length > 0 && <section><h2>{s.there}</h2><p>{s.safe}</p><ul className="sets">{phones.map((p) => <One key={p.id} of={p} />)}</ul></section>}
	</>;
}

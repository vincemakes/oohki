// What can be done with a Bot or a team in the list, and the question before one of them goes.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Do } from "./chat.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { ask, inTeam, type Known } from "./live.ts";
import { nameOf } from "./team.tsx";
import { t } from "./texts.ts";

export interface Way { readonly icon: IconName; readonly says: string; readonly does: () => void }

/** A small button that shows a few ways to go on. `of`: whose they are. */
export function More({ of, ways }: { readonly of: string; readonly ways: readonly Way[] }): ReactNode {
	const id = useId(), menu = useRef<HTMLDivElement>(null), [open, setOpen] = useState(false);
	return <>
		<button type="button" className="quiet" popoverTarget={id} aria-expanded={open} aria-label={t.more(of)} title={t.more(of)}><Icon name="dots" /></button>
		<div id={id} ref={menu} popover="auto" role="group" aria-label={of} className="ways" onToggle={(e) => setOpen(e.newState === "open")}>
			{ways.map((w) => <button key={w.says} type="button" onClick={() => { menu.current!.hidePopover(); w.does(); }}><Icon name={w.icon} />{w.says}</button>)}
		</div>
	</>;
}

/** Asked before a Bot goes. With a chief its whole team does, and all of them are named. */
export function Delete({ known, id, close }: { readonly known: Known; readonly id: string; readonly close: () => void }): ReactNode {
	const dialog = useRef<HTMLDialogElement>(null), [busy, setBusy] = useState(false), g = t.goes, bot = known.bots.find((b) => b.id === id), team = bot?.team === id ? inTeam(known, id) : undefined, name = team ? nameOf(team) : bot?.name ?? "";
	useEffect(() => { dialog.current!.showModal(); }, []);
	return (
		<dialog className="dlg ink" ref={dialog} onClose={close} aria-label={g.sure(name)}>
			<form onSubmit={(e) => e.preventDefault()}>
				<h2>{g.sure(name)}</h2><p>{team ? g.team(team.bots.map((b) => b.name)) : g.bot}</p>
				{busy && <p className="wrong" role="alert">{team ? g.teamBusy : g.busy}</p>}
				<footer><button type="button" className="btn" autoFocus onClick={close}>{t.cancel}</button><Do acc what={async () => { if ((await ask("dismiss", { bot: id })).ok) close(); else setBusy(true); }}>{g.do}</Do></footer>
			</form>
		</dialog>
	);
}

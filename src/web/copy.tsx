// The small button beside what was said, which copies all of it.
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "./icons.tsx";
import { t } from "./texts.ts";

/** How long it says that it has done so. */
const SEEN = 1_500;

/** `says`: as it was written, with its marks. */
export function Copy({ says }: { readonly says: string }): ReactNode {
	const [done, setDone] = useState(0), name = done ? t.copied : t.copy;
	useEffect(() => { if (!done) return; const over = setTimeout(() => setDone(0), SEEN); return () => clearTimeout(over); }, [done]);
	return <div className={done ? "copy done" : "copy"}><button type="button" aria-label={name} title={name} onClick={async () => { await navigator.clipboard.writeText(says); setDone((n) => n + 1); }}><Icon name={done ? "check" : "copy"} /></button></div>;
}

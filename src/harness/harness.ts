// Another program that can do a piece of work for a Bot: the person's own, as they installed it, with its own tools and
// their own sign-in. How one talks to it is its own file's business; nothing here is of one program's protocol.

/** On whose ground the work is done. `copy`: a copy made for this work. `own`: the Bot's folder. `theirs`: the person's files
 *  themselves, where every change is asked for. */
export type Ground = "copy" | "own" | "theirs";

export interface Job {
	readonly task: string;
	readonly folder: string;
	readonly ground: Ground;
	/** The session to go on with. Absent: a new one. */
	readonly session?: string | undefined;
	/** Not to be read: what is Oohki's. */
	readonly shut: readonly string[];
	/** Not to be changed: what the person has there themselves. */
	readonly fixed: readonly string[];
	/** To be changed too, beside its folder: where git keeps what is committed in a copy. `fixed` within it still holds. */
	readonly open: readonly string[];
	/** Told to it and to whatever it starts, beside what every program is told. */
	readonly env: Readonly<Record<string, string>>;
}

/** Something it may not do without the person. `run`: a command, `loose` when it is to run outside its sandbox,
 *  `net` when it is to have the internet in it. `change`: a file, with what goes and what comes. `reach`: a place in the internet. `other`: a tool of its own, by name. */
export interface Ask {
	readonly id: string;
	readonly kind: "run" | "change" | "reach" | "other";
	readonly what: string;
	readonly loose?: boolean;
	readonly net?: boolean;
	readonly before?: string;
	readonly after?: string;
	/** What it was given, when `what` does not say all. */
	readonly input?: string;
}
export interface Doing { readonly kind: "run" | "change" | "read" | "reach" | "think" | "help" | "other"; readonly what: string }
/** What it took by its own count, in tokens. `kept`: read again from the service's cache. */
export interface Used { readonly steps: number; readonly read: number; readonly kept: number; readonly written: number }

/** `lost`: there is no such session, so nothing of it can be gone on with. */
export interface End { readonly how: "done" | "stopped" | "failed" | "lost"; readonly says: string; readonly problem?: Trouble; readonly used: Used }
/** `message` is a plain sentence for the Bot; the page has its own words for the codes it knows. */
export interface Trouble { readonly code: "missing" | "signed_out" | "limit" | "ended" | "other"; readonly message: string }

export type Heard =
	/** How to go on with it later. Told before anything is done, so that it can be stored. */
	| { readonly type: "session"; readonly id: string }
	/** The process group it runs in. */
	| { readonly type: "process"; readonly id: number }
	| { readonly type: "doing"; readonly doing: Doing }
	| { readonly type: "asks"; readonly ask: Ask }
	/** It does not wait for this answer any more. */
	| { readonly type: "settled"; readonly id: string }
	/** The last thing heard. */
	| { readonly type: "end"; readonly end: End };

export interface Run {
	readonly answer: (ask: string, yes: boolean) => void;
	/** Ask it to stop; it ends as `stopped`. */
	readonly stop: () => void;
	/** End it now, and everything it started. Nothing more is heard. */
	readonly cut: () => Promise<void>;
}

export interface Harness {
	readonly id: string;
	readonly name: string;
	/** What in a repository makes it run something without asking. */
	readonly brings: readonly string[];
	/** Why it can be given nothing just now, if so. Costs nothing. */
	readonly trouble: () => Promise<Trouble | undefined>;
	readonly start: (job: Job, hear: (heard: Heard) => void) => Run;
	/** What the person types in a terminal, in the folder of the work, to go on with it themselves. */
	readonly byHand: (session: string) => string;
}

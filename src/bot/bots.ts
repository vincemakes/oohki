// The Bot layer: who does the lines, when a new stretch of the conversation begins, and what the page may ask.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { projectMessages, type ContentBlock, type Event, type ImageContentBlock } from "@vincemakes/kiso-core";
import { createAgent, estimateTokens, SessionStore, type AgentDefinition, type KisoExtension } from "@vincemakes/kiso-runtime";
import { createSessionService, type SessionService } from "@vincemakes/kiso-server";
import { canBox, runBoxed, type Boxed, type Ran } from "./box.ts";
import { allSaidAlone, hearing, saidAlone, type Heard } from "./chat.ts";
import { writeWhole } from "./files.ts";
import type { KeptList } from "./files.ts";
import { Going } from "./going.ts";
import { handTools, Reach } from "./hands.ts";
import { isLive, Lines, type Handed, type Line, type Page, type Post, type Problem, type Stretch } from "./lines.ts";
import { inShared, isShared, Memory, sentenceIn, showFact, type Fact } from "./memory.ts";
import { named, unnamed } from "./named.ts";
import { textOf } from "./documents.ts";
import { ROOM, whatWasDone } from "./did.ts";
import { isFile, Pictures, type Sent } from "./pictures.ts";
import { clock, day, LAST_TURNS, writePrompt } from "./prompt.ts";
import type { Passage } from "./recall.ts";
import { isNothing, Schedules, type Printed } from "./schedule.ts";
import { Team, type TeamOptions } from "./team.ts";
import { standardTools, type BotTool, type Others } from "./tools.ts";
import { apart, bring, brought, CUT_OFF, GONE, inStretch, INSTEAD, NOT_THERE, orCut, outcomeOf, passOn, readTurn, textIn, unsaid, type Shown, type Turn } from "./turns.ts";
import { siteOf, webTools, type FetchOptions } from "./web.ts";

export interface Bot {
	/** Also its folder's name. */
	readonly id: string;
	readonly name: string;
	readonly role: string;
	/** The chief whose team it is in: itself, when it is one. Absent: the first one's. */
	readonly team?: string | undefined;
}

/** How to reach a model: kiso's own words for it. `windowTokens`: how much the model takes in. */
export type Connection = Pick<AgentDefinition, "model" | "adapter" | "provider" | "apiKey" | "baseUrl" | "headers" | "promptCaching" | "reasoning"> & { readonly windowTokens: number; readonly program?: Program;
	/** Why a request was not even made, when whoever connects stands before the model. The log only knows a few reasons. */
	readonly trouble?: () => Problem | undefined };

/** Another program in the place of a model. It takes its own steps, and the adapter only tells of them, as calls of `tools`:
 *  so the log, the page, the cards and what happens after a crash are the same as with any model. */
export interface Program {
	/** What the calls it tells of mean. `given`: the tools a Bot has with a model. */
	readonly tools: (given: readonly BotTool[]) => readonly BotTool[];
	/** The run has ended, however it did. `cut`: Oohki ends too. Resolves when nothing of it is left. */
	readonly over: (cut?: boolean) => Promise<void>;
	/** Why the run could not go on, when the program knows it better than the log. */
	readonly trouble: () => Problem | undefined;
	/** Said while it is at work. It reads it by itself as soon as its step is done, which is where it comes into the log too. */
	readonly hear: (line: string, pictures: readonly ImageContentBlock[]) => Word;
	/** They wait for a word from it, and it is at something that takes long: that goes on without it. */
	readonly aside: () => void;
}
export interface Word {
	/** Then it is too late to take it back. */
	readonly isRead: () => boolean;
	/** It was given this and has not read it. */
	readonly waits: () => boolean;
	readonly takeBack: () => void;
}

/** Where such a program may go: where every Bot may. */
export interface Place {
	/** The Bot's own folder. */
	readonly own: string;
	/** Those it has together with others, and works in as in its own. */
	readonly shared: () => readonly string[];
	/** Shut, but for its own folder and what is opened: where the person's things and Oohki's are. */
	readonly shut: readonly string[];
	readonly opened: () => readonly string[];
	/** Whether something is in its own folder or in an opened one. */
	readonly reaches: (p: string) => boolean;
	/** Whether it is in one that it works in. */
	readonly works: (p: string) => boolean;
	/** Sites that commands may reach without asking, for what the Bot does now. */
	readonly sites: () => readonly string[];
	/** They have opened the whole web. */
	readonly web: () => boolean;
	/** Whether the log says that the person said yes to this very call. */
	readonly agreed: (session: string, call: string) => boolean;
	/** What was done so far for the line that the Bot is at, with what they said meanwhile, but for so many of the last words. */
	readonly did: (but: number) => string;
}

/** Of what was handed over: somebody is at it, or it goes on by itself; it is the person's turn; they have turned away from it; or it has ended, and how. */
export type Fate = "works" | "waits" | "rests" | "done" | "missed" | "stopped";

export interface BotsOptions {
	/** Everything lives in this folder. One process at a time. */
	readonly home: string;
	/** Asked when a stretch is opened. Throw a `NoModelError` when there is nothing to connect to yet. */
	readonly connect: (bot: Bot, stretch: Pick<Stretch, "id" | "at">) => Connection | Promise<Connection>;
	/** The person's home folder, when it is not the one of this account. */
	readonly person?: string;
	/** See `FetchOptions`. */
	readonly hosts?: FetchOptions["hosts"];
	/** Whether the person has opened the whole web to all Bots: then no site is asked for. */
	readonly web?: () => boolean;
	/** More tools than every Bot has. */
	readonly tools?: (bot: Bot) => readonly BotTool[];
	/** How they work together, and who is the first chief. Without it each works for the person only. */
	readonly team?: TeamOptions;
	/** Folders of the person's own node, for commands: the window's program is none. */
	readonly programs?: () => Promise<readonly string[]>;
	/** What else a Bot is told of how things stand, when a new stretch begins. */
	readonly there?: (bot: string) => readonly string[];
	/** Whether so much is taken that no further Bot should begin while another is at work. */
	readonly full?: () => boolean;
	readonly now?: () => number;
	readonly timeZone?: string;
	/** A new stretch begins after this long without a line, */
	readonly pauseMs?: number;
	/** or when the stretch has grown past this many tokens. */
	readonly roomTokens?: number;
	/** So long what the person wrote may wait for a step. */
	readonly heardMs?: number;
}

export class NoModelError extends Error {
	constructor(message = "No model is connected yet.") {
		super(message);
		this.name = "NoModelError";
	}
}

/** What is said to the model, not by the person, when a run that broke off is taken up again. */
/** After these a step is under way. */
const STEPS = new Set<Event["type"]>(["tool_call_end", "permission_requested", "tool_execution_started"]);
/** Said when a line is tried again that had failed. The line itself stands before it. */
export const GO_ON = "(From Oohki, not from the person: the connection broke before you had finished. Go on with their last line. What the steps above show as done is done.)";
const NOT_KNOWN = "Oohki went down during this step. It is not known whether it happened. Find out before you do it again; if you cannot find out, ask the person.";
const SWITCHED: Problem = { code: "switched", message: "Another model was chosen while this one did not answer." };
/** After a stop, a step has this long to end by itself. */
const TO_END = 1_000;
/** So long they wait for a step that the Bot is at before it reads what they wrote, or says something to it. */
const HEARD = 5_000;
/** With a goal that has a time: how long a card waits for an answer, */
const PATIENCE = 600_000;
/** and how long what could not go on waits until it is tried again, longer each time. A limit that does not say when it ends is not over in a minute. */
const WAITS = [1, 5, 15, 60].map((m) => m * 60_000), AT_LIMIT = [15, 30, 60].map((m) => m * 60_000);
/** Only the person can do something about these. */
const THEIRS = new Set(["no_model", "missing", "signed_out", "spent_month"]);
/** What only time brings is looked for this often. */
const BEAT = 30_000;

/** So many posts of the person's, and as many of the Bots', are looked at to tell a Bot what is new in the team chat. */
const UNREAD = 100;
/** What one reading of many lines has loaded so far, so that a stretch's file is read once and not once per line. */
type Logs = Map<string, readonly Event[]>;

const isId = (id: string): boolean => /^[a-z0-9][a-z0-9-]{0,39}$/.test(id);

export class Bots {
	readonly #home: string;
	readonly #options: BotsOptions;
	readonly #now: () => number;
	readonly #zone: string;
	readonly #lines: Lines;
	readonly #store: SessionStore;
	readonly #service: SessionService;
	readonly #bots = new Map<string, Bot>();
	/** By their chiefs, the first of them first. No team knows of what another does. */
	readonly #teams = new Map<string, Team>();
	/** What they do at a set time. */
	readonly times: Schedules;
	readonly #pictures: Pictures;
	readonly #memory = new Map<string, Memory>();
	readonly #reach = new Map<string, Reach>();
	readonly #sites = new Map<string, KeptList>();
	readonly #hands = new Map<string, readonly BotTool[]>();
	readonly #going = new Going();
	/** Bots at work now. */
	readonly #busy = new Map<string, Promise<void>>();
	/** Would be at work if there were room for it. */
	readonly #held = new Set<string>();
	readonly #watchers = new Set<(line: number) => void>();
	/** Which connection is the one of now, counted, and with which each session's agent was made. */
	#connection = 0;
	readonly #openedWith = new Map<string, number>();
	/** When a stretch was last told the time, if that was after its beginning. After a restart this is not known: then it is told again. */
	readonly #toldTime = new Map<string, number>();
	/** By session, where a program is in the place of a model. */
	readonly #programs = new Map<string, Program>();
	readonly #troubles = new Map<string, NonNullable<Connection["trouble"]>>();
	/** What each stretch that is open can call. */
	readonly #calls = new Map<string, ReadonlySet<string>>();
	/** Stretches whose model is being asked again, and why. */
	readonly #trying = new Map<string, string>();
	/** Lines the person stopped before there was a run to stop. */
	readonly #stops = new Set<number>();
	/** Lines that have ended do not change, so they are read once. */
	readonly #ended = new Map<number, Turn>();
	/** Since when a card waits, as far as was seen. */
	readonly #asked = new Map<string, number>();
	#beat: NodeJS.Timeout | undefined;
	#closing = false;

	constructor(options: BotsOptions) {
		this.#options = options;
		this.#home = options.home;
		this.#now = options.now ?? Date.now;
		this.#zone = options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
		fs.mkdirSync(path.join(this.#home, "bots"), { recursive: true });
		this.#pictures = new Pictures(this.#home);
		this.#lines = new Lines(path.join(this.#home, "oohki.sqlite"), options.team && { first: options.team.chief, of: (bot) => this.chiefOf(bot) });
		this.#store = new SessionStore(path.join(this.#home, "sessions"));
		this.#service = createSessionService({ store: this.#store, open: (id) => this.#open(id) });
		this.times = new Schedules({
			lines: this.#lines, now: this.#now, zone: this.#zone, turn: (line) => this.#turn(line), came: (line) => { this.#changed(line.id); this.#wake(line.bot); }, again: (bot) => this.#wake(bot), agreed: (session, call) => this.agreed(session, call), web: () => this.#web, goals: (bot) => this.#teams.get(bot)?.goals().filter((g) => g.state === "open"), print: canBox ? (bot, command, signal) => this.#print(bot, command, signal) : undefined,
			// Where it was set by itself, there it is shown how it stands; and of one that looks, where it was last heard of.
			changed: (s) => { const line = !s.own ? s.watch === null ? undefined : this.#lines.runsOf(s.id, 1)[0] : this.#lines.of(s.bot, { own: true }).filter((l) => s.step.startsWith(`${l.session}/`)).find((l) => this.#turn(l).steps.some((x) => x.execution === s.step)); if (line) this.#changed(line.id); if (s.goal !== null) this.#changed(this.#lines.goal(s.goal)!.line); },
		});
		if (options.team) this.#gather(options.team.chief);
		for (const id of fs.readdirSync(path.join(this.#home, "bots")).filter(isId)) {
			const file = path.join(this.#home, "bots", id, "bot.json");
			if (fs.existsSync(file)) this.#take({ ...JSON.parse(fs.readFileSync(file, "utf8")) as Omit<Bot, "id">, id });
		}
	}

	// ---- the teams ------------------------------------------------------------

	/** From now on this one is a chief. */
	#gather(chief: string): void {
		this.#teams.set(chief, new Team({ ...this.#options.team!, chief }, {
			home: this.#home, lines: this.#lines, now: this.#now, zone: this.#zone, times: this.times, bots: () => this.#of(chief), isOurs: (bot) => this.chiefOf(bot) === chief, chiefs: () => this.chiefs.filter((id) => id !== chief).map((id) => this.#bot(id)), first: () => this.#bot(this.#options.team!.chief), turn: (line) => this.#turn(line), changed: (line) => this.#changed(line), settled: () => this.#receipts(), agreed: (session, call) => this.agreed(session, call), web: () => this.#web,
			came: (line) => { this.#changed(line.id); this.#wake(line.bot); }, end: (line) => this.#end(line), file: (bot, given) => { const at = this.reaches(bot, given); return at && fs.statSync(at.full, { throwIfNoEntry: false })?.isFile() ? at.full : undefined; }, own: (bot) => this.filesOf(bot),
			folder: (bot, given) => { const r = this.#reachOf(bot), never = r.isMine(given) ? "It is one that you work in. Copy what the others need into the folder of the goal, once it is begun." : r.never(given); return never === undefined ? { full: r.full(given) } : { never }; },
		}));
	}
	/** Who leads each of them. */
	get chiefs(): string[] { return [...this.#teams.keys()]; }
	/** The first. */
	get team(): Team | undefined { return this.#teams.get(this.#options.team?.chief ?? ""); }
	/** Who leads the team that a Bot is in, or was in when it was let go. That chief may be gone as well. One that is there is never without. */
	chiefOf(bot: string): string { const here = this.#bots.get(bot), team = (here ?? this.#gone(bot))?.team; return team !== undefined && (!here || this.#teams.has(team)) ? team : this.#options.team?.chief ?? ""; }
	teamOf(bot: string): Team | undefined { return this.#teams.get(this.chiefOf(bot)); }
	/** The one that has a goal. */
	teamOn(goal: number): Team | undefined { const line = this.#lines.goal(goal)?.line; return line === undefined ? undefined : this.teamOf(this.#lines.get(line)!.bot); }
	/** Another chief, or another name for one or its team: what the others were told of whom there is does not hold any more. */
	chiefsChanged(id: string): void { for (const chief of this.chiefs) if (chief !== id) this.#lines.closeStretch(chief); }
	#of(chief: string): Bot[] { return this.list().filter((b) => this.chiefOf(b.id) === chief); }
	/** Where that stands which was handed over with a line, whose it is now, and in which line the last word on it is. Undefined: it is back with who gave it away. */
	fateOf(lineId: number): { readonly fate: Fate; readonly by: string; readonly line: number } | undefined {
		const line = this.#lines.get(lineId), { awaits, asks } = this.#options.team ?? {};
		if (!line?.handed) return undefined;
		const { lines, tasks, goals } = this.#lines.ledTo(line), open = goals.filter((g) => g.state === "open"), last = goals.at(-1), by = last ? this.#lines.get(last.line)!.bot : line.bot, ids = new Set(lines.map((l) => l.id)), live = lines.filter(isLive), away = lines.filter((l) => awaits?.(l.id));
		if (by === line.handed.by) return undefined;
		// Who has just ended the goal still has a word to say about that.
		const told = !open.length && last && last.state !== "stopped" ? this.#lines.atThen(by, last.endedAt!) : undefined, at = told ?? lines.findLast((l) => l.bot === by && !isLive(l)), said = { by, line: at?.readIn ?? at?.id ?? lineId };
		const goesOn = live.length > 0 || away.length > 0 || !!told && isLive(told) || tasks.some((x) => x.state === "open"), team = this.#teams.get(by);
		if (!open.length && !goesOn) { const how = last ? last.state : this.#turn(line).state; return { ...said, fate: how === "done" ? "done" : how === "missed" || how === "limit" ? "missed" : "stopped" }; }
		const wants = [...new Set(live.map((l) => l.bot))].some((b) => { const now = this.#lines.next(b); return !!now && ids.has(now.id) && (now.state === "failed" ? now.problem?.again === undefined : this.#turn(now).state === "waiting"); }) || away.some((l) => asks?.(l.id));
		return { ...said, fate: wants ? "waits" : goesOn || !team ? "works" : open.some((g) => team.rests(g) && !team.isAside(g)) ? "waits" : open.every((g) => team.isAside(g)) ? "rests" : "works" };
	}
	readonly #fates = new Map<number, Fate | undefined>();
	/** Who has handed something over sees where it stands, and has a line of it once it has ended. No model is asked for that, and it gives no say in it. */
	#receipts(): void {
		if (this.#closing) return;
		for (const chief of this.chiefs) for (const { id, handed } of this.#lines.noReceipt(chief)) {
			const fate = this.fateOf(id)?.fate, ended = fate === undefined || fate === "done" || fate === "missed" || fate === "stopped";
			if (!this.#fates.has(id) || this.#fates.get(id) !== fate) { this.#fates.set(id, fate); this.#changed(handed!.line!); }
			if (ended) { this.#fates.delete(id); this.#changed(this.#lines.receipt(chief, id, this.#now(), fate === "done" || fate === "missed").id); }
		}
	}
	#settle(): void { for (const team of this.#teams.values()) team.settle(); }

	// ---- the Bots -------------------------------------------------------------

	list(): Bot[] { return [...this.#bots.values()]; }

	create(bot: Bot): Bot {
		if (!isId(bot.id)) throw new Error(`"${bot.id}" cannot be a Bot's id: small letters, digits and dashes`);
		if (!this.isFree(bot.id)) throw new Error(`there is a Bot "${bot.id}" already, or there was`);
		const dir = path.join(this.#home, "bots", bot.id);
		fs.mkdirSync(dir, { recursive: true });
		const { id, name, role, team } = bot;
		writeWhole(path.join(dir, "bot.json"), `${JSON.stringify({ name, role, team }, null, "\t")}\n`);
		if (team === id) this.chiefsChanged(id);
		return this.#take({ id, name, role, team });
	}

	/** Another name or another role. The next line is answered by who it is then. */
	change(id: string, { name, role }: Pick<Bot, "name" | "role">): Bot {
		const { team } = this.#bot(id), bot = { id, name, role, team };
		writeWhole(path.join(this.#home, "bots", id, "bot.json"), `${JSON.stringify({ name, role, team }, null, "\t")}\n`);
		this.#bots.set(id, bot);
		this.#lines.closeStretch(id);
		if (this.#teams.has(id)) this.chiefsChanged(id);
		return bot;
	}

	/** Let a Bot go, and with a chief its whole team. Who went is returned: nobody while one of them is at work, or waits for another or for
	 *  the end of a goal, and never the first chief. Their folders are put aside and not deleted, and no id is given to another: the lines
	 *  said to them are still stored under it. */
	dismiss(id: string): readonly string[] {
		const leads = this.#teams.has(this.#bot(id).id), team = this.teamOf(id);
		// The chief last. Should Oohki go down in between, nobody is left without one.
		const its = leads ? [...this.#of(id).map((b) => b.id).filter((b) => b !== id), id] : [id];
		if (id === this.#options.team?.chief || its.some((b) => this.#busy.has(b) || team?.needs(b))) return [];
		fs.mkdirSync(path.join(this.#home, "dismissed"), { recursive: true });
		for (const bot of its) {
			this.times.leave(bot);
			fs.renameSync(path.join(this.#home, "bots", bot), path.join(this.#home, "dismissed", bot));
			for (const map of [this.#bots, this.#memory, this.#reach, this.#hands, this.#sites]) map.delete(bot);
		}
		if (this.#teams.delete(id)) this.chiefsChanged(id);
		return its;
	}

	/** Whether a new Bot may have this id. */
	isFree(id: string): boolean { return isId(id) && !this.#bots.has(id) && !fs.existsSync(path.join(this.#home, "dismissed", id)); }

	#take(bot: Bot): Bot {
		this.#bots.set(bot.id, bot);
		if (bot.team === bot.id && this.#options.team && !this.#teams.has(bot.id)) this.#gather(bot.id);
		const dir = path.join(this.#home, "bots", bot.id), reach = new Reach({ dir, oohki: this.#home, person: this.#options.person ?? os.homedir(), shared: () => this.teamOf(bot.id)?.shared(bot.id) ?? [], lent: () => [...(this.teamOf(bot.id)?.folders(bot.id) ?? []), this.#pictures.folder(this.chiefOf(bot.id) || bot.id)] });
		this.#memory.set(bot.id, new Memory(dir, this.#home));
		this.#reach.set(bot.id, reach);
		const web = webTools({ dir, said: () => [...this.#lines.of(bot.id).map((l) => theirs(l).text), ...this.times.agreedTo(bot.id)], open: () => this.#lentSites(bot.id), all: () => this.#web, hosts: this.#options.hosts });
		this.#sites.set(bot.id, web.sites);
		this.#hands.set(bot.id, [...handTools(reach, this.#scratch(bot.id), this.#going, (session, call) => this.agreed(session, call), () => this.#web, this.#options.programs), ...web.tools]);
		return bot;
	}

	#scratch(id: string): string { return path.join(fs.realpathSync(this.#home), "scratch", id); }

	#bot(id: string): Bot {
		const bot = this.#bots.get(id);
		if (!bot) throw new Error(`there is no Bot "${id}"`);
		return bot;
	}

	// ---- what the person does -------------------------------------------------

	/** Take up what was left when Oohki last ended. */
	start(): void { for (const id of this.#bots.keys()) { const line = this.#lines.next(id); if (line) this.#noteRead(line); } this.#settle(); for (const id of this.#bots.keys()) this.#wake(id); this.times.look(); this.#beat ??= setInterval(() => this.look(), BEAT).unref(); }

	/** What only time brings: a goal's time is over, something is tried again, a card is not answered, others have waited long enough. */
	look(): void {
		if (this.#closing) return;
		this.#settle();
		const now = this.#now(), open = new Set<string>();
		for (const id of this.#bots.keys()) {
			const line = this.#lines.next(id);
			if (line?.state === "failed" && line.problem?.again !== undefined && line.problem.again <= now) this.#wake(id);
			if (!line?.session || !this.teamOf(id)?.alone(line)) continue;
			for (const { card } of this.#turn(line).steps) if (card) {
				open.add(card);
				const since = this.#asked.get(card) ?? now;
				this.#asked.set(card, since);
				if (now - since >= PATIENCE) void this.#decide(id, card, false, NOT_THERE).catch(() => { /* it is answered, or asked again */ });
			}
		}
		for (const card of this.#asked.keys()) if (!open.has(card)) this.#asked.delete(card);
	}

	/** Files that are to be sent to this Bot, or in the chat of this chief's team, with what they say. */
	read(botId: string, files: readonly Sent[]): Promise<Sent[]> { return Promise.all(files.map(async (f) => ({ ...f, text: await textOf(f.name, f.bytes, this.boxOf(botId)) }))); }
	/** The line is on disk when this returns, and so is what was sent with it; it is done when its turn comes. */
	say(botId: string, text: string, pictures: readonly Uint8Array[] = [], files: readonly Sent[] = []): number {
		const bot = this.#bot(botId);
		if (this.#closing) throw new Error("Oohki is closing.");
		const sent = this.#pictures.keep(this.chiefOf(bot.id) || bot.id, pictures, files), { id } = this.#lines.add(bot.id, wordsOf(text, sent), this.#now(), sent, this.teamOf(bot.id)?.isAt(bot.id));
		this.#changed(id);
		this.#bring(bot.id);
		// Who directs it hears of it too: now, if at work, or else with its next line. It is not called for that.
		if (this.#lines.get(id)!.toldIn !== null) this.#bring(this.chiefOf(bot.id));
		this.#wake(bot.id);
		return id;
	}

	/** Say something in a team's chat: to whom of them it names, or else to the chief. `goal`: it is asked for that one of theirs. Those
	 *  who are not in on it, and all when it has ended meanwhile, are asked all the same. `chief`: whose team, if not the first. */
	post(text: string, goal?: number, chief = this.#options.team?.chief ?? "", pictures: readonly Uint8Array[] = [], files: readonly Sent[] = []): number[] {
		const team = this.#teams.get(chief);
		if (!team) throw new Error("These Bots have no team chat.");
		if (this.#closing) throw new Error("Oohki is closing.");
		const sent = this.#pictures.keep(chief, pictures, files), line = wordsOf(text, sent), to = named(line, this.#of(chief).sort((a, b) => Number(b.id === chief) - Number(a.id === chief)));
		const title = unnamed(line, to).replace(/\s+/g, " ").trim() || line.trim();
		const lines = this.#lines.say(to.length ? to.map((b) => b.id) : [chief], line, this.#now(), goal !== undefined && team.goals().some((g) => g.id === goal && g.state === "open") ? { id: goal, chief, title: title.length > 80 ? `${title.slice(0, 79)}\u2026` : title } : undefined, sent);
		for (const l of lines) { this.#changed(l.id); this.#bring(l.bot); this.#wake(l.bot); }
		return lines.map((l) => l.id);
	}
	/** The person answers a question that was put to them, there and not in the conversation. Whoever leads its goal hears it as a line of theirs. */
	reply(question: number, text: string): number | undefined {
		const q = this.#lines.question(question), bot = q && this.#lines.get(this.#lines.goal(q.goal)!.line)!.bot;
		if (this.#closing) throw new Error("Oohki is closing.");
		if (bot === undefined || !this.#bots.has(bot)) return undefined;
		const { id } = this.#lines.reply(question, bot, wordsOf(text, []), this.#now());
		this.#changed(id);
		this.#bring(bot);
		this.#wake(bot);
		return id;
	}
	/** As it is put to them now. */
	question(id: number): string | undefined { return this.#lines.question(id)?.ask; }
	/** What the chief has taken as their answer was none. */
	reopen(question: number): boolean {
		const q = this.#lines.question(question);
		if (!q || this.#lines.goal(q.goal)!.state !== "open" || !this.#lines.reopen(question)) return false;
		this.#changed(this.#lines.get(q.line!)!.readIn ?? q.line!);
		return true;
	}
	/** Of a line of the person's: the question it answers, and those that the chief has seen answered in it. `open`: it can still be taken back. */
	answers(lineId: number): { readonly question?: string; readonly settled?: readonly { readonly id: number; readonly ask: string; readonly answer: string; readonly open: boolean }[] } {
		const question = this.#lines.get(lineId)?.question, settled = this.#lines.settledIn(lineId).map((q) => ({ id: q.id, ask: q.ask, answer: q.answer!, open: this.#lines.goal(q.goal)!.state === "open" }));
		return { ...(question ? { question } : {}), ...(settled.length ? { settled } : {}) };
	}
	/** What is in a team's chat, oldest first. */
	posts(page?: Page): Post[] { return this.#lines.posts(page); }
	/** The lines that one post was, and whose they are. None when all were taken back. */
	saidAt(post: number): { readonly line: number; readonly bot: string; readonly text: string; readonly pictures: readonly string[]; readonly goal: number | null }[] { return this.#lines.linesAt(post).map((l) => ({ line: l.id, bot: l.bot, text: l.text, pictures: l.pictures, goal: l.from.goal })); }
	/** The pictures and files that were sent with a line, by their names, */
	picturesOf(lineId: number): readonly string[] { return this.#lines.get(lineId)?.pictures ?? []; }
	/** and one of them as an address that has all of it. */
	picture(name: string): { readonly file: string; readonly type: string } | undefined { return this.#pictures.shown(name); }
	/** Where a file is that they sent. */
	fileSent(name: string): string | undefined { return this.#pictures.file(name); }
	/** What another chief handed over with a line, */
	handed(lineId: number): Handed | undefined { return this.#lines.get(lineId)?.handed ?? undefined; }
	/** and where it went from a step. */
	handedIn(step: string): { readonly bot: string; readonly line: number } | undefined { const l = this.#lines.handedIn(step); return l && { bot: l.bot, line: l.id }; }
	/** Who got the goal of a task, when that is how it ended for who had it. */
	handedFrom(task: number): string | undefined { const t = this.#lines.task(task); return t && this.#lines.handedFrom(t)?.bot; }
	/** What a line was in the team chat, if it was said there, and its answer. */
	postsOf(lineId: number): Post[] { return this.#lines.postsOf(lineId); }
	/** Whether what a line comes to is seen in the team chat: it was said there, comes of something said there, or is a task. */
	inChat(lineId: number): boolean { const l = this.#lines.get(lineId); return !!l && (!this.#lines.isAnswer(l) || this.#lines.inChat(l)); }
	/** Also of one that was let go: what it said is still there. */
	nameOf(botId: string): string {
		return (this.#bots.get(botId) ?? this.#gone(botId))?.name ?? botId;
	}
	#gone(id: string): Omit<Bot, "id"> | undefined {
		const file = path.join(this.#home, "dismissed", id, "bot.json");
		return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as Omit<Bot, "id"> : undefined;
	}

	/** The line a Bot is on. */
	lineOf(botId: string): number | undefined { return this.#lines.next(this.#bot(botId).id)?.id; }

	/** Something happened that the Bot has to hear of. `news`: a name for it; told again under the same one, it is not said twice.
	 *  `of`: the line it came from. What that belonged to, this belongs to; and when that is over, nobody has to hear of it. */
	tell(botId: string, news: string, text: string, of?: number): void {
		const from = of === undefined ? undefined : this.#lines.get(of);
		if (from && this.teamOf(from.bot)?.over(from)) return;
		const line = this.#lines.addNews(this.#bot(botId).id, news, text, this.#now(), from && { ...from.from, root: from.from.root ?? from.id });
		if (!line) return;
		this.#changed(line.id);
		this.#wake(botId);
	}

	/** Answer the card the Bot waits for. False: that card is not open any more. */
	async answer(botId: string, card: string, yes: boolean): Promise<boolean> { return this.#decide(botId, card, yes, "The person said no."); }
	async #decide(botId: string, card: string, yes: boolean, why: string): Promise<boolean> {
		const line = this.#lines.next(this.#bot(botId).id);
		const open = line?.session ? (await this.#service.pendingApprovals(line.session)).find((c) => inStretch(line.session!, c.decisionId) === card) : undefined;
		if (!line?.session || !open) return false;
		const { needsResume, verdict } = await this.#service.approve(line.session, open.decisionId, yes, yes ? undefined : why);
		if (verdict === "approved") {
			this.#toolsOf(this.#bot(botId)).find((b) => b.tool.name === open.name)?.agreed?.(open.input as Input);
			for (const c of await this.#service.pendingApprovals(line.session)) await this.#covered(botId, line.session, c);
		}
		if (needsResume) this.#wake(botId);
		this.#changed(line.id);
		return verdict === (yes ? "approved" : "denied");
	}

	get #web(): boolean { return this.#options.web?.() ?? false; }
	/** They have opened the whole web: what waits for a site, and for nothing else, goes on. */
	async webOpened(): Promise<void> {
		for (const { id } of this.list()) {
			const line = this.#lines.next(id), session = line?.session;
			if (!session) continue;
			let more = false;
			for (const { name, input, callId, decisionId } of await this.#service.pendingApprovals(session)) {
				const given = input as Input;
				if (name === "run" ? given["network"] !== true : name === "reach" ? siteOf(`https://${String(given["host"])}`) === undefined : name !== "read_page") continue;
				const tool = this.#toolsOf(this.#bot(id)).find((b) => b.tool.name === name);
				if (name === "reach" || await tool?.asks?.(given, session, callId) === false) more = (await this.#service.approve(session, decisionId, true)).needsResume || more;
			}
			if (more) this.#wake(id);
			this.#changed(line.id);
		}
	}

	/** Several files of one folder, asked for at once: kiso puts one card after the other, and the first yes was for all of them. */
	async #covered(botId: string, session: string, card: { readonly name: string; readonly input: unknown; readonly callId: string; readonly decisionId: string }): Promise<void> {
		const tool = this.#toolsOf(this.#bot(botId)).find((b) => b.tool.name === card.name);
		if (tool?.agreed && await tool.asks?.(card.input as Input, session, card.callId) === false) await this.#service.approve(session, card.decisionId, true);
	}

	/** Stop the line the Bot is on, and only that one: the lines behind it are done next. */
	async stop(botId: string, lineId: number): Promise<boolean> {
		const line = this.#lines.next(this.#bot(botId).id);
		if (line?.id !== lineId) return false;
		// It was begun before Oohki was started anew, and waits for room: there is no run to stop.
		if (!this.#busy.has(botId)) { if (line.state !== "working") return false; this.#leave(lineId); this.teamOf(botId)?.settle(); this.#wake(botId); return true; }
		this.#stops.add(lineId);
		if (line.session) await this.#service.abort(line.session, { force: true });
		return true;
	}

	/** Take back a line that has not begun or could not go on. */
	drop(lineId: number): boolean {
		const line = this.#lines.get(lineId);
		// What Oohki told did happen. A task can be taken back like a line of the person's own.
		if (!line || (line.news !== null && !/^(task|time) /.test(line.news)) || !(line.state === "queued" || line.state === "failed")) return false;
		if (this.#busy.has(line.bot) && this.#lines.next(line.bot)?.id === lineId || !this.#fetchBack(line)) return false;
		const with_ = this.#lines.readIn(lineId);
		this.#takeBack(line);
		const team = this.teamOf(line.bot);
		for (const l of [line, ...with_]) team?.forget(l.id);
		team?.settle();
		this.#bring(line.bot);
		return true;
	}
	/** A line that nobody wants the end of any more. */
	#end(line: Line): void {
		// It ends with the one it was read in.
		if (line.state === "read" || !this.#fetchBack(line)) return;
		if (this.#busy.has(line.bot) && this.#lines.next(line.bot)?.id === line.id) void this.stop(line.bot, line.id).catch(() => {}); else { this.#leave(line.id); this.#bring(line.bot); this.#wake(line.bot); }
	}
	/** It ends without a run. What was done of it stays to be seen; if it had not begun, there is nothing to see. */
	#leave(lineId: number): void {
		const { bot, session, after } = this.#lines.get(lineId)!, with_ = this.#lines.readIn(lineId);
		if (session) { this.#lines.leave(lineId, this.#service.events(session).at(-1)?.seq ?? after!, this.#now()); this.#lines.closeStretch(bot); } else this.#lines.drop(lineId);
		for (const l of [lineId, ...with_.map((w) => w.id)]) this.#changed(l);
	}
	#takeBack(line: Line): void {
		const with_ = this.#lines.readIn(line.id);
		// What was kept because of it goes with it, the last change first.
		for (const s of this.#turn(line).steps.toReversed()) if (s.execution) this.undoMemory(s.execution);
		this.#lines.drop(line.id);
		this.#keepBack(line.id);
		// Its beginning is in this stretch's log; the next line must not be answered as if it had been said.
		if (line.session) this.#lines.closeStretch(line.bot);
		for (const l of [line, ...with_]) this.#changed(l.id);
		this.#wake(line.bot);
	}

	// ---- what is said while a Bot is at work --------------------------------------

	/** The lines that the runs under way are to read, by their numbers: kiso's name for each, and the same word at the program that
	 *  does the work, if one does. They are still queued: only the log says that one was read. */
	readonly #brought = new Map<number, { readonly name: string; readonly word?: Word | undefined }>();
	/** What was said to a Bot alone and who directs it, `to`, is to read. */
	readonly #passed = new Map<number, { readonly to: string; readonly name: string; readonly word?: Word | undefined }>();
	/** Of these, what the person wrote to it: no card stands before that is read. A program reads later than the log has it. */
	readonly #ahead = new Map<number, { readonly bot: string; readonly waits: () => boolean }>();
	/** What the person says while a step is done is read right after it, and the Bot goes on with both. Only while there is one: a
	 *  Bot that is about to answer does so, and what they said is the next line, with an answer of its own. */
	#bring(bot: string): void {
		const line = this.#lines.next(bot);
		if (!line?.session || this.#closing || !this.#busy.has(bot) || this.#stops.has(line.id)) return;
		const all = this.#lines.unread(bot), more = all.filter((l) => !this.#brought.has(l.id) && this.#belongs(l, line));
		const { steps, meanwhile } = this.#turn(line), amid = steps.some((s) => s.state === "running" || s.state === "waiting");
		if (amid) this.#passOn(line);
		// Put down for something they wrote, and Oohki went down before that was read: the Bot has only been told to read it.
		if (!more.length || !amid && !(steps.at(-1)?.instead && !meanwhile?.some((m) => m.steps === steps.length))) return;
		let heard = Math.max(line.heard ?? this.#lines.heardBy(bot, line.id), ...this.#lines.readIn(line.id).map((l) => l.heard ?? 0), ...all.map((l) => this.#brought.has(l.id) ? l.post ?? 0 : 0));
		for (const l of more) {
			const where = l.post !== null ? `in the team chat${this.#toOthers(l)}, ` : this.#lines.isAnswer(line) ? "" : "to you alone, ", news = [this.#about(l), this.#pictures.told(l.pictures), l.post === null ? "" : this.#unheard(bot, heard, l.post - 1)].filter(Boolean).join("\n");
			// There is no run, or it has just ended: then it waits like any other.
			const words = bring(l, clock(l.at, this.#zone), where, news), pictures = this.#pictures.given(l.pictures);
			let word: Word | undefined;
			try { const name = this.#service.steer(line.session, [...pictures, ...words]).line; word = this.#programs.get(line.session)?.hear(textIn(words), pictures); this.#brought.set(l.id, { name, word }); } catch { return; }
			// What answers a question of the chief's is not said instead of a yes.
			if (l.question === null) this.#ahead.set(l.id, { bot, waits: () => this.#brought.has(l.id) || !!word?.waits() });
			heard = l.post ?? heard;
			this.#changed(l.id);
		}
		this.#going.leave(line.session, true);
		this.#hurry(line);
		void this.#putDown(line).catch(() => { /* the card stays */ });
	}
	/** When the Bot is made to leave what it is at, by the line it is at. */
	readonly #hurried = new Map<number, NodeJS.Timeout>();
	/** Nobody who wrote is kept waiting by a step: until the Bot has said something to them, one that takes longer goes on without it.
	 *  What is over sooner is waited for. Whether they still wait, the log says. */
	#hurry(line: Line): void {
		clearTimeout(this.#hurried.get(line.id));
		this.#hurried.set(line.id, setTimeout(() => {
			if (this.#closing) return;
			const { steps, meanwhile = [] } = this.#turn(line), unread = this.#lines.unread(line.bot).some((l) => this.#brought.has(l.id)), last = meanwhile.at(-1);
			if (!steps.some((s) => s.state === "running") || !unread && (!last || last.answer !== undefined)) return;
			const program = this.#programs.get(line.session!);
			if (program) program.aside(); else this.#going.leave(line.session!);
		}, this.#options.heardMs ?? HEARD).unref());
	}
	/** What the person has said to Bots of this one's alone, and it has not heard. */
	#saidAlone(chief: string): Heard[] { return this.chiefOf(chief) !== chief ? [] : this.#lines.unheardOf(this.#of(chief).map((b) => b.id)).map((l) => this.#alone(l)); }
	#alone({ id, bot, at, text, pictures, question }: Line): Heard { const name = this.nameOf(bot); return { id, at, byPerson: true, who: `to ${name}`, text: this.#inFull(text, pictures, question), line: id, in: name }; }
	/** It reads that after the step it is at, and has nobody to answer for it. What is done at a set time is not about it. */
	#passOn({ bot, session, news }: Line): void {
		if (!this.times.run(news ?? undefined)) for (const h of this.#saidAlone(bot)) if (!this.#passed.has(h.id)) {
			const words = passOn(h.id, saidAlone(h, this.#zone));
			try { const { line: name } = this.#service.steer(session!, words); this.#passed.set(h.id, { to: bot, name, word: this.#programs.get(session!)?.hear(textIn(words), []) }); } catch { return; }
		}
	}
	/** Whoever writes is not kept waiting by a card: it goes, nothing is done, and the Bot reads both together. The words are brought
	 *  first, so wherever Oohki goes down, the card still stands or the words are still to be read. */
	async #putDown({ bot, session }: Line): Promise<void> {
		if (![...this.#ahead.values()].some((w) => w.bot === bot && w.waits())) return;
		// What is gone cannot be asked for again: that is no card put down for what they wrote.
		await this.#settleGone(session!);
		for (const c of await this.#service.pendingApprovals(session!)) { await this.#covered(bot, session!, c); await this.#decide(bot, inStretch(session!, c.decisionId), false, INSTEAD); }
	}
	/** What is asked in one place is not answered in the other, and what is for one goal is not done in another. In a task they may
	 *  put in a word from anywhere. What is done at a set time is no conversation: its answer may be that there is nothing to tell. */
	#belongs(l: Line, line: Line): boolean {
		return !this.times.run(line.news ?? undefined) && (l.from.goal === null || l.from.goal === line.from.goal) && (!this.#lines.isAnswer(line) || this.#lines.inChat(l) === this.#lines.inChat(line));
	}
	/** Noted from the log, as often as one likes. */
	#noteRead(line: Line): void {
		if (!line.session) return;
		for (const e of this.#service.events(line.session, line.after!)) if (e.type === "user_input") for (const { line: id, said, passed } of brought(e.content)) if (passed) { this.#lines.heardIn(id, line.id); this.#passed.delete(id); } else if (this.#lines.read(id, line, said)) { this.#brought.delete(id); this.#changed(id); }
		this.#noteAnswers(line);
	}
	/** What was said in the team chat is answered there before the work is done. What was read together has one answer. As often as one likes, too. */
	#noteAnswers(line: Line): void {
		const inChat = new Set(this.#lines.readIn(line.id).flatMap((l) => l.post === null ? [] : [l.id]));
		if (!inChat.size) return;
		const said = new Map((this.#turn(line).meanwhile ?? []).flatMap((m) => m.answer !== undefined && inChat.has(m.line) ? [[m.answer, m.line] as const] : []));
		for (const id of said.values()) this.#lines.answeredAtOnce(id, this.#now());
	}
	/** What came of a line: when it was read while the Bot was at another, what was said to it then. Undefined: it was taken back. */
	answerOf(lineId: number, logs: Logs = new Map()): string | undefined {
		const line = this.#lines.get(lineId), of = line?.readIn == null ? line : this.#lines.get(line.readIn);
		if (!line || !of || line.state === "dropped") return undefined;
		const { reply, steps, meanwhile } = this.#turn(of, logs), at = meanwhile?.find((m) => m.line === lineId)?.answer;
		return at === undefined ? reply : steps.find((s) => s.id === at)!.before;
	}
	/** Before it is taken back. False: it has been read, or is being read. */
	#fetchBack({ id, bot }: Line): boolean {
		const given = this.#brought.get(id), session = this.#lines.next(bot)?.session;
		if (!given || !session) return true;
		if (given.word?.isRead()) return false;
		const { runId, count } = this.#service.retract(session, given.name);
		if (runId !== null && !count) return false;
		// Those after it were told less of the team chat, because this one told it. They are brought again.
		this.#service.retract(session);
		for (const l of this.#lines.unread(bot)) { this.#brought.get(l.id)?.word?.takeBack(); this.#brought.delete(l.id); }
		for (const [id, w] of this.#passed) if (w.to === bot) { w.word?.takeBack(); this.#passed.delete(id); }
		return true;
	}
	/** Who directs its Bot does not hear of it any more, unless it is too late. */
	#keepBack(id: number): void {
		const given = this.#passed.get(id), session = given && this.#lines.next(given.to)?.session;
		if (session) this.#service.retract(session, given.name);
		given?.word?.takeBack(); this.#passed.delete(id);
	}

	/** Try again what could not go on. */
	retry(botId: string): void { this.#wake(this.#bot(botId).id); }

	/** The connection changed: every stretch is opened anew with it, what had failed is tried again, and nobody waits for a
	 *  model that does not answer and is no longer wanted. A program knows only what it was told itself, so with `anew` the
	 *  next line begins a stretch. */
	reconnected(anew: readonly string[] = []): void {
		this.#connection++;
		for (const id of anew) this.#lines.closeStretch(this.#bot(id).id);
		for (const id of this.#bots.keys()) {
			const line = this.#lines.next(id);
			if (line?.session && this.#trying.has(line.session)) {
				// Noted first: a run cut off like this has failed. Without the note it would read as stopped by the person.
				this.#lines.fail(line.id, SWITCHED);
				void this.#service.abort(line.session, { force: true });
			}
			this.#wake(id);
		}
	}

	// ---- what the page sees ---------------------------------------------------

	/** `receipts`: with the lines that nobody was asked to do. */
	turns(botId: string, page: { readonly before?: number | undefined; readonly limit?: number | undefined; readonly receipts?: boolean } = {}): Turn[] {
		const logs: Logs = new Map();
		return this.#lines.of(this.#bot(botId).id, { ...page, own: true }).map((l) => this.#turn(l, logs));
	}

	/** Undefined when the line was taken back. */
	turn(lineId: number): Turn | undefined {
		const line = this.#lines.get(lineId);
		return line && line.state !== "dropped" ? this.#turn(line) : undefined;
	}

	botOf(lineId: number): string | undefined { return this.#lines.get(lineId)?.bot; }

	facts(botId: string): Fact[] { return this.#memoryOf(botId).facts(); }
	fact(botId: string, n: number): Fact | undefined { return this.#memoryOf(botId).find(n)?.fact; }

	/** A number for a fact of this Bot, or for one that all of them know. */
	#nextFact(bot: string, all: boolean): number { return all ? inShared(this.#lines.number("fact of all")) : this.#lines.number(`fact of ${bot}`); }
	/** These are others now: whoever was told them is told anew with its next line. `but`: it has seen it come about. */
	#toldAnew(bot: string, facts: readonly number[], but?: string): void { for (const id of facts.some(isShared) ? this.#bots.keys() : [bot]) if (id !== but) this.#lines.closeStretch(id); }

	/** The person changes themselves what is kept. Words they write there are theirs like any they say: they take the place of the old
	 *  ones. `all`: from now on all Bots know it, or only this one; as it was if left out. */
	correct(botId: string, n: number, { quote, note, all = isShared(n) }: { readonly quote: string; readonly note?: string | undefined; readonly all?: boolean | undefined }): boolean {
		const memory = this.#memoryOf(botId), facts = memory.facts(), old = facts.find((f) => f.n === n), one = (s = "") => s.replace(/\s+/g, " ").trim(), words = one(quote), meant = one(note) || undefined;
		if (!old || !words) return false;
		const same = one(old.quote) === words && old.note === meant;
		if (same && isShared(n) === all) return true;
		const next = this.#nextFact(botId, all);
		// The new one first, as when a Bot does it: one too many for a moment, never one too few. What only moves was said when it was said.
		if (!facts.some((f) => f.n !== n && isShared(f.n) === all && f.quote === words && f.note === meant)) memory.keep(same ? { ...old, n: next } : { n: next, said: day(this.#now(), this.#zone), quote: words, note: meant });
		memory.remove(n);
		this.#toldAnew(botId, [n, next]);
		return true;
	}
	/** They take one back, */
	forget(botId: string, n: number): boolean { const ok = this.#memoryOf(botId).remove(n); if (ok) this.#toldAnew(botId, [n]); return ok; }
	/** and want it again. */
	restore(botId: string, n: number): boolean { const ok = this.#memoryOf(botId).restore(n); if (ok) this.#toldAnew(botId, [n]); return ok; }

	/** What a step changed in memory. `undoable`: it is still as the step left it. What was changed again since is undone from
	 *  the newest change backwards, or two facts that exclude each other would both hold. */
	memoryChange(execution: string): { readonly added?: Fact; readonly removed: readonly Fact[]; readonly undone: boolean; readonly undoable: boolean } | undefined {
		const c = this.#lines.change(execution);
		if (!c) return undefined;
		const memory = this.#memoryOf(c.bot), added = c.added === null ? undefined : memory.find(c.added), removed = c.removed.flatMap((n) => memory.find(n) ?? []);
		return { ...(added ? { added: added.fact } : {}), removed: removed.map((r) => r.fact), undone: c.undone, undoable: !c.undone && (c.added === null ? removed.some((r) => !r.holds) : added?.holds === true) };
	}

	undoMemory(execution: string): boolean {
		const c = this.#lines.change(execution);
		if (!c || !this.memoryChange(execution)!.undoable) return false;
		const memory = this.#memoryOf(c.bot);
		// If this stops half-way, both hold and it can be undone once more.
		for (const n of c.removed) memory.restore(n);
		if (c.added !== null) memory.remove(c.added);
		this.#lines.undo(execution);
		// The stretch under way was told otherwise; the next line begins one that is told right.
		this.#toldAnew(c.bot, [...c.removed, c.added ?? 0]);
		return true;
	}

	/** The Bot's own folder. */
	filesOf(botId: string): string { return this.#reachOf(botId).own; }
	/** The person's folders it may look into. */
	opened(botId: string): string[] { return this.#reachOf(botId).opened(); }
	closeFolder(botId: string, folder: string): boolean { return this.#reachOf(botId).close(folder); }
	/** Sites it may read any page of, also at an address it made up. */
	sites(botId: string): string[] { return this.#sites.get(this.#bot(botId).id)!.all(); }
	closeSite(botId: string, site: string): boolean { return this.#sites.get(this.#bot(botId).id)!.remove(site); }

	/** Whether the person has said yes to this very call. The log says so, also after a crash. */
	agreed(session: string, call: string): boolean {
		const events = this.#service.events(session), from = events.findLastIndex((e) => e.type === "tool_call_end" && e.callId === call), asked = events.slice(from + 1).find((e) => e.type === "permission_requested" && e.callId === call);
		return from >= 0 && asked?.type === "permission_requested" && events.some((e) => e.type === "permission_decided" && e.decisionId === asked.decisionId && e.decision === "approved");
	}
	/** Where a path leads, and the folder that makes it reachable for this Bot: one it works in as it likes, or one that is opened to it. */
	reaches(botId: string, given: string): { readonly full: string; readonly by: string; readonly own: boolean } | undefined {
		const r = this.#reachOf(botId), by = r.root(given);
		return by === undefined ? undefined : { full: r.full(given), by, own: r.mine().includes(by) };
	}
	placeOf(botId: string): Place { const r = this.#reachOf(botId); return { own: r.own, shared: () => r.mine().slice(1), shut: r.shut, opened: () => r.look(), sites: () => this.#lentSites(botId), web: () => this.#web, reaches: (p) => r.root(p) !== undefined, works: (p) => r.mine().includes(r.root(p) ?? ""), agreed: (session, call) => this.agreed(session, call), did: (but) => { const line = this.#lines.next(botId); if (!line) return ""; const { meanwhile = [], ...turn } = this.#turn(line); return this.#did(botId, [{ ...turn, meanwhile: meanwhile.slice(0, meanwhile.length - but) }]).get(line.id)!; } }; }
	/** The box of its commands: what is its own and its goal's, a look at what is opened, and nothing else. */
	boxOf(botId: string): Boxed { const r = this.#reachOf(botId); return { own: r.mine(), look: r.look(), change: [], shut: r.shut, network: false, person: r.person, scratch: this.#scratch(botId), programs: this.#options.programs }; }
	/** A command of the Bot's that serves a page on this computer, in the Bot's box, until the signal. */
	serve(botId: string, command: string, { port, signal, heard }: { readonly port: number; readonly signal: AbortSignal; readonly heard: (text: string) => void }): Promise<Ran> {
		return runBoxed(command, { ...this.boxOf(botId), port, seconds: 86_400, signal, heard });
	}
	/** What a command of the Bot's prints that is watched. It has the internet, and it does not see where the Bot works: a script in
	 *  there could be another one by the next time, and the person has agreed to what stood on the card. */
	async #print(botId: string, command: string, signal: AbortSignal): Promise<Printed> {
		const seconds = 60, { output, end, lost } = await runBoxed(command, { ...this.boxOf(botId), own: [], scratch: this.#scratch(".watch"), network: true, seconds, signal });
		return end === 0 && lost === undefined ? { saw: output } : { why: [lost ?? (end === "time" ? `It took longer than ${seconds} seconds.` : typeof end === "number" ? `It ended with ${end}.` : "It did not end by itself."), output.slice(-1_000)].filter(Boolean).join("\n") };
	}
	/** A path as the Bot gave it, and as the person would write it; and the folder it is in, or is. */
	place(botId: string, given: string): { readonly full: string; readonly shown: string; readonly folder: string } { const r = this.#reachOf(botId); return { full: r.full(given), shown: r.shown(given), folder: r.shown(r.folder(given)) }; }

	/** Told the number of every line that changed. Returns how to stop being told. */
	watch(watcher: (line: number) => void): () => void {
		this.#watchers.add(watcher);
		return () => { this.#watchers.delete(watcher); };
	}

	/** Resolves when no Bot is at work. A Bot that waits for the person is at work. */
	async quiet(): Promise<void> { while (this.#busy.size) await Promise.all(this.#busy.values()); }

	/** Let running tools end (up to `graceMs`), then let go of the files. Whatever was cut is taken up by the next `start`. */
	async close(graceMs = 3_000): Promise<void> {
		if (this.#closing) return;
		this.#closing = true;
		clearInterval(this.#beat);
		const looking = this.times.close();
		await this.#service.drain(graceMs);
		await this.#store.closeAll();
		// Only now are the runs let go: with the log closed, their end is not written, so the next start finds them open. Ending
		// them first would put "stopped" under a line nobody stopped, and void the card it may be waiting on.
		await this.#service.close();
		await Promise.all([...this.#programs.values()].map((p) => p.over(true)));
		await looking;
		this.#lines.close();
	}

	// ---- doing the lines ------------------------------------------------------

	#wake(bot: string): void {
		if (this.#busy.has(bot) || this.#closing) return;
		if (this.#options.full?.() && [...this.#busy.keys()].some((b) => this.#isAtWork(b))) { this.#held.add(bot); return; }
		this.#busy.set(bot, Promise.resolve().then(() => this.#work(bot)));
	}

	/** One line after another. The end is decided and noted in one step, so a line that comes in meanwhile wakes it again. */
	async #work(bot: string): Promise<void> {
		const team = this.teamOf(bot);
		for (;;) {
			const line = this.#closing ? undefined : this.#lines.next(bot);
			if (!line) break;
			let problem: Problem | null = null;
			const connection = this.#connection;
			// It may have been stopped while nobody was at it, or while it could not go on.
			if (!team?.over(line)) try { problem = await this.#do(line); } catch (e) { problem = problemOf(e); }
			if (this.#closing) break;
			this.#stops.delete(line.id);
			const now = this.#lines.get(line.id)!;
			if ((now.state === "queued" || now.state === "working" || now.state === "failed") && team?.over(now)) { this.#leave(line.id); problem = null; }
			if (problem) this.#lines.fail(line.id, this.#later(line, now, problem));
			this.#changed(line.id);
			team?.settle();
			// What failed with the connection of before is tried with the new one, not left lying.
			if (problem && connection === this.#connection) break;
		}
		this.#busy.delete(bot);
		this.goOn();
	}
	/** One that only waits for the person's yes takes no more than it has, and may do so for days: no other waits for that. */
	#isAtWork(bot: string): boolean {
		const line = this.#lines.next(bot), turn = line && this.#turn(line);
		return turn?.state !== "waiting" || turn.steps.some((s) => s.state === "running" && s.execution !== undefined);
	}
	/** Those that waited for room begin, if there is some. */
	goOn(): void { const held = [...this.#held]; this.#held.clear(); for (const id of held) this.#wake(id); }
	/** Somebody is at work, or waits for the person. */
	get busy(): boolean { return this.#busy.size > 0; }

	/** When it is tried again, if nobody is there to do it. `before`: the line as it was taken up. */
	#later(before: Line, now: Line, { again, ...problem }: Problem): Problem {
		if (!this.teamOf(now.bot)?.alone(now) || THEIRS.has(problem.code)) return problem;
		const at = this.#now(), tries = (before.problem?.tries ?? 0) + 1, waits = problem.code === "limit" ? AT_LIMIT : WAITS;
		// What names its own time may be a little early.
		return { ...problem, tries, again: again !== undefined && again > at ? again + 60_000 : at + waits[Math.min(tries, waits.length) - 1]! };
	}
	#lentSites(bot: string): readonly string[] { return this.teamOf(bot)?.sites(bot) ?? []; }

	/** Bring one line to its end, from wherever it stands. The log says where that is. Returns what stopped it, if something did. */
	async #do(stored: Line): Promise<Problem | null> {
		const line = stored.session ? this.#lines.again(stored.id) : this.#begin(stored);
		const session = line.session!, after = line.after!, mine = (): Event[] => this.#service.events(session, after);
		if ((this.#openedWith.get(session) ?? this.#connection) !== this.#connection) await this.#service.reopen(session);
		this.#noteRead(line);
		let outcome = outcomeOf(mine());
		if (!outcome || outcome.kind === "error" || (outcome.kind === "aborted" && stored.problem?.code === SWITCHED.code)) {
			const unfinished = this.#service.openRun(session) !== null;
			if (unfinished) await this.#settleUnknown(session, line.bot);
			const unfollow = await this.#service.subscribe(session, mine().at(-1)?.seq ?? after, (e) => { this.#trying.delete(session); if (e.type === "user_input") this.#noteRead(line); if (e.type === "tool_call_end") this.#noteAnswers(line); this.#changed(line.id); if (STEPS.has(e.type)) this.#bring(line.bot); if (e.type === "tool_execution_started") this.#hurry(line); if (e.type === "permission_requested" || e.type === "permission_decided") this.#receipts(); if (this.#held.size && (e.type === "permission_requested" || e.type === "tool_result")) this.goOn(); if (e.type === "permission_requested") void this.#covered(line.bot, session, e).then(() => this.#putDown(line)).catch(() => { /* the card stays */ }); });
			try {
				const run = unfinished ? await this.#service.resume(session)
					: outcome ? await this.#service.run(session, this.#timed(session, GO_ON), { source: "system" })
					: await this.#service.run(session, this.#timed(session, line.text, [this.#fromChat(line), ...[this.#about(line), this.#pictures.told(line.pictures), allSaidAlone(this.#lines.toldIn(line.id).map((l) => this.#alone(l)), this.#zone)].map((x) => x && `(From Oohki: ${x})`)], this.#pictures.given(line.pictures)), line.news === null ? {} : { source: "system" });
				// It may have come while nobody was at it, and a card has waited since. At once: what is told first may speak of it.
				this.#bring(line.bot);
				if (unfinished) await this.#settleGone(session);
				this.#changed(line.id);
				if (this.#stops.has(line.id)) await this.#service.abort(session, { force: true });
				await run.done;
			} finally {
				unfollow(); this.#trying.delete(session); this.#noteRead(line);
				// What it did not come to read waits like any other.
				for (const l of this.#lines.unread(line.bot)) if (this.#brought.delete(l.id)) this.#changed(l.id);
				for (const [id, w] of this.#ahead) if (w.bot === line.bot) this.#ahead.delete(id);
				for (const [id, w] of this.#passed) if (w.to === line.bot) this.#passed.delete(id);
				clearTimeout(this.#hurried.get(line.id)); this.#hurried.delete(line.id);
				this.#going.end(session);
				void this.#programs.get(session)?.over(this.#closing);
			}
			outcome = outcomeOf(mine());
		}
		if (!outcome) throw new Error("the run ended without saying how");
		if (outcome.kind === "aborted" && this.#lines.get(line.id)?.problem?.code === SWITCHED.code && !this.#stops.has(line.id)) return SWITCHED;
		if (outcome.kind === "error") return this.#programs.get(session)?.trouble() ?? this.#troubles.get(session)?.() ?? { code: nameOf(outcome.error), message: outcome.error.message };
		const turn = this.#turn(line);
		this.#lines.done(line.id, mine().at(-1)!.seq, this.#now(), this.#known(line.bot), !!this.times.run(line.news ?? undefined) && isNothing(turn.reply), this.#shows(line, turn));
		return null;
	}

	/** What it shows them is kept as it is now: the next one it makes often has the same name. It is looked for where the Bot works, in
	 *  the folder of this goal first, and it can show nothing that it could not read without asking. Or another of its team has shown it:
	 *  who tells the person what came of a task writes the name as it stands in the report. */
	#shows({ bot, from: { goal } }: Line, { reply, steps }: Turn): Shown[] {
		const reach = this.#reachOf(bot), [own, ...shared] = reach.mine(), places = [...(goal === null ? [] : [this.teamOf(bot)!.folder(goal)]), own!, ...shared.reverse()], all = new Set<string>();
		apart([...steps.map((s) => s.before ?? ""), reply].join("\n\n"), (said) => { if (!/^(https?|data):/i.test(said)) all.add(said); return false; });
		return [...all].slice(0, MOST_SHOWN).flatMap((said) => {
			const at = decoded(said).replace(/^file:\/\//i, ""), full = (/^[~/]/.test(at) ? [at] : places.map((dir) => path.join(dir, at))).map((p) => reach.full(p)).find((p) => reach.root(p) && fs.existsSync(p)), chief = this.chiefOf(bot), name = full ? this.#pictures.copy(chief || bot, full) : chief ? this.#lines.shown(this.#of(chief).map((b) => b.id), said) : undefined;
			return name ? [{ said, name }] : [];
		});
	}

	/** The line goes to the stretch under way, or begins a new one. Only ever between two lines. */
	#begin(line: Line): Line {
		const last = this.#lines.latestStretch(line.bot);
		const goesOn = last && !last.closed && this.#now() - last.lastAt <= (this.#options.pauseMs ?? 3_600_000)
			&& day(last.at, this.#zone) === day(this.#now(), this.#zone) && last.knew === this.#known(line.bot)
			&& estimateTokens(projectMessages(this.#service.events(last.id))) <= (this.#options.roomTokens ?? 30_000);
		const stretch = goesOn ? last : this.#lines.newStretch(line.bot, this.#promptFor(line), this.#now()), hears = this.#lines.isAnswer(line) && this.#lines.inChat(line);
		const begun = this.#lines.begin(line.id, stretch.id, this.#service.events(stretch.id).at(-1)?.seq ?? -1, hears ? this.#lines.posts({ team: this.chiefOf(line.bot), limit: 1 })[0]?.id ?? 0 : null);
		if (!this.times.run(line.news ?? undefined)) for (const h of this.#saidAlone(line.bot)) this.#lines.heardIn(h.id, line.id);
		return begun;
	}

	/** What a line brings with it from the team chat: where it was said, and what else was said there meanwhile. It is made anew when
	 *  the line is begun again, and comes out the same: a line keeps up to where it hears, and only lines that got into the log
	 *  count as read. */
	#fromChat(line: Line): string {
		if (line.heard === null) return "";
		const goal = line.from.goal === null || line.post === null ? undefined : this.team?.goal(line.from.goal);
		return `${[
			line.post === null ? "(From Oohki: your answer is seen in the team chat." : `(From Oohki: they said this in the team chat${this.#toOthers(line)}, and your answer is seen there.${goal ? ` It is for the goal "${goal.title}". Its folder ${this.team!.folder(goal.id)} belongs to all who work on it, and you work there as in your own.` : ""}`,
			// A stretch that has just begun knows nothing of what was read in the one before.
			this.#unheard(line.bot, this.#lines.heardBy(line.bot, line.id), line.heard, line.after === -1),
		].filter(Boolean).join("\n")})`;
	}
	#toOthers(line: Line): string { const to = line.post === null ? [] : this.#lines.linesAt(line.post).filter((l) => l.bot !== line.bot).map((l) => this.nameOf(l.bot)); return to.length ? `, to ${to.join(", ")} as well` : ""; }
	/** What was said in the team chat after one post and up to another. `anew`: and the newest of what was said before. */
	#unheard(bot: string, from: number, upto: number, anew = false): string {
		const logs: Logs = new Map(), team = this.chiefOf(bot), heard = (after: number, before: number): { readonly told: Heard[]; readonly more: boolean } => {
			const some = [true, false].map((byPerson) => this.#lines.posts({ team, after, before, byPerson, limit: UNREAD }));
			return { told: some.flat().sort((a, b) => a.id - b.id).flatMap((p) => this.#heard(p, bot, logs) ?? []), more: some.some((s) => s.length === UNREAD) };
		}, fresh = heard(from, upto + 1);
		return hearing(fresh.told, anew ? heard(0, from + 1).told : [], fresh.more, this.#zone);
	}
	/** Undefined for what this Bot said or was told itself. */
	#heard(post: Post, bot: string, logs: Logs): Heard | undefined {
		const { id, at, kind, what, by } = post, who = by === null ? "the person" : this.nameOf(by), byPerson = by === null;
		if (kind === "said") {
			const lines = this.#lines.linesAt(id);
			return !lines.length || lines.some((l) => l.bot === bot) ? undefined : { id, at, byPerson, who: `the person to ${lines.map((l) => this.nameOf(l.bot)).join(", ")}`, text: this.#inFull(lines[0]!.text, lines[0]!.pictures), line: lines[0]!.id };
		}
		if (kind === "answer") { const text = this.answerOf(what, logs), timed = this.times.run(this.#lines.get(what)!.news ?? undefined)?.schedule.title; return text && by !== bot ? { id, at, byPerson, who: timed === undefined ? who : `${who} on the schedule "${timed}"`, text, line: what } : undefined; }
		if (kind === "begun" || kind === "ended") { const goal = this.team!.goal(what)!; return { id, at, byPerson, who, text: `(the goal "${goal.title}" ${kind === "begun" ? "was begun" : { open: "is open", done: "was reached", missed: "ended without being reached", stopped: "was stopped", replaced: "ended, for another took its place" }[goal.state]})` }; }
		const task = this.team!.task(what)!;
		if (task.by === bot || task.bot === bot) return undefined;
		return kind === "given" ? { id, at, byPerson, who: `${who} to ${this.nameOf(task.bot)}`, text: `(a task) ${task.title}` } : { id, at, byPerson, who: `${who} on the task "${task.title}"`, text: task.says || `(${task.state})`, line: this.team!.linesOf(task.id).at(-1)?.id };
	}

	/** The prompt says when the stretch began and stays as it is. How late it has become since then is said under the line. */
	#timed(session: string, text: string, more: readonly string[] = [], pictures: readonly ImageContentBlock[] = []): string | ContentBlock[] {
		const now = this.#now(), late = now - (this.#toldTime.get(session) ?? this.#lines.stretch(session)!.at) >= 60_000;
		if (late) this.#toldTime.set(session, now);
		const under = [...more.filter(Boolean), ...(late ? [`(From Oohki: it is ${clock(now, this.#zone)}.)`] : [])];
		return under.length ? [...pictures, ...[text, ...under.map((x) => `\n\n${x}`)].map((x) => ({ type: "text" as const, text: x }))] : text;
	}
	/** What they said, for who is told of it later: what it answered, and where the pictures are. */
	#inFull(text: string, names: readonly string[] = [], question?: string | null): string { return `${question ? `[to the question "${question}"] ` : ""}${text}${names.length ? `\n[sent with it: ${this.#pictures.where(names)}]` : ""}`; }
	/** What goes with a line of the person's: the question it answers, or those that it may answer. */
	#about(line: Line): string { return line.news !== null ? "" : line.question === null ? this.#teams.get(line.bot)?.asked(line.bot) ?? "" : `This is their answer to your question "${line.question}". It is closed.`; }

	/** All that is kept, as one text to compare. */
	#known(bot: string): string { return this.#memoryOf(bot).facts().map(showFact).join("\n"); }

	/** What was done for some of its lines so far, the newest of them first, for who was not there. */
	#did(bot: string, turns: readonly Turn[]): ReadonlyMap<number, string> {
		const tools = new Map(this.#toolsOf(this.#bot(bot)).map((t) => [t.tool.name, t])); let room = ROOM;
		return new Map(turns.toReversed().map((t) => { const told = whatWasDone(t, (name) => tools.get(name), room); room = Math.max(0, room - told.length); return [t.id, told]; }));
	}

	#promptFor(line: Line): string {
		const bot = this.#bot(line.bot), memory = this.#memoryOf(bot.id), facts = memory.facts(), takenBack = new Map<number, string[]>();
		const did = this.#did(bot.id, this.turns(bot.id, { before: line.id, limit: LAST_TURNS }).filter((t) => t.state !== "done").map(({ meanwhile: _, ...t }) => t));
		for (const f of memory.removed()) if (f.line !== undefined && !facts.some((h) => h.line === f.line && h.quote === f.quote)) takenBack.set(f.line, [...takenBack.get(f.line) ?? [], f.quote]);
		return writePrompt({
			name: bot.name, role: bot.role, facts, takenBack, files: this.filesOf(bot.id), opened: this.opened(bot.id).map((d) => this.place(bot.id, d).shown),
			last: this.turns(bot.id, { before: line.id, limit: LAST_TURNS }).map((t) => this.times.short(t)).map((t) => ({ ...t, ...(did.has(t.id) ? { did: did.get(t.id)! } : {}), said: this.#inFull(t.said, t.pictures, t.question), ...(t.meanwhile ? { meanwhile: t.meanwhile.map((m) => ({ ...m, said: this.#inFull(m.said, this.picturesOf(m.line), this.#lines.get(m.line)?.question) })) } : {}) })), lines: this.#lines.of(bot.id, { before: line.id }).map(theirs).map((l) => ({ ...l, text: this.#inFull(l.text, [], l.question) })),
			place: this.teamOf(bot.id)?.placeOf(bot.id), team: this.teamOf(bot.id)?.told(bot.id), there: this.#options.there?.(bot.id) ?? [], times: this.times.told(bot.id), now: this.#now(), timeZone: this.#zone,
		});
	}

	/** A step was under way when the last process went down. Safe to repeat: it is repeated here, for kiso itself would only tell
	 *  the model that it was not applied. Anything else: the Bot is told that nobody knows. */
	async #settleUnknown(session: string, bot: string): Promise<void> {
		const tools = this.#toolsOf(this.#bot(bot));
		for (const u of await this.#service.uncertainExecutions(session)) {
			const tool = tools.find((t) => t.tool.idempotent && t.tool.name === u.name)?.tool;
			const again = await tool?.execute(u.input, { signal: new AbortController().signal, sessionId: session, callId: u.callId, executionId: u.executionId }).catch(() => undefined);
			await this.#service.write(session, (s) => again && !again.isError ? s.resolveUncertain(u.executionId, "rerun", `Done. ${textIn(again.content)}`) : s.resolveUncertain(u.executionId, "abandoned", NOT_KNOWN));
		}
	}

	/** Asked for before Oohki was exchanged for a version without this step: a yes could do nothing. */
	async #settleGone(session: string): Promise<void> {
		for (const c of await this.#service.pendingApprovals(session)) if (this.#calls.get(session)?.has(c.name) === false) await this.#service.approve(session, c.decisionId, false, GONE);
	}

	// ---- a stretch's agent ----------------------------------------------------

	async #open(session: string) {
		const stretch = this.#lines.stretch(session);
		if (!stretch) throw new Error(`there is no stretch ${session}`);
		const bot = this.#bot(stretch.bot);
		// Counted before it is asked for: a change that comes while the key is looked up must be noticed.
		const before = this.#openedWith.get(session);
		this.#openedWith.set(session, this.#connection);
		let made: Connection;
		try { made = await this.#options.connect(bot, stretch); } catch (e) {
			if (before === undefined) this.#openedWith.delete(session); else this.#openedWith.set(session, before);
			throw e;
		}
		const { windowTokens, program, trouble, adapter, ...connection } = made, given = this.#toolsOf(bot), tools = program?.tools(given) ?? given.filter((t) => !t.forProgram);
		if (program) this.#programs.set(session, program); else this.#programs.delete(session);
		if (trouble) this.#troubles.set(session, trouble); else this.#troubles.delete(session);
		const byName = new Map(tools.map((t) => [t.tool.name, t]));
		this.#calls.set(session, new Set(byName.keys()));
		const asking: KisoExtension = {
			name: "oohki-asking",
			// The model does not answer and is asked again, for up to three minutes. That is not in the log, so it is told from here.
			hooks: { onRetry: async ({ code }) => { this.#trying.set(session, code); const line = this.#lines.next(bot.id); if (line) this.#changed(line.id); } },
			// Nobody can say whether it has to be asked for: then it is.
			approvals: [{ decide: async ({ name, input }, { callId }) => { let asks: boolean | undefined = true; try { asks = await byName.get(name)?.asks?.(input as Input, session, callId!); } catch { /* asked */ } return { action: asks === false ? "allow" : "ask" }; } }],
		};
		return createAgent({
			...connection, ...(adapter && { adapter: program ? adapter : this.#going.heeded(session, adapter) }), store: this.#store, systemPrompt: stretch.prompt, toolTable: "off", extensions: [asking],
			// kiso waits for a step to its end, also after a stop. One that does not hear it is left.
			tools: tools.map(({ tool }) => ({ ...tool, execute: (input, ctx) => orCut(tool.execute(input, ctx), ctx.signal, TO_END, () => ({ content: CUT_OFF, isError: true })) })),
			// Nothing runs because nobody spoke: what no rule allows waits for the person.
			permissionPolicy: { rules: [], default: "defer" },
			// A line ends when it is done, and not after so many steps: cut off, a Bot cannot say what it has found, and all is done again.
			// A program keeps its own context small, and may work for long before there is something to tell.
			...(program ? { streamIdleMs: 0 } : { contextPolicy: { tiers: { windowTokens, compactAt: () => "auto" } } }),
		});
	}

	/** What the person has said to it so far. */
	#saidTo(botId: string): { readonly id: number; readonly at: number; readonly text: string; readonly now: boolean }[] { const now = this.#lines.next(botId)?.id ?? 0; return this.#lines.of(botId).filter((l) => l.id <= now || l.readIn !== null).map((l) => ({ ...theirs(l), now: l.id === now || l.readIn === now })); }
	/** The whole sentence of theirs that these words are in: what would be kept. */
	sentence(botId: string, words: string): { readonly whole: string; readonly long: boolean } | undefined { return sentenceIn(this.#saidTo(this.#bot(botId).id), words); }

	#toolsOf(bot: Bot): BotTool[] {
		return [...standardTools({
			memory: this.#memoryOf(bot.id),
			lines: () => this.#saidTo(bot.id),
			passages: () => this.#passages(bot.id),
			steps: (id) => { const line = this.#lines.get(id); return line?.bot === bot.id ? this.#turn(line).steps : []; },
			today: () => day(this.#now(), this.#zone),
			nextFact: (all) => this.#nextFact(bot.id, all), others: this.#othersOf(bot.id),
			noted: (execution) => this.#lines.change(execution),
			noteChange: (execution, added, removed) => { this.#lines.noteChange({ execution, bot: bot.id, added, removed }); this.#toldAnew(bot.id, [...removed, added ?? 0], bot.id); },
		}), ...this.#hands.get(bot.id)!, this.times.tool(bot.id), ...(this.teamOf(bot.id)?.tools(bot.id) ?? []), ...(this.#options.tools?.(bot) ?? [])];
	}

	/** Everything said before the line being answered. */
	#passages(bot: string): Passage[] {
		const now = this.#lines.next(bot)?.id, logs: Logs = new Map();
		return [...this.#saidIn(this.chiefOf(bot), logs, bot), ...this.turns(bot, now === undefined ? {} : { before: now }).map((t) => this.times.short(t)).flatMap((t) => {
			const when = day(t.at, this.#zone);
			return [{ from: `${t.news === undefined ? "they" : "Oohki"}, ${when}`, text: this.#inFull(t.said, t.pictures, t.question), line: t.id }, ...(t.meanwhile ?? []).map((m) => ({ from: `they, ${when}`, text: this.#inFull(m.said, this.picturesOf(m.line), this.#lines.get(m.line)?.question), line: t.id })), ...t.steps.flatMap((s) => s.before ? [{ from: `you, ${when}`, text: s.before, line: t.id }] : []), ...(t.reply ? [{ from: `you, ${when}`, text: t.reply, line: t.id }] : [])];
		})];
	}

	/** In a team's chat, but for what this one said there or was told. */
	#saidIn(team: string, logs: Logs, but = ""): Passage[] { return this.#lines.posts({ team }).flatMap((p): Passage[] => { const h = this.#heard(p, but, logs); return h ? [{ from: `team chat, ${h.who}, ${day(h.at, this.#zone)}`, text: h.text, ...(h.line === undefined ? {} : { line: h.line }) }] : []; }); }
	/** What was said to one of them and what it answered, for who looks in from elsewhere: the words, and nothing of what was done. `apart`: without what is in the team chat. */
	#saidWith(bot: string, logs: Logs, apart = false): Passage[] {
		const name = this.nameOf(bot), chief = this.chiefOf(bot) === bot;
		return this.#lines.of(bot).filter((l) => !apart || !this.inChat(l.id)).flatMap((l): Passage[] => {
			const when = day(l.at, this.#zone), task = l.from.task === null ? undefined : this.team!.task(l.from.task), answer = this.answerOf(l.id, logs) ?? "";
			return [
				...(l.news === null ? [{ from: `the person to ${name}${apart && !chief ? " alone" : ""}, ${when}`, text: this.#inFull(l.text, l.pictures, l.question), line: l.id }] : task && l.news === `task ${task.id}` ? [{ from: `${this.nameOf(task.by)} to ${name}, ${when}`, text: `${task.title}\n${task.task}`, line: l.id }] : []),
				...(answer && !isNothing(answer) ? [{ from: `${name}, ${when}`, text: answer, line: l.id }] : []),
			];
		});
	}
	/** Where one that leads others can look: a chief at its own Bots, and the first of them, who is the person's main chat, at every team as well. Whose
	 *  they are decides that, and not how the model names them. */
	#othersOf(bot: string): Others | undefined {
		const team = this.#teams.get(bot), first = bot === this.#options.team?.chief, own = (): Bot[] => this.#of(bot).filter((b) => b.id !== bot);
		if (!team) return undefined;
		const names = (): string[] => [...own().map((b) => b.name), ...(first ? team.others : [])];
		return { names, of: (name) => {
			const logs: Logs = new Map(), its = team.find(name), chief = first ? team.other(name) : undefined;
			if (its && its.id !== bot) return { passages: this.#saidWith(its.id, logs) };
			if (chief) return { now: this.#teams.get(chief.id)!.now(), passages: [...this.#saidIn(chief.id, logs), ...this.#of(chief.id).flatMap((b) => this.#saidWith(b.id, logs, true))] };
			const far = first ? this.chiefs.flatMap((id) => id === bot ? [] : this.#teams.get(id)!.find(name) ?? []) : [], called = name.trim().replace(/^@/, "").slice(0, 60);
			if (far.length === 1) return { passages: this.#saidWith(far[0]!.id, logs) };
			return far.length ? `There are several called ${called}. Name the team: ${far.map((b) => team.called(this.#bot(this.chiefOf(b.id)))).join(", ")}.` : `There is no "${called}" that you can look into. There are: ${names().join(", ") || "none"}.`;
		} };
	}

	#memoryOf(bot: string): Memory { return this.#memory.get(this.#bot(bot).id)!; }
	#reachOf(bot: string): Reach { return this.#reach.get(this.#bot(bot).id)!; }

	#turn(line: Line, logs: Logs = new Map()): Turn {
		const known = this.#ended.get(line.id);
		if (known) return known;
		if (line.readIn !== null) { const { news: _, meanwhile: __, pictures: ___, ...of } = this.#turn(this.#lines.get(line.readIn)!, logs); return { ...of, id: line.id, at: line.at, said: line.text, ...(line.pictures.length ? { pictures: line.pictures } : {}), readIn: line.readIn }; }
		if (line.session && !logs.has(line.session)) logs.set(line.session, this.#service.events(line.session));
		// kiso numbers a session's events from 0 without gaps: the number is the place.
		const events = line.session ? logs.get(line.session)!.slice(line.after! + 1, line.upto === null ? undefined : line.upto + 1) : [];
		const turn = readTurn(line, events);
		if (line.state === "done" || line.state === "stopped") this.#ended.set(line.id, turn);
		const trying = turn.state === "working" ? this.#trying.get(line.session!) : undefined;
		return trying ? { ...turn, trying } : this.#brought.has(line.id) ? { ...turn, soon: true } : turn;
	}

	#changed(line: number): void { for (const w of this.#watchers) w(line); }
}

type Input = Readonly<Record<string, unknown>>;

/** So many are shown with one line at most. */
const MOST_SHOWN = 20;
const decoded = (name: string): string => { try { return decodeURIComponent(name); } catch { return name; } };

/** What is kept of what was typed. A line may be nothing but what was sent with it. */
function wordsOf(text: string, sent: readonly string[]): string {
	// SQLite would end the text at this character.
	const words = text.replaceAll("\0", "");
	if (words.trim()) return words;
	if (!sent.length) throw new Error("There is nothing in this line.");
	return unsaid(sent.filter(isFile));
}

/** What the person has said in this line. What Oohki said is nobody's sentence to keep or to repeat as theirs. */
const theirs = (line: Line): Line => line.news === null ? line : { ...line, text: "" };

/** Each service has its own number and its own words for an account that is empty. */
const EMPTY = /insufficient[ _](credits?|balance|quota|funds)|out of credits?|credit balance is too low|exceeded your current quota/i;
const nameOf = ({ code, status, message }: { readonly code: string; readonly status?: number; readonly message: string }): string => status === 402 || (status !== undefined && status >= 400 && status < 500 && EMPTY.test(message)) ? "quota" : status === 401 ? "auth" : code;

function problemOf(e: unknown): Problem {
	if (e instanceof NoModelError) return { code: "no_model", message: e.message };
	return { code: "internal", message: e instanceof Error ? e.message : String(e) };
}

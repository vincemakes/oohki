// The page's server. It answers this computer only, and only to who holds the token: other pages in the same browser, and
// other programs that can open a port, are strangers. A phone comes in by a way of its own, with a key of its own, and may do less.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { kindOf, type Sent } from "../bot/index.ts";
import { LONGEST, MOST_BYTES, MOST_CORES, MOST_DOLLARS, MOST_GB, MOST_SENT, MOST_TOGETHER, type Answers, type Colour, type LiveEvent, type PageTurn, type PhoneEvent, type Requests } from "./api.ts";
import { forPhone, workForPhone } from "./far.ts";
import { ServiceError } from "./link.ts";
import { typeOf } from "./made.ts";
import { ModelError, SERVICES } from "./models.ts";
import { wantedOf } from "./notices.ts";
import { NotABotError, type For, type Oohki } from "./oohki.ts";
import { PhoneError, Phones } from "./phones.ts";

const PAGE = 40;
const FOUND = 30;
const BODY = 1 << 20;
/** With a line come its pictures and files, and in base64 four letters are three bytes. */
const WITH_ALL = BODY + Math.ceil(MOST_TOGETHER / 3) * 4;
/** The page is told of a line at most this often, however fast the model writes. */
const EVERY_MS = 40;
/** And when it takes long to say how they are, so many times as long is left between: the Bots need this process too. */
const REST = 4;
/** So many lines of each Bot a phone gets at first, it is told of one at most this often, and it hears something at least this often: it
 *  could not tell otherwise that nobody is there any more. */
const FEW = 12, FAR_MS = 250, BEAT_MS = 20_000;
/** All that a phone may ask for: to answer, to give a task, to look, to stop, and to add a Bot or a team, name it and see to it. Whatever is not named here is refused, also what
 *  the page learns later: keys, services, skills, limits, letting a Bot go and what opens on this computer are for who sits at it. */
export const PHONE_MAY: ReadonlySet<string> = new Set<keyof Requests>(["say", "post", "posts", "answer", "reply", "reopen", "allow", "retry", "further", "stop", "drop", "halt", "hold", "callOff", "older", "pieces", "find", "things", "thing", "about", "time", "connect", "share", "hire", "team", "change", "nameTeam"]);
/** Of so many things that phones have sent it is known what came of them. */
const SENT = 400;
/** How a line stands that is not over yet. */
const LIVE = new Set<PageTurn["state"]>(["queued", "working", "waiting"]);

const FILES: Readonly<Record<string, readonly [file: string, type: string]>> = {
	"/": ["index.html", "text/html; charset=utf-8"], "/app.js": ["app.js", "text/javascript; charset=utf-8"], "/app.css": ["app.css", "text/css; charset=utf-8"],
};
const HEADERS = {
	// No inline script, no other origin, no picture from elsewhere: whatever a model writes, the page cannot be made to call out.
	"content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	"x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", "cross-origin-resource-policy": "same-origin",
};

class Refused extends Error {
	readonly status: number;
	readonly code: string;
	constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

const text = (v: unknown): string => { if (typeof v !== "string") throw new Refused(400, "bad_request", "text expected"); return v; };
const maybe = (v: unknown): string | undefined => v === undefined || v === null || v === "" ? undefined : text(v);
const number = (v: unknown): number => { if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new Refused(400, "bad_request", "a number expected"); return v; };
/** What was said, in words and pictures, and the files that came with it. */
function sent({ text: t, pictures: p = [], files: f = [] }: { readonly text: unknown; readonly pictures?: unknown; readonly files?: unknown }): [words: string, pictures: Buffer[], files: Sent[]] {
	const words = text(t);
	if (Buffer.byteLength(words) >= BODY) throw new Refused(413, "too_long", "This is too long for one line.");
	if (!Array.isArray(p) || !Array.isArray(f) || p.length + f.length > MOST_SENT) throw new Refused(400, "bad_request", `${MOST_SENT} pictures and files at most`);
	const pictures = p.map((x) => Buffer.from(text(x), "base64")), files = f.map((x: { readonly name?: unknown; readonly data?: unknown } | null) => ({ name: text(x?.name), bytes: Buffer.from(text(x?.data), "base64") }));
	if (pictures.some((b) => b.length > MOST_BYTES || !kindOf(b))) throw new Refused(422, "no_picture", "One of these is no picture that a model can look at, or too large.");
	if (!words.trim() && !pictures.length && !files.length) throw new Refused(400, "bad_request", "nothing in this line");
	return [words, pictures, files];
}
/** Empty, which names no file, when it is written wrongly. */
const decoded = (v: string): string => { try { return decodeURIComponent(v); } catch { return ""; } };
const sure = (v: unknown): boolean => { if (typeof v !== "boolean") throw new Refused(400, "bad_request", "yes or no expected"); return v; };
/** Null: no limit. Nothing at all is not a limit but a switch, and there is none. */
const amount = (most: number) => (v: unknown): number | null => { if (v !== null && !(typeof v === "number" && v > 0 && v <= most)) throw new Refused(400, "bad_request", "an amount expected"); return v; };
const dollars = amount(MOST_DOLLARS), gigabytes = amount(MOST_GB), cores = amount(MOST_CORES);

type Handlers = { readonly [K in keyof Requests]: (body: { readonly [F in keyof Requests[K]]: unknown }) => Answers[K] | Promise<Answers[K]> };

export interface Served { readonly url: string; readonly close: () => Promise<void> }

export async function serve({ oohki, assets, port = 0 }: { readonly oohki: Oohki; readonly assets: string; readonly port?: number }): Promise<Served> {
	const { bots, works } = oohki, digest = (s: string) => createHash("sha256").update(s).digest(), expected = digest(`Bearer ${oohki.token}`);
	const live = new Set<Live>();
	const isBot = (id: string): boolean => bots.list().some((b) => b.id === id);
	const to = (v: unknown): string => { const id = maybe(v) ?? oohki.bot; if (!isBot(id)) throw new Refused(404, "no_bot", "There is no such Bot."); return id; };

	/** By the id of its chief. */
	const team = (v: unknown): string => { const id = maybe(v) ?? oohki.bot; if (!bots.chiefs.includes(id)) throw new Refused(404, "no_team", "There is no such team."); return id; };
	const called = (id: string): void => { for (const l of live) l.send({ type: "team", team: oohki.teams.find((x) => x.id === id)! }); };

	const remembers = (who: string, change: (who: string) => boolean): { readonly ok: boolean } => { const ok = change(who); if (ok) for (const l of live) l.remembers(); return { ok }; };

	/** What is open to a team is open to each of its Bots. */
	const opens = (ok: boolean): { readonly ok: boolean } => { for (const l of live) for (const { id } of bots.list()) l.holds(id); return { ok }; };

	/** Something runs on something else now, or would after a yes to the card in this line. */
	const runs = ({ bot }: For, line: number | undefined): { readonly ok: boolean } => {
		for (const l of live) if (line !== undefined) l.changed(line); else { l.send(bot === undefined ? { type: "model", model: oohki.model! } : { type: "bot", bot: oohki.who(bot) }); l.spent(); }
		return { ok: true };
	};

	const answered = async (bot: string, card: string, yes: boolean): Promise<boolean> => {
		const changed = await oohki.answer(bot, card, yes);
		for (const who of changed ?? []) for (const l of live) l.send({ type: "bot", bot: oohki.who(who) });
		return changed !== undefined;
	};
	/** The line whose card was answered with this. Undefined: it is a line of its own, also when the answer came too late. */
	const pressed = async (given: unknown, words: string, more: number, where: Parameters<Oohki["pressed"]>[2]): Promise<number | undefined> => {
		const card = maybe(given), its = more ? undefined : oohki.pressed(words, card, where);
		return its && await answered(its.bot, card!, its.yes) ? its.line : undefined;
	};

	const handlers: Handlers = {
		say: async ({ bot, card, ...given }) => { const who = to(bot), [words, pictures, files] = sent(given); return { id: await pressed(card, words, pictures.length + files.length, { bot: who }) ?? bots.say(who, words, pictures, await bots.read(who, files)) }; },
		post: async ({ team: of, goal, card, ...given }) => { const who = team(of), about = goal === undefined ? undefined : number(goal), [words, pictures, files] = sent(given), line = await pressed(card, words, pictures.length + files.length, { team: who }); return { ids: line === undefined ? bots.post(words, about, who, pictures, await bots.read(who, files)) : [line] }; },
		posts: ({ team: of, before }) => oohki.chat(PAGE, number(before), team(of)),
		answer: async ({ bot, card, yes }) => ({ ok: await answered(to(bot), text(card), sure(yes)) }),
		always: async ({ bot, card }) => opens(await oohki.always(to(bot), text(card))),
		stop: async ({ bot, line }) => ({ ok: await bots.stop(to(bot), number(line)) }),
		drop: ({ line }) => ({ ok: bots.drop(number(line)) }),
		retry: ({ bot }) => { bots.retry(to(bot)); return { ok: true }; },
		reply: ({ question, text: said }) => { const [words] = sent({ text: said }), id = bots.reply(number(question), words); if (id === undefined) throw new Refused(404, "not_found", "no such question"); return { id }; },
		reopen: ({ question }) => ({ ok: bots.reopen(number(question)) }),
		pieces: ({ post }) => ({ tasks: oohki.pieces(number(post)) }),
		undo: ({ line, execution }) => { const ok = bots.undoMemory(text(execution)); for (const l of live) l.changed(number(line)); return { ok }; },
		correct: ({ bot, fact, quote, note, all }) => { const words = text(quote), more = maybe(note); if (!words.trim() || words.length > LONGEST || (more?.length ?? 0) > LONGEST) throw new Refused(400, "bad_request", "nothing in it, or too much"); return remembers(to(bot), (who) => bots.correct(who, number(fact), { quote: words, note: more, all: all === undefined ? undefined : sure(all) })); },
		forget: ({ bot, fact }) => remembers(to(bot), (who) => bots.forget(who, number(fact))),
		restore: ({ bot, fact }) => remembers(to(bot), (who) => bots.restore(who, number(fact))),
		close: ({ bot, line, folder, site, upload, service }) => { if (service !== undefined) return opens(oohki.services.let(to(bot), text(service), false)); if (upload !== undefined) return opens(oohki.uploads.turn(to(bot), text(upload), false)); const who = to(bot), ok = site === undefined ? bots.closeFolder(who, text(folder)) : bots.closeSite(who, text(site)); for (const l of live) { if (line !== undefined) l.changed(number(line)); l.holds(who); } return { ok }; },
		time: ({ bot, id, what }) => { const does = text(what); if (does !== "run" && does !== "on" && does !== "pause" && does !== "remove") throw new Refused(400, "bad_request", "no such thing to do"); return remembers(to(bot), (who) => bots.times.do(who, number(id), does)); },
		files: ({ bot }) => { oohki.reveal?.(bots.filesOf(to(bot))); return { ok: oohki.reveal !== undefined }; },
		provide: async ({ source, address, key }) => { await oohki.provide(text(source), maybe(address), maybe(key)); return { ok: true }; },
		withdraw: async ({ source, address }) => { for (const id of await oohki.withdraw(text(source), maybe(address))) for (const l of live) l.send({ type: "bot", bot: oohki.who(id) }); return { ok: true }; },
		models: async () => { await oohki.lookAtModels(); return { ok: true }; },
		connect: async ({ bot, card, name, source, address, key, model, effort }) => {
			const whom = { bot: maybe(bot) === undefined ? undefined : to(bot), card: maybe(card), name: maybe(name) }, at = maybe(address), hard = maybe(effort);
			return runs(whom, await oohki.connect({ source: text(source), model: text(model), ...(at === undefined ? {} : { address: at }), ...(hard === undefined ? {} : { effort: hard }) }, maybe(key), whom));
		},
		share: ({ bot, card, name }) => { const whom = { bot: to(text(bot)), card: maybe(card), name: maybe(name) }; return runs(whom, oohki.share(whom)); },
		limit: ({ day, month }) => {
			oohki.limit({ day: dollars(day), month: dollars(month) });
			for (const l of live) l.spent();
			return { ok: true };
		},
		web: async ({ on }) => { const done = oohki.openWeb(sure(on)); for (const l of live) l.send({ type: "web", web: oohki.web }); await done; return { ok: true }; },
		room: (given) => { oohki.allow({ memory: gigabytes(given.memory), disk: gigabytes(given.disk), cores: cores(given.cores) }); return { ok: true }; },
		addService: ({ name, address, key, command, secrets }) => oohki.services.add({ name: text(name), address: maybe(address), key: maybe(key), command: maybe(command), secrets: maybe(secrets) }),
		signIn: async ({ id }) => ({ ok: await oohki.services.signIn(text(id)) }),
		turnService: async ({ id, on }) => ({ ok: await oohki.services.turn(text(id), sure(on)) }),
		removeService: async ({ id }) => ({ ok: await oohki.services.remove(text(id)) }),
		checkServices: async () => { await oohki.services.check(); return { ok: true }; },
		skills: async () => { await oohki.skills.look(); return { ok: true }; },
		skill: ({ name }) => { const said = oohki.skills.read(text(name)); if (said === undefined) throw new Refused(404, "not_found", "no such skill"); return { text: said }; },
		removeSkill: async ({ name }) => ({ ok: await oohki.skills.remove(text(name)) }),
		showSkills: () => ({ ok: oohki.showSkills() }),
		phones: async ({ on }) => { await oohki.phones.turn(sure(on)); return { ok: true }; },
		lookPhones: async () => { await oohki.phones.look(); return { ok: true }; },
		pairPhone: () => oohki.phones.offer(),
		removePhone: ({ id }) => { oohki.notices.leave(text(id)); return { ok: oohki.phones.remove(text(id)) }; },
		older: ({ bot, before }) => oohki.page(to(bot), PAGE, number(before)),
		find: ({ text: t }) => ({ found: oohki.find(text(t), FOUND) }),
		hire: ({ team: of, name, job, does, colour }) => ({ id: oohki.hire({ team: team(of), name: text(name), job: maybe(job) ?? "", does: text(does), colour: text(colour) as Colour }).id }),
		// Its chief is told of by then: a team without one cannot be shown.
		team: ({ name, chief, colour }) => { const id = oohki.makeTeam({ name: text(name), chief: text(chief), colour: text(colour) as Colour }); return { id }; },
		nameTeam: ({ team: of, name }) => { const id = team(text(of)); oohki.nameTeam(id, text(name)); called(id); return { ok: true }; },
		change: ({ id, name, does, colour }) => { const face = oohki.change({ id: to(id), name: text(name), does: text(does), colour: text(colour) as Colour }); for (const l of live) l.send({ type: "bot", bot: face }); return { ok: true }; },
		look: async ({ bot, line, step }) => ({ look: await oohki.look(to(bot), number(line), number(step)) }),
		allow: ({ bot, work, ask, yes }) => ({ ok: works.answer(to(bot), number(work), text(ask), sure(yes)) }),
		halt: ({ bot, work }) => ({ ok: works.stop(to(bot), number(work)) }),
		show: ({ bot, work }) => ({ ok: oohki.showWork(to(bot), number(work)) }),
		dismiss: ({ bot }) => {
			const gone = oohki.dismiss(to(text(bot)));
			for (const l of live) for (const id of gone) l.send({ type: "left", bot: id });
			return { ok: gone.length > 0 };
		},
		hold: ({ goal }) => ({ ok: bots.teamOn(number(goal))?.hold(number(goal)) ?? false }),
		callOff: ({ goal }) => ({ ok: bots.teamOn(number(goal))?.stop(number(goal)) ?? false }),
		further: ({ goal }) => ({ ok: bots.teamOn(number(goal))?.further(number(goal)) ?? false }),
		showGoal: ({ goal }) => ({ ok: oohki.showGoal(number(goal)) }),
		made: ({ bot, goal }) => oohki.made(goal === undefined ? { bot: to(bot) } : { goal: number(goal) }),
		things: ({ goal }) => oohki.things(goal === undefined ? undefined : number(goal)),
		thing: ({ bot, goal, path: at }) => {
			const it = oohki.thing(goal === undefined ? { bot: to(bot) } : { goal: number(goal) }, text(at));
			if (it === "site") throw new Refused(409, "site", "It has a server of its own. Open it on your computer.");
			if (!it) throw new Refused(404, "not_found", "This is not there any more.");
			return it;
		},
		about: ({ bot }) => { const { kept, times } = oohki.holds(to(bot)); return { kept, times, providers: oohki.providers.map(({ problem: _, ...p }) => p) }; },
		openSent: ({ name }) => oohki.openSent(text(name)),
		open: ({ bot, goal, path: at }) => oohki.open(goal === undefined ? { bot: to(bot) } : { goal: number(goal) }, text(at)),
	};

	/** What a phone sent is done once: it sends it again when it has heard no answer, and cannot know whether it arrived. */
	const once = new Map<string, Promise<unknown>>();
	const onlyOnce = (key: string | undefined, does: () => unknown): Promise<unknown> => {
		const had = key === undefined ? undefined : once.get(key);
		if (had || key === undefined) return had ?? Promise.resolve(does());
		const now = (async () => does())();
		once.set(key, now);
		// What was refused can be tried again.
		now.catch(() => once.delete(key));
		if (once.size > SENT) once.delete(once.keys().next().value!);
		return now;
	};

	/** From a phone a model is chosen for one Bot, and only of what is connected: to choose another would connect it. */
	const isTheirs = (name: string, { bot, card, key, source, address, model }: Record<string, unknown>): boolean => name !== "connect" && name !== "share" || maybe(bot) !== undefined && maybe(card) === undefined && maybe(key) === undefined
		&& (name === "share" || oohki.providers.some((p) => p.source === source && p.address === maybe(address) && p.models.some((m) => m.id === model)));
	/** What a phone hears of what the page hears. Null: nothing. */
	const far = (e: LiveEvent): PhoneEvent | null => {
		switch (e.type) {
			case "state": { const notices = oohki.notices.next(); return { type: "state", computer: oohki.phones.computer, ...(notices === undefined ? {} : { notices }), teams: e.teams, bots: e.bots.map(({ holds: _, turns, works, ...b }) => ({ ...b, turns: turns.map(forPhone), works: works.map(workForPhone) })), goals: e.goals, model: e.model }; }
			case "turn": return { ...e, turn: forPhone(e.turn as PageTurn) };
			case "works": return { ...e, works: e.works.map(workForPhone) };
			case "gone": case "post": case "unpost": case "goals": case "bot": case "left": case "team": case "model": return e;
			default: return null;
		}
	};

	/** One open page, or a phone. Changed lines are collected and sent as they are at that moment; a page that reads slowly gets fewer, not stale ones. */
	class Live {
		readonly #res: http.ServerResponse;
		/** Whose it is, when it is not the page. */
		readonly phone: string | undefined;
		readonly #beat: NodeJS.Timeout | undefined;
		/** Of the lines under way, what a phone was told last. Most of what is done for one it does not hear of. */
		readonly #heard = new Map<number, string>();
		readonly #dirty = new Set<number>();
		/** Whose handed over work has moved. */
		readonly #moved = new Set<string>();
		/** The person has changed what is kept, and no line was the reason. */
		#corrected = false;
		#spent = false;
		#timer: NodeJS.Timeout | null = null;
		#full = false;
		/** Per line what was last said about its steps in memory. One such step changes what can be undone in others. */
		readonly #memory = new Map<number, string>();
		readonly #holds = new Map<string, string>();
		/** Of the lines under way, each step as it was said last. */
		readonly #said = new Map<number, ReadonlyMap<number, string>>();
		/** How long it took the last time. */
		#took = 0;
		#goals = "";
		/** The last of the team chat that was sent. */
		#posted: number;
		constructor(res: http.ServerResponse, phone?: string) {
			this.#res = res;
			this.phone = phone;
			if (phone !== undefined) this.#beat = setInterval(() => { res.write(":\n\n"); }, BEAT_MS).unref();
			res.on("drain", () => { this.#full = false; this.#flush(); });
			const all = oohki.all(phone === undefined ? PAGE : FEW);
			for (const b of all) { this.#holds.set(b.id, JSON.stringify(b.holds)); for (const t of b.turns) this.#noteMemory(t); }
			const goals = oohki.goals();
			this.#goals = JSON.stringify(goals);
			this.#posted = bots.posts({ limit: 1 })[0]?.id ?? 0;
			this.send({ type: "state", teams: oohki.teams.map((x) => ({ ...x, chat: oohki.chat(PAGE, undefined, x.id) })), bots: all, goals, model: oohki.model, money: oohki.money, room: oohki.room.page, web: oohki.web, services: oohki.services.page, skills: oohki.skills.page, sources: SERVICES, providers: oohki.providers, phones: oohki.phones.page, keysLast: oohki.keysLast, canReveal: oohki.reveal !== undefined });
		}
		/** Said again only when it is not what was said last. */
		holds(bot: string): void {
			const holds = oohki.holds(bot), now = JSON.stringify(holds);
			if (now !== this.#holds.get(bot)) { this.#holds.set(bot, now); this.send({ type: "holds", bot, holds }); }
		}
		/** Whatever moves may move a goal. */
		#aims(): void {
			const goals = oohki.goals(), now = JSON.stringify(goals);
			if (now !== this.#goals) { this.#goals = now; this.send({ type: "goals", goals }); }
		}
		#noteMemory(turn: PageTurn): boolean {
			const now = JSON.stringify(turn.steps.flatMap((s) => s.memory ?? [])), before = this.#memory.get(turn.id) ?? "[]";
			if (now !== "[]") this.#memory.set(turn.id, now);
			return now !== before;
		}
		/** All of it the first time, then only what is another now. */
		#turn(bot: string, turn: PageTurn): void {
			const was = this.#said.get(turn.id), now = new Map(turn.steps.map((s) => [s.id, JSON.stringify(s)]));
			if (LIVE.has(turn.state)) this.#said.set(turn.id, now); else this.#said.delete(turn.id);
			this.send({ type: "turn", bot, turn: was && this.phone === undefined ? { ...turn, steps: turn.steps.map((s) => was.get(s.id) === now.get(s.id) ? s.id : s) } : turn });
		}
		#gone(id: number): void { this.#said.delete(id); this.send({ type: "gone", id }); }
		send(event: LiveEvent): void {
			const said = this.phone === undefined ? event : far(event);
			if (!said || this.#res.writableEnded) return;
			const words = JSON.stringify(said);
			if (this.phone !== undefined && said.type === "turn") {
				if (this.#heard.get(said.turn.id) === words) return;
				if (LIVE.has(said.turn.state)) this.#heard.set(said.turn.id, words); else this.#heard.delete(said.turn.id);
			}
			if (!this.#res.write(`data: ${words}\n\n`)) this.#full = true;
		}
		changed(line: number): void {
			this.#dirty.add(line);
			this.#soon();
		}
		works(bot: string): void { this.#moved.add(bot); this.#soon(); }
		remembers(): void { this.#corrected = true; this.#soon(); }
		spent(): void { this.#spent = true; this.#soon(); }
		#soon(): void { this.#timer ??= setTimeout(() => { this.#timer = null; const began = performance.now(); this.#flush(); this.#took = performance.now() - began; }, Math.max(this.phone === undefined ? EVERY_MS : FAR_MS, REST * this.#took)); }
		#flush(): void {
			if (this.#full || this.#res.writableEnded) return;
			const changed = [...this.#dirty], moved = [...this.#moved].filter(isBot);
			this.#dirty.clear();
			this.#moved.clear();
			if (this.#spent) { this.#spent = false; this.send({ type: "money", money: oohki.money }); }
			for (const bot of moved) this.send({ type: "works", bot, works: oohki.running(bot) });
			/** Whether what is kept is another now: some of it is known to all. And who holds something else. */
			let memory = this.#corrected;
			const holds = new Set<string>();
			this.#corrected = false;
			for (const id of changed) {
				const bot = bots.botOf(id);
				if (bot === undefined || !isBot(bot)) continue;
				const found = bots.turn(id), turn = found && oohki.show(bot, found);
				// It is seen in the one it was read in, which is another now as well.
				if (found?.readIn !== undefined) { this.#gone(id); continue; }
				if (turn ? this.#noteMemory(turn) : this.#memory.delete(id)) memory = true;
				if (!turn || turn.timed || turn.steps.some((s) => s.agreed || s.tool === "schedule")) holds.add(bot);
				if (turn) this.#turn(bot, turn); else this.#gone(id);
				// It was said to several, and one of them need not do it any more; or to nobody now.
				for (const p of turn ? [] : bots.postsOf(id)) { const post = oohki.post(p); this.send(post ? { type: "post", team: p.team, post } : { type: "unpost", team: p.team, id: p.id }); }
			}
			/** By their numbers: several reports are one post. */
			const posts = new Map(bots.posts({ after: this.#posted }).flatMap((p) => { this.#posted = p.id; const post = oohki.post(p); return post ? [[post.id, { type: "post", team: p.team, post }] as const] : []; }));
			for (const p of posts.values()) this.send(p);
			for (const bot of memory ? bots.list().map((b) => b.id) : holds) this.holds(bot);
			for (const id of memory ? this.#memory.keys() : []) {
				const bot = bots.botOf(id)!, found = isBot(bot) ? bots.turn(id) : undefined, turn = found && oohki.show(bot, found);
				if (turn && this.#noteMemory(turn)) this.#turn(bot, turn);
			}
			if (changed.length || moved.length) this.#aims();
		}
		end(): void { clearInterval(this.#beat); if (this.#timer) clearTimeout(this.#timer); this.#res.end(); }
	}
	const unwatch = [bots.watch((line) => { for (const l of live) l.changed(line); }), works.watch((w) => { for (const l of live) l.works(w.bot); }), oohki.watchHired((bot) => { for (const l of live) l.send({ type: "bot", bot }); if (bot.team === bot.id) called(bot.id); }), oohki.watchProviders(() => { for (const l of live) l.send({ type: "providers", providers: oohki.providers }); }), oohki.spending.watch(() => { for (const l of live) l.spent(); }), oohki.room.watch(() => { for (const l of live) l.send({ type: "room", room: oohki.room.page }); }), oohki.services.watch(() => { for (const l of live) l.send({ type: "services", services: oohki.services.page }); }), oohki.skills.watch(() => { for (const l of live) l.send({ type: "skills", skills: oohki.skills.page }); }), oohki.phones.watch(() => {
		const { on, phones } = oohki.phones.page;
		for (const l of live) if (l.phone === undefined) l.send({ type: "phones", phones: oohki.phones.page }); else if (!on || !phones.some((p) => p.id === l.phone)) l.end();
	})];

	const answer = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
		const own = `127.0.0.1:${(server.address() as { port: number }).port}`, hosts = [own, own.replace("127.0.0.1", "localhost")];
		const isFar = Phones.isFar(req.headers);
		if (isFar && !oohki.phones.admits(req.headers)) throw new Refused(403, "stranger", "no way in");
		// A stranger's domain can be made to point at 127.0.0.1; the browser then still names the domain here.
		if (!isFar && !hosts.includes(req.headers.host ?? "")) throw new Refused(403, "stranger", "not this address");
		if (req.headers.origin !== undefined && !hosts.some((h) => req.headers.origin === `http://${h}`)) throw new Refused(403, "stranger", "not this page");
		const where = new URL(req.url ?? "/", `http://${own}`).pathname, file = isFar ? undefined : FILES[where];
		if (file && (req.method === "GET" || req.method === "HEAD")) {
			res.writeHead(200, { ...HEADERS, "content-type": file[1] });
			res.end(req.method === "HEAD" ? undefined : fs.readFileSync(path.join(assets, file[0])));
			return;
		}
		if (!where.startsWith("/api/")) throw new Refused(404, "not_found", "nothing here");
		if (!isFar && where === "/api/prove" && req.method === "GET") {
			// Shows a page that this is the server its token is from, before the page sends the token.
			const nonce = new URL(req.url!, `http://${own}`).searchParams.get("nonce") ?? "";
			if (!/^[\w-]{16,64}$/.test(nonce)) throw new Refused(400, "bad_request", "a nonce expected");
			res.writeHead(200, { ...HEADERS, "content-type": "application/json" });
			res.end(JSON.stringify({ proof: createHmac("sha256", oohki.token).update(nonce).digest("hex") }));
			return;
		}
		const name = where.slice(5), pairs = isFar && name === "pair", phone = isFar ? oohki.phones.who(req.headers.authorization) : undefined;
		if (isFar && !pairs && !phone) throw new Refused(401, "no_phone", "This phone is not paired any more.");
		if (!isFar && !timingSafeEqual(digest(req.headers.authorization ?? ""), expected)) throw new Refused(401, "no_token", "Open Oohki with the address it printed when it started.");
		if (name === "live" && req.method === "GET") {
			res.writeHead(200, { ...HEADERS, "content-type": "text/event-stream; charset=utf-8" });
			if (phone !== undefined) oohki.phones.saw(phone);
			const l = new Live(res, phone);
			const gone = phone === undefined ? undefined : oohki.notices.here(phone);
			live.add(l);
			res.on("close", () => { live.delete(l); l.end(); gone?.(); });
			return;
		}
		if (name.startsWith("picture/") && req.method === "GET") {
			const it = bots.picture(name.slice(8)); if (!it) throw new Refused(404, "not_found", "no such picture");
			res.writeHead(200, { ...HEADERS, "content-type": it.type, "content-length": fs.statSync(it.file).size });
			// Who leaves in the middle of it does not want the rest.
			await pipeline(fs.createReadStream(it.file), res).catch(() => {});
			return;
		}
		if (phone !== undefined && name.startsWith("thing/") && req.method === "GET") {
			const [, kind, whose, at] = /^thing\/(goal|bot)\/([^/]+)\/(.+)$/.exec(name) ?? [], file = at === undefined ? undefined : oohki.fileOf(kind === "goal" ? { goal: Number(whose) } : { bot: decoded(whose!) }, decoded(at));
			if (file === undefined) throw new Refused(404, "not_found", "nothing here");
			if (file === "folder") throw new Refused(409, "folder", "a page is in there");
			res.writeHead(200, { ...HEADERS, "content-type": typeOf(file), "content-length": fs.statSync(file).size });
			await pipeline(fs.createReadStream(file), res).catch(() => {});
			return;
		}
		/** It says so of itself, as it does when it pairs. */
		const bell = phone !== undefined && name === "notices";
		if (phone !== undefined && !bell && !PHONE_MAY.has(name)) throw new Refused(403, "not_from_phone", "This can be done on the computer only.");
		if (req.method !== "POST" || !pairs && !bell && !Object.hasOwn(handlers, name)) throw new Refused(404, "not_found", "nothing here");
		if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new Refused(415, "bad_request", "JSON expected");
		const chunks: Buffer[] = [];
		let size = 0;
		const most = name === "say" || name === "post" ? WITH_ALL : BODY;
		// Read to its end even when it is too long, or the browser sees a broken connection instead of the reason.
		for await (const c of req as AsyncIterable<Buffer>) { if ((size += c.length) <= most) chunks.push(c); else if (size > 64 * BODY) break; }
		if (size > most) throw new Refused(413, "too_long", "This is too long for one line.");
		let body: unknown;
		try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new Refused(400, "bad_request", "JSON expected"); }
		if (typeof body !== "object" || body === null) throw new Refused(400, "bad_request", "JSON expected");
		const given = body as Record<string, unknown>, wanted = bell ? wantedOf(given) : undefined;
		if (wanted === null) throw new Refused(400, "bad_request", "no such phone can be called");
		const does = (): unknown => bell ? oohki.notices.want(phone, wanted).then(() => ({ ok: true })) : pairs ? oohki.phones.pair(text(given["code"]), text(given["name"])) : (handlers[name as keyof Handlers] as (b: object) => unknown)(given);
		if (phone !== undefined && !isTheirs(name, given)) throw new Refused(403, "not_from_phone", "This can be done on the computer only.");
		const key = req.headers["x-once"], came = await (phone === undefined ? does() : onlyOnce(typeof key === "string" ? `${phone} ${name} ${key}` : undefined, does));
		const result = phone !== undefined && name === "older" ? { ...came as Answers["older"], turns: (came as Answers["older"]).turns.map(forPhone) } : came;
		res.writeHead(200, { ...HEADERS, "content-type": "application/json" });
		res.end(JSON.stringify(result));
	};

	const server = http.createServer((req, res) => {
		answer(req, res).catch((e: unknown) => {
			const { status, code } = e instanceof Refused ? e : e instanceof PhoneError ? { status: { off: 409, wrong_code: 401, too_many: 429 }[e.code], code: e.code } : e instanceof ModelError || e instanceof ServiceError ? { status: 422, code: e.code } : e instanceof NotABotError ? { status: 400, code: "bad_request" } : { status: 500, code: "internal" };
			if (status === 500) console.error(e);
			if (res.headersSent) { res.end(); return; }
			// What is left of a refused upload is not read.
			res.writeHead(status, { ...HEADERS, "content-type": "application/json", connection: "close" });
			res.end(JSON.stringify({ error: { code, message: e instanceof Error ? e.message : String(e) } }));
		});
	});
	await new Promise<void>((ok, failed) => { server.once("error", failed); server.listen(port, "127.0.0.1", ok); });
	const { port: at } = server.address() as { port: number };
	void oohki.phones.served(at).catch((e: unknown) => { console.error(e); });
	return {
		url: `http://127.0.0.1:${(server.address() as { port: number }).port}/`,
		close: async () => { for (const u of unwatch) u(); for (const l of live) l.end(); server.closeAllConnections(); await new Promise((r) => server.close(r)); },
	};
}

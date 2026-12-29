// What the tests of a Bot that stands still have in common.
import { gate, newHome, until, type Call } from "./scripted.ts";
import { begin, crew, plan, type Crew } from "./team.ts";

/** Its service cannot be reached, which may be over in a moment; or there is no money left for it, which is not. */
export const AWAY = { code: "network" }, REFUSE: Call = { tool: "refuse", input: AWAY }, BROKE: Call = { tool: "refuse", input: {} }, CARD: Call = { tool: "read_file", input: { path: newHome() } }, READY = "The text is ready.", TWO = { team: [{ name: "Builder" }, { name: "Writer" }] }, MINUTE = 60_000;
export const set = (options: Parameters<typeof crew>[0] = {}): Crew => crew({ clock: { now: Date.UTC(2026, 11, 24, 9) }, next: () => "seen", ...options });
export const start = async (c: Crew, ...calls: Call[]): Promise<void> => { c.bots.say("chief", plan([begin(TWO), ...calls])); await c.yes(); await until(() => c.bots.turns("chief")[0]!.state === "done"); };
export const stands = (c: Crew, bot = "builder") => until(() => ["failed", "waiting"].includes(c.bots.turns(bot).at(-1)?.state ?? ""));
export const ended = (c: Crew, n: number) => until(() => c.bots.team!.task(n)?.state === "done");
/** So many minutes go by, and what follows from that has been done. */
export const later = async (c: Crew, minutes: number): Promise<void> => { c.bots.look(); c.clock.now += minutes * MINUTE; c.bots.look(); await new Promise((r) => setTimeout(r, 60)); await until(() => !["queued", "working"].includes(c.bots.turns("chief").at(-1)!.state)); };
export const told = (c: Crew): string[] => c.log.filter((a) => !a.step).map((a) => a.line).filter((l) => l.includes("What the others say below"));
/** A step that lasts until the gate is open. */
export const held = () => { const { shut, open } = gate(); return { open, HOLD: { tool: "hold", input: {} } as Call, tools: () => [{ tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { await shut; return { content: "x", isError: false as const }; } }, asks: () => false }] }; };

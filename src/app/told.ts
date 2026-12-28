// What of a line belongs into the conversation. The page draws by this, and the server sends by it: of a line that is over
// nothing else goes along.
import type { PageStep, PageTurn } from "./api.ts";

/** What is asked of a step here is known before anybody has looked where it was. */
type Seen = Pick<PageStep, "id" | "tool" | "state" | "input" | "card" | "agreed" | "before" | "memory" | "ended">;

const UNDER_WAY = new Set<PageTurn["state"]>(["queued", "working", "waiting"]);
/** It may go on after that, when it failed. */
export const isOver = ({ state }: Pick<PageTurn, "state">): boolean => !UNDER_WAY.has(state);

const LOOKS = new Set(["read_file", "open_folder", "run", "xcode", "read_page", "recall", "search_web", "reach", "helper", "use_tool", "try_page", "see_service", "read_skill"]);
/** A command that was to change something in a folder of the person's. */
const changes = ({ tool, input }: Seen): boolean => tool === "run" && Array.isArray(input["changes"]) && input["changes"].length > 0;
/** Only on the way to an answer: it changed nothing of the person's, and nobody has to know of it to understand the answer. */
const isOnTheWay = (s: Seen): boolean => LOOKS.has(s.tool) && !changes(s) || s.tool === "use_service" && !s.agreed;
/** The steps that belong into the conversation: what asks the person, what has come of the work, and what nobody knows the end of. */
export const isTold = (s: Seen): boolean => !!(s.card || s.memory || s.ended) || s.state === "unknown" || s.state === "done" && !isOnTheWay(s);

/** The person said yes to it. An upload to a repository of the goal has no card, for it had its yes with the goal. */
export const hadYes = (s: Seen): boolean => !!s.agreed || s.tool === "upload" && s.state === "done";

/** More than a word on the way: this may be the answer itself. In bytes, for one letter can be a whole word. */
export const isLong = (text: string): boolean => /\n\s*\S/.test(text) || new TextEncoder().encode(text).length > 160;
const FILES = new Set(["write_file", "edit_file"]);
/** What was said before a step stays with it. Before one that is only on the way, or a file, it stays when there is much of it:
 *  some give their answer first, and look something up or write it down after that. A card says itself what it is for. */
export const staysBefore = (s: Seen): boolean => !!s.before && (isLong(s.before) || !isOnTheWay(s) && !changes(s) && !FILES.has(s.tool));

/** Said before this step, but to the person, who had put in a word. */
export const isAnswer = ({ meanwhile }: Pick<PageTurn, "meanwhile">, s: Pick<Seen, "id">): boolean => !!meanwhile?.some((m) => m.answer === s.id);

/** Before which steps of a line its words are seen. The way to the answer is beside the conversation, not in it. Where no answer came, the last that was said stands for it. */
export function saidIn<S extends Seen>(turn: Pick<PageTurn, "state" | "reply" | "meanwhile"> & { readonly steps: readonly S[] }): (s: S) => boolean {
	const last = turn.reply || !isOver(turn) ? undefined : turn.steps.findLast((s) => s.before)?.id;
	return (s) => staysBefore(s) || s.id === last || isAnswer(turn, s);
}

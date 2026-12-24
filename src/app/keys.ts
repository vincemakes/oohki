// Keys to model services live in the system's keychain: never in a file of ours, a log, or a command line others can list.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";

export interface Keys {
	/** Whether they are still there after Oohki ended. */
	readonly last: boolean;
	get(account: string): Promise<string | undefined>;
	/** Printable ASCII only. */
	set(account: string, key: string): Promise<void>;
	remove(account: string): Promise<void>;
}

const SERVICE = "Oohki model key";
/** The tool takes a line of 4096 characters and no more, and each of a key is two in it. What is longer is kept in parts, and
 *  each says how many there are and which belong together. */
const PART = 1_400, PARTS = /^in-parts ([0-9a-f]{8}) (\d+) /, more = (account: string, n: number): string => n ? `${account} part ${n + 1}` : account;
const quoted = (s: string): string => `"${s.replace(/["\\]/g, "\\$&")}"`;

/** macOS, by its own `security` tool. The commands go in through its input, so a key is in no process list.
 *  `file`: another keychain than the person's own, for tests. */
export class MacKeychain implements Keys {
	readonly last = true;
	readonly #file: string | undefined;
	constructor(file?: string) { this.#file = file; }

	async #security(command: string): Promise<{ readonly code: number; readonly out: string }> {
		const child = spawn("/usr/bin/security", ["-i"], { stdio: ["pipe", "pipe", "ignore"] });
		let out = "";
		child.stdout.on("data", (d) => { out += d; });
		child.stdin.end(`${command}${this.#file ? ` ${quoted(this.#file)}` : ""}\n`);
		return new Promise((done, failed) => { child.on("error", failed); child.on("close", (code) => done({ code: code ?? 1, out })); });
	}

	async #get(account: string): Promise<string | undefined> {
		const { code, out } = await this.#security(`find-generic-password -s ${quoted(SERVICE)} -a ${quoted(account)} -w`);
		return code === 0 && out.trim() ? out.replace(/\n$/, "") : undefined;
	}
	/** What was only half written when Oohki went down is not there. */
	async get(account: string): Promise<string | undefined> {
		const first = await this.#get(account), [head, , count] = PARTS.exec(first ?? "") ?? [];
		if (first === undefined || head === undefined) return first?.trim();
		const parts = [first, ...await Promise.all(Array.from({ length: Number(count) - 1 }, (_, i) => this.#get(more(account, i + 1))))];
		return parts.every((p) => p?.startsWith(head)) ? parts.map((p) => p!.slice(head.length)).join("") : undefined;
	}

	async set(account: string, key: string): Promise<void> {
		const all = key.match(new RegExp(`[^]{1,${PART}}`, "g")) ?? [], head = all.length > 1 ? `in-parts ${randomBytes(4).toString("hex")} ${all.length} ` : "";
		// As hex: nothing in a key can then mean something to the tool.
		for (const [i, part] of all.entries()) await this.#security(`add-generic-password -U -s ${quoted(SERVICE)} -a ${quoted(more(account, i))} -X ${Buffer.from(head + part, "utf8").toString("hex")}`);
		if (await this.get(account) !== key) throw new Error("The keychain did not take the key.");
		await this.#remove(account, all.length);
	}

	async remove(account: string): Promise<void> { await this.#remove(account, 0); }
	async #remove(account: string, from: number): Promise<void> {
		for (let n = from; (await this.#security(`delete-generic-password -s ${quoted(SERVICE)} -a ${quoted(more(account, n))}`)).code === 0; n++);
	}
}

/** Where there is no keychain we know how to use, a key is kept until Oohki ends and no longer. */
export class KeysUntilExit implements Keys {
	readonly last = false;
	readonly #keys = new Map<string, string>();
	async get(account: string): Promise<string | undefined> { return this.#keys.get(account); }
	async set(account: string, key: string): Promise<void> { this.#keys.set(account, key); }
	async remove(account: string): Promise<void> { this.#keys.delete(account); }
}

export const systemKeys = (): Keys => process.platform === "darwin" ? new MacKeychain() : new KeysUntilExit();

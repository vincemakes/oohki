// Pictures that the person sends along with a line, and those that a Bot shows them. Each is a file, and the line keeps its name. Of
// the person's the model is given the picture itself; and it is told where the file is, so that one Bot can send another to it, and
// look again when the picture is long gone from what it is given. All of a team can read there, and none of another team.
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ContentBlock, ImageContentBlock } from "@vincemakes/kiso-core";

type Kind = NonNullable<ImageContentBlock["mediaType"]>;
const KINDS: Readonly<Record<string, Kind>> = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
/** These a Bot can show, and no model is given them. */
const FILMS: Readonly<Record<string, string>> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
/** Of a team, by its chief, and then the file. */
const NAME = /^[a-z0-9-]+\/[0-9a-f]{32}\.(png|jpg|gif|webp|mp4|mov|webm)$/;
/** A larger one is not shown, only named. */
const MOST = 100 << 20;

/** What it is, by its own first bytes: a name is only what somebody says. Undefined: nothing that a model can look at. */
export function kindOf(bytes: Uint8Array): string | undefined {
	const start = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
	return start.startsWith("\x89PNG\r\n\x1a\n") ? "png" : start.startsWith("\xff\xd8\xff") ? "jpg" : /^GIF8[79]a/.test(start) ? "gif" : /^RIFF[^]{4}WEBP$/.test(start) ? "webp" : undefined;
}
/** The same for a video. Some pictures and sounds begin like one, and say in the next four letters that they are none. */
function filmOf(bytes: Uint8Array): string | undefined {
	const start = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
	return start.startsWith("\x1a\x45\xdf\xa3") ? "webm" : start.slice(4, 8) !== "ftyp" || /^(hei|hev|mif|msf|avi|M4A|M4B)/.test(start.slice(8)) ? undefined : start.slice(8) === "qt  " ? "mov" : "mp4";
}

export class Pictures {
	readonly #dir: string;
	/** `home`: Oohki's folder. */
	constructor(home: string) { this.#dir = path.join(fs.realpathSync.native(home), "pictures"); }

	/** Where those of a team are. */
	folder(team: string): string { const dir = path.join(this.#dir, team); fs.mkdirSync(dir, { recursive: true }); return dir; }

	/** The names to keep with the line. The same picture is one file, however often it is sent. */
	keep(team: string, pictures: readonly Uint8Array[]): string[] {
		return pictures.map((bytes) => {
			const kind = kindOf(bytes);
			if (!kind) throw new Error("This is no picture that a model can look at.");
			const name = called(bytes, kind), file = path.join(this.folder(team), name);
			if (!fs.existsSync(file)) { fs.writeFileSync(`${file}.new`, bytes, { mode: 0o600, flush: true }); fs.renameSync(`${file}.new`, file); }
			return `${team}/${name}`;
		});
	}

	/** A file as it is now, picture or video. Undefined: it is neither, or too large, or gone. */
	copy(team: string, from: string): string | undefined {
		const file = path.join(this.folder(team), `${randomUUID()}.new`);
		try {
			const is = fs.statSync(from); if (!is.isFile() || is.size > MOST) return undefined;
			// On a Mac's disk this takes no room until one of the two is another.
			fs.copyFileSync(from, file, fs.constants.COPYFILE_FICLONE); fs.chmodSync(file, 0o600);
			const bytes = fs.readFileSync(file), kind = kindOf(bytes) ?? filmOf(bytes); if (!kind) return undefined;
			const name = called(bytes, kind); fs.renameSync(file, path.join(this.folder(team), name));
			return `${team}/${name}`;
		} catch { return undefined; } finally { fs.rmSync(file, { force: true }); }
	}

	/** For the page: where it is, and what. */
	shown(name: string): { readonly file: string; readonly type: string } | undefined { const kind = NAME.exec(name)?.[1] ?? "", type = KINDS[kind] ?? FILMS[kind], file = path.join(this.#dir, name); return type && fs.existsSync(file) ? { file, type } : undefined; }
	/** For the model. */
	given(names: readonly string[]): ImageContentBlock[] { return names.flatMap((n) => { const p = this.shown(n), mediaType = KINDS[path.extname(n).slice(1)]; return p && mediaType ? [{ type: "image", sourceType: "base64", mediaType, data: fs.readFileSync(p.file).toString("base64") }] : []; }); }
	/** Where they are, in words. */
	where(names: readonly string[]): string { return names.map((n) => path.join(this.#dir, n)).join(", "); }
	/** What the model is told of those it is given. */
	told(names: readonly string[]): string { return names.length === 0 ? "" : `${names.length === 1 ? "The picture they sent with this is the file" : "The pictures they sent with this are, in their order, the files"} ${this.where(names)}. Your team can read there too.`; }
}

const called = (bytes: Uint8Array, kind: string): string => `${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}.${kind}`;

export const picturesIn = (content: string | readonly ContentBlock[]): ImageContentBlock[] => typeof content === "string" ? [] : content.filter((b) => b.type === "image");

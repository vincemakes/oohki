// Pictures that the person sends along with a line. Each is a file, and the line keeps its name. The model is given the picture
// itself; and it is told where the file is, so that one Bot can send another to it, and look again when the picture is long gone
// from what it is given. All of a team can read there, and none of another team.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ContentBlock, ImageContentBlock } from "@vincemakes/kiso-core";

type Kind = NonNullable<ImageContentBlock["mediaType"]>;
const KINDS: Readonly<Record<string, Kind>> = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
/** Of a team, by its chief, and then the file. */
const NAME = /^[a-z0-9-]+\/[0-9a-f]{32}\.(png|jpg|gif|webp)$/;

/** What it is, by its own first bytes: a name is only what somebody says. Undefined: nothing that a model can look at. */
export function kindOf(bytes: Uint8Array): string | undefined {
	const start = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
	return start.startsWith("\x89PNG\r\n\x1a\n") ? "png" : start.startsWith("\xff\xd8\xff") ? "jpg" : /^GIF8[79]a/.test(start) ? "gif" : /^RIFF[^]{4}WEBP$/.test(start) ? "webp" : undefined;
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
			const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}.${kind}`, file = path.join(this.folder(team), name);
			if (!fs.existsSync(file)) { fs.writeFileSync(`${file}.new`, bytes, { mode: 0o600, flush: true }); fs.renameSync(`${file}.new`, file); }
			return `${team}/${name}`;
		});
	}

	#read(name: string): ImageContentBlock | undefined {
		const file = path.join(this.#dir, name), mediaType = KINDS[NAME.exec(name)?.[1] ?? ""];
		return mediaType && fs.existsSync(file) ? { type: "image", sourceType: "base64", mediaType, data: fs.readFileSync(file).toString("base64") } : undefined;
	}
	/** For the page. */
	shown(name: string): string | undefined { const p = this.#read(name); return p && `data:${p.mediaType};base64,${p.data}`; }
	/** For the model. */
	given(names: readonly string[]): ImageContentBlock[] { return names.flatMap((n) => this.#read(n) ?? []); }
	/** Where they are, in words. */
	where(names: readonly string[]): string { return names.map((n) => path.join(this.#dir, n)).join(", "); }
	/** What the model is told of those it is given. */
	told(names: readonly string[]): string { return names.length === 0 ? "" : `${names.length === 1 ? "The picture they sent with this is the file" : "The pictures they sent with this are, in their order, the files"} ${this.where(names)}. Your team can read there too.`; }
}

export const picturesIn = (content: string | readonly ContentBlock[]): ImageContentBlock[] => typeof content === "string" ? [] : content.filter((b) => b.type === "image");

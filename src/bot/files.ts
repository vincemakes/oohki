import fs from "node:fs";

/** The whole text or nothing of it, whenever the power goes. */
export function writeWhole(file: string, text: string, mode = 0o644): void {
	fs.writeFileSync(`${file}.new`, text, { mode, flush: true });
	fs.renameSync(`${file}.new`, file);
}

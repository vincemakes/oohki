// Building an app with Xcode and trying it in an iPhone simulator. All that Oohki knows of either is in this folder: the tool, when
// there is one, what the box of commands is given for it, and whose simulators run.
import fs from "node:fs";
import { defineTool } from "@vincemakes/kiso-core";
import { runBoxed, told, type Bots, type BotTool, type Ran } from "../bot/index.ts";
import type { Room } from "../app/room.ts";
import { hasXcode, held } from "./held.ts";
import { Simulators } from "./simulators.ts";
import { runTests, SIMULATOR, TEST, type Tests } from "./tests.ts";

/** This computer has them once, whoever asks. */
const all = new Simulators();
const no = (content: string) => ({ content, isError: true as const, errorKind: "precondition" as const });
const string = (description: string) => ({ type: "string", description });

/** For a Bot on a computer with Xcode; without one there is nothing. The box holds what it runs, so nobody is asked. */
export function xcode(bot: string, bots: Pick<Bots, "boxOf" | "reaches">, room: Pick<Room, "counts">, simulators = all): BotTool[] {
	if (!hasXcode()) return [];
	room.counts(simulators);
	return [{
		asks: () => false, forProgram: true,
		tool: defineTool<{ command?: string; tests?: Tests; seconds?: number }>({
			name: "xcode",
			description: "Build and try apps with Xcode, Swift packages and iPhone simulators, which your own commands cannot use. Give a shell command: it reads and writes where yours do, without internet and without signing. $HOME there is yours and stays, $TMPDIR goes with the command. Or give tests, to run an app's tests in a simulator. All Bots together have one simulator at a time: name it by its id, and shut it down when you are done.",
			parameters: {
				type: "object", additionalProperties: false,
				properties: {
					command: string("For /bin/sh on macOS."),
					tests: {
						type: "object", required: ["file", "simulator"], additionalProperties: false, description: "In place of command: tests that one has built with xcodebuild build-for-testing.",
						properties: { file: string("The .xctestrun it made in Build/Products."), simulator: string("Its id."), only: { type: "array", items: { type: "string" }, description: "Target, Target/Class or Target/Class/test. All if left out." } },
					},
					seconds: { type: "integer", minimum: 1, maximum: 3600, description: "How long it may take. 600 if left out." },
				},
			},
			execute: async ({ command, tests, seconds = 600 }, { signal }) => {
				const box = bots.boxOf(bot);
				const end = async (names: string, run: () => Promise<Ran>, limit?: string) => { simulators.named(names); const ran = await run(), lost = [ran.lost, simulators.why(names)].filter(Boolean).join("\n"); return told({ ...ran, ...(lost ? { lost } : {}) }, seconds, limit); };
				if (command !== undefined && tests === undefined) return end(command, () => runBoxed(command, { ...held(box), seconds, signal }), "(If that was a limit of yours: it writes in your folders, $HOME and $TMPDIR, reads there and in opened folders, and has no internet.)");
				if (command !== undefined || tests === undefined) return no("Give a command or tests, one of the two.");
				const { file, simulator, only } = tests, at = bots.reaches(bot, file);
				if (!at?.own) return no(`${file} is not in a folder of yours.`);
				if (!at.full.endsWith(".xctestrun") || !fs.statSync(at.full, { throwIfNoEntry: false })?.isFile()) return no(`${file} is not an .xctestrun file. xcodebuild build-for-testing makes one in Build/Products of its -derivedDataPath.`);
				if (!SIMULATOR.test(simulator)) return no("simulator is the id of one, as xcrun simctl list devices shows it.");
				const odd = only?.find((t) => !TEST.test(t));
				if (odd !== undefined) return no(`${odd} names no test. Target, Target/Class or Target/Class/test does.`);
				return end(simulator, () => runTests({ file: at.full, simulator, ...(only ? { only } : {}) }, { scratch: box.scratch, seconds, signal }));
			},
		}),
	}];
}

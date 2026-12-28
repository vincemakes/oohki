// What a Bot writes is text with marks. Nothing in it is loaded: a picture is a link, and a link opens only the web or a letter.
import SwiftUI

struct Marks: View {
	private enum Block { case text(String), heading(String), item(String, String, Int), code(String), rule }
	private let blocks: [Block]
	init(_ text: String) { blocks = Marks.read(text) }

	var body: some View {
		VStack(alignment: .leading, spacing: 9) {
			ForEach(Array(blocks.enumerated()), id: \.offset) { _, b in
				switch b {
				case .text(let s): Text(Marks.inline(s))
				case .heading(let s): Text(Marks.inline(s)).fontWeight(.semibold).padding(.top, 2)
				case .item(let mark, let s, let deep): HStack(alignment: .firstTextBaseline, spacing: 8) { Text(mark).foregroundStyle(Color.mute).monospacedDigit(); Text(Marks.inline(s)) }.padding(.leading, CGFloat(deep) * 16)
				case .code(let s): ScrollView(.horizontal, showsIndicators: false) { Text(s).font(.of(13, design: .monospaced)).padding(12) }.background(Color.ground.opacity(0.7), in: RoundedRectangle(cornerRadius: 12))
				case .rule: Rectangle().fill(Color.line).frame(height: 1)
				}
			}
		}
		.font(.of(16)).lineSpacing(3).tint(.ink).textSelection(.enabled)
		.environment(\.openURL, OpenURLAction { ["https", "http", "mailto"].contains($0.scheme?.lowercased() ?? "") ? .systemAction : .discarded })
	}

	private static func read(_ text: String) -> [Block] {
		var out: [Block] = [], words: [String] = [], code: [String]?
		func flush() { if !words.isEmpty { out.append(.text(words.joined(separator: "\n"))); words = [] } }
		for line in text.replacingOccurrences(of: "\r\n", with: "\n").split(separator: "\n", omittingEmptySubsequences: false).map(String.init) {
			let bare = line.trimmingCharacters(in: .whitespaces)
			if bare.hasPrefix("```") { if let c = code { out.append(.code(c.joined(separator: "\n"))); code = nil } else { flush(); code = [] }; continue }
			if code != nil { code!.append(line); continue }
			if bare.isEmpty { flush(); continue }
			if let m = bare.wholeMatch(of: /#{1,6}\s+(.+?)\s*#*/) { flush(); out.append(.heading(String(m.1))); continue }
			if bare.wholeMatch(of: /(-{3,}|\*{3,}|_{3,})/) != nil { flush(); out.append(.rule); continue }
			let deep = min(3, line.prefix { $0 == " " || $0 == "\t" }.reduce(0) { $0 + ($1 == "\t" ? 2 : 1) } / 2)
			if let m = bare.wholeMatch(of: /[\-*+]\s+(.+)/) { flush(); out.append(.item("\u{2022}", String(m.1), deep)); continue }
			if let m = bare.wholeMatch(of: /(\d{1,3})[.)]\s+(.+)/) { flush(); out.append(.item("\(m.1).", String(m.2), deep)); continue }
			// A table stays as it was written, line under line.
			if bare.hasPrefix("|") { flush(); if case .code(let had)? = out.last, had.hasPrefix("|") { out[out.count - 1] = .code("\(had)\n\(bare)") } else { out.append(.code(bare)) }; continue }
			words.append(bare)
		}
		if let c = code { out.append(.code(c.joined(separator: "\n"))) }
		flush()
		return out
	}
	private static func inline(_ s: String) -> AttributedString {
		var a = (try? AttributedString(markdown: s.replacing(/!\[([^\]]*)\]\(/) { "[\($0.1.isEmpty ? "picture" : $0.1)](" }, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s)
		for run in a.runs {
			if run.link != nil { a[run.range].underlineStyle = .single }
			if run.inlinePresentationIntent?.contains(.code) == true { a[run.range].font = .of(14.5, design: .monospaced) }
		}
		return a
	}
	/// Takes out of a text what can be shown, to stand under the words.
	static func apart(_ text: String, _ shows: [Shown]) -> (words: String, shown: [(name: String, what: String)]) {
		var shown: [(name: String, what: String)] = []
		let words = text.replacing(/!\[([^\]]*)\]\(<?([^)>]+)>?\)/) { m in
			guard let it = shows.first(where: { $0.said == m.2 }) else { return String(m.0) }
			if !shown.contains(where: { $0.name == it.name }) { shown.append((it.name, String(m.1))) }
			return ""
		}
		return (words.trimmingCharacters(in: .whitespacesAndNewlines), shown)
	}
	/// The words without the marks, in one line.
	static func bare(_ s: String) -> String {
		String(s.prefix(400)).replacing(/!?\[([^\]]*)\]\([^)]*\)/) { String($0.1) }.replacing(/(?m)^\s*(#+|[\-*>]|\d+\.)\s+/, with: "").replacing(/[*_`]{1,3}/, with: "").replacing(/\s+/, with: " ").trimmingCharacters(in: .whitespaces)
	}
}

// What a Bot writes is text with marks. Nothing in it is loaded: a picture is a link, and a link opens only the web or a letter.
import SwiftUI

struct Marks: View {
	private enum Block { case text(String), heading(String, Int), item(String, String, Int), code(String), table([[String]]), quote(String), rule }
	private let blocks: [Block]
	/// A paper has the whole screen, and headings that are seen when one looks for them.
	private let paper: Bool
	init(_ text: String, paper: Bool = false) { blocks = Marks.read(text); self.paper = paper }

	var body: some View {
		VStack(alignment: .leading, spacing: paper ? 12 : 9) {
			ForEach(Array(blocks.enumerated()), id: \.offset) { _, b in
				switch b {
				case .text(let s): Text(Marks.inline(s)).fixedSize(horizontal: false, vertical: true)
				case .heading(let s, let level): Text(Marks.inline(s)).font(.of(paper ? [28, 22, 18][min(level, 3) - 1] : 16, weight: paper && level < 3 ? .bold : .semibold)).fixedSize(horizontal: false, vertical: true).padding(.top, paper ? 8 : 2).accessibilityAddTraits(.isHeader)
				case .table(let rows): Rows(rows: rows)
				case .item(let mark, let s, let deep): HStack(alignment: .firstTextBaseline, spacing: 8) { Text(mark).foregroundStyle(Color.mute).monospacedDigit(); Text(Marks.inline(s)).fixedSize(horizontal: false, vertical: true) }.padding(.leading, CGFloat(deep) * 16)
				case .code(let s): ScrollView(.horizontal, showsIndicators: false) { Text(s).font(.of(13, design: .monospaced)).padding(12) }.background(Color.ground.opacity(0.7), in: RoundedRectangle(cornerRadius: 12))
				case .quote(let s): Text(Marks.inline(s)).foregroundStyle(Color.mute).fixedSize(horizontal: false, vertical: true).padding(.leading, 14).overlay(alignment: .leading) { Capsule().fill(Color.mute.opacity(0.4)).frame(width: 3) }
				case .rule: Rectangle().fill(Color.line).frame(height: 1)
				}
			}
		}
		.font(.of(16)).lineSpacing(3).tint(.ink).textSelection(.enabled)
		.environment(\.openURL, OpenURLAction { ["https", "http", "mailto"].contains($0.scheme?.lowercased() ?? "") ? .systemAction : .discarded })
	}

	private static func read(_ text: String) -> [Block] {
		var out: [Block] = [], words: [String] = [], code: [String]?, follows = false, quotes = false
		func flush() { if !words.isEmpty { out.append(.text(words.joined(separator: "\n"))); words = [] } }
		for line in text.replacingOccurrences(of: "\r\n", with: "\n").split(separator: "\n", omittingEmptySubsequences: false).map(String.init) {
			let bare = line.trimmingCharacters(in: .whitespaces)
			if bare.hasPrefix("```") { if let c = code { out.append(.code(c.joined(separator: "\n"))); code = nil } else { flush(); code = [] }; continue }
			if code != nil { code!.append(line); continue }
			if bare.isEmpty { flush(); follows = false; quotes = false; continue }
			if let m = bare.wholeMatch(of: /(#{1,6})\s+(.+?)\s*#*/) { flush(); out.append(.heading(String(m.2), m.1.count)); continue }
			if bare.wholeMatch(of: /(-{3,}|\*{3,}|_{3,})/) != nil { flush(); out.append(.rule); continue }
			let deep = min(3, line.prefix { $0 == " " || $0 == "\t" }.reduce(0) { $0 + ($1 == "\t" ? 2 : 1) } / 2)
			if let m = bare.wholeMatch(of: /[\-*+]\s+(.+)/) { flush(); out.append(.item("\u{2022}", String(m.1), deep)); continue }
			if let m = bare.wholeMatch(of: /(\d{1,3})[.)]\s+(.+)/) { flush(); out.append(.item("\(m.1).", String(m.2), deep)); continue }
			if let m = bare.wholeMatch(of: /(?:>\s?)+(.*)/) {
				flush()
				if case .quote(let had)? = out.last, quotes { out[out.count - 1] = .quote("\(had)\n\(m.1)") } else { out.append(.quote(String(m.1))) }
				quotes = true; continue
			}
			quotes = false
			if bare.hasPrefix("|") {
				flush()
				let isRule = bare.wholeMatch(of: /[|:\-\s]+/) != nil, cells = bare.dropFirst().dropLast(bare.hasSuffix("|") && bare.count > 1 ? 1 : 0).replacing("\\|", with: "\u{1}").split(separator: "|", omittingEmptySubsequences: false).map { $0.replacing("\u{1}", with: "|").trimmingCharacters(in: .whitespaces) }
				if case .table(let had)? = out.last, follows { if !isRule { out[out.count - 1] = .table(had + [cells]) } } else if !isRule { out.append(.table([cells])) }
				follows = true; continue
			}
			follows = false
			words.append(bare)
		}
		if let c = code { out.append(.code(c.joined(separator: "\n"))) }
		flush()
		return out
	}
	static func inline(_ s: String) -> AttributedString {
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

/// As wide as it would like to be, up to a point, and then as high as it needs: also where a table only asks how high one line is.
private struct Wide: Layout {
	let most: CGFloat
	private func size(_ all: Subviews) -> CGSize { let one = all[0].sizeThatFits(.unspecified); return one.width <= most ? one : all[0].sizeThatFits(ProposedViewSize(width: most, height: nil)) }
	func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { size(subviews) }
	func explicitAlignment(of guide: VerticalAlignment, in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGFloat? { subviews[0].dimensions(in: ProposedViewSize(size(subviews)))[guide] }
	func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) { subviews[0].place(at: bounds.origin, proposal: ProposedViewSize(size(subviews))) }
}

/// A table, its first row the names of the columns. It is as wide as it needs to be, and moves by itself.
struct Rows: View {
	static let most = 300
	let rows: [[String]]
	var body: some View {
		ScrollView(.horizontal, showsIndicators: false) {
			Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 22, verticalSpacing: 0) {
				ForEach(Array(rows.prefix(Rows.most).enumerated()), id: \.offset) { i, row in
					if i > 0 { Rectangle().fill(Color.line).frame(height: 1).gridCellUnsizedAxes(.horizontal) }
					GridRow { ForEach(Array(row.enumerated()), id: \.offset) { cell in Wide(most: 260) { Text(Marks.inline(cell.element)).font(.of(15, weight: i == 0 ? .semibold : nil)) } } }.padding(.vertical, 9)
				}
			}.textSelection(.enabled)
		}
		if rows.count > Rows.most { Text(Texts.moreRows(rows.count - Rows.most)).font(.of(14)).foregroundStyle(Color.mute) }
	}
	/// Values with a sign between them. One in quotes may hold that sign, and lines.
	static func read(_ text: String, by sign: Character) -> [[String]] {
		var rows: [[String]] = [], row: [String] = [], cell = "", quoted = false, last: Character?
		for c in text {
			if c == "\"" { if !quoted, last == "\"" { cell.append(c) }; quoted.toggle() } else if quoted { cell.append(c) } else if c == sign { row.append(cell); cell = "" } else if c.isNewline { rows.append(row + [cell]); row = []; cell = "" } else { cell.append(c) }
			last = c
		}
		if !cell.isEmpty || !row.isEmpty { rows.append(row + [cell]) }
		return rows.filter { $0 != [""] }
	}
}

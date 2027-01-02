// What waits for a yes. All that it would do is here to be read, and what cannot be taken back wants a face first.
import LocalAuthentication
import SwiftUI

extension Step {
	/// Nothing of these leaves the computer or changes a file of the person's, and each can be undone there. All else wants a face, so
	/// a yes to it is only ever given with the button.
	var isHarmless: Bool { ["remember", "forget", "hire_bot"].contains(tool) }
}
/// The cards that are seen just now in the conversation that is open.
final class InView {
	static let shared = InView()
	var cards: Set<String> = []
	func one(_ card: String?) -> String? { card.flatMap { cards.contains($0) ? $0 : nil } }
}
extension EnvironmentValues {
	/// Set to true: an answer came too late. The card is gone by then, so who has it on the page says that.
	@Entry var tooLate: Binding<Bool> = .constant(false)
}
private struct HearsLate: ViewModifier {
	@State private var late = false
	func body(content: Content) -> some View { content.environment(\.tooLate, $late).alert(Texts.tooLate, isPresented: $late) { Button("OK") {} } message: { Text(Texts.tooLateMore) } }
}
extension View { func hearsLate() -> some View { modifier(HearsLate()) } }
/// Whether what was pressed still counted.
struct Counted: Decodable {
	var ok: Bool
	static func said(_ data: Data) -> Bool { (try? JSONDecoder().decode(Counted.self, from: data))?.ok ?? true }
}

enum Owner {
	/// Whether the one who holds the phone is the one whose it is. Nil: yes. Else why not, or nothing when they thought better of it.
	static func proves() async -> String? {
		let context = LAContext()
		guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else { return Texts.noPasscode }
		return (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: Texts.faceID)) == true ? nil : ""
	}
}

/// A question with yes and no.
struct Choice<Details: View>: View {
	let title: String, risky: Bool
	var reason: String?
	/// The reason is one to stop at.
	var grave = false
	let answer: (Bool) async throws(LinkError) -> Void
	@ViewBuilder var details: Details
	@State private var wrong: String?
	var body: some View {
		VStack(alignment: .leading, spacing: 14) {
			VStack(alignment: .leading, spacing: 4) { Text(title).font(.of(17, weight: .semibold)); if let reason { Text(reason).font(.of(14, weight: grave ? .semibold : .regular)).foregroundStyle(grave ? Color.ink : .mute) } }.fixedSize(horizontal: false, vertical: true)
			details
			if let wrong { Text(wrong).font(.of(14, weight: .medium)) }
			HStack(spacing: 8) {
				Do { () throws(LinkError) in
					wrong = nil
					if risky, let no = await Owner.proves() { wrong = no.isEmpty ? nil : no; return }
					try await answer(true)
				} label: { Text(Texts.yes) }.buttonStyle(Pill(strong: true, wide: true))
				Do { () throws(LinkError) in try await answer(false) } label: { Text(Texts.no) }.buttonStyle(Pill(wide: true))
			}
		}.frame(maxWidth: .infinity, alignment: .leading).carded()
	}
}

struct CardView: View {
	let bot: Bot, step: Step
	@Environment(Link.self) private var link
	@Environment(\.tooLate) private var late
	private struct Answer: Encodable { var bot: String; var card: String; var yes: Bool }
	var body: some View {
		Choice(title: step.words, risky: !step.isHarmless, reason: CardView.reason(step), grave: step.isPublic == true) { yes throws(LinkError) in if !Counted.said(try await link.ask("answer", Answer(bot: bot.id, card: step.card ?? "", yes: yes))) { late.wrappedValue = true } } details: {
			VStack(alignment: .leading, spacing: 11) { ForEach(Array(CardView.details(step).enumerated()), id: \.offset) { _, d in Detail(name: d.name, text: d.text) } }
		}
	}
	/// Why it is asked at all, where that is not plain.
	static func reason(_ s: Step) -> String? {
		switch s.tool {
		case "remember": s.inLong == true ? Texts.rememberLong : Texts.rememberWhy
		case "hire_bot": s.leads == nil ? nil : Texts.leadsWhy(s.place ?? "")
		case "upload": s.isPublic.map { $0 ? Texts.isPublic : Texts.isPrivate }
		case "schedule": s.watches == nil ? nil : Texts.watchesWhy
		default: nil
		}
	}
	/// Each with its name. What Oohki has not worked out is shown as it was given, so that nothing is agreed to unseen.
	static func details(_ s: Step) -> [(name: String, text: String)] {
		var out: [(name: String, text: String)] = []
		func add(_ name: String, _ text: String?) { if let text, !text.isEmpty { out.append((name, text)) } }
		if let p = s.plan {
			add(Texts.takesPlace, p.instead.map(Texts.endsFor)); add(Texts.staysOpen, p.beside?.joined(separator: "\n"))
			add(Texts.what, p.what); add(Texts.doneWhen, p.doneWhen.map { "\u{2022} \($0)" }.joined(separator: "\n")); add(Texts.takes, p.hours.map(Texts.hours)); add(Texts.who, p.team.map { $0.does.isEmpty ? $0.name : "\($0.name): \($0.does)" }.joined(separator: "\n"))
			add(Texts.reads, (p.folders + p.sites).joined(separator: "\n"))
			return out
		}
		if let t = s.sets { add(Texts.what, t.task); add(Texts.when, t.rhythm()); return out }
		if let w = s.watches { add(Texts.what, w.task); add(Texts.when, w.rhythm()); add(Texts.command, w.command); add(Texts.prints, w.prints.map { $0.isEmpty ? Texts.nothingPrinted : $0 }); return out }
		if let h = s.hands { add(Texts.what, h.task); add(Texts.file, h.files.joined(separator: "\n")); return out }
		if s.replaces == true { add("", Texts.replaces) }
		// Where it goes is in the title.
		var input = s.input ?? [:]
		if s.tool == "upload", s.place != nil { input["to"] = nil; if let from = input.removeValue(forKey: "folder")?.shown { add(Texts.what, [".", "./", "/", ""].contains(from) ? Texts.wholeFolder : from) } }
		if s.leads != nil { input["name"] = nil; input["team"] = nil }
		add(Texts.instead, s.concerns); add(Texts.why, input["why"]?.shown)
		// The numbers of what is kept say nothing to the person. What they stand for is above.
		if s.concerns != nil { input["replaces"] = nil; input["facts"] = nil }
		if case .yes(let all)? = input.removeValue(forKey: "for_all"), all { add("", Texts.forAll) }
		for (k, v) in input.sorted(by: { $0.key < $1.key }) where k != "why" { add(k == "url" ? Texts.address : k.prefix(1).uppercased() + k.dropFirst().replacingOccurrences(of: "_", with: " "), v.shown) }
		return out
	}
}
private struct Detail: View {
	let name: String, text: String
	@State private var all = false
	private var long: Bool { text.count > 360 || text.count(where: { $0 == "\n" }) > 8 }
	var body: some View {
		VStack(alignment: .leading, spacing: 3) {
			if !name.isEmpty { Text(name).font(.of(13)).foregroundStyle(Color.mute) }
			Text(text).font(.of(15)).lineSpacing(2).lineLimit(all || !long ? nil : 8).textSelection(.enabled)
			if long, !all { Button { all = true } label: { Text(Texts.all).reach(12) }.font(.of(14, weight: .semibold)).tint(.ink) }
		}.frame(maxWidth: .infinity, alignment: .leading)
	}
}
extension View {
	func carded() -> some View { let shape = RoundedRectangle(cornerRadius: 24); return padding(18).background { shape.fill(Color.up).shadow(color: .black.opacity(0.06), radius: 14, y: 5) }.overlay { shape.stroke(Color.line, lineWidth: 1) } }
}

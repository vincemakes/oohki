// The pages at the root, and what waits for them: seen from each of these, and answered in one place.
import SwiftUI

struct GoalID: Hashable { let id: Int }

/// The first level: below are the pages, and Oohki.
struct Home: View {
	let go: (Place) -> Void, goal: (GoalID) -> Void
	private enum Tab: CaseIterable {
		case chat, now, made
		var icon: String { switch self { case .chat: "bubble.left"; case .now: "waveform.path.ecg"; case .made: "square.grid.2x2" } }
		var name: String { switch self { case .chat: Texts.chat; case .now: Texts.now; case .made: Texts.made } }
	}
	@Environment(Link.self) private var link
	@State private var tab = Tab.chat
	@State private var open = false

	var body: some View {
		Group { switch tab { case .chat: ChatPage(go: go); case .now: NowPage(go: go, goal: goal) { open = true }; case .made: MadePage() } }
			.safeAreaInset(edge: .bottom, spacing: 0) { bar }
			.sheet(isPresented: $open) { ForYou { open = false; go($0) } }
	}
	private var bar: some View {
		HStack {
			HStack(spacing: 2) { ForEach(Tab.allCases, id: \.self) { t in
				Button { tab = t } label: {
					VStack(spacing: 4) { Image(systemName: t.icon).font(.system(size: 18, weight: .medium)).frame(height: 22); Text(t.name).font(.system(size: 12, weight: .medium)) }
						.foregroundStyle(tab == t ? Color.ink : .mute).frame(width: 80, height: 56).background(tab == t ? Color(0xededeb, 0x303030) : .clear, in: Capsule()).contentShape(Capsule())
				}.buttonStyle(Press()).accessibilityAddTraits(tab == t ? .isSelected : [])
			} }.padding(4).lifted()
			Spacer()
			OohkiButton { open = true }
		}
		.padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 4)
		.background { VStack(spacing: 0) { LinearGradient(colors: [.ground.opacity(0), .ground], startPoint: .top, endPoint: .bottom).frame(height: 32); Color.ground }.padding(.top, -16).ignoresSafeArea() }
	}
}

/// It waves when something stands still. The number is all that can be answered, and is nowhere else.
private struct OohkiButton: View {
	let open: () -> Void
	@Environment(Link.self) private var link
	var body: some View {
		let away = link.state == .lost, wants = link.known.wants.count, all = away ? 0 : wants + link.asked.count
		Button(action: open) {
			Avatar(colour: link.known.bots.first?.colour ?? .ink, state: away ? .sleep : wants > 0 ? .ask : .idle, size: 38).frame(width: 64, height: 64).lifted(Circle()).contentShape(Circle())
				.overlay(alignment: .topLeading) { if all > 0 { Text("\(all)").font(.system(size: 13, weight: .bold)).monospacedDigit().foregroundStyle(Color.ground).padding(.horizontal, 6).frame(minWidth: 24, minHeight: 24).background(Color.ink, in: Capsule()).overlay { Capsule().stroke(Color.ground, lineWidth: 2) }.offset(x: -4, y: -3) } }
		}.buttonStyle(Press()).accessibilityLabel("Oohki").accessibilityValue(away ? Texts.away : all > 0 ? Texts.forYou(all) : Texts.nothingWaits)
	}
}
extension Link {
	/// Without those that have an answer on its way.
	var asked: [Question] { known.asked.filter { !isAnswered($0) } }
	func asked(of goal: Goal) -> [Question] { goal.questions.filter { !isAnswered($0) } }
}

/// All that waits for them, to be done with at once. When nothing does, Oohki is still there to talk to.
private struct ForYou: View {
	let go: (Place) -> Void
	@Environment(Link.self) private var link
	@Environment(\.dismiss) private var dismiss
	@State private var own: Question?
	@State private var had = false
	var body: some View {
		let wants = link.state == .lost ? [] : link.known.wants, asked = link.asked, n = wants.count + asked.count
		ScrollView {
			VStack(alignment: .leading, spacing: 18) {
				let away = link.state == .lost, clear = n == 0 && own == nil
				HStack(alignment: .top) {
					// What stops the work and what does not are told apart. When there is only one of them, the title says which.
					if !clear { VStack(alignment: .leading, spacing: 3) { Text(wants.isEmpty ? Texts.questions(n) : asked.isEmpty ? Texts.needYou(n) : Texts.forYou(n)).font(.of(24, weight: .bold)).tracking(-0.5).accessibilityAddTraits(.isHeader); if !away, wants.isEmpty || asked.isEmpty { Text(wants.isEmpty ? Texts.goOn : Texts.standsStill).font(.of(14)).foregroundStyle(Color.mute) } }.padding(.top, 5) }
					Spacer(); RoundButton(icon: "xmark", name: Texts.close) { dismiss() }
				}
				// What waits is not known while the computer is away.
				if clear, !away {
					VStack(spacing: 8) {
						Avatar(colour: .ink, state: had ? .done : .idle, size: 104).padding(.bottom, 14)
						Text(had ? Texts.allClear : Texts.nothingWaits).font(.of(24, weight: .bold)); if had { Text(Texts.theyGoOn).font(.of(16)).foregroundStyle(Color.mute) }
					}.frame(maxWidth: .infinity)
				}
				if away { Away() }
				if !asked.isEmpty, !wants.isEmpty { group(Texts.needYou(wants.count), Texts.standsStill) }
				ForEach(wants) { WantView(want: $0, go: go) { own = $0 } }
				if !asked.isEmpty, !wants.isEmpty { group(Texts.questions(asked.count), Texts.goOn).padding(.top, 10) }
				ForEach(asked) { q in Asked(question: q, words: { own = q }) { link.answer($0, q) } }
			}.padding(20).animation(.snappy, value: n)
		}
		.background(Color.ground).scrollDismissesKeyboard(.interactively).scrollBounceBehavior(.basedOnSize)
		.answering($own) { if let chief = link.known.bots.first { Composer(place: Place.bot(chief.id), name: Texts.message(chief.name)) { link.say($0, $1.pictures, $1.files, to: .bot(chief.id), card: $1.card); go(.bot(chief.id)) } } }
		.onChange(of: n, initial: true) { if n > 0 { had = true } }
		.presentationDetents(had ? [.large] : [.medium, .large]).presentationDragIndicator(.hidden).presentationCornerRadius(32).hearsLate()
	}
	private func group(_ name: String, _ more: String) -> some View { VStack(alignment: .leading, spacing: 3) { Text(name).font(.of(17, weight: .semibold)).accessibilityAddTraits(.isHeader); Text(more).font(.of(14)).foregroundStyle(Color.mute) } }
}

/// One thing that stands still, with who wants it, and the way to its conversation.
struct WantView: View {
	let want: Want
	let go: (Place) -> Void
	let words: (Question) -> Void
	@Environment(Link.self) private var link
	var body: some View {
		VStack(alignment: .leading, spacing: 6) {
			Button { go(.bot(want.bot.id)) } label: {
				HStack(spacing: 10) { Avatar(colour: want.bot.colour, state: .ask, size: 32); Text(want.bot.name).font(.of(16, weight: .semibold)); Spacer(minLength: 4); Image(systemName: "chevron.right").font(.of(12, weight: .semibold)).foregroundStyle(Color.mute) }.foregroundStyle(Color.ink).padding(.horizontal, 4).frame(minHeight: 36).contentShape(Rectangle())
			}.buttonStyle(Press())
			switch want {
			case .card(let bot, let step): CardView(bot: bot, step: step)
			case .work(let bot, let work, let ask): AskView(bot: bot, work: work, ask: ask)
			case .stuck(let bot, let turn, let why): Wrong(bot: bot, turn: turn, problem: why)
			case .rests(_, let goal): Rests(goal: goal, words: words)
			}
		}
	}
}
/// A goal that nothing goes on for, with what it wants to know.
private struct Rests: View {
	let goal: Goal
	let words: (Question) -> Void
	@Environment(Link.self) private var link
	var body: some View {
		let asked = link.asked(of: goal)
		ForEach(asked) { q in Asked(question: q, words: { words(q) }) { link.answer($0, q) } }
		VStack(alignment: .leading, spacing: 14) {
			VStack(alignment: .leading, spacing: 4) { Text(goal.title).font(.of(17, weight: .semibold)); Text(goal.next(asked: !asked.isEmpty)).font(.of(15)).foregroundStyle(Color.mute) }
			Further(goal: goal, strong: asked.isEmpty)
		}.frame(maxWidth: .infinity, alignment: .leading).carded()
	}
}

private struct NowPage: View {
	let go: (Place) -> Void, goal: (GoalID) -> Void, all: () -> Void
	@Environment(Link.self) private var link
	@State private var own: Question?
	var body: some View {
		let known = link.known, away = link.state == .lost, wants = away ? [] : known.wants, asked = link.asked, others = away ? [] : known.others
		ScrollView {
			VStack(alignment: .leading, spacing: 12) {
				Text(Texts.now).font(.of(34, weight: .bold)).tracking(-1).padding(.top, 14).padding(.bottom, 4).accessibilityAddTraits(.isHeader)
				if away { Away() }
				if let first = wants.first { WantView(want: first, go: go) { own = $0 } }
				if wants.count > 1 { let rest = wants.dropFirst().map(\.bot.id), who = known.bots.filter { rest.contains($0.id) }; More(faces: who.map(\.colour), title: Texts.more(rest.count), under: who.map(\.name).joined(separator: ", "), open: all) }
				if !asked.isEmpty { More(faces: [], title: Texts.questions(asked.count), under: asked.count == 1 || away ? asked[0].ask : Texts.goOn, open: all) }
				if !known.goals.isEmpty {
					title(Texts.goals)
					ForEach(known.goals) { g in Button { goal(GoalID(id: g.id)) } label: { GoalCard(goal: g) }.buttonStyle(Press()) }
				}
				if !others.isEmpty {
					title(known.goals.isEmpty ? Texts.rightNow : Texts.alsoAtWork)
					ForEach(others) { b in Button { go(.bot(b.id)) } label: { AtWork(doing: Doing(bot: b.id, name: b.name, colour: b.colour, what: known.news(b))) }.buttonStyle(Press()) }
				}
				if wants.isEmpty, known.goals.isEmpty, others.isEmpty, !away {
					VStack(spacing: 8) { Avatar(colour: .ink, state: .idle, size: 96).padding(.bottom, 14); Text(Texts.quiet).font(.of(20, weight: .semibold)); Text(Texts.quietMore).font(.of(16)).foregroundStyle(Color.mute).multilineTextAlignment(.center) }.frame(maxWidth: .infinity).padding(.horizontal, 24).padding(.top, 90)
				}
			}.padding(.horizontal, 20).padding(.bottom, 24)
		}
		.scrollIndicators(.hidden).background(Color.ground).toolbar(.hidden, for: .navigationBar).answering($own)
	}
	private func title(_ text: String) -> some View { Text(text).font(.of(17, weight: .semibold)).padding(.top, 14).accessibilityAddTraits(.isHeader) }
}
/// A quiet row that leads to all of it.
private struct More: View {
	let faces: [Colour], title: String, under: String
	let open: () -> Void
	var body: some View {
		Button(action: open) {
			HStack(spacing: 14) {
				if !faces.isEmpty { HStack(spacing: -6) { ForEach(Array(faces.prefix(3).enumerated()), id: \.offset) { Avatar(colour: $1, state: .ask, size: 30) } } }
				VStack(alignment: .leading, spacing: 2) { Text(title).font(.of(16, weight: .semibold)); Text(under).font(.of(14)).foregroundStyle(Color.mute) }.lineLimit(1)
				Spacer(minLength: 4); Image(systemName: "chevron.right").font(.of(13, weight: .semibold)).foregroundStyle(Color.mute)
			}.foregroundStyle(Color.ink).padding(.horizontal, 18).frame(minHeight: 66).background(Color.soft, in: RoundedRectangle(cornerRadius: 24)).contentShape(Rectangle())
		}.buttonStyle(Press()).accessibilityElement(children: .combine)
	}
}
private struct AtWork: View {
	let doing: Doing
	var named = true
	var body: some View {
		HStack(spacing: 12) { Avatar(colour: doing.colour, state: .working, size: named ? 36 : 26); VStack(alignment: .leading, spacing: 2) { Text(doing.what).font(.of(16)).lineLimit(named ? 2 : 1); if named { Text(doing.name).font(.of(14)).foregroundStyle(Color.mute) } }; Spacer(minLength: 0) }
			.foregroundStyle(Color.ink).multilineTextAlignment(.leading).frame(minHeight: named ? 52 : 32).contentShape(Rectangle()).accessibilityElement(children: .combine)
	}
}
/// How it stands and how long it has, in a line each. Of how many conditions are met nothing is said: they are looked at once, at the end.
private struct Stands: View {
	let goal: Goal
	@Environment(Link.self) private var link
	var body: some View {
		HStack(alignment: .firstTextBaseline) { if link.state != .lost { Text(goal.standing(halted: link.known.halted(goal.chief))).foregroundStyle(Color.ink2) }; Spacer(minLength: 8); Text(goal.left()).foregroundStyle(Color.mute) }.font(.of(14)).lineLimit(1)
	}
}
private struct GoalCard: View {
	let goal: Goal
	@Environment(Link.self) private var link
	var body: some View {
		let doing = link.state == .lost ? [] : link.known.doing(goal)
		VStack(alignment: .leading, spacing: 12) {
			HStack(spacing: 8) { Text(goal.title).font(.of(18, weight: .semibold)).multilineTextAlignment(.leading); Spacer(minLength: 4); if link.state != .lost, goal.needsYou(halted: link.known.halted(goal.chief)), let chief = link.known.bot(goal.chief) { NeedsYou(colour: chief.colour) }; Image(systemName: "chevron.right").font(.of(13, weight: .semibold)).foregroundStyle(Color.mute) }
			Stands(goal: goal)
			if !doing.isEmpty { VStack(alignment: .leading, spacing: 4) { ForEach(doing.prefix(4)) { AtWork(doing: $0, named: false) } } }
		}.foregroundStyle(Color.ink).padding(18).outlined().contentShape(Rectangle())
	}
}

/// All there is to one goal: who is at what, what it wants to know, when it is done, and the way to stop it.
struct GoalPage: View {
	let id: Int
	let go: (Place) -> Void
	@Environment(Link.self) private var link
	@Environment(\.dismiss) private var dismiss
	@State private var own: Question?
	@State private var stops = false
	@State private var wrong: String?
	@State private var made: Things?
	@State private var opened: Thing?
	var body: some View {
		let goal = link.known.goals.first { $0.id == id }
		ScrollView { if let goal { parts(of: goal).padding(.horizontal, 20).padding(.top, 6).padding(.bottom, 24) } }
			.scrollIndicators(.hidden).background(Color.ground).toolbar(.hidden, for: .navigationBar)
			.safeAreaInset(edge: .top, spacing: 0) { HStack { RoundButton(icon: "chevron.left", name: Texts.back) { dismiss() }; Spacer() }.padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 10).background { VStack(spacing: 0) { Color.ground; LinearGradient(colors: [.ground, .ground.opacity(0)], startPoint: .top, endPoint: .bottom).frame(height: 20) }.ignoresSafeArea() } }
			.answering($own) { if let goal, let chief = link.known.bot(goal.chief) { foot(goal, chief) } }
			.onChange(of: goal == nil) { _, gone in if gone { dismiss() } }
			// Looked for again whenever somebody is done with something.
			.task(id: "\(goal?.tasks.count { !$0.isOpen } ?? 0) \(link.state == .open)") { if let now = await link.things(of: id) { made = now } }
			.fullScreenCover(item: $opened) { Opened(which: $0.which, title: $0.title) }
	}
	@ViewBuilder private func parts(of goal: Goal) -> some View {
		let known = link.known, away = link.state == .lost, doing = away ? [] : known.doing(goal), asked = link.asked(of: goal), over = goal.tasks.filter { !$0.isOpen }
		VStack(alignment: .leading, spacing: 12) {
			Text(goal.title).font(.of(28, weight: .bold)).tracking(-0.6).accessibilityAddTraits(.isHeader)
			Stands(goal: goal).padding(.bottom, 6)
			if away { Away() }
			if goal.rests { VStack(alignment: .leading, spacing: 12) { Text(goal.next(asked: !asked.isEmpty)).font(.of(15)).foregroundStyle(Color.mute); Further(goal: goal, strong: asked.isEmpty) } }
			if !asked.isEmpty { title(Texts.questions(asked.count)); ForEach(asked) { q in Asked(question: q, words: { own = q }) { link.answer($0, q) } } }
			if !doing.isEmpty { title(Texts.rightNow); ForEach(doing) { d in Button { go(.bot(d.bot)) } label: { AtWork(doing: d) }.buttonStyle(Press()) } }
			if let some = made.map({ $0.made.isEmpty ? $0.papers : $0.made }), !some.isEmpty { title(Texts.made); VStack(spacing: 0) { ForEach(some.prefix(6)) { t in if t != some.first { Rectangle().fill(Color.line).frame(height: 1) }; MadeRow(thing: t) { opened = t } } }.padding(.horizontal, 18).background(Color.soft, in: RoundedRectangle(cornerRadius: 22)) }
			if !goal.doneWhen.isEmpty { title(Texts.doneWhen); ForEach(goal.doneWhen, id: \.self) { Point(icon: "circle", text: $0) } }
			if !over.isEmpty { title(Texts.doneSoFar); ForEach(over.suffix(12).reversed()) { Point(icon: $0.state == "done" ? "checkmark" : "minus", text: $0.title) } }
		}.frame(maxWidth: .infinity, alignment: .leading)
	}
	private func title(_ text: String) -> some View { Text(text).font(.of(17, weight: .semibold)).padding(.top, 14).accessibilityAddTraits(.isHeader) }
	private func foot(_ goal: Goal, _ chief: Bot) -> some View {
		HStack(spacing: 10) {
			Button { stops = true } label: { Label(Texts.stop, systemImage: "stop.fill").font(.of(16, weight: .semibold)).imageScale(.small).foregroundStyle(Color.ink).padding(.horizontal, 20).frame(height: 54).lifted() }.buttonStyle(Press()).disabled(link.state != .open)
				.confirmationDialog(Texts.stopGoal(goal.title), isPresented: $stops, titleVisibility: .visible) { Button(Texts.stop, role: .destructive) { Task { do { try await link.ask("callOff", ["goal": goal.id]) } catch { wrong = LinkError.words(error) ?? Texts.gone } } } } message: { Text(Texts.stopGoalMore) }
				.alert(wrong ?? "", isPresented: Binding { wrong != nil } set: { if !$0 { wrong = nil } }) { Button("OK") {} }
			Button { go(.bot(chief.id)) } label: { HStack(spacing: 10) { Avatar(colour: chief.colour, size: 28); Text(Texts.message(chief.name)).font(.of(17)).foregroundStyle(Color.mute); Spacer(minLength: 0) }.padding(.horizontal, 16).frame(height: 54).lifted() }.buttonStyle(Press())
		}
		.padding(.horizontal, 16).padding(.top, 6).padding(.bottom, 8).background { LinearGradient(colors: [.ground.opacity(0), .ground], startPoint: .top, endPoint: .center).ignoresSafeArea() }
	}
}
private struct Point: View {
	let icon: String, text: String
	var body: some View { HStack(alignment: .firstTextBaseline, spacing: 12) { Image(systemName: icon).font(.of(12, weight: .bold)).foregroundStyle(Color.mute).frame(width: 18); Text(text).font(.of(16)) }.accessibilityElement(children: .combine) }
}

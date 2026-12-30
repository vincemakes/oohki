// What several Bots work on, above the conversation with who leads it: how it stands, what they want to know meanwhile, and
// what it waits for. A question stops nothing, and looks like it.
import SwiftUI

/// However many there are, they take the room of one: the next one looks in from the side.
struct GoalLines: View {
	let goals: [Goal], here: Place
	let go: (Place) -> Void
	var body: some View {
		ScrollView(.horizontal, showsIndicators: false) {
			HStack(spacing: 10) { ForEach(goals) { g in GoalLine(goal: g, here: here, go: go).containerRelativeFrame(.horizontal) { w, _ in goals.count > 1 ? w - 40 : w } } }.scrollTargetLayout()
		}.scrollTargetBehavior(.viewAligned).scrollClipDisabled().scrollBounceBehavior(.basedOnSize, axes: .horizontal)
	}
}

/// In one row, so that what was said last stays in view however much is asked. It opens when there is something to do in it.
private struct GoalLine: View {
	let goal: Goal, here: Place
	let go: (Place) -> Void
	@Environment(Link.self) private var link
	@State private var open = false
	private var asked: [Question] { goal.questions.filter { !link.isAnswered($0) } }
	private var some: Bool { !asked.isEmpty || goal.isStill || !goal.waiting.isEmpty }

	var body: some View {
		let halted = link.known.halted(goal.chief), needs = link.state != .lost && goal.needsYou(halted: halted), chief = link.known.bot(goal.chief)
		Button { if some { open = true } else { go(.bot(goal.chief)) } } label: {
			HStack(spacing: 10) {
				VStack(alignment: .leading, spacing: 2) { Text(goal.title).font(.of(15, weight: .semibold)); Text(goal.standing(halted: halted)).font(.of(14)).foregroundStyle(Color.mute) }.lineLimit(1)
				Spacer(minLength: 4)
				if needs, let chief { NeedsYou(colour: chief.colour) }
				if leads { Image(systemName: "chevron.right").font(.of(12, weight: .semibold)).foregroundStyle(Color.mute) }
			}.foregroundStyle(Color.ink).padding(.horizontal, 16).frame(minHeight: 56).lifted(RoundedRectangle(cornerRadius: 20)).contentShape(Rectangle())
		}
		.buttonStyle(Press()).disabled(!leads).accessibilityElement(children: .combine)
		.sheet(isPresented: $open) { GoalSheet(goal: goal, asked: asked) { open = false; go($0) } }
	}
	/// In the team chat it also leads to who could not go on.
	private var leads: Bool { some || here != .bot(goal.chief) && link.known.halted(goal.chief) }
}

private struct GoalSheet: View {
	let goal: Goal, asked: [Question]
	let go: (Place) -> Void
	@Environment(Link.self) private var link
	@Environment(\.dismiss) private var dismiss
	/// The one they type an answer to. It stays when it is closed meanwhile: their words are not taken from them.
	@State private var own: Question?
	@State private var tall = 300.0

	var body: some View {
		ScrollView {
			VStack(alignment: .leading, spacing: 14) {
				HStack(alignment: .top, spacing: 12) {
					if let chief = link.known.bot(goal.chief) { Avatar(colour: chief.colour, state: goal.calls ? .ask : .idle, size: 40) }
					VStack(alignment: .leading, spacing: 3) { Text(goal.title).font(.of(20, weight: .bold)); Text(goal.standing(halted: link.known.halted(goal.chief))).font(.of(15)).foregroundStyle(Color.mute) }.frame(maxWidth: .infinity, alignment: .leading)
					RoundButton(icon: "xmark", name: Texts.close) { dismiss() }
				}.padding(.bottom, 4)
				ForEach(goal.waiting) { t in
					Button { go(.bot(t.bot)) } label: {
						HStack(spacing: 10) { Avatar(colour: t.colour, state: .ask, size: 28); VStack(alignment: .leading, spacing: 2) { Text(t.name).font(.of(15, weight: .semibold)); Text(t.title).font(.of(14)).foregroundStyle(Color.mute) }.lineLimit(1); Spacer(minLength: 4); NeedsYou(colour: t.colour) }
							.foregroundStyle(Color.ink).padding(14).outlined()
					}.buttonStyle(Press())
				}
				ForEach(asked) { q in Asked(question: q, words: { own = q }) { link.answer($0, q) } }
				if goal.isStill || !asked.isEmpty { Text(goal.isStill ? goal.next(asked: !asked.isEmpty) : Texts.goOn).font(.of(14)).foregroundStyle(Color.mute).padding(.horizontal, 4) }
				if goal.isStill { Further(goal: goal, strong: asked.isEmpty); Ends(goal: goal) { Text(Texts.end) }.buttonStyle(Pill(wide: true)) }
			}.padding(20).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 }
		}
		.background(Color.ground).scrollDismissesKeyboard(.interactively)
		.answering($own)
		// Done with all of it. Not while they still type.
		.onChange(of: asked.isEmpty && !goal.isStill && goal.waiting.isEmpty && own == nil) { _, done in if done { dismiss() } }
		.presentationDetents([tall < 400 ? .height(tall) : .medium, .large]).presentationDragIndicator(.hidden).presentationCornerRadius(32)
	}
}

extension Goal { /** What comes of it when it is let go on. */ func next(asked: Bool) -> String { isOver ? Texts.dayMore : isUsedUp ? Texts.moreTasks : asked ? Texts.canPick : Texts.canAnswer } }
struct Further: View {
	let goal: Goal, strong: Bool
	@Environment(Link.self) private var link
	var body: some View { Do { () throws(LinkError) in try await link.ask("further", ["goal": goal.id]) } label: { Text(Texts.further) }.buttonStyle(Pill(strong: strong, wide: true)) }
}

/// What rests is not wanted any more. It cannot be taken back, so they are asked.
struct Ends<L: View>: View {
	let goal: Goal
	@ViewBuilder let label: L
	@Environment(Link.self) private var link
	@State private var asks = false
	@State private var wrong: String?
	var body: some View {
		Button { asks = true } label: { label }.disabled(link.state != .open)
			.confirmationDialog(Texts.endGoal(goal.title), isPresented: $asks, titleVisibility: .visible) { Button(Texts.end, role: .destructive) { Task { do { try await link.ask("callOff", ["goal": goal.id]) } catch { wrong = LinkError.words(error) ?? Texts.gone } } } } message: { Text(Texts.endGoalMore) }
			.alert(wrong ?? "", isPresented: Binding { wrong != nil } set: { if !$0 { wrong = nil } }) { Button("OK") {} }
	}
}

/// Where an answer in own words is written, with its question above. While there is none, what else belongs at the foot.
private struct Answering<Else: View>: ViewModifier {
	@Binding var own: Question?
	@ViewBuilder let other: Else
	@Environment(Link.self) private var link
	func body(content: Content) -> some View {
		content.safeAreaInset(edge: .bottom, spacing: 0) {
			if let q = own {
				VStack(alignment: .leading, spacing: 0) {
					HStack(spacing: 8) { Text(Texts.replyTo(q.ask)).font(.of(14)).foregroundStyle(Color.mute).lineLimit(2); Spacer(minLength: 4); Button { own = nil } label: { Image(systemName: "xmark").font(.of(13, weight: .semibold)).foregroundStyle(Color.mute).frame(width: 44, height: 36).contentShape(Rectangle()) }.accessibilityLabel(Texts.cancel) }.padding(.leading, 34).padding(.trailing, 18)
					Composer(place: "question \(q.id)", name: Texts.ownWords, pictures: false, now: true) { text, _ in own = nil; link.answer(text, q) }.id(q.id)
				}.background { VStack(spacing: 0) { LinearGradient(colors: [.ground.opacity(0), .ground], startPoint: .top, endPoint: .bottom).frame(height: 20); Color.ground }.padding(.top, -20).ignoresSafeArea() }
			} else { other }
		}
	}
}
extension View {
	func answering(_ own: Binding<Question?>, @ViewBuilder else other: () -> some View = { EmptyView() }) -> some View { modifier(Answering(own: own, other: other)) }
}

/// One of them. No choice is suggested here: which it would be is in the words beneath the question.
struct Asked: View {
	let question: Question
	let words: () -> Void
	let answer: (String) -> Void
	var body: some View {
		VStack(alignment: .leading, spacing: 12) {
			VStack(alignment: .leading, spacing: 5) { Text(question.ask).font(.of(17, weight: .semibold)); Text(question.note).font(.of(15)).foregroundStyle(Color.mute) }.fixedSize(horizontal: false, vertical: true)
			if !question.choices.isEmpty { (question.choices.count == 2 && question.choices.allSatisfy { $0.count <= 10 } ? AnyLayout(HStackLayout(spacing: 8)) : AnyLayout(VStackLayout(spacing: 8))) { ForEach(question.choices, id: \.self) { c in Button(c) { answer(c) }.buttonStyle(Pill(wide: true)) } } }
			Button(action: words) { Label(Texts.reply, systemImage: "arrowshape.turn.up.left").font(.of(15, weight: .medium)).foregroundStyle(Color.ink).frame(minHeight: 36).contentShape(Rectangle()) }.buttonStyle(Press())
		}.frame(maxWidth: .infinity, alignment: .leading).padding(18).outlined()
	}
}

/// Beneath what they said: what the chief has taken from it.
struct Taken: View {
	let settled: [Settled]?
	@Environment(Link.self) private var link
	var body: some View {
		ForEach(settled ?? []) { q in
			ViewThatFits(in: .horizontal) { HStack(spacing: 10) { line(q).lineLimit(1); undo(q) }; VStack(alignment: .trailing, spacing: 4) { line(q); undo(q) } }.font(.of(13))
		}
	}
	private func line(_ q: Settled) -> some View { Text("\(Texts.settled) \(q.ask) \(Text(q.answer).fontWeight(.semibold).foregroundStyle(Color.ink))").foregroundStyle(Color.mute).multilineTextAlignment(.trailing) }
	@ViewBuilder private func undo(_ q: Settled) -> some View { if q.open { Do { () throws(LinkError) in try await link.ask("reopen", ["question": q.id]) } label: { Text(Texts.undo).fontWeight(.semibold).foregroundStyle(Color.ink).frame(minHeight: 28).contentShape(Rectangle()) } } }
}

// A conversation with one Bot, or with all of a team: what was said, what has come of it, and a place to write.
import PhotosUI
import SwiftUI

private let hour = 3_600_000.0

struct TalkPage: View {
	let place: Place
	let go: (Place) -> Void, about: (BotID) -> Void
	@Environment(Link.self) private var link
	@Environment(\.dismiss) private var dismiss
	@AppStorage("seen") private var seen = Data()
	@State private var asking = false
	@State private var at = ScrollPosition(edge: .bottom)
	@State private var follows = true
	/// The line a notice was about. It stays at the head while pictures above and below it still come, until they scroll themselves.
	@State private var sought: Int?

	/// How much there is, and how much of it can be seen.
	private struct Room: Equatable { var content: CGFloat; var seen: CGFloat }
	private var to: Unsent.To { switch place { case .bot(let id): .bot(id); case .team(let id): .team(id) } }
	private var bot: Bot? { if case .bot(let id) = place { link.known.bot(id) } else { nil } }
	private var team: Team? { if case .team(let id) = place { link.known.teams.first { $0.id == id } } else { nil } }

	var body: some View {
		ScrollView {
			// Not a lazy one: that only guesses how high it is, and the end is then not where it looks for it.
			VStack(spacing: 14) {
				if bot?.more ?? team?.chat.more ?? false { Button(Texts.older) { asking = true; Task { if let bot { await link.older(of: bot) } else if let team { await link.older(of: team) }; asking = false } }.font(.of(14, weight: .medium)).foregroundStyle(Color.mute).padding(8).disabled(asking || link.state != .open) }
				if let bot { lines(of: bot) }
				if let team { posts(of: team) }
				ForEach(link.unsent.filter { $0.to == to }) { Late(of: $0) }
			}
			.padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 12)
		}
		.scrollPosition($at)
		// Whoever is at the end stays there: when more is said, and when the keyboard takes half of the room. Only a finger leaves it.
		.onScrollPhaseChange { _, now, scroll in if now == .interacting { sought = nil }; let g = scroll.geometry; follows = now == .idle ? g.contentSize.height + g.contentInsets.bottom - g.contentOffset.y - g.containerSize.height < 40 : follows && now == .animating }
		.onScrollGeometryChange(for: Room.self) { Room(content: $0.contentSize.height, seen: $0.containerSize.height - $0.contentInsets.top - $0.contentInsets.bottom) } action: { _, _ in if follows { at.scrollTo(edge: .bottom) } else if let sought { at.scrollTo(id: sought, anchor: .top) } }
		.defaultScrollAnchor(.bottom).defaultScrollAnchor(.top, for: .alignment).scrollDismissesKeyboard(.interactively).scrollIndicators(.hidden).background(Color.ground)
		.head { head }
		.foot { Composer(place: place, name: team == nil ? Texts.message(bot?.name ?? "") : Texts.messageAll, seeing: { InView.shared.one(bot.map { link.known.answerable([$0]) } ?? team.flatMap { link.known.answerable(link.known.members(of: $0.id), chat: true) }) }) { link.say($0, $1.pictures, $1.files, to: to, card: $1.card); follows = true; at.scrollTo(edge: .bottom) } }
		.toolbar(.hidden, for: .navigationBar).fronts()
		.onChange(of: notice, initial: true) { toNotice() }.onChange(of: link.state) { toNotice() }
		.onDisappear { if let it = Bell.shared.tapped, place == .bot(it.bot) { Bell.shared.tapped = nil } }
		.onChange(of: bot?.turns.last?.id, initial: true) { if let bot { Seen.note(link.known.bots, open: bot.id, in: &seen) } }
		.onChange(of: bot == nil && team == nil) { _, gone in if gone { dismiss() } }
	}

	private var notice: Notice? { Bell.shared.tapped.flatMap { $0.bot == bot?.id || place == .bot($0.bot) ? $0 : nil } }
	/// To what the notice was about. Mostly that is the last there is, and this page begins at its end.
	private func toNotice() {
		guard link.state == .open, let notice else { return }
		Bell.shared.tapped = nil
		if let line = notice.line, let turns = bot?.turns, line != turns.last?.id, turns.contains(where: { $0.id == line }) { follows = false; sought = line; at.scrollTo(id: line, anchor: .top) }
	}

	private var head: some View {
		let goals = link.known.above(bot?.id ?? team?.id ?? "")
		return VStack(spacing: 10) {
			ZStack {
				HStack { RoundButton(icon: "chevron.left", name: Texts.back) { dismiss() }; Spacer() }
				Group { if let bot { Opens(shade: .card(22)) { about(BotID(id: bot.id)) } words: { title } } else { title } }.padding(.horizontal, 60)
			}
			if link.state == .lost { Away(notice: notice) }
			if !goals.isEmpty { GoalLines(goals: goals, here: place, go: go) }
		}
	}

	private var title: some View {
		HStack(spacing: 9) {
			if let bot { Avatar(colour: bot.colour, state: link.known.mood(bot, open: link.state != .lost).face, size: 28); Text(bot.name) }
			if let team {
				let asks = link.state == .lost ? nil : link.known.asking(in: team)
				if let asks { Avatar(colour: asks.colour, state: .ask, size: 28) } else { HStack(spacing: -9) { ForEach(link.known.members(of: team.id).prefix(4)) { Avatar(colour: $0.colour, size: 22) } } }
				Text(Texts.everyone); if let asks { NeedsYou(colour: asks.colour).padding(.trailing, -8) }
			}
		}
		.font(.of(17, weight: .semibold)).lineLimit(1).padding(.leading, 12).padding(.trailing, 18).frame(height: 44).lifted().accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
	}

	@ViewBuilder private func lines(of bot: Bot) -> some View {
		if bot.turns.isEmpty, !link.unsent.contains(where: { $0.to == to }) { VStack(spacing: 14) { Avatar(colour: bot.colour, state: .hello, size: 96); Text(bot.does.isEmpty ? Texts.hello : bot.does).font(.of(16)).foregroundStyle(Color.mute).multilineTextAlignment(.center) }.padding(.horizontal, 24).padding(.vertical, 90) }
		ForEach(Array(bot.turns.enumerated()), id: \.element.id) { i, turn in
			if i == 0 || turn.at - bot.turns[i - 1].at > hour { Note(When.heading(turn.at)).padding(.top, 6) }
			OneTurn(bot: bot, turn: turn, go: go)
		}
		ForEach(bot.works) { UnderWay(bot: bot, work: $0) }
	}
	@ViewBuilder private func posts(of team: Team) -> some View {
		let members = link.known.members(of: team.id)
		if team.chat.posts.isEmpty { Note(Texts.nothingYet).padding(.vertical, 90) }
		ForEach(Array(team.chat.posts.enumerated()), id: \.element.id) { i, post in
			if i == 0 || post.at - team.chat.posts[i - 1].at > hour { Note(When.heading(post.at)).padding(.top, 6) }
			OnePost(post: post)
		}
		// Who is at something that will be answered here.
		ForEach(members) { bot in ForEach(bot.turns.filter { $0.chat == true && $0.isBusy }) { turn in
			Its(hand: bot.hand, named: true, state: turn.state == "waiting" ? .ask : .working) {
				ForEach(turn.steps.filter { $0.instead == true }) { StepView(step: $0) }
				if let card = turn.card { CardView(bot: bot, step: card).seen(card.card) } else { Busy(bot: bot, turn: turn) }
			}
		} }
	}
}

/// A word from Oohki, in the middle.
struct Note: View { let text: String; init(_ text: String) { self.text = text }; var body: some View { Text(text).font(.of(13)).foregroundStyle(Color.mute).multilineTextAlignment(.center).frame(maxWidth: .infinity) } }

/// What the person said.
struct Mine<Under: View>: View {
	let text: String
	var pictures: [String] = [], own: [Data] = [], files: [String] = []
	var question: String?
	var faint = false
	@ViewBuilder var under: Under
	var body: some View {
		VStack(alignment: .trailing, spacing: 6) {
			// What was sent together stays together.
			VStack(alignment: .leading, spacing: 4) {
				ForEach(pictures, id: \.self) { Shot(name: $0) }
				ForEach(own, id: \.self) { if let i = UIImage(data: $0) { Image(uiImage: i).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 18)) } }
				ForEach(files, id: \.self) { Called(name: $0).frame(maxWidth: .infinity, minHeight: 48, alignment: .leading).background(Color.ground.opacity(0.14), in: RoundedRectangle(cornerRadius: 18)) }
				if !text.isEmpty, pictures.isEmpty && files.isEmpty || text != Paper.unsaid(files) {
					VStack(alignment: .leading, spacing: 4) { if let question { Text(question).font(.of(13)).opacity(0.65) }; Text(text).font(.of(16)).lineSpacing(3).textSelection(.enabled) }.padding(.horizontal, 12).padding(.vertical, 6)
				}
			}
			.foregroundStyle(Color.ground).padding(5).frame(maxWidth: pictures.isEmpty && own.isEmpty && files.isEmpty ? nil : 250).background(Color.ink, in: UnevenRoundedRectangle(topLeadingRadius: 23, bottomLeadingRadius: 23, bottomTrailingRadius: 6, topTrailingRadius: 23)).opacity(faint ? 0.55 : 1)
			under
		}
		.frame(maxWidth: .infinity, alignment: .trailing).padding(.leading, 56)
	}
}
extension Mine where Under == EmptyView { init(text: String, pictures: [String] = [], files: [String] = [], question: String? = nil) { self.init(text: text, pictures: pictures, files: files, question: question) { EmptyView() } } }

/// Something of a Bot's, beside it.
struct Its<Content: View>: View {
	let hand: Hand
	var named = false
	var state = Avatar.State.idle
	var faceless = false
	@ViewBuilder var content: Content
	var body: some View {
		HStack(alignment: .top, spacing: 8) {
			Avatar(colour: hand.colour, state: state, size: 30).padding(.top, named ? 24 : 6).frame(height: faceless ? 0 : nil).opacity(faceless ? 0 : 1).accessibilityHidden(true)
			VStack(alignment: .leading, spacing: 8) { if named { Text(hand.name).font(.of(14, weight: .medium)).foregroundStyle(Color.mute).padding(.leading, 4) }; content }.frame(maxWidth: .infinity, alignment: .leading)
		}
	}
}
struct Said: View {
	let text: String
	var shows: [Shown]?
	var body: some View {
		let (words, shown) = Marks.apart(text, shows ?? [])
		if !words.isEmpty { Marks(words).foregroundStyle(Color.ink).padding(.horizontal, 17).padding(.vertical, 12).background(Color.soft, in: UnevenRoundedRectangle(topLeadingRadius: 6, bottomLeadingRadius: 22, bottomTrailingRadius: 22, topTrailingRadius: 22)) }
		ForEach(shown, id: \.name) { Shot(name: $0.name, what: $0.what) }
	}
}
/// Said, but not here yet.
private struct Late: View {
	let of: Unsent
	@Environment(Link.self) private var link
	var body: some View {
		Mine(text: of.text, own: of.pictures, files: (of.files ?? []).map(\.name), question: of.question?.ask, faint: of.refused == nil) {
			HStack(spacing: 12) {
				Text(of.refused ?? (link.state == .open ? Texts.sending : Texts.late)).foregroundStyle(Color.mute)
				if of.refused != nil { Button { link.again(of.id) } label: { Text(Texts.tryAgain).reach(14) } }
				if of.lines == nil, of.refused != nil || link.state != .open { Button { link.drop(of.id) } label: { Text(Texts.takeBack).reach(14) } }
			}.font(.of(13, weight: .medium)).tint(.ink)
		}
	}
}

/// What the person asks of the computer. It cannot be pressed twice, and when it did not arrive that is said.
struct Do<L: View>: View {
	let what: () async throws(LinkError) -> Void
	@ViewBuilder let label: L
	@Environment(Link.self) private var link
	@State private var off = false
	@State private var wrong: String?
	var body: some View {
		Button { off = true; Task { do { try await what() } catch { wrong = LinkError.words(error) ?? Texts.gone }; off = false } } label: { label }
			.disabled(off || link.state != .open)
			.alert(wrong ?? "", isPresented: Binding { wrong != nil } set: { if !$0 { wrong = nil } }) { Button("OK") {} }
	}
}

private struct Busy: View {
	let bot: Bot, turn: Turn
	@Environment(Link.self) private var link
	var body: some View {
		HStack(spacing: 10) {
			Dots(colour: bot.colour)
			Text(turn.doing ?? Texts.working).font(.of(15)).foregroundStyle(Color.mute).lineLimit(3)
			Spacer(minLength: 4)
			Do { () throws(LinkError) in struct Stop: Encodable { var bot: String; var line: Int }; try await link.ask("stop", Stop(bot: bot.id, line: turn.id)) } label: { Label(Texts.stop, systemImage: "stop.fill").font(.of(13, weight: .semibold)).labelStyle(.titleAndIcon).imageScale(.small).foregroundStyle(Color.ink).padding(.horizontal, 12).frame(height: 30).lifted().reach(7) }.buttonStyle(Press())
		}.padding(.leading, 4).padding(.vertical, 4)
	}
}

private struct OneTurn: View {
	let bot: Bot, turn: Turn
	let go: (Place) -> Void
	@Environment(Link.self) private var link
	var body: some View {
		if let t = turn.timed { Note(Texts.timed(t.title, look: t.look)) } else if let w = turn.work { Pieces(all: [(nil, "\(w.by): \(w.title)", w.state)]) } else if let r = turn.receipt { Told(receipt: r) { go(.bot(r.by.bot)) } } else if let g = turn.given ?? turn.handed { Given(given: g) } else if let back = turn.back { Pieces(all: back.map { (Hand(bot: $0.bot, name: $0.name, colour: $0.colour), $0.title, $0.state) }) } else if let title = turn.goes { Note(Texts.goes(title)) } else {
			Mine(text: turn.said, pictures: turn.pictures ?? [], files: turn.files ?? [], question: turn.question) {
				if turn.state == "queued" {
					HStack(spacing: 12) { Text(turn.soon == true ? Texts.soon : Texts.queued).foregroundStyle(Color.mute); Do { () throws(LinkError) in try await link.ask("drop", ["line": turn.id]) } label: { Text(Texts.takeBack).reach(14) } }.font(.of(13, weight: .medium)).tint(.ink)
				}
				Taken(settled: turn.settled)
			}
		}
		let cuts = Array(Set((turn.meanwhile ?? []).map(\.steps))).sorted()
		ForEach(Array(cuts.enumerated()), id: \.element) { i, cut in
			steps(from: i == 0 ? 0 : cuts[i - 1], to: cut)
			ForEach((turn.meanwhile ?? []).filter { $0.steps == cut }, id: \.line) { m in Mine(text: m.said, pictures: m.pictures ?? [], files: m.files ?? [], question: m.question) { Taken(settled: m.settled) } }
		}
		steps(from: cuts.last ?? 0, to: turn.steps.count)
		if !turn.reply.isEmpty || turn.state == "working" || turn.problem != nil {
			Its(hand: bot.hand, state: turn.state == "working" ? .working : .idle) {
				if !turn.reply.isEmpty { Said(text: turn.reply, shows: turn.shows) }
				if turn.state != "working" { NamedFiles(names: turn.names, shown: turn.shows) }
				if turn.state == "working" { Busy(bot: bot, turn: turn) }
				if let p = turn.problem { Wrong(bot: bot, turn: turn, problem: p) }
			}
		}
		if turn.state == "stopped" { Note(Texts.stopped) }
		if turn.state == "limit" { Note(Texts.limit) }
	}
	@ViewBuilder private func steps(from: Int, to: Int) -> some View {
		let some = turn.steps[min(from, turn.steps.count)..<min(max(from, to), turn.steps.count)]
		if !some.isEmpty {
			// Only what is said has a face beside it, and what waits for an answer.
			Its(hand: bot.hand, state: turn.state == "waiting" ? .ask : .idle, faceless: !some.contains { $0.card != nil || $0.before != nil }) {
				ForEach(some) { s in
					if let before = s.before { Said(text: before, shows: turn.shows) }
					if s.card != nil { CardView(bot: bot, step: s).seen(s.card) } else if let end = s.ended { EndView(end: end) } else if let back = s.back { ComesBack(back: back, bot: bot.id) } else if let over = s.over { Gone(over: over) { go(.bot(over.to.bot)) } } else if !s.words.isEmpty { StepView(step: s) }
				}
			}
		}
	}
}
private extension View {
	/// Most of it is there to be read.
	func seen(_ card: String?) -> some View {
		func note(_ there: Bool) { if let card { if there { InView.shared.cards.insert(card) } else { InView.shared.cards.remove(card) } } }
		return onScrollVisibilityChange(threshold: 0.6) { note($0) }.onDisappear { note(false) }
	}
}
/// One thing that was done, in a few words.
private struct StepView: View {
	let step: Step
	private var icon: String { switch step.state { case "done": "checkmark"; case "failed", "unknown": "exclamationmark"; case "refused", "stopped": "xmark"; default: "circle.dotted" } }
	var body: some View { HStack(alignment: .firstTextBaseline, spacing: 9) { Image(systemName: icon).font(.of(11, weight: .bold)); Text(step.words).font(.of(14)).lineLimit(3).fixedSize(horizontal: false, vertical: true) }.foregroundStyle(Color.mute).padding(.leading, 4) }
}
/// Nobody was asked, so it can be taken off right here.
private struct ComesBack: View {
	let back: Step.Back, bot: String
	private struct Off: Encodable { var bot: String; var id: Int; var what = "remove" }
	@Environment(Link.self) private var link
	var body: some View {
		HStack(alignment: .firstTextBaseline, spacing: 9) {
			Image(systemName: "clock").font(.of(11, weight: .bold))
			VStack(alignment: .leading, spacing: 0) {
				Text("\(Texts.comesBack(Date(timeIntervalSince1970: back.at / 1000))) \(Text(back.title).foregroundStyle(Color.ink2).strikethrough(back.isOff))").font(.of(14)).fixedSize(horizontal: false, vertical: true)
				if back.isOff { Text(Texts.cancelled).font(.of(14)) } else if back.waits() { Do { () throws(LinkError) in try await link.ask("time", Off(bot: bot, id: back.id)) } label: { Text(Texts.cancel).font(.of(14, weight: .semibold)).foregroundStyle(Color.ink).frame(minWidth: 44, minHeight: 36, alignment: .leading).reach(4) }.buttonStyle(Press()) }
			}
		}.foregroundStyle(Color.mute).padding(.leading, 4)
	}
}
/// What went over to another team, and how it is with it there.
private struct Gone: View {
	let over: Step.Over
	let open: () -> Void
	var body: some View {
		Opens(shade: .card(20), does: open) {
			HStack(spacing: 11) {
				Avatar(colour: over.to.colour, state: over.needs == true ? .ask : .idle, size: 30)
				VStack(alignment: .leading, spacing: 2) {
					Text(Texts.handedTo(over.to.name)).font(.of(15, weight: .semibold))
					HStack(spacing: 7) { Text([over.title, over.stands].compactMap { $0 }.joined(separator: " \u{00b7} ")).font(.of(14)).foregroundStyle(Color.mute); Spacer(minLength: 0); if over.needs == true { NeedsYou(colour: over.to.colour) } }.frame(minHeight: 26)
				}.lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
				Image(systemName: "chevron.right").font(.of(12, weight: .semibold)).foregroundStyle(Color.mute)
			}.foregroundStyle(Color.ink).padding(14).outlined()
		}
	}
}
/// That it has ended there. Nobody said it, so it has no face of its own size, and it leads to what was said about it.
private struct Told: View {
	let receipt: Receipt
	let open: () -> Void
	var body: some View {
		Opens(shade: .row(0, 0), does: open) { HStack(spacing: 7) { Avatar(colour: receipt.by.colour, size: 18); Text(receipt.words).font(.of(13)).multilineTextAlignment(.leading); Image(systemName: "chevron.right").font(.of(10, weight: .semibold)) }.foregroundStyle(Color.mute).frame(maxWidth: .infinity, minHeight: 36).contentShape(Rectangle()) }
	}
}
private struct Given: View {
	let given: Errand
	@State private var open = false
	var body: some View {
		Button { withAnimation(.snappy) { open.toggle() } } label: {
			HStack(alignment: .top, spacing: 10) {
				Avatar(colour: given.by.colour, size: 24)
				VStack(alignment: .leading, spacing: 3) { Text(given.title).font(.of(15, weight: .semibold)); Text(open ? given.task : Texts.from(given.by.name)).font(.of(14)).foregroundStyle(Color.mute).multilineTextAlignment(.leading) }
				Spacer(minLength: 0); Image(systemName: "chevron.down").font(.of(12, weight: .semibold)).foregroundStyle(Color.mute).rotationEffect(.degrees(open ? 180 : 0)).padding(.top, 5)
			}.foregroundStyle(Color.ink).padding(14).outlined()
		}.buttonStyle(Press())
	}
}
/// What others did, each with a sign of how it ended.
private struct Pieces: View {
	let all: [(Hand?, String, String)]
	var body: some View {
		VStack(spacing: 0) { ForEach(Array(all.enumerated()), id: \.offset) { i, p in
			if i > 0 { Rectangle().fill(Color.line).frame(height: 1) }
			HStack(spacing: 10) {
				if let hand = p.0 { Avatar(colour: hand.colour, state: p.2 == "done" ? .done : p.2 == "working" ? .working : p.2 == "waiting" ? .ask : .idle, size: 24); Text(hand.name).font(.of(15, weight: .semibold)) }
				Text(p.1).font(.of(15)).foregroundStyle(p.0 == nil ? Color.ink : .mute).lineLimit(2); Spacer(minLength: 4)
				if p.2 == "done" { Image(systemName: "checkmark").font(.of(13, weight: .semibold)) } else if p.2 == "failed" || p.2 == "limit" || p.2 == "stopped" { Image(systemName: "minus").font(.of(13, weight: .semibold)).foregroundStyle(Color.mute) }
			}.frame(minHeight: 44)
		} }.padding(.horizontal, 14).padding(.vertical, 3).outlined().padding(.leading, 38)
	}
}
private struct EndView: View {
	let end: End
	var body: some View {
		VStack(alignment: .leading, spacing: 9) {
			Text(Texts.over(end.title, end.state)).font(.of(15, weight: .semibold))
			ForEach(Array(end.doneWhen.enumerated()), id: \.offset) { i, what in let met = end.checks.indices.contains(i) ? end.checks[i].met : nil; HStack(alignment: .firstTextBaseline, spacing: 9) { Image(systemName: met == true ? "checkmark" : "minus").font(.of(12, weight: .bold)); Text(what).font(.of(15)) }.foregroundStyle(met == true ? Color.ink : .mute) }
			if let open = end.unanswered, !open.isEmpty {
				Text(Texts.unanswered).font(.of(14, weight: .semibold)).padding(.top, 4)
				ForEach(open, id: \.self) { q in VStack(alignment: .leading, spacing: 2) { Text(q.ask).font(.of(15)); Text(q.note).font(.of(14)).foregroundStyle(Color.mute) } }
			}
		}.frame(maxWidth: .infinity, alignment: .leading).padding(16).outlined()
	}
}
struct Wrong: View {
	let bot: Bot, turn: Turn, problem: Trouble
	@Environment(Link.self) private var link
	var body: some View {
		VStack(alignment: .leading, spacing: 12) {
			Text(problem.code == "no_model" ? Texts.noModel : problem.message).font(.of(15))
			HStack(spacing: 8) {
				Do { () throws(LinkError) in try await link.ask("retry", ["bot": bot.id]) } label: { Text(Texts.tryAgain) }.buttonStyle(Pill(strong: true))
				if turn.news == nil { Do { () throws(LinkError) in try await link.ask("drop", ["line": turn.id]) } label: { Text(Texts.takeBack) }.buttonStyle(Pill()) }
			}
		}.frame(maxWidth: .infinity, alignment: .leading).padding(16).outlined()
	}
}
/// What another program wants to do for a Bot.
struct AskView: View {
	let bot: Bot, work: Work, ask: Ask
	@Environment(Link.self) private var link
	@Environment(\.tooLate) private var late
	private struct Allow: Encodable { var bot: String; var work: Int; var ask: String; var yes: Bool }
	var body: some View { Choice(title: ask.what, risky: true) { yes throws(LinkError) in if !Counted.said(try await link.ask("allow", Allow(bot: bot.id, work: work.id, ask: ask.id, yes: yes))) { late.wrappedValue = true } } details: { EmptyView() } }
}
private struct UnderWay: View {
	let bot: Bot, work: Work
	var body: some View {
		Its(hand: bot.hand, state: work.asks.isEmpty ? .working : .ask) {
			HStack(spacing: 10) { Dots(colour: bot.colour); Text("\(work.by): \(work.title)").font(.of(15)).foregroundStyle(Color.mute).lineLimit(2) }.padding(.vertical, 6)
			ForEach(work.asks, id: \.id) { AskView(bot: bot, work: work, ask: $0) }
		}
	}
}

private struct OnePost: View {
	let post: Post
	var body: some View {
		switch post.kind {
		case "said": Mine(text: post.text ?? "", pictures: post.pictures ?? [], files: post.files ?? [])
		case "answer": if let by = post.hands.first { Its(hand: by, named: true, state: post.state == "stopped" ? .sleep : .idle) { if let t = post.text, !t.isEmpty { Said(text: t, shows: post.shows) }; NamedFiles(names: post.names, shown: post.shows); if post.state == "stopped" { Note(Texts.stopped) } } }
		case "work": HStack(spacing: 8) { HStack(spacing: -8) { ForEach(post.hands.prefix(4), id: \.bot) { Avatar(colour: $0.colour, state: .done, size: 22) } }; Text(Texts.pieces(post.done ?? 0, post.left ?? 0)).font(.of(14)).foregroundStyle(Color.mute) }.frame(maxWidth: .infinity)
		case "begun": Note(Texts.began(post.hands.first?.name ?? "", post.title ?? ""))
		case "ended": if let end = post.end { EndView(end: end) }
		default: EmptyView()
		}
	}
}
extension View { func outlined() -> some View { background(Color.up, in: RoundedRectangle(cornerRadius: 20)).overlay { RoundedRectangle(cornerRadius: 20).stroke(Color.line, lineWidth: 1) } } }

// How a Bot is just now, and the one line that says it: as src/web/mood.ts has it.
import Foundation

enum Mood { case ready, working, needsYou, away }

extension Known {
	func mood(_ bot: Bot, open: Bool) -> Mood {
		if !open { return .away }
		if bot.turns.contains(where: { $0.state == "waiting" }) || bot.works.contains(where: { !$0.asks.isEmpty }) || goals.contains(where: { $0.chief == bot.id && $0.calls }) { return .needsYou }
		return bot.turns.contains { $0.state == "working" } || !bot.works.isEmpty ? .working : .ready
	}
	func questions(for chief: Bot) -> [Question] { goals.filter { $0.chief == chief.id && $0.aside != true }.flatMap(\.questions) }
	/// What there is to say of it in one line.
	func news(_ bot: Bot) -> String {
		if let card = bot.turns.first(where: { $0.state == "waiting" })?.card { return card.words }
		if let work = bot.works.first(where: { !$0.asks.isEmpty }) { return work.asks[0].what }
		// One is there in its own words. Of several it is said how many.
		let asked = questions(for: bot)
		if let one = asked.first { return asked.count == 1 ? one.ask : Texts.questions(asked.count) }
		if let busy = bot.turns.first(where: { $0.state == "working" }) { return busy.doing ?? Texts.working }
		if let work = bot.works.last { return work.title }
		guard let last = bot.turns.last(where: { $0.state != "queued" }) else { return bot.does.isEmpty ? Texts.hello : bot.does }
		return !last.reply.isEmpty ? Marks.bare(last.reply) : last.news != nil ? Marks.bare(last.said) : "\(Texts.you): \(Marks.bare(last.said))"
	}
	func news(_ team: Team) -> String {
		guard let p = team.chat.posts.last else { return Texts.nothingYet }
		let who = p.hands.first?.name ?? ""
		switch p.kind {
		case "said": return "\(Texts.you): \(Marks.bare(p.text ?? ""))"
		case "answer": return "\(who): \(Marks.bare(p.text ?? ""))"
		case "work": return Texts.pieces(p.done ?? 0, p.left ?? 0)
		case "begun": return Texts.began(who, p.title ?? "")
		default: return p.end.map { Texts.over($0.title, $0.state) } ?? ""
		}
	}
	/// Who waits for them in the team chat. What waits elsewhere is said there.
	func asking(in team: Team) -> Bot? { members(of: team.id).first { $0.turns.contains { $0.chat == true && $0.state == "waiting" } } }
	func asks(in team: Team) -> Bool { asking(in: team) != nil }
	/// The card that a mere yes or no is the answer to: the only one that asks something there, when it wants no face. What a program asks
	/// counts too, for here it is not known in which conversation.
	func answerable(_ bots: [Bot], chat: Bool = false) -> String? {
		let open = bots.flatMap { b in b.turns.filter { !chat || $0.chat == true }.flatMap(\.steps).filter { $0.card != nil } }
		return open.count == 1 && open[0].isHarmless && bots.allSatisfy { $0.works.allSatisfy(\.asks.isEmpty) } ? open[0].card : nil
	}
	/// Whether who leads the goals could not go on.
	func halted(_ chief: String) -> Bool { bot(chief)?.turns.contains { $0.state == "failed" && $0.problem?.again == nil } ?? false }
	func name(of team: Team) -> String { team.name.isEmpty ? Texts.teamOf(bot(team.id)?.name ?? "Oohki") : team.name }
}
extension Piece {
	var isOpen: Bool { ["queued", "working", "waiting", "failed"].contains(state) }
	var needsYou: Bool { ["waiting", "failed"].contains(state) && again == nil }
}
extension Goal {
	var waiting: [Piece] { tasks.filter(\.needsYou) }
	/// Something stands still until they say a word. A question alone does not.
	func needsYou(halted: Bool) -> Bool { calls || !isStill && halted || !waiting.isEmpty }
	/// It rests, and they do not know it yet.
	var calls: Bool { rests && aside != true }
	/// Nothing is left to stop, so it can be ended.
	var ends: Bool { rests || aside == true }
	var isStill: Bool { ends || comes != nil }
	var isOver: Bool { until.map { $0 <= Date.now.timeIntervalSince1970 * 1000 } ?? false }
	var isUsedUp: Bool { used >= most }
	/// How it stands, in a few words.
	func standing(halted: Bool) -> String {
		let open = tasks.count(where: \.isOpen), asked = questions.isEmpty ? nil : Texts.questions(questions.count)
		if let calm = aside == true ? Texts.aside : comes.map(Texts.comes) { return [calm, asked].compactMap { $0 }.joined(separator: " \u{00b7} ") }
		if rests { return isOver ? Texts.isOver : isUsedUp ? Texts.usedUp(most) : asked ?? Texts.rests }
		return [open > 0 ? Texts.busy(open) : halted ? Texts.stuck : team.isEmpty ? Texts.alone : Texts.thinks, waiting.isEmpty ? nil : Texts.need(waiting.count), asked].compactMap { $0 }.joined(separator: " \u{00b7} ")
	}
}
/// One thing that stands still until they say a word.
enum Want: Identifiable {
	case card(Bot, Step), work(Bot, Work, Ask), stuck(Bot, Turn, Trouble), rests(Bot, Goal)
	var id: String { switch self { case .card(_, let s): "card \(s.card ?? "")"; case .work(_, let w, let a): "work \(w.id) \(a.id)"; case .stuck(let b, _, _): "stuck \(b.id)"; case .rests(_, let g): "rests \(g.id)" } }
	var bot: Bot { switch self { case .card(let b, _), .work(let b, _, _), .stuck(let b, _, _), .rests(let b, _): b } }
}
/// Who is at what.
struct Doing: Identifiable { var bot: String; var name: String; var colour: Colour; var what: String; var id: String { bot + what } }

extension Known {
	/// All of it, what needs a yes first. Whether something has failed counts for a goal only: else its conversation says so.
	var wants: [Want] {
		var all: [Want] = bots.flatMap { b in b.turns.flatMap(\.steps).filter { $0.card != nil }.map { .card(b, $0) } + b.works.flatMap { w in w.asks.map { .work(b, w, $0) } } }
		let stuck = Set(goals.flatMap { g in g.waiting.filter { $0.state == "failed" }.map(\.bot) + (halted(g.chief) ? [g.chief] : []) })
		all += bots.compactMap { b in stuck.contains(b.id) ? b.turns.last { $0.state == "failed" && $0.problem?.again == nil }.map { .stuck(b, $0, $0.problem ?? Trouble(code: "", message: Texts.stuck)) } : nil }
		return all + goals.compactMap { g in g.calls ? bot(g.chief).map { .rests($0, g) } : nil }
	}
	/// What they go on without. Of a goal that rests it belongs to what waits.
	var asked: [Question] { goals.filter { !$0.isStill || $0.comes != nil }.flatMap(\.questions) }

	/// What stands above the conversation with who leads it: that which goes on or calls, and what needs them first. A goal at rest is among the others, under Now.
	func above(_ chief: String) -> [Goal] {
		let all = goals.filter { $0.chief == chief && $0.aside != true }, needs = { (g: Goal) in g.needsYou(halted: halted(chief)) }
		return all.filter(needs) + all.filter { !needs($0) }
	}

	/// In the words of who is at it, as far as they are known here.
	func doing(_ goal: Goal) -> [Doing] {
		goal.tasks.filter(\.isOpen).map { t in Doing(bot: t.bot, name: t.name, colour: t.colour, what: bot(t.bot)?.turns.first { $0.id == t.line }?.doing ?? t.title) }
	}
	/// Those who are at something that is for no goal.
	var others: [Bot] {
		let busy = Set(goals.flatMap { g in g.tasks.filter(\.isOpen).map(\.bot) + [g.chief] })
		return bots.filter { b in !busy.contains(b.id) && mood(b, open: true) == .working }
	}
}
extension Goal {
	/// How long it has, or how much of what it may use is used.
	func left(_ now: Date = .now) -> String {
		guard let until else { return Texts.used(used, of: most) }
		let minutes = Int((until / 1000 - now.timeIntervalSince1970) / 60)
		return minutes < 1 ? Texts.isOver : Texts.left(minutes: minutes)
	}
}
extension Mood { var face: Avatar.State { switch self { case .ready: .idle; case .working: .working; case .needsYou: .ask; case .away: .sleep } } }

// How a Bot is just now, and the one line that says it: as src/web/mood.ts has it.
import Foundation

enum Mood { case ready, working, needsYou, away }

extension Known {
	func mood(_ bot: Bot, open: Bool) -> Mood {
		if !open { return .away }
		if bot.turns.contains(where: { $0.state == "waiting" }) || bot.works.contains(where: { !$0.asks.isEmpty }) || goals.contains(where: { $0.chief == bot.id && $0.rests }) { return .needsYou }
		return bot.turns.contains { $0.state == "working" } || !bot.works.isEmpty ? .working : .ready
	}
	func questions(for chief: Bot) -> [Question] { goals.filter { $0.chief == chief.id }.flatMap(\.questions) }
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
	func needsYou(halted: Bool) -> Bool { rests || halted || !waiting.isEmpty }
	var isOver: Bool { until.map { $0 <= Date.now.timeIntervalSince1970 * 1000 } ?? false }
	var isUsedUp: Bool { until == nil && used >= most }
	/// How it stands, in a few words.
	func standing(halted: Bool) -> String {
		let open = tasks.count(where: \.isOpen), asked = questions.isEmpty ? nil : Texts.questions(questions.count)
		if rests { return isOver ? Texts.isOver : isUsedUp ? Texts.usedUp(most) : asked ?? Texts.rests }
		return [open > 0 ? Texts.busy(open) : halted ? Texts.stuck : Texts.thinks, waiting.isEmpty ? nil : Texts.need(waiting.count), asked].compactMap { $0 }.joined(separator: " \u{00b7} ")
	}
}
extension Mood { var face: Avatar.State { switch self { case .ready: .idle; case .working: .working; case .needsYou: .ask; case .away: .sleep } } }

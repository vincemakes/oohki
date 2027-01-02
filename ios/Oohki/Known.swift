// What the computer says, and what is known from it then. The shapes are those of `PhoneEvent` in src/app/api.ts.
import Foundation

struct Hand: Codable, Hashable { var bot: String; var name: String; var colour: Colour }
/// A picture or a video in an answer: what the answer calls it, and its name here.
struct Shown: Codable, Hashable { var said: String; var name: String }
struct Trouble: Codable, Hashable { var code: String; var message: String; var again: Double? }

struct Check: Codable, Hashable { var met: Bool?; var why: String? }
struct End: Codable, Hashable { var id: Int; var title: String; var state: String; var doneWhen: [String]; var checks: [Check]; /** What they were asked for it and never answered. */ var unanswered: [Open]?; struct Open: Codable, Hashable { var ask: String; var note: String } }
/// A question that the chief has seen answered in what they said. While it is `open` they can still say that it was not.
struct Settled: Codable, Hashable, Identifiable { var id: Int; var ask: String; var answer: String; var open: Bool }

/// A step, as far as a phone is told of it. With a `card` it waits for a yes, and `input` is all it would do.
struct Step: Codable, Hashable, Identifiable {
	struct Plan: Codable, Hashable {
		struct Member: Codable, Hashable { var name: String; var does: String; var colour: Colour; var fresh: Bool }
		/** The goal that ends with the yes, and those that stay open beside this one. */ var instead: String?; var beside: [String]?
		var title: String; var what: String; var doneWhen: [String]; var hours: Double?; var most: Int; var sites: [String]; var folders: [String]; var team: [Member]
	}
	struct Sets: Codable, Hashable, Often { var title: String; var task: String; var time: String; var days: [String]; var date: String?; var until: String? }
	/// A command that the computer runs by itself, and what it prints now, when that is known.
	struct Watches: Codable, Hashable, Often { var title: String; var task: String; var time: String; var days: [String]; var date: String?; var until: String?; var every: Int?; var command: String; var prints: String? }
	struct Parcel: Codable, Hashable { var title: String; var task: String; var goal: String?; var files: [String]; var to: Hand }
	struct Over: Codable, Hashable { var to: Hand; var title: String; var stands: String?; /** It waits for them there. */ var needs: Bool? }
	/// A day that the Bot has set itself, without asking.
	struct Back: Codable, Hashable {
		var id: Int; var title: String; var at: Double; var state: String
		var isOff: Bool { state == "removed" }
		/// It is still to come.
		func waits(_ now: Date = .now) -> Bool { (state == "on" || state == "paused") && at > now.timeIntervalSince1970 * 1000 }
	}
	var id: Int
	var tool: String
	var state: String
	var words: String
	var before: String?
	var card: String?
	var ended: End?
	var input: [String: Value]?
	var place: String?
	var site: String?
	var folder: String?
	var replaces: Bool?
	var changes: [String]?
	/// Whether everybody can see what a yes would put there. Nil: that is not known just now.
	var isPublic: Bool?
	var concerns: String?
	/// Of a sentence to keep: it stands in a long text of theirs.
	var inLong: Bool?
	/// They wrote something to its card, and so it was not done.
	var instead: Bool?
	var plan: Plan?
	var sets: Sets?
	var watches: Watches?
	var hands: Parcel?
	/// What it handed over, and how it is with it there.
	var over: Over?
	/// Of a suggested Bot: the team that it would lead.
	var leads: String?
	var back: Back?
}

struct Meanwhile: Codable, Hashable { var line: Int; var said: String; var steps: Int; var pictures: [String]?; var files: [String]?; var question: String?; var settled: [Settled]? }
struct Errand: Codable, Hashable { var by: Hand; var title: String; var task: String; var goal: String? }
/// What was handed over has ended there.
struct Receipt: Codable, Hashable { var by: Hand; var words: String }
struct Piece: Codable, Hashable, Identifiable { var id: Int; var bot: String; var name: String; var colour: Colour; var title: String; var state: String; /** When it is tried again without them. */ var again: Double?; /** Where it is worked on. */ var line: Int? }
/// `look`: something had changed, or it could not be looked at.
struct Timed: Codable, Hashable { var title: String; var look: String? }
struct Done: Codable, Hashable { var by: String; var title: String; var state: String }

/// One line of a conversation with all that came of it.
struct Turn: Codable, Hashable, Identifiable {
	var id: Int
	var at: Double
	var said: String
	var pictures: [String]?
	/// By their names there. Each ends in the name it had.
	var files: [String]?
	var question: String?
	var news: String?
	var state: String
	var steps: [Step]
	var reply: String
	var problem: Trouble?
	var trying: String?
	var meanwhile: [Meanwhile]?
	var soon: Bool?
	var chat: Bool?
	var given: Errand?
	var handed: Errand?
	var receipt: Receipt?
	var back: [Piece]?
	var goes: String?
	var timed: Timed?
	var work: Done?
	var doing: String?
	var shows: [Shown]?
	var settled: [Settled]?
	var names: [Named]?

	var isBusy: Bool { state == "working" || state == "waiting" }
	var card: Step? { steps.first { $0.card != nil } }
}

struct Ask: Codable, Hashable { var id: String; var what: String }
struct Work: Codable, Hashable, Identifiable { var id: Int; var title: String; var by: String; var state: String; var asks: [Ask] }
struct Runs: Codable, Hashable { var source: String; var address: String?; var model: String; var effort: String? }

struct Bot: Codable, Hashable, Identifiable {
	var id: String
	var name: String
	var job: String
	var does: String
	var colour: Colour
	var team: String
	var model: Runs?
	var turns: [Turn]
	var more: Bool
	var works: [Work]

	var hand: Hand { Hand(bot: id, name: name, colour: colour) }
	var isChief: Bool { team == id }
}
/// Who a Bot is, without what was said.
struct Who: Codable { var id: String; var name: String; var job: String; var does: String; var colour: Colour; var team: String; var model: Runs? }

/// One thing in the team chat. Which of these are there follows from `kind`.
struct Post: Codable, Hashable, Identifiable {
	struct To: Codable, Hashable { var bot: String; var name: String; var line: Int }
	var id: Int
	var at: Double
	var kind: String
	var text: String?
	var pictures: [String]?
	var files: [String]?
	var to: [To]?
	var goal: String?
	var hands: [Hand]
	var line: Int?
	var state: String?
	var timed: Timed?
	var done: Int?
	var left: Int?
	var title: String?
	var end: End?
	var shows: [Shown]?
	var names: [Named]?

	enum Keys: String, CodingKey { case names, shows, id, at, kind, text, pictures, files, to, goal, by, line, state, timed, done, left, title, end }
	init(from decoder: Decoder) throws {
		let c = try decoder.container(keyedBy: Keys.self)
		id = try c.decode(Int.self, forKey: .id); at = try c.decode(Double.self, forKey: .at); kind = try c.decode(String.self, forKey: .kind)
		text = try c.decodeIfPresent(String.self, forKey: .text); pictures = try c.decodeIfPresent([String].self, forKey: .pictures); files = try c.decodeIfPresent([String].self, forKey: .files); to = try c.decodeIfPresent([To].self, forKey: .to)
		goal = try c.decodeIfPresent(String.self, forKey: .goal); line = try c.decodeIfPresent(Int.self, forKey: .line); state = try c.decodeIfPresent(String.self, forKey: .state)
		timed = try c.decodeIfPresent(Timed.self, forKey: .timed); done = try c.decodeIfPresent(Int.self, forKey: .done); left = try c.decodeIfPresent(Int.self, forKey: .left)
		title = try c.decodeIfPresent(String.self, forKey: .title); end = try c.decodeIfPresent(End.self, forKey: .end)
		shows = try c.decodeIfPresent([Shown].self, forKey: .shows); names = try c.decodeIfPresent([Named].self, forKey: .names)
		// Of what was done there are several, of all else there is one.
		if let many = try? c.decode([Hand].self, forKey: .by) { hands = many } else { hands = try c.decodeIfPresent(Hand.self, forKey: .by).map { [$0] } ?? [] }
	}
	func encode(to encoder: Encoder) throws {
		var c = encoder.container(keyedBy: Keys.self)
		try c.encode(id, forKey: .id); try c.encode(at, forKey: .at); try c.encode(kind, forKey: .kind); try c.encodeIfPresent(text, forKey: .text); try c.encodeIfPresent(pictures, forKey: .pictures); try c.encodeIfPresent(files, forKey: .files)
		try c.encodeIfPresent(to, forKey: .to); try c.encodeIfPresent(goal, forKey: .goal); try c.encode(hands, forKey: .by); try c.encodeIfPresent(line, forKey: .line); try c.encodeIfPresent(state, forKey: .state)
		try c.encodeIfPresent(timed, forKey: .timed); try c.encodeIfPresent(done, forKey: .done); try c.encodeIfPresent(left, forKey: .left); try c.encodeIfPresent(title, forKey: .title); try c.encodeIfPresent(end, forKey: .end); try c.encodeIfPresent(shows, forKey: .shows); try c.encodeIfPresent(names, forKey: .names)
	}
}
struct Chat: Codable, Hashable { var posts: [Post]; var more: Bool }
struct Team: Codable, Hashable, Identifiable { var id: String; var name: String; var chat: Chat }

struct Question: Codable, Hashable, Identifiable { var id: Int; var ask: String; var note: String; var choices: [String] }
struct Goal: Codable, Hashable, Identifiable {
	var id: Int; var title: String; var doneWhen: [String]; var state: String; var at: Double; var most: Int; var used: Int; var until: Double?; var rests: Bool; var chief: String; var team: [String]; var tasks: [Piece]; var questions: [Question]
	/// Nothing goes on for it and it asks for nothing: they had it stopped, or have turned to something else since. An older Oohki does not say.
	var aside: Bool?
	/// Nothing goes on for it now, and it goes on by itself later. An older Oohki says that it rests.
	var comes: Comes?
}
/// At a time that is set, or when something has changed that is looked out for.
struct Comes: Codable, Hashable { var title: String; var at: Double? }

/// All that is known of the computer.
struct Known: Codable, Equatable {
	var computer = ""
	var teams: [Team] = []
	var bots: [Bot] = []
	var goals: [Goal] = []
	var model: Runs?
	/// The computer can call this phone. No notice with a lower number than this says anything new.
	var notices: Int?

	func bot(_ id: String) -> Bot? { bots.first { $0.id == id } }
	/// Those that a chief leads. Oohki leads none, though its Bots are kept like one.
	var led: ArraySlice<Team> { teams.dropFirst() }
	/// The chief first.
	func members(of team: String) -> [Bot] { bots.filter { $0.id == team } + bots.filter { $0.team == team && $0.id != team } }
}

enum Heard: Decodable {
	case state(Known), turn(String, Turn), gone(Int), post(String, Post), unpost(String, Int), works(String, [Work]), goals([Goal]), bot(Who), left(String), team(String, String), model(Runs), other

	private enum Keys: String, CodingKey { case type, bot, turn, id, team, post, works, goals, model }
	private struct Named: Decodable { var id: String; var name: String }
	init(from decoder: Decoder) throws {
		let c = try decoder.container(keyedBy: Keys.self)
		switch try c.decode(String.self, forKey: .type) {
		case "state": self = .state(try Known(from: decoder))
		case "turn": self = .turn(try c.decode(String.self, forKey: .bot), try c.decode(Turn.self, forKey: .turn))
		case "gone": self = .gone(try c.decode(Int.self, forKey: .id))
		case "post": self = .post(try c.decode(String.self, forKey: .team), try c.decode(Post.self, forKey: .post))
		case "unpost": self = .unpost(try c.decode(String.self, forKey: .team), try c.decode(Int.self, forKey: .id))
		case "works": self = .works(try c.decode(String.self, forKey: .bot), try c.decode([Work].self, forKey: .works))
		case "goals": self = .goals(try c.decode([Goal].self, forKey: .goals))
		case "bot": self = .bot(try c.decode(Who.self, forKey: .bot))
		case "left": self = .left(try c.decode(String.self, forKey: .bot))
		case "team": let t = try c.decode(Named.self, forKey: .team); self = .team(t.id, t.name)
		case "model": self = .model(try c.decode(Runs.self, forKey: .model))
		// A newer computer may say what this app does not know yet.
		default: self = .other
		}
	}
}

extension Known {
	mutating func hear(_ heard: Heard) {
		switch heard {
		case .state(var now):
			// What was looked up from before stays, as long as nothing is missing in between.
			for i in now.bots.indices {
				guard let had = bot(now.bots[i].id), let first = now.bots[i].turns.first?.id, had.turns.contains(where: { $0.id == first }) else { continue }
				let before = had.turns.filter { $0.id < first }
				if !before.isEmpty { now.bots[i].turns = before + now.bots[i].turns; now.bots[i].more = had.more }
			}
			for i in now.teams.indices {
				guard let had = teams.first(where: { $0.id == now.teams[i].id })?.chat, let first = now.teams[i].chat.posts.first?.id, had.posts.contains(where: { $0.id == first }) else { continue }
				let before = had.posts.filter { $0.id < first }
				if !before.isEmpty { now.teams[i].chat = Chat(posts: before + now.teams[i].chat.posts, more: had.more) }
			}
			now.goals.removeAll { $0.state != "open" }
			self = now
		case .turn(let id, let turn): change(id) { Known.put(turn, in: &$0.turns) }
		case .gone(let id): for i in bots.indices { bots[i].turns.removeAll { $0.id == id } }
		case .post(let id, let post): if let i = teams.firstIndex(where: { $0.id == id }) { Known.put(post, in: &teams[i].chat.posts) }
		case .unpost(let team, let id): if let i = teams.firstIndex(where: { $0.id == team }) { teams[i].chat.posts.removeAll { $0.id == id } }
		case .works(let id, let works): change(id) { $0.works = works }
		case .goals(let now): goals = now.filter { $0.state == "open" }
		case .bot(let who):
			if bot(who.id) == nil { bots.append(Bot(id: who.id, name: "", job: "", does: "", colour: .ink, team: "", turns: [], more: false, works: [])) }
			change(who.id) { $0.name = who.name; $0.job = who.job; $0.does = who.does; $0.colour = who.colour; $0.team = who.team; $0.model = who.model }
			let first = bots.first
			bots = (first.map { [$0] } ?? []) + bots.dropFirst().sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
		case .left(let id): bots.removeAll { $0.id == id }; teams.removeAll { $0.id == id }
		case .team(let id, let name): if let i = teams.firstIndex(where: { $0.id == id }) { teams[i].name = name } else { teams.append(Team(id: id, name: name, chat: Chat(posts: [], more: false))) }
		case .model(let now): model = now
		case .other: break
		}
	}
	mutating func older(_ turns: [Turn], more: Bool, of id: String) { change(id) { bot in let first = bot.turns.first?.id ?? .max; bot.turns = turns.filter { $0.id < first } + bot.turns; bot.more = more } }
	mutating func older(_ chat: Chat, of team: String) { if let i = teams.firstIndex(where: { $0.id == team }) { let first = teams[i].chat.posts.first?.id ?? .max; teams[i].chat = Chat(posts: chat.posts.filter { $0.id < first } + teams[i].chat.posts, more: chat.more) } }

	private mutating func change(_ id: String, _ by: (inout Bot) -> Void) { if let i = bots.firstIndex(where: { $0.id == id }) { by(&bots[i]) } }
	/// In its place, or at the end when it is new. One from before the first that is here is not asked for.
	private static func put<T: Identifiable>(_ one: T, in all: inout [T]) where T.ID == Int {
		if let i = all.firstIndex(where: { $0.id == one.id }) { all[i] = one } else if one.id > (all.last?.id ?? -1) { all.append(one) }
	}
}

/// Anything a step was given.
enum Value: Codable, Hashable {
	case text(String), number(Double), yes(Bool), list([Value]), fields([String: Value]), nothing
	init(from decoder: Decoder) throws {
		let c = try decoder.singleValueContainer()
		if c.decodeNil() { self = .nothing } else if let v = try? c.decode(Bool.self) { self = .yes(v) } else if let v = try? c.decode(Double.self) { self = .number(v) } else if let v = try? c.decode(String.self) { self = .text(v) } else if let v = try? c.decode([Value].self) { self = .list(v) } else { self = .fields(try c.decode([String: Value].self)) }
	}
	func encode(to encoder: Encoder) throws {
		var c = encoder.singleValueContainer()
		switch self { case .text(let v): try c.encode(v); case .number(let v): try c.encode(v); case .yes(let v): try c.encode(v); case .list(let v): try c.encode(v); case .fields(let v): try c.encode(v); case .nothing: try c.encodeNil() }
	}
	/// As a person can read it. Nothing is left out.
	var shown: String {
		switch self {
		case .text(let v): v
		case .number(let v): v == v.rounded() && abs(v) < 1e15 ? String(Int(v)) : String(v)
		case .yes(let v): v ? Texts.yes : Texts.no
		case .list(let v): v.map(\.shown).joined(separator: "\n")
		case .fields(let v): v.sorted { $0.key < $1.key }.map { "\($0.key): \($0.value.shown)" }.joined(separator: "\n")
		case .nothing: ""
		}
	}
}

import Foundation
import SwiftUI
import Testing
@testable import Oohki

private func turn(_ id: Int, _ said: String = "x", state: String = "done", reply: String = "") -> Turn { Turn(id: id, at: 0, said: said, state: state, steps: [], reply: reply) }
private func bot(_ id: String, _ turns: [Turn], more: Bool = false) -> Bot { Bot(id: id, name: id, job: id, does: "", colour: .blue, team: "oohki", turns: turns, more: more, works: []) }
private func heard(_ json: String) throws -> Heard { try JSONDecoder().decode(Heard.self, from: Data(json.utf8)) }

struct InvitationTests {
	private let code = "abcdefghijklmnopqrstuv"
	@Test func goesOnlyWhereItIsEncrypted() throws {
		#expect(Invitation(URL(string: "oohki://mac.tail1.ts.net#\(code)")!)?.address.absoluteString == "https://mac.tail1.ts.net")
		#expect(Invitation(URL(string: "oohki://mac.tail1.ts.net:8443#\(code)")!)?.address.absoluteString == "https://mac.tail1.ts.net:8443")
		#expect(Invitation(URL(string: "oohki://127.0.0.1:5000#\(code)")!)?.address.absoluteString == "http://127.0.0.1:5000")
	}
	@Test(arguments: ["https://mac.ts.net#abcdefghijklmnopqrstuv", "oohki://mac.ts.net", "oohki://mac.ts.net#short", "oohki://me@mac.ts.net#abcdefghijklmnopqrstuv", "oohki://mac.ts.net/x#abcdefghijklmnopqrstuv", "oohki://mac.ts.net?a=b#abcdefghijklmnopqrstuv", "oohki://#abcdefghijklmnopqrstuv"])
	func takesNothingElse(_ link: String) { #expect(URL(string: link).flatMap(Invitation.init) == nil) }
}

struct KnownTests {
	@Test func aLineIsPutInItsPlaceOrAtTheEnd() throws {
		var k = Known(bots: [bot("oohki", [turn(4), turn(6)])])
		k.hear(.turn("oohki", turn(6, state: "working"))); k.hear(.turn("oohki", turn(9))); #expect(k.bots[0].turns.map(\.id) == [4, 6, 9]); #expect(k.bots[0].turns[1].state == "working")
		// One from before what is here would leave a gap.
		k.hear(.turn("oohki", turn(2))); #expect(k.bots[0].turns.map(\.id) == [4, 6, 9])
		k.hear(.gone(6)); #expect(k.bots[0].turns.map(\.id) == [4, 9])
	}
	@Test func whatWasLookedUpStaysAfterABreakUnlessSomethingIsMissing() {
		var k = Known(bots: [bot("oohki", [turn(5), turn(6)], more: true)])
		k.older([turn(1), turn(2)], more: false, of: "oohki"); #expect(k.bots[0].turns.map(\.id) == [1, 2, 5, 6])
		k.hear(.state(Known(bots: [bot("oohki", [turn(6), turn(7)], more: true)]))); #expect(k.bots[0].turns.map(\.id) == [1, 2, 5, 6, 7]); #expect(!k.bots[0].more)
		k.hear(.state(Known(bots: [bot("oohki", [turn(20)], more: true)]))); #expect(k.bots[0].turns.map(\.id) == [20]); #expect(k.bots[0].more)
	}
	@Test func whatANewerComputerSaysIsNoError() throws {
		guard case .other = try heard(#"{"type":"weather","sun":true}"#) else { Issue.record("not passed over"); return }
		guard case .bot(let who) = try heard(#"{"type":"bot","bot":{"id":"a","name":"A","job":"A","does":"","colour":"silver","team":"oohki"}}"#) else { Issue.record("no Bot"); return }
		#expect(who.colour == .blue)
	}
	@Test func aPostHasOneHandOrSeveral() throws {
		let by = #"{"bot":"a","name":"A","colour":"blue"}"#
		for (json, n) in [(by, 1), ("[\(by),\(by)]", 2)] { guard case .post(_, let p) = try heard(#"{"type":"post","team":"oohki","post":{"id":1,"at":0,"kind":"work","by":\#(json)}}"#) else { Issue.record("no post"); return }; #expect(p.hands.count == n) }
	}
	@Test func whoNeedsThePersonComesBeforeWhoWorks() {
		var b = bot("oohki", [turn(1, state: "working"), turn(2, state: "waiting")]); let k = Known(bots: [b])
		#expect(k.mood(b, open: true) == .needsYou); #expect(k.mood(b, open: false) == .away)
		b.turns.removeLast(); #expect(k.mood(b, open: true) == .working)
	}
}

struct GoalTests {
	private func goal(_ more: String = "", tasks: [String] = [], questions: Int = 0, rests: Bool = false) throws -> Goal {
		let q = (0..<questions).map { #"{"id":\#($0),"ask":"Q\#($0)?","note":"n","choices":["a","b"]}"# }.joined(separator: ","), t = tasks.enumerated().map { #"{"id":\#($0),"bot":"builder","name":"Builder","colour":"blue","title":"T",\#($1)}"# }.joined(separator: ",")
		return try JSONDecoder().decode(Goal.self, from: Data(#"{"id":1,"title":"Games","what":"w","doneWhen":[],"state":"open","at":0,"most":24,"used":2,"until":null,"rests":\#(rests),"chief":"oohki","team":[],"tasks":[\#(t)],"questions":[\#(q)]\#(more)}"#.utf8))
	}
	/// A question is no stop: they go on without the answer.
	@Test func aQuestionAloneNeedsNobody() throws {
		let g = try goal(tasks: [#""state":"working""#, #""state":"queued""#], questions: 1); #expect(!g.needsYou(halted: false)); #expect(g.standing(halted: false) == "2 at work \u{00b7} 1 question")
		let k = Known(bots: [bot("oohki", [turn(1, state: "done", reply: "On it.")])], goals: [g]); #expect(k.mood(k.bots[0], open: true) == .ready); #expect(k.news(k.bots[0]) == "Q0?")
		let more = Known(bots: k.bots, goals: [try goal(tasks: [#""state":"working""#], questions: 3)]); #expect(more.news(more.bots[0]) == "3 questions")
	}
	/// What they have left for something else stands there and asks for nothing. An older Oohki says nothing of it.
	@Test func aGoalThatTheyKnowOfDoesNotCall() throws {
		let known = try goal(#","aside":true"#, questions: 1, rests: true), new = try goal(#","aside":false"#, rests: true); #expect(!known.needsYou(halted: true)); #expect(known.standing(halted: false) == "At rest \u{00b7} 1 question"); #expect(new.needsYou(halted: false))
		let k = Known(bots: [bot("oohki", [])], goals: [known]); #expect(k.wants.isEmpty); #expect(k.mood(k.bots[0], open: true) == .ready); #expect(k.questions(for: k.bots[0]).isEmpty)
	}
	/// It waits for a day or a change, and not for them. An older Oohki says of such a one that it rests.
	@Test func aGoalThatGoesOnByItselfDoesNotCall() throws {
		let day = try goal(#","aside":false,"comes":{"title":"The numbers","at":1767002400000}"#, questions: 1), change = try goal(#","aside":false,"comes":{"title":"Sales"}"#)
		#expect(!day.needsYou(halted: true)); #expect(day.standing(halted: false) == "Goes on: \(When.heading(1_767_002_400_000)) \u{00b7} 1 question"); #expect(change.standing(halted: false) == "Looks out for \u{201c}Sales\u{201d}"); #expect(day.isStill && !day.ends); #expect(day.next(asked: true) == Texts.sooner)
		let k = Known(bots: [bot("oohki", [])], goals: [day]); #expect(k.wants.isEmpty); #expect(k.above("oohki").count == 1); #expect(k.asked.count == 1, "it can be answered until then"); #expect(k.mood(k.bots[0], open: true) == .ready)
		#expect(When.heading(Date.now.addingTimeInterval(86_400).timeIntervalSince1970 * 1000).hasPrefix("Tomorrow"))
	}
	/// However many they had stopped or left, the conversation has its room.
	@Test func aboveAConversationIsOnlyWhatGoesOnOrCalls() throws {
		func one(_ id: Int, _ chief: String = "oohki", rests: Bool = false, aside: Bool = false) throws -> Goal { var g = try goal(#","aside":\#(aside)"#, rests: rests); g.id = id; g.chief = chief; return g }
		let k = Known(bots: [bot("oohki", [])], goals: [try one(1, rests: true, aside: true), try one(2), try one(3, rests: true), try one(4, "nest"), try one(5, aside: true)])
		#expect(k.above("oohki").map(\.id) == [3, 2]); #expect(k.above("nest").map(\.id) == [4]); #expect(k.above("builder").isEmpty)
	}
	/// The last ones that have ended come along. Here nothing is done with them.
	@Test func aGoalThatWasStoppedIsGone() throws {
		let open = try goal(); var stopped = try goal(questions: 1); stopped.state = "stopped"
		var k = Known(bots: [bot("oohki", [])], goals: [open])
		k.hear(.goals([stopped, open])); #expect(k.goals == [open])
		k.hear(.state(Known(bots: [bot("oohki", [])], goals: [stopped]))); #expect(k.goals.isEmpty)
	}
	@Test func whatStandsStillDoes() throws {
		#expect(try goal(rests: true).needsYou(halted: false)); #expect(try goal(rests: true).standing(halted: false) == Texts.rests); #expect(try goal(questions: 2, rests: true).standing(halted: false) == "2 questions")
		let asks = try goal(tasks: [#""state":"waiting""#, #""state":"working""#]); #expect(asks.needsYou(halted: false)); #expect(asks.standing(halted: false) == "2 at work \u{00b7} one needs you")
		// It is tried again without them.
		#expect(try !goal(tasks: [#""state":"failed","again":5"#]).needsYou(halted: false)); #expect(try goal(tasks: [#""state":"working""#]).needsYou(halted: true))
	}
	@Test func inTheTeamChatOnlyWhatWaitsThere() {
		var b = bot("builder", [turn(1, state: "waiting")]); let t = Team(id: "oohki", name: "", chat: Chat(posts: [], more: false))
		#expect(!Known(teams: [t], bots: [b]).asks(in: t)); b.turns[0].chat = true; #expect(Known(teams: [t], bots: [b]).asks(in: t))
	}
	@Test func whatWentToAnotherTeamSaysHowItIsThere() throws {
		let to = #"{"bot":"nest","name":"Nest","colour":"coral"}"#, t = try JSONDecoder().decode(Turn.self, from: Data(#"{"id":1,"at":0,"said":"Go.","state":"done","reply":"","steps":[{"id":1,"tool":"give_task","state":"done","words":"","over":{"to":\#(to),"title":"The door","needs":true}}]}"#.utf8)); #expect(t.steps[0].over?.needs == true); #expect(t.steps[0].over?.to.name == "Nest")
		// That it has ended is told by nobody, and is not new to who sees it with that team.
		let end = try JSONDecoder().decode(Turn.self, from: Data(#"{"id":2,"at":0,"said":"The door","state":"done","reply":"","steps":[],"receipt":{"by":\#(to),"words":"Nest is done"}}"#.utf8)), k = Known(teams: [Team(id: "oohki", name: "", chat: Chat(posts: [], more: false)), Team(id: "nest", name: "Home", chat: Chat(posts: [], more: false))], bots: [bot("oohki", [end])]); #expect(k.news(k.bots[0]) == "Nest is done"); #expect(k.led.map(\.id) == ["nest"])
		let card = try JSONDecoder().decode(Step.self, from: Data(#"{"id":1,"tool":"hire_bot","state":"waiting","words":"","card":"c","place":"Swift","leads":"Travel","input":{"name":"Swift","team":"Travel","does":"Plans."}}"#.utf8)); #expect(CardView.reason(card) == Texts.leadsWhy("Swift")); #expect(CardView.details(card).map(\.text) == ["Plans."])
	}
	@Test func whatTheChiefTookForAnAnswerIsRead() throws {
		let line = #"{"id":1,"at":0,"said":"In Japan.","state":"done","steps":[],"reply":"","settled":[{"id":4,"ask":"Where?","answer":"Japan","open":true}],"meanwhile":[{"line":2,"said":"x","steps":0,"settled":[{"id":5,"ask":"When?","answer":"Now","open":false}]}]}"#
		let t = try JSONDecoder().decode(Turn.self, from: Data(line.utf8)); #expect(t.settled?.first?.answer == "Japan"); #expect(t.settled?.first?.open == true); #expect(t.meanwhile?.first?.settled?.first?.id == 5)
		let end = try JSONDecoder().decode(End.self, from: Data(#"{"id":1,"title":"Games","state":"done","doneWhen":[],"checks":[],"unanswered":[{"ask":"Where?","note":"Japan until then."}]}"#.utf8)); #expect(end.unanswered?.first?.ask == "Where?")
	}
}

struct NowTests {
	private func goal(_ id: Int, rests: Bool = false, questions: [Int] = [], tasks: [Piece] = [], until: Double? = nil) -> Goal { Goal(id: id, title: "G\(id)", doneWhen: [], state: "open", at: 0, most: 24, used: 3, until: until, rests: rests, chief: "oohki", team: [], tasks: tasks, questions: questions.map { Question(id: $0, ask: "Q\($0)?", note: "", choices: []) }) }
	private func piece(_ id: Int, _ bot: String, _ state: String, line: Int? = nil, again: Double? = nil) -> Piece { Piece(id: id, bot: bot, name: bot, colour: .blue, title: "T\(id)", state: state, again: again, line: line) }
	private func card(_ id: Int) -> Turn { var t = turn(id, state: "waiting"); t.steps = [Step(id: 1, tool: "run", state: "waiting", words: "Wants to run", card: "c\(id)")]; return t }
	/// What stands still comes first. What goes on without them is only asked.
	@Test func whatStandsStillAndWhatIsOnlyAsked() {
		let asks = Work(id: 4, title: "t", by: "Claude Code", state: "running", asks: [Ask(id: "a", what: "run"), Ask(id: "b", what: "read")])
		var builder = bot("builder", [card(3)]); builder.works = [asks]
		let k = Known(bots: [bot("oohki", [turn(1)]), builder, bot("tester", [turn(5, state: "failed")]), bot("writer", [turn(6, state: "failed")])], goals: [goal(1, questions: [1, 2], tasks: [piece(1, "tester", "failed")]), goal(2, rests: true, questions: [3])])
		// Of a failure outside of any goal the conversation speaks.
		#expect(k.wants.map(\.id) == ["card c3", "work 4 a", "work 4 b", "stuck tester", "rests 2"])
		// Those of a goal that rests are asked with it.
		#expect(k.asked.map(\.id) == [1, 2])
	}
	@Test func whoeverTriesAgainAloneWantsNothing() {
		var late = turn(5, state: "failed"); late.problem = Trouble(code: "busy", message: "", again: 9)
		#expect(Known(bots: [bot("oohki", []), bot("tester", [late])], goals: [goal(1, tasks: [piece(1, "tester", "failed", again: 9)])]).wants.isEmpty)
	}
	@Test func whoIsAtWhat() {
		var at = turn(7, state: "working"); at.doing = "Playing level three"; var alone = turn(8, state: "working"); alone.doing = "Reading"
		let g = goal(1, tasks: [piece(1, "tester", "working", line: 7), piece(2, "writer", "queued"), piece(3, "tester", "done")]), k = Known(bots: [bot("oohki", []), bot("tester", [at]), bot("nest", [alone])], goals: [g])
		#expect(k.doing(g).map(\.what) == ["Playing level three", "T2"]); #expect(k.others.map(\.id) == ["nest"])
	}
	@Test func howLongItHas() {
		let now = Date(timeIntervalSince1970: 0), h = 3_600_000.0
		#expect(goal(1, until: 53 * h).left(now) == "2 days 5 hours left"); #expect(goal(1, until: h).left(now) == "1 hour left"); #expect(goal(1, until: 0.2 * h).left(now) == "12 minutes left"); #expect(goal(1, until: 24 * h).left(now) == "1 day left"); #expect(goal(1).left(now) == "3 of 24 tasks used")
	}
}

struct CardTests {
	/// Whoever says yes has seen it all, also what this app has no name for.
	@Test func nothingOnACardIsLeftOut() {
		let s = Step(id: 1, tool: "run", state: "running", words: "Wants to run", card: "c", input: ["command": .text("rm -r build"), "why": .text("too old"), "new_thing": .fields(["a": .list([.number(1), .yes(true)])])], replaces: true, concerns: "build")
		let all = CardView.details(s).map { "\($0.name)=\($0.text)" }
		for part in ["Command=rm -r build", "Why=too old", "New thing=a: 1\nYes", "About=build", "=\(Texts.replaces)"] { #expect(all.contains(part), "\(part) in \(all)") }
	}
	/// A yes that ends another goal says so here too.
	@Test func aGoalInPlaceOfAnotherSaysWhichOneEnds() throws {
		let of = { (more: String) in CardView.details(try JSONDecoder().decode(Step.self, from: Data(#"{"id":1,"tool":"begin_goal","state":"running","words":"Wants to begin","card":"c","plan":{\#(more)"title":"Apps","what":"w","doneWhen":[],"hours":null,"most":24,"sites":[],"folders":[],"team":[]}}"#.utf8))).map { "\($0.name)=\($0.text)" } }
		#expect(try of(#""instead":"Games","beside":["Music","Shops"],"#) == ["Takes the place of=Games\nThat one ends with your yes. What was made for it stays.", "Stays open beside it=Music\nShops", "What=w"]); #expect(try of("") == ["What=w"])
	}
}

struct MarksTests {
	@Test func inOneLineThereAreNoMarks() { #expect(Marks.bare("## Done\n\n- the **light** is on\n- [see](https://a.b/c)") == "Done the light is on see") }
	@Test func onlyWhatTheComputerKeepsIsShown() {
		let (words, shown) = Marks.apart("Done.\n\n![Home](home.png)\n![x](https://a.b/c.png)", [Shown(said: "home.png", name: "oohki/1.png")])
		#expect(words == "Done.\n\n\n![x](https://a.b/c.png)"); #expect(shown.map(\.name) == ["oohki/1.png"]); #expect(shown.map(\.what) == ["Home"])
	}
}

@MainActor struct UnsentTests {
	/// Nobody answers there.
	private let nowhere = Paired(address: URL(string: "http://127.0.0.1:9")!, key: "k", computer: "Mac")
	@Test func whatIsWrittenWhileTheComputerIsAwayIsKept() async throws {
		let folder = URL.temporaryDirectory.appending(path: UUID().uuidString), link = Link(folder: folder, paired: nowhere)
		link.say("make it brighter", [Data([1])], to: .bot("oohki")); #expect(link.unsent.count == 1); #expect(link.unsent[0].refused == nil)
		let later = Link(folder: folder, paired: nowhere); #expect(later.unsent == link.unsent)
		later.drop(later.unsent[0].id); #expect(Link(folder: folder, paired: nowhere).unsent.isEmpty)
	}
	/// A file goes the way the computer reads it, and a line kept before there were files is still sent.
	@Test func aFileIsKeptWithItsName() throws {
		let folder = URL.temporaryDirectory.appending(path: UUID().uuidString), link = Link(folder: folder, paired: nowhere), offer = Paper(name: "Offer.pdf", data: Data([1, 2]))
		link.say("", [], [offer], to: .bot("oohki")); #expect(Link(folder: folder, paired: nowhere).unsent.first?.files == [offer])
		#expect(try JSONSerialization.jsonObject(with: JSONEncoder().encode(offer)) as? [String: String] == ["name": "Offer.pdf", "data": "AQI="])
		link.say("words", [], to: .bot("oohki")); #expect(link.unsent.last?.files == nil)
		#expect(Paper.unsaid(["oohki/ab/Offer.pdf", "oohki/cd/a.csv"]) == "Offer.pdf, a.csv"); #expect(Paper.unsaid([]) == "(a picture)")
	}
	/// Words for a question stay with it on their way, and it is not asked again meanwhile.
	@Test func anAnswerKnowsItsQuestion() {
		let folder = URL.temporaryDirectory.appending(path: UUID().uuidString), link = Link(folder: folder, paired: nowhere), q = Question(id: 7, ask: "Where?", note: "", choices: [])
		link.say("Japan", [], to: .bot("oohki"), answers: q); let later = Link(folder: folder, paired: nowhere)
		#expect(later.unsent.first?.question?.id == 7); #expect(later.isAnswered(q))
	}
	@Test func aRemovedPhoneKeepsNothing() throws {
		let folder = URL.temporaryDirectory.appending(path: UUID().uuidString), link = Link(folder: folder, paired: nowhere)
		link.say("a secret", [], to: .bot("oohki")); link.removedThere()
		#expect(link.removed); #expect(link.paired == nil); #expect(link.unsent.isEmpty); #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path()).isEmpty)
	}
}

struct LookTests {
	/// The system draws from other threads as well, and asks for a colour there.
	@Test func aColourIsKnownOnEveryThread() async {
		let ink = UIColor(Color.ink), light = await Task.detached { var white: CGFloat = 1; ink.resolvedColor(with: UITraitCollection(userInterfaceStyle: .light)).getWhite(&white, alpha: nil); return white }.value
		#expect(light < 0.1)
	}
}

struct KeepTests {
	private func keeps(_ more: String) throws -> Step { try JSONDecoder().decode(Step.self, from: Data(#"{"id":1,"tool":"remember","state":"running","words":"Wants to keep something","card":"c"\#(more)}"#.utf8)) }
	@Test func itSaysWhyKeepingSomethingIsAsked() throws { #expect(CardView.reason(try keeps("")) == Texts.rememberWhy); #expect(CardView.reason(try keeps(#","inLong":true"#)) == Texts.rememberLong) }
}
struct UploadTests {
	private func upload(_ more: String) throws -> Step { try JSONDecoder().decode(Step.self, from: Data(#"{"id":1,"tool":"upload","state":"running","words":"Wants to upload to me/site","card":"c"\#(more)}"#.utf8)) }
	@Test func itSaysWhoCanSeeIt() throws {
		#expect(CardView.reason(try upload(#","isPublic":true"#)) == Texts.isPublic); #expect(CardView.reason(try upload(#","isPublic":false"#)) == Texts.isPrivate); #expect(CardView.reason(try upload("")) == nil)
	}
	@Test func itSaysWhatGoesWhere() throws {
		let all = { (folder: String) in CardView.details(try upload(#","place":"me/site","input":{"to":"me/site","folder":"\#(folder)","into":"","message":"A page"}"#)).map { "\($0.name)=\($0.text)" } }
		#expect(try all(".") == ["What=\(Texts.wholeFolder)", "Message=A page"]); #expect(try all("dist") == ["What=dist", "Message=A page"])
	}
}
struct MadeTests {
	private func thing(_ path: String, _ at: Double, goal: Int? = 1) -> Thing { Thing(bot: nil, goal: goal, path: path, title: path, at: at, kind: .page, by: Hand(bot: "oohki", name: "Oohki", colour: .ink), aim: nil) }
	@Test func whatWasMadeStandsByItsDayTheNewestFirst() {
		var utc = Calendar(identifier: .gregorian); utc.timeZone = .gmt
		let day = 86_400_000.0, all = Things(made: [thing("a", day * 3 + 1), thing("b", day + 5), thing("c", day * 3 + 9)], papers: [thing("d", day * 2)], more: .init(made: 0, papers: 0)), days = all.days(utc)
		#expect(days.map { $0.made.map(\.path) } == [["c", "a"], [], ["b"]]); #expect(days.map { $0.papers.count } == [0, 1, 0])
	}
	@Test func aComputerSaysWhatWasMade() throws {
		let all = try JSONDecoder().decode(Things.self, from: Data(#"{"made":[{"goal":3,"path":"games/night","title":"Night","at":5,"kind":"page","by":{"bot":"oohki","name":"Oohki","colour":"ink"},"for":"Six games"}],"papers":[],"more":{"made":0,"papers":2}}"#.utf8))
		#expect(all.made[0].aim == "Six games"); #expect(all.made[0].which.place(of: "games/night/dist/index.html") == "thing/goal/3/games/night/dist/index.html"); #expect(Which(bot: "builder", path: "x").place(of: "x") == "thing/bot/builder/x")
	}
	@Test(arguments: [("index.html", "thing/goal/3/g/index.html"), ("js/a%20b.js", "thing/goal/3/g/js/a b.js"), ("about/", "thing/goal/3/g/about/index.html"), ("%2e%2e/secret.md", nil), ("a/%2e%2e/%2e%2e/x", nil), (".env", nil), ("..%2Fsecret.md", nil)])
	func aPageHasWhatLiesBesideItOrBelow(_ asked: String, _ gets: String?) { #expect(PageFiles.place(of: URL(string: "oohki-page://page/\(asked)")!, in: "thing/goal/3/g") == gets) }
	@Test func aPageHasNoOtherAddress() { for no in ["https://page/x", "oohki-page://other/x", "file:///etc/hosts"] { #expect(PageFiles.place(of: URL(string: no)!, in: "thing/goal/3/g") == nil) } }
	@Test func aFileOfValuesIsATable() { #expect(Rows.read("a,b\r\n\"x, y\",\"say \"\"hi\"\"\"\n\n1,\n", by: ",") == [["a", "b"], ["x, y", "say \"hi\""], ["1", ""]]) }
	@Test func onlyWhatOpensHereIsOffered() { #expect([Named(said: "a", path: "a", how: "window"), Named(said: "b", path: "b", how: "folder"), Named(said: "c", path: "c")].map(\.opens) == [true, false, false]) }
}
struct AboutTests {
	private func about() throws -> About { try JSONDecoder().decode(About.self, from: Data(#"{"kept":[{"n":2,"quote":"Short words.","said":"2026-12-24"}],"times":[],"providers":[{"source":"claude","name":"Claude Code","models":[{"id":"default","name":"Opus 5.5","efforts":["low","high"]},{"id":"sonnet","name":"Sonnet 5.5","efforts":["low"]}]},{"source":"other","address":"http://a/v1","name":"a","models":[{"id":"small"}]}]}"#.utf8)) }
	private func time(_ days: [String], date: String? = nil, until: String? = nil, next: Double? = 1, paused: Bool = false) -> About.Time { About.Time(id: 1, title: "t", time: "09:00", days: days, date: date, until: until, next: next, paused: paused) }
	@Test func aModelIsFoundWhereItComesFrom() throws {
		let a = try about(); #expect(a.offer(of: Runs(source: "other", address: "http://a/v1", model: "small"))?.title == "small"); #expect(a.offer(of: Runs(source: "other", address: "http://b/v1", model: "small")) == nil)
		#expect(a.name(of: Runs(source: "claude", model: "default")) == "Opus 5.5"); #expect(a.name(of: Runs(source: "gone", model: "x")) == "x")
	}
	@Test func thePlansOwnModelIsOfferedOnlyWhileItHolds() throws {
		let a = try about(), all = { (now: Runs?, text: String) in a.choices(for: text, now: now).flatMap { $0.models.map(\.id) } }
		#expect(all(nil, "") == ["sonnet", "small"]); #expect(all(Runs(source: "claude", model: "default"), "") == ["default", "sonnet", "small"]); #expect(all(nil, "claude SON") == ["sonnet"]); #expect(all(nil, "nothing") == [])
	}
	@Test func anotherModelThinksAsHardWhereItCan() throws {
		let p = try about().providers[0]; #expect(About.runs(p, p.models[1], as: Runs(source: "claude", model: "default", effort: "low")).effort == "low"); #expect(About.runs(p, p.models[1], as: Runs(source: "claude", model: "default", effort: "high")).effort == nil)
	}
	@Test func itSaysHowOften() {
		var c = Calendar(identifier: .gregorian); c.locale = Locale(identifier: "en_US")
		#expect(time([]).rhythm(c) == "Every day at 09:00"); #expect(time(["mon", "tue", "wed", "thu", "fri"]).rhythm(c) == "Every weekday at 09:00"); #expect(time(["fri", "sun"]).rhythm(c) == "Fri, Sun at 09:00"); #expect(time([], date: "2026-12-31").rhythm(c).hasPrefix("Once, "))
		let last = time([], until: "2027-01-03").rhythm(c); #expect(last.hasPrefix("Every day at 09:00, until ") && last.contains("3"))
		#expect([0.5, 1, 1.5, 2.5, 72].map(Texts.hours) == ["30 minutes", "1 hour", "90 minutes", "2.5 hours", "72 hours"])
		#expect(time([], date: "2026-12-01", next: nil, paused: true).isOver); #expect(!time([], paused: true).isOver)
	}
	@Test func aDayItHasSetItselfCanBeTakenOffWhileItIsToCome() {
		let back = { (state: String) in Step.Back(id: 1, title: "t", at: 2_000, state: state) }, before = Date(timeIntervalSince1970: 1), after = Date(timeIntervalSince1970: 3)
		#expect(["on", "paused", "over", "removed"].map { back($0).waits(before) } == [true, true, false, false]); #expect(!back("on").waits(after)); #expect(back("removed").isOff)
	}
	/// What the computer would run by itself is agreed to by its command. An app that does not know this shows the call as it was given.
	@Test func whatIsWatchedIsSeenWhole() throws {
		let of = { (more: String) in try JSONDecoder().decode(Step.self, from: Data(#"{"id":1,"tool":"schedule","state":"waiting","words":"w","card":"c","watches":{"title":"t","task":"Tell them.","time":"","days":[],"date":null,"every":30,"command":"cat price"\#(more)}}"#.utf8)) }
		let s = try of(#","prints":"10","until":"2027-01-03""#), all = CardView.details(s); #expect(all.map(\.text).enumerated().filter { $0.offset != 1 }.map(\.element) == ["Tell them.", "cat price", "10"]); #expect(all[1].text.hasPrefix("Looks every 30 minutes, until ")); #expect(CardView.reason(s) == Texts.watchesWhy); #expect(!s.isHarmless)
		#expect(CardView.details(try of("")).count == 3); #expect(CardView.details(try of(#","prints":"""#)).last?.text == Texts.nothingPrinted); #expect([60, 90, 120].map(Texts.looks) == ["Looks every hour", "Looks every 90 minutes", "Looks every 2 hours"])
		#expect([nil, "changed", "blind"].map { Texts.timed("t", look: $0) } == ["It was time for \u{201c}t\u{201d}", "Something changed for \u{201c}t\u{201d}", "Could not look for \u{201c}t\u{201d}"])
	}
	/// A computer that is older says nothing of who knows it.
	@Test func whatIsKeptSaysWhetherAllKnowIt() throws {
		let kept = try JSONDecoder().decode([About.Fact].self, from: Data(#"[{"n":10001,"quote":"a","said":"2026-12-30","all":true},{"n":1,"quote":"b","said":"2026-12-30"}]"#.utf8)); #expect(kept.map(\.all) == [true, nil])
		var s = Step(id: 1, tool: "remember", state: "running", words: "", card: "c"); s.input = ["quote": .text("a"), "for_all": .yes(true), "replaces": .list([.number(1), .number(2)])]; s.concerns = "b\nc"
		#expect(CardView.details(s).map(\.text) == ["b\nc", Texts.forAll, "a"])
	}
	@Test func aNewBotHasAColourOfItsOwn() { #expect(Colour.free(of: [.ink, .blue]) == .coral); #expect(Colour.free(of: Colour.each) == .blue) }
}
struct YesTests {
	private func asks(_ id: String, _ tool: String, _ card: String, chat: Bool? = nil) -> Bot { var t = turn(1, state: "waiting"); t.chat = chat; t.steps = [Step(id: 1, tool: tool, state: "running", words: "Wants to", card: card)]; return bot(id, [t]) }
	/// The computer takes a mere yes for the answer to a card that is named to it. So a card that wants a face is never named.
	@Test func onlyACardThatWantsNoFaceIsAnsweredWithAWord() {
		for tool in ["remember", "forget", "hire_bot"] { #expect(Known().answerable([asks("a", tool, "c")]) == "c") }
		for tool in ["upload", "run", "read_page", "begin_goal", "schedule", "something_new"] { #expect(Known().answerable([asks("a", tool, "c")]) == nil, "\(tool)") }
	}
	@Test func onlyWhenItIsTheOnlyOneThere() {
		#expect(Known().answerable([asks("a", "remember", "c"), asks("b", "run", "d")]) == nil); #expect(Known().answerable([bot("a", [turn(1)])]) == nil)
		// In the team chat only what waits there counts.
		#expect(Known().answerable([asks("a", "remember", "c", chat: true), asks("b", "run", "d")], chat: true) == "c"); #expect(Known().answerable([asks("a", "remember", "c")], chat: true) == nil)
		var b = asks("a", "remember", "c"); b.works = [Work(id: 1, title: "t", by: "Codex", state: "running", asks: [Ask(id: "x", what: "run")])]; #expect(Known().answerable([b]) == nil)
	}
	@Test func whatWasSeenWhenTheyBeganCounts() {
		var d = Drafts.Draft(); d.write("y", seeing: "one"); d.write("yes", seeing: "two"); #expect(d.card == "one")
		d.write(" ", seeing: "two"); d.write("n", seeing: "two"); #expect(d.card == "two"); d.write("", seeing: nil); d.write("n", seeing: nil); #expect(d.card == nil)
	}
	@Test func aCardThatIsNotSeenIsNotAnswered() { let v = InView(); #expect(v.one("c") == nil); v.cards = ["c"]; #expect(v.one("c") == "c"); #expect(v.one(nil) == nil) }
	/// It waits with the words until the computer is back, when another card may be there.
	@MainActor @Test func aLateYesKeepsItsCard() {
		let folder = URL.temporaryDirectory.appending(path: UUID().uuidString), nowhere = Paired(address: URL(string: "http://127.0.0.1:9")!, key: "k", computer: "Mac")
		Link(folder: folder, paired: nowhere).say("yes", [], to: .bot("a"), card: "c"); #expect(Link(folder: folder, paired: nowhere).unsent.first?.card == "c")
	}
	@Test func anAnswerThatCameTooLateIsToldApart() { #expect(Counted.said(Data(#"{"ok":true}"#.utf8))); #expect(!Counted.said(Data(#"{"ok":false}"#.utf8))) }
}

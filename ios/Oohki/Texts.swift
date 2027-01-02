// Everything the app says itself. What a step did comes in words from the computer.
import Foundation

enum Texts {
	static let chat = "Chat", you = "You", yes = "Yes", no = "No", working = "Working", needsYou = "Needs you", everyone = "Team chat", chief = "Chief", stop = "Stop", back = "Back", close = "Close", cancel = "Cancel", cancelled = "Cancelled", send = "Send", older = "Show earlier", fresh = "New"
	static let scan = "Scan the code on your Mac", scanMore = "In Oohki, open Settings, then Phone.", safe = "Only this phone and your Mac can read what is sent."
	static let noCamera = "Oohki may not use the camera. Allow it in Settings, or scan the code with the Camera app.", openSettings = "Open Settings"
	static let connect = "Connect", connecting = "Connecting\u{2026}", removed = "This phone was removed on your computer. Scan a new code to come back."
	static func connectTo(_ host: String) -> String { "Connect to \(host)?" }
	static let connectMore = "Go on only if this code is on the screen of your own computer."
	static let noKeychain = "This iPhone did not keep the key."
	static let cannotReach = "Your Mac did not answer. See whether it is awake, and whether this phone is on the same private network."
	static let away = "Your Mac can\u{2019}t be reached", awayMore = "What you write now is sent when it\u{2019}s back.", reach = "See whether it is awake, and whether Tailscale is on here."
	static let called = "Know when a Bot needs you", calledMore = "Also when Oohki is closed. Only this phone and your Mac can read what a notice says.", calledOff = "Notices from Oohki are switched off in your iPhone\u{2019}s Settings.", turnOn = "Turn on notices", notNow = "Not now"
	static func lastSeen(_ when: String) -> String { "Last heard from: \(when)" }
	static let sayHi = "Say what you need", hello = "Tell me what you want to do."
	static let starts = ["Make a small game", "A page of news every morning", "Tidy up the files on my desktop"]
	static func message(_ name: String) -> String { "Message \(name)" }
	static let messageAll = "Message everyone, or @ one"
	static let queued = "Waits for the lines before it", soon = "Read as soon as this step is done", late = "Sent when your Mac is back", sending = "Sending", takeBack = "Take back", tryAgain = "Try again"
	static let stopped = "You stopped this.", limit = "It ended before it was finished. Say \u{201c}go on\u{201d} to continue.", trying = "No answer from the model. Trying again\u{2026}"
	static let noModel = "No model is connected yet. Choose one on your computer; your line is kept."
	static let nothingYet = "Nothing has been said here yet."
	static func timed(_ title: String, look: String? = nil) -> String { "\(look == nil ? "It was time" : look == "blind" ? blind : "Something changed") for \u{201c}\(title)\u{201d}" }
	static func comesBack(_ at: Date) -> String { "Comes back to it \(at.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).hour().minute())):" }
	static func goes(_ title: String) -> String { "Goes on with \u{201c}\(title)\u{201d}" }
	static func from(_ name: String) -> String { "From \(name)" }
	static func began(_ name: String, _ title: String) -> String { "\(name) began \u{201c}\(title)\u{201d}" }
	static func over(_ title: String, _ state: String) -> String { "\u{201c}\(title)\u{201d}: \(ends[state] ?? state)" }
	private static let ends = ["done": "reached", "missed": "ended, not reached", "stopped": "stopped", "replaced": "another took its place"]
	static func pieces(_ done: Int, _ left: Int) -> String { [done > 0 ? "\(done) \(done == 1 ? "piece" : "pieces") of work done" : nil, left > 0 ? "\(left) not finished" : nil].compactMap { $0 }.joined(separator: ", ") }
	static func comes(_ c: Comes) -> String { c.at.map { "Goes on: \(When.heading($0))" } ?? "Looks out for \u{201c}\(c.title)\u{201d}" }
	static func questions(_ n: Int) -> String { n == 1 ? "1 question" : "\(n) questions" }
	static func busy(_ n: Int) -> String { n == 1 ? "One at work" : "\(n) at work" }
	static func need(_ n: Int) -> String { n == 1 ? "one needs you" : "\(n) need you" }
	static let thinks = "Thinks about what comes next", alone = "At work", stuck = "Could not go on", rests = "Waits for your word", aside = "At rest", end = "End", isOver = "Its time is over", further = "Let it go on"
	static let sooner = "It goes on by itself then, or now if you let it.", canAnswer = "Say in the chat how to go on, or let it go on by itself.", canPick = "Nothing goes on until you answer, or let it go on.", dayMore = "It gets a day more when you let it go on.", moreTasks = "It gets more tasks when you let it go on."
	private static func many(_ n: Int) -> String { n.formatted(.number.locale(Locale(identifier: "en"))) }
	static func usedUp(_ most: Int) -> String { "Has used its \(many(most)) tasks" }
	static let now = "Now", goals = "Goals", alsoAtWork = "Also at work", rightNow = "Right now", doneSoFar = "Done so far", allClear = "That\u{2019}s all", theyGoOn = "They go on with what you said.", nothingWaits = "Nothing waits for you", quiet = "Nobody is at work", quietMore = "Give Oohki something to do, and you see here how far it is.", endGoalMore = "Everybody who works for it stops at once. What was made stays."
	static func endGoal(_ title: String) -> String { "End \u{201c}\(title)\u{201d}?" }
	static func more(_ n: Int) -> String { n == 1 ? "1 more needs you" : "\(n) more need you" }
	static func forYou(_ n: Int) -> String { n == 1 ? "1 thing for you" : "\(n) things for you" }
	static func used(_ n: Int, of most: Int) -> String { "\(many(n)) of \(many(most)) tasks used" }
	static func left(minutes m: Int) -> String {
		func some(_ n: Int, _ what: String) -> String { "\(n) \(what)\(n == 1 ? "" : "s")" }
		let h = m / 60, d = h / 24
		return "\(d > 0 ? some(d, "day") + (h % 24 > 0 ? " " + some(h % 24, "hour") : "") : h > 0 ? some(h, "hour") : some(m, "minute")) left"
	}
	static func needYou(_ n: Int) -> String { n == 1 ? "1 needs you" : "\(n) need you" }
	static let standsStill = "The work stands still until you answer.", goOn = "The work goes on without your answer.", reply = "Reply", ownWords = "In your own words", settled = "Settled:", undo = "Undo", unanswered = "Never answered"
	static func replyTo(_ question: String) -> String { "Reply to: \(question)" }
	static let picture = "A picture", photos = "Photos", files = "Files", add = "Add photos or files", noFile = "This file could not be read.", tooMuch = "Not added: 8 at most with one line, and 28 MB.", leaveOut = "Leave it out", noPicture = "This picture could not be opened.", noFilm = "This video cannot be shown here.", noWords = "(a picture)"
	static let faceID = "To approve this", noPasscode = "Set a passcode on this iPhone first. Without one, anybody who holds it could approve this."
	static let why = "Why", what = "What", doneWhen = "Done when", who = "Who", reads = "May read", takes = "Time", when = "When", file = "Files", replaces = "This takes the place of a file that is there.", instead = "About", forAll = "All your Bots know this", all = "Show all of it", address = "Address"
	static let takesPlace = "Takes the place of", staysOpen = "Stays open beside it"
	static func endsFor(_ title: String) -> String { "\(title)\nThat one ends with your yes. What was made for it stays." }
	static func hours(_ n: Double) -> String { n == 1 ? "1 hour" : n < 2 ? "\(Int((n * 60).rounded())) minutes" : "\(n.formatted(.number.precision(.fractionLength(0...1)))) hours" }
	/// As in src/web/texts.ts.
	static let rememberWhy = "You did not say this just now. The Bot puts words of its own to it, or it changes or brings back something from before.", rememberLong = "It stands in a long text that you sent, and may not be your own words."
	static let tooLate = "This card is gone", tooLateMore = "It was answered or put down before your answer arrived. Nothing was done with your answer."
	static let isPublic = "It is public: everybody can see what is there.", isPrivate = "It is private.", wholeFolder = "All that is in its folder"
	static let gone = "It did not reach your computer. Try again."
	static let made = "Made", open = "Open", share = "Share", onComputer = "Opens on your computer", nothingMade = "Nothing made yet", nothingMadeMore = "Games, pages and papers that the Bots make are here, to be opened.", notFetched = "It could not be fetched from your computer."
	static func papers(_ n: Int) -> String { n == 1 ? "1 paper" : "\(n) papers" }
	static func moreRows(_ n: Int) -> String { n == 1 ? "1 more row" : "\(n) more rows" }
	static func older(_ n: Int) -> String { "\(n) more on your computer" }
	static let model = "Model", effort = "Effort", usual = "Default", none = "None", plan = "Plan default", search = "Search models", foundNone = "Nothing found.", moreModels = "More can be connected on your computer.", later = "The answer under way ends as it began. A change holds from the next message on.", remembers = "Remembers", onItsOwn = "On its own", messageIt = "Message"
	static func asPlan(_ name: String) -> String { "\(name) (plan default)" }
	private static let efforts = ["": "Default", "low": "Low", "medium": "Medium", "high": "High", "xhigh": "Extra high", "max": "Max"]
	static func effort(_ e: String) -> String { efforts[e] ?? e }
	static func seeAll(_ n: Int) -> String { "See all \(n)" }
	static func looks(_ every: Int) -> String { every == 60 ? "Looks every hour" : every % 60 == 0 ? "Looks every \(every / 60) hours" : "Looks every \(every) minutes" }
	static let blind = "Could not look", command = "Command", prints = "Prints now", nothingPrinted = "Nothing", watchesWhy = "Your computer runs the command by itself, with the internet. The Bot begins only when it prints something else."
	static func daily(_ time: String) -> String { "Every day at \(time)" }
	static func weekdays(_ time: String) -> String { "Every weekday at \(time)" }
	static func onDays(_ days: String, _ time: String) -> String { "\(days) at \(time)" }
	static func until(_ often: String, _ day: String) -> String { "\(often), until \(day)" }
	static func once(_ day: String, _ time: String) -> String { "Once, \(day) at \(time)" }
	static let newBot = "New bot", newBotMore = "It has its own conversation, its own memory and its own folder.", job = "Its job", jobHint = "In a word: Writer, Tester", does = "What is it there for?", doesHint = "Say it in your own words", colour = "Colour", create = "Create", save = "Save", edit = "Edit", rename = "Rename team", nickname = "Nickname"
	static let oohkiDoes = "Your personal agent", addBot = "Add a bot", teams = "Teams", newTeam = "New team", newTeamMore = "For something long: a chief of its own, with whom you talk, and its Bots. Oohki can look up what is said there when you ask, and gives nobody there work.", teamFor = "What the team is for", teamHint = "Games, Home, Studies", chiefName = "Its chief is called", chiefs = ["Nest", "Atlas", "Juno", "Pip", "Miko", "Sol"]
	static func inside(_ chief: String) -> String { "Who is in the team of \(chief)" }
	static func more(_ name: String) -> String { "More for \(name)" }
	static func editing(_ name: String) -> String { "Edit \(name)" }
	static func addTo(_ team: String) -> String { "Add a bot to \(team)" }
	static func leadsWhy(_ chief: String) -> String { "\(chief) leads it and finds its Bots. You talk with \(chief) there." }
	static func handedTo(_ name: String) -> String { "Handed over to \(name)" }
	static let ideas: [(job: String, colour: Colour, does: String)] = [("Writer", .coral, "Drafts and edits what I write. Plain words, short sentences."), ("Builder", .blue, "Works on my code. Small changes, and it runs the tests."), ("Reader", .violet, "Reads long things for me and says what matters in them."), ("Ledger", .green, "Looks after bills, receipts and sums. Never guesses a number.")]
	static func name(of c: Colour) -> String { c == .ink ? "Black and white" : c.rawValue.capitalized }
	static let today = "Today", yesterday = "Yesterday", tomorrow = "Tomorrow"
}

/// Times, as short as can be.
enum When {
	static func brief(_ at: Double) -> String { let d = Date(timeIntervalSince1970: at / 1000), c = Calendar.current; return c.isDateInToday(d) ? clock(d) : d > .now.addingTimeInterval(-6 * 86_400) ? d.formatted(.dateTime.weekday(.abbreviated)) : d.formatted(.dateTime.day().month(.abbreviated)) }
	static func heading(_ at: Double) -> String { heading(Date(timeIntervalSince1970: at / 1000)) }
	static func heading(_ d: Date) -> String { "\(day(d)) \(clock(d))" }
	static func day(_ d: Date) -> String { let c = Calendar.current; return c.isDateInToday(d) ? Texts.today : c.isDateInYesterday(d) ? Texts.yesterday : c.isDateInTomorrow(d) ? Texts.tomorrow : d.formatted(.dateTime.day().month(.wide)) }
	static func time(_ at: Double) -> String { clock(Date(timeIntervalSince1970: at / 1000)) }
	private static func clock(_ d: Date) -> String { d.formatted(date: .omitted, time: .shortened) }
}

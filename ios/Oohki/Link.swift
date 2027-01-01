// The way to the computer: an address and a key, a stream that says what changes there, and what is asked of it.
import Foundation
import Observation
import Security

/// What the code on the computer's screen holds: where it is, and a word that is good once.
struct Invitation: Equatable, Identifiable {
	let address: URL
	let code: String
	var id: String { code }

	/// `oohki://host#code`. Only what is encrypted on its way is gone to; this device itself is not on the way.
	init?(_ link: URL) {
		guard let parts = URLComponents(url: link, resolvingAgainstBaseURL: false), parts.scheme == "oohki", let host = parts.host, !host.isEmpty, parts.user == nil, parts.path.isEmpty, parts.query == nil,
			let code = parts.fragment, code.wholeMatch(of: /[\w\-]{16,64}/) != nil else { return nil }
		var to = URLComponents()
		to.scheme = host == "127.0.0.1" ? "http" : "https"; to.host = host; to.port = parts.port
		guard let address = to.url else { return nil }
		self.address = address; self.code = code
	}
}

struct Paired: Codable, Equatable {
	var address: URL; var key: String; var computer: String

	private static let query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "app.oohki.computer"]
	static func kept() -> Paired? {
		var found: CFTypeRef?
		guard SecItemCopyMatching(query.merging([kSecReturnData: true]) { $1 } as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
		return try? JSONDecoder().decode(Paired.self, from: data)
	}
	/// It leaves this phone in no backup.
	func keep() -> Bool {
		Paired.forget()
		guard let data = try? JSONEncoder().encode(self) else { return false }
		return SecItemAdd(Paired.query.merging([kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 } as CFDictionary, nil) == errSecSuccess
	}
	static func forget() { SecItemDelete(query as CFDictionary) }
}

enum LinkError: Error, Equatable {
	/// Nobody answered, or not as Oohki does.
	case away
	/// It answered no, with a code and in words.
	case refused(status: Int, code: String, message: String)
	/// What it said, if it was heard.
	static func words(_ error: any Error) -> String? { if case .refused(_, _, let message)? = error as? LinkError { message } else { nil } }
}

/// Asks, and follows nobody who points elsewhere: the key goes to one address only.
@MainActor final class Wire: NSObject, URLSessionTaskDelegate, Sendable {
	static let shared = Wire()
	private let session: URLSession = {
		let c = URLSessionConfiguration.ephemeral
		// The computer is heard every 20 seconds. After this long without a word nobody is there.
		c.timeoutIntervalForRequest = 45; c.waitsForConnectivity = false
		return URLSession(configuration: c)
	}()
	nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) { completionHandler(nil) }

	private struct Refusal: Decodable { struct Why: Decodable { var code: String; var message: String }; var error: Why }
	private func good(_ response: URLResponse, _ data: Data) throws(LinkError) {
		guard let http = response as? HTTPURLResponse else { throw .away }
		if http.statusCode == 200 { return }
		// Words of ours, or of something in between that found nobody.
		guard let no = try? JSONDecoder().decode(Refusal.self, from: data) else { throw .away }
		throw .refused(status: http.statusCode, code: no.error.code, message: no.error.message)
	}
	private func request(_ to: URL, _ name: String, key: String?) -> URLRequest {
		var r = URLRequest(url: to.appending(path: "api/\(name)"))
		if let key { r.setValue("Bearer \(key)", forHTTPHeaderField: "authorization") }
		return r
	}
	func post(_ to: URL, _ name: String, _ body: some Encodable, key: String?, once: String? = nil) async throws(LinkError) -> Data {
		var r = request(to, name, key: key)
		r.httpMethod = "POST"; r.setValue("application/json", forHTTPHeaderField: "content-type"); r.httpBody = try? JSONEncoder().encode(body)
		if let once { r.setValue(once, forHTTPHeaderField: "x-once") }
		guard let (data, response) = try? await session.data(for: r, delegate: self) else { throw .away }
		try good(response, data)
		return data
	}
	func get(_ to: URL, _ name: String, key: String) async throws(LinkError) -> Data {
		guard let (data, response) = try? await session.data(for: request(to, name, key: key), delegate: self) else { throw .away }
		try good(response, data)
		return data
	}
	/// With what kind it is.
	func file(_ to: URL, _ name: String, key: String) async throws(LinkError) -> (Data, String) {
		guard let (data, response) = try? await session.data(for: request(to, name, key: key), delegate: self) else { throw .away }
		try good(response, data)
		return (data, (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "content-type") ?? "application/octet-stream")
	}
	/// Each thing that is said, until the line breaks.
	func live(_ to: URL, key: String, hear: (Heard) -> Void) async throws(LinkError) {
		do {
			let (bytes, response) = try await session.bytes(for: request(to, "live", key: key), delegate: self)
			if (response as? HTTPURLResponse)?.statusCode != 200 { var body = Data(); for try await b in bytes.prefix(4_000) { body.append(b) }; try good(response, body) }
			for try await line in bytes.lines where line.hasPrefix("data: ") { hear(try JSONDecoder().decode(Heard.self, from: Data(line.utf8.dropFirst(6)))) }
		} catch let e as LinkError { throw e } catch { throw .away }
	}
}

/// Something the person wrote that is not on the computer yet. It is kept until it is.
struct Unsent: Codable, Identifiable, Equatable {
	enum To: Codable, Equatable, Hashable { case bot(String), team(String) }
	var id = UUID().uuidString
	var to: To
	var text: String
	var pictures: [Data]
	/// Not there in what was kept before there were any.
	var files: [Paper]?
	var at = Date.now
	/// Why it was refused. Until then it is only late.
	var refused: String?
	/// What it answers.
	var question: Question?
	/// The card they had before them when they began to write.
	var card: String?
	/// The lines it has become there. It stands here until they are heard of.
	var lines: [Int]?
}

@Observable final class Link {
	enum State { case opening, open, lost }
	private(set) var paired: Paired?
	private(set) var state = State.opening
	private(set) var known = Known()
	private(set) var unsent: [Unsent] = []
	/// What was made, as it was last looked for. Nil: not yet.
	private(set) var things: Things?
	/// The computer does not know this phone any more.
	private(set) var removed = false
	/// When it was last heard from.
	private(set) var heard: Date?

	@ObservationIgnored private var listening: Task<Void, Never>?
	@ObservationIgnored private var sending: Task<Void, Never>?
	@ObservationIgnored private let folder: URL

	private struct Memory: Codable { var known: Known; var heard: Date? }

	init(folder: URL = .applicationSupportDirectory.appending(path: "Oohki"), paired: Paired? = Paired.kept()) {
		self.folder = folder; self.paired = paired
		try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		// Both can be had from the computer again, or are for it only: they belong into no backup.
		var noBackup = URLResourceValues(); noBackup.isExcludedFromBackup = true
		var here = folder; try? here.setResourceValues(noBackup)
		if paired == nil { return }
		if let had = read(Memory.self, "known.json") { known = had.known; heard = had.heard }
		unsent = read([Unsent].self, "unsent.json") ?? []
	}
	private func read<T: Decodable>(_ as: T.Type, _ name: String) -> T? { (try? Data(contentsOf: folder.appending(path: name))).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
	private func write(_ what: some Encodable, _ name: String) { try? JSONEncoder().encode(what).write(to: folder.appending(path: name), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }

	func pair(_ with: Invitation, name: String) async throws(LinkError) {
		struct Given: Codable { var key: String; var computer: String }
		let data = try await Wire.shared.post(with.address, "pair", ["code": with.code, "name": name], key: nil)
		guard let given = try? JSONDecoder().decode(Given.self, from: data) else { throw .away }
		// To the same computer again: what waits for it is still for it.
		let waiting = paired?.address == with.address ? unsent : []
		leave()
		unsent = waiting; write(unsent, "unsent.json")
		let now = Paired(address: with.address, key: given.key, computer: given.computer)
		guard now.keep() else { throw .refused(status: 0, code: "keychain", message: Texts.noKeychain) }
		paired = now; removed = false
		wake()
	}
	/// Whoever removes a phone may have lost it: what it knew is gone from it as well.
	func removedThere() { leave(); removed = true }
	/// Nothing of that computer stays here.
	func leave() {
		rest()
		Paired.forget(); Bell.shared.forget()
		try? FileManager.default.removeItem(at: folder.appending(path: "known.json")); try? FileManager.default.removeItem(at: folder.appending(path: "unsent.json"))
		Shots.forget(); Portraits.shared.forget()
		paired = nil; known = Known(); unsent = []; things = nil; heard = nil; state = .opening
	}

	/// Listens for as long as the app is seen, and comes back after every break.
	func wake() {
		guard listening == nil, let paired, !removed else { return }
		listening = Task {
			var wait = 0.5
			while !Task.isCancelled {
				do {
					try await Wire.shared.live(paired.address, key: paired.key) { e in
						self.known.hear(e); self.heard = .now
						if case .state = e { self.state = .open; wait = 0.5; self.send() }
						self.settle()
					}
				} catch {
					if case .refused(401, _, _)? = error as? LinkError { self.removedThere(); return }
				}
				if Task.isCancelled { return }
				self.state = .lost
				try? await Task.sleep(for: .seconds(wait))
				wait = min(wait * 2, 8)
			}
		}
	}
	func rest() {
		listening?.cancel(); listening = nil
		if paired != nil, heard != nil { write(Memory(known: known, heard: heard), "known.json") }
		if state == .open { state = .opening }
	}

	@discardableResult func ask(_ name: String, _ body: some Encodable, once: String = UUID().uuidString) async throws(LinkError) -> Data {
		guard let paired else { throw .away }
		return try await Wire.shared.post(paired.address, name, body, key: paired.key, once: once)
	}
	func picture(_ name: String) async throws(LinkError) -> Data {
		guard let paired else { throw .away }
		return try await Wire.shared.get(paired.address, "picture/\(name)", key: paired.key)
	}
	func things(of goal: Int? = nil) async -> Things? { (try? await ask("things", goal.map { ["goal": $0] } ?? [:])).flatMap { try? JSONDecoder().decode(Things.self, from: $0) } }
	func look() async { if state == .open, let now = await things() { things = now } }
	func thing(_ which: Which) async throws(LinkError) -> Opening {
		let data = try await ask("thing", which)
		guard let it = try? JSONDecoder().decode(Opening.self, from: data) else { throw .away }
		return it
	}
	func file(_ at: String) async throws(LinkError) -> (Data, String) {
		guard let paired else { throw .away }
		return try await Wire.shared.file(paired.address, at, key: paired.key)
	}
	func older(of bot: Bot) async {
		struct Page: Decodable { var turns: [Turn]; var more: Bool }
		struct Want: Encodable { var bot: String; var before: Int }
		guard let first = bot.turns.first?.id, let data = try? await ask("older", Want(bot: bot.id, before: first)), let page = try? JSONDecoder().decode(Page.self, from: data) else { return }
		known.older(page.turns, more: page.more, of: bot.id)
	}
	func older(of team: Team) async {
		struct Want: Encodable { var team: String; var before: Int }
		guard let first = team.chat.posts.first?.id, let data = try? await ask("posts", Want(team: team.id, before: first)), let page = try? JSONDecoder().decode(Chat.self, from: data) else { return }
		known.older(page, of: team.id)
	}

	// MARK: what the person writes

	func say(_ text: String, _ pictures: [Data], _ files: [Paper] = [], to: Unsent.To, answers question: Question? = nil, card: String? = nil) { unsent.append(Unsent(to: to, text: text, pictures: pictures, files: files.isEmpty ? nil : files, question: question, card: card)); write(unsent, "unsent.json"); send() }
	/// To whoever has asked it.
	func answer(_ text: String, _ q: Question) { if let to = known.goals.first(where: { $0.questions.contains { $0.id == q.id } })?.chief ?? known.bots.first?.id { say(text, [], to: .bot(to), answers: q) } }
	/// There is an answer on its way, so it is not asked again.
	func isAnswered(_ q: Question) -> Bool { unsent.contains { $0.question?.id == q.id && $0.refused == nil } }
	func drop(_ id: String) { unsent.removeAll { $0.id == id }; write(unsent, "unsent.json") }
	func again(_ id: String) { if let i = unsent.firstIndex(where: { $0.id == id }) { unsent[i].refused = nil; unsent[i].id = UUID().uuidString; send() } }

	/// One after the other, in the order they were written.
	private func send() {
		guard sending == nil else { return }
		sending = Task {
			defer { sending = nil }
			while state == .open, let next = unsent.first(where: { $0.refused == nil && $0.lines == nil }) {
				do {
					struct Said: Encodable { var bot: String?; var team: String?; var text: String; var pictures: [String]; var files: [Paper]?; var card: String? }
					struct Reply: Encodable { var question: Int; var text: String }
					struct Got: Decodable { var id: Int?; var ids: [Int]? }
					let pictures = next.pictures.map { $0.base64EncodedString() }, data: Data
					if let q = next.question { data = try await ask("reply", Reply(question: q.id, text: next.text), once: next.id) } else { switch next.to {
					case .bot(let bot): data = try await ask("say", Said(bot: bot, text: next.text, pictures: pictures, files: next.files, card: next.card), once: next.id)
					case .team(let team): data = try await ask("post", Said(team: team, text: next.text, pictures: pictures, files: next.files, card: next.card), once: next.id)
					} }
					let got = try? JSONDecoder().decode(Got.self, from: data)
					change(next.id) { $0.lines = got?.ids ?? (got?.id).map { [$0] } ?? [] }
				} catch let e as LinkError {
					// Late is not refused: it is sent again as soon as the computer is back.
					guard case .refused(let status, _, let message) = e, status != 401, status < 500 else { return }
					change(next.id) { $0.refused = message }
				} catch { return }
				settle()
			}
		}
	}
	private func change(_ id: String, _ by: (inout Unsent) -> Void) { if let i = unsent.firstIndex(where: { $0.id == id }) { by(&unsent[i]) }; write(unsent, "unsent.json") }
	/// What has arrived is seen in the conversation itself.
	private func settle() {
		guard unsent.contains(where: { $0.lines != nil }) else { return }
		// Lines are counted through: when a later one is known, an earlier one that is not here is further back, or was taken away.
		let last = known.bots.flatMap { $0.turns.flatMap { [$0.id] + ($0.meanwhile ?? []).map(\.line) } }.max() ?? 0
		let left = unsent.filter { one in !(one.lines.map { $0.allSatisfy { $0 <= last } } ?? false) }
		if left.count != unsent.count { unsent = left; write(unsent, "unsent.json") }
	}
}

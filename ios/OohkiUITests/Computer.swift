// A computer that there is not: it pairs, says once how everything is, and answers all else with nothing.
import Foundation
import Network

final class Computer: @unchecked Sendable {
	static let code = "abcdefghijklmnopqrstuv"
	private let listener = try! NWListener(using: .tcp), line = DispatchQueue(label: "computer"), known: String
	private var lines: [NWConnection] = []
	/// Each code is good once.
	private var used = false

	init(bots: [[String: Any]]) throws {
		let all: [String: Any] = ["type": "state", "computer": "Studio", "teams": [["id": "oohki", "name": "Oohki", "chat": ["posts": [], "more": false]]], "bots": bots, "goals": []]
		known = String(decoding: try JSONSerialization.data(withJSONObject: all), as: UTF8.self)
		let ready = DispatchSemaphore(value: 0)
		listener.stateUpdateHandler = { if case .ready = $0 { ready.signal() } }
		listener.newConnectionHandler = { [self] c in lines.append(c); c.start(queue: line); hear(c, Data()) }
		listener.start(queue: line)
		if ready.wait(timeout: .now() + 10) == .timedOut { throw CocoaError(.fileNoSuchFile) }
	}
	func stop() { line.sync { listener.cancel(); for c in lines { c.cancel() } } }
	/// What is in the code on its screen.
	var link: URL { URL(string: "oohki://127.0.0.1:\(listener.port!.rawValue)#\(Computer.code)")! }

	static func bot(_ id: String, _ name: String, colour: String = "blue", says: String = "It is ready.") -> [String: Any] {
		["id": id, "name": name, "job": name, "does": "", "colour": colour, "team": "oohki", "more": false, "works": [], "turns": [["id": 1, "at": 1_700_000_000_000, "said": "How is it?", "state": "done", "steps": [], "reply": says]]]
	}

	private func hear(_ c: NWConnection, _ had: Data) {
		c.receive(minimumIncompleteLength: 1, maximumLength: 1 << 16) { [self] data, _, over, _ in
			let all = had + (data ?? Data())
			if let end = all.range(of: Data("\r\n\r\n".utf8)) {
				let head = String(decoding: all[..<end.lowerBound], as: UTF8.self), wants = head.firstMatch(of: /(?i)content-length: (\d+)/).flatMap { Int($0.1) } ?? 0
				if all.count - end.upperBound >= wants { return answer(c, String(head.split(separator: " ")[1])) }
			}
			if !over { hear(c, all) }
		}
	}
	private func answer(_ c: NWConnection, _ path: String) {
		if path == "/api/live" { c.send(content: Data("HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\n\r\ndata: \(known)\n\n".utf8), completion: .idempotent); return }
		var status = "200 OK", body = "{}"
		if path == "/api/pair" {
			if used { status = "403 Forbidden"; body = #"{"error":{"code":"pair","message":"This code is used up."}}"# } else { body = #"{"key":"made-up","computer":"Studio"}"# }
			used = true
		}
		c.send(content: Data("HTTP/1.1 \(status)\r\ncontent-type: application/json\r\ncontent-length: \(body.utf8.count)\r\nconnection: close\r\n\r\n\(body)".utf8), contentContext: .finalMessage, completion: .idempotent)
	}
}

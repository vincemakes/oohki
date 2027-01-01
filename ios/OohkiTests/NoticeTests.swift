import CryptoKit
import Foundation
import Testing
import UserNotifications
@testable import Oohki

struct NoticeTests {
	/// Sealed by `seal` in src/app/notices.ts, with a key of 32 sevens.
	private static let key = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc"
	private static let sealed: [String: Any] = ["v": 1, "n": "azmxjIduLEdSJpkq", "c": "IBFHIXkOAkSS7UCmioAAwYwXGeGzsSGgReykMWxzuitkBFOSh0osr5Dxqo7SrSOEE3D8STrXFviYohFHV_ra2H01ry7Clgj5p69JXuOA9KYjlNYaM6J2uvUHMpNtoWljKHZ0edv94j_6zSa-tnomwRuOFpEKcd9uDXxBKV70VW0ESxFRnmt6rSH_Glm8O9Eo1jO4zMg"]
	private func ring(_ last: Int = 0, key: String = NoticeTests.key) -> Ring? { var r = Ring(); r.key = key; r.last = last; return r }
	/// As it comes, in the words of the relay.
	private func came(_ k: [String: Any] = NoticeTests.sealed) -> UNNotificationContent { let c = UNMutableNotificationContent(); c.title = "Oohki"; c.body = "A Bot needs you."; c.sound = .default; c.userInfo = ["k": k]; return c }
	private func seal(_ notice: Notice) throws -> [String: Any] {
		let box = try AES.GCM.seal(JSONEncoder().encode(notice), using: SymmetricKey(data: Data(repeating: 7, count: 32)), authenticating: Data("oohki-notice/1".utf8))
		return ["v": 1, "n": Data(box.nonce).words, "c": (box.ciphertext + box.tag).words]
	}

	@Test func whatTheComputerSealedIsOpened() {
		var bell = ring(); let shown = Notice.opened(came(), with: &bell)
		#expect(shown.title == "Ledger"); #expect(shown.body == "Wants to run a command \u{2026} \u{201c}ls\u{201d}"); #expect(shown.badge == 2); #expect(shown.sound != nil); #expect(shown.interruptionLevel == .active); #expect(shown.threadIdentifier == "ledger"); #expect(bell?.last == 20)
		#expect(shown.userInfo["k"] == nil); let told = Notice(shown: shown.userInfo); #expect(told?.id == "card-1"); #expect(told?.bot == "ledger"); #expect(told?.line == 5)
	}
	@Test func whatCannotBeOpenedStaysAsItCame() throws {
		var other = Data(words: Self.sealed["c"] as! String)!; other[3] ^= 1
		let no: [([String: Any], String?)] = [(Self.sealed, nil), (Self.sealed, Data(repeating: 8, count: 32).words), (Self.sealed, "short"), (Self.sealed.merging(["c": other.words]) { $1 }, Self.key), (Self.sealed.merging(["v": 2]) { $1 }, Self.key), (["v": 1, "n": "", "c": ""], Self.key), ([:], Self.key)]
		for (k, key) in no { var bell = key.flatMap { ring(3, key: $0) }; let shown = Notice.opened(came(k), with: &bell); #expect(shown.title == "Oohki"); #expect(shown.body == "A Bot needs you."); #expect(shown.badge == nil); #expect(bell?.last == key.map { _ in 3 }) }
	}
	/// Apple may bring them in another order than they were sent in.
	@Test func anOlderOneIsSilentAndLeavesTheNumber() {
		for last in [20, 21] { var bell = ring(last); let shown = Notice.opened(came(), with: &bell); #expect(shown.title == "Ledger"); #expect(shown.badge == nil); #expect(shown.sound == nil); #expect(shown.interruptionLevel == .passive); #expect(bell?.last == last) }
	}
	@Test(arguments: [Notice.Kind.news, .over]) func onlyWhatWaitsMakesASound(_ kind: Notice.Kind) throws {
		var bell = ring(); let shown = try Notice.opened(came(seal(Notice(kind: kind, n: 9, count: 0, id: "end 4", bot: "nest", line: nil, title: "Nest", body: "It is there."))), with: &bell)
		#expect(shown.body == "It is there."); #expect(shown.sound == nil); #expect(shown.interruptionLevel == .passive); #expect(shown.badge == 0); #expect(bell?.last == 9)
	}
	@Test func aKeyOfItsOwnIsKeptWhereBothFindIt() {
		let had = Ring.kept(); defer { if let had { had.keep() } else { Ring.forget() } }
		Ring.forget(); #expect(Ring.kept() == nil); var mine = Ring(); #expect(mine.key != Ring().key); #expect(mine.key.wholeMatch(of: /[\w\-]{43}/) != nil); #expect(mine.keep()); #expect(Ring.kept() == mine)
		mine.last = 7; #expect(mine.keep()); #expect(Ring.kept()?.last == 7); Ring.forget(); #expect(Ring.kept() == nil)
	}
	@MainActor @Test func itIsKnownWhichOfApplesServicesCallsIt() {
		func paper(_ to: String) -> Data { Data([0x30, 0x82]) + Data(#"<?xml version="1.0"?><plist version="1.0"><dict><key>Entitlements</key><dict><key>aps-environment</key><string>\#(to)</string></dict></dict></plist>"#.utf8) + Data([0, 1]) }
		#expect(Bell.isSandbox(paper("development"))); #expect(!Bell.isSandbox(paper("production"))); #expect(!Bell.isSandbox(nil)); #expect(!Bell.isSandbox(Data("x".utf8)))
	}
	@Test func aComputerSaysWhetherItCanCall() throws {
		func state(_ more: String) throws -> Known? { if case .state(let k) = try JSONDecoder().decode(Heard.self, from: Data(#"{"type":"state","computer":"Mac","teams":[],"bots":[],"goals":[],"model":null\#(more)}"#.utf8)) { k } else { nil } }
		#expect(try state(#","notices":1767225600000"#)?.notices == 1_767_225_600_000); #expect(try state("")?.notices == nil)
	}
}

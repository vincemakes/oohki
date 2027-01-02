// What a notice says, and how it is opened. The computer seals it for this phone in src/app/notices.ts; nobody in between can read it.
// The app has this, and so has the extension that iOS starts for each notice while the app is closed.
import CryptoKit
import Foundation
import Security
import UserNotifications

nonisolated struct Notice: Codable, Equatable {
	/// It waits for them; it has ended; it does not wait any more.
	enum Kind: String, Codable { case waits, news, over }
	var kind: Kind
	/// The later one has the higher number, whichever arrives first.
	var n: Int
	/// How many wait for them on the computer.
	var count: Int
	/// What it is about: the same as `Want.id`.
	var id: String
	var bot: String
	var line: Int?
	var title: String
	var body: String
}
nonisolated extension Notice {
	/// Nil: it is not for this phone, not whole, or of a kind that only a newer app knows.
	init?(sealed info: [AnyHashable: Any], key: String) {
		guard let k = info["k"] as? [String: Any], k["v"] as? Int == 1, let n = (k["n"] as? String).flatMap(Data.init(words:)), let c = (k["c"] as? String).flatMap(Data.init(words:)), c.count > 16, let key = Data(words: key),
			let nonce = try? AES.GCM.Nonce(data: n), let box = try? AES.GCM.SealedBox(nonce: nonce, ciphertext: c.dropLast(16), tag: c.suffix(16)),
			let plain = try? AES.GCM.open(box, using: SymmetricKey(data: key), authenticating: Data("oohki-notice/1".utf8)), let its = try? JSONDecoder().decode(Notice.self, from: plain) else { return nil }
		self = its
	}
	/// What was opened goes along with what is shown, for when it is tapped.
	init?(shown info: [AnyHashable: Any]) { guard let data = info["notice"] as? Data, let its = try? JSONDecoder().decode(Notice.self, from: data) else { return nil }; self = its }

	/// What is shown in its place. One that cannot be opened stays as it came, in the relay's own words.
	static func opened(_ came: UNNotificationContent, with bell: inout Ring?) -> UNNotificationContent {
		guard let had = bell, let its = Notice(sealed: came.userInfo, key: had.key), let now = came.mutableCopy() as? UNMutableNotificationContent else { return came }
		// Only the latest knows how many wait, and only what waits makes a sound.
		let isLatest = its.n > had.last, isLoud = isLatest && its.kind == .waits
		if isLatest { bell?.last = its.n; now.badge = its.count as NSNumber }
		now.title = its.title; now.body = its.body; now.threadIdentifier = its.bot
		now.sound = isLoud ? .default : nil; now.interruptionLevel = isLoud ? .active : .passive
		now.userInfo = (try? JSONEncoder().encode(its)).map { ["notice": $0] } ?? [:]
		return now
	}
}

/// What opens the notices of this phone, and the highest number that was heard. In the keychain, for only there the extension finds it
/// while the phone is locked. It leaves this phone in no backup.
nonisolated struct Ring: Codable, Equatable {
	var key: String
	var last = 0

	init() { key = Data(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }).words }
	private static var query: [CFString: Any] {
		[kSecClass: kSecClassGenericPassword, kSecAttrService: "app.oohki.notices", kSecUseDataProtectionKeychain: true, kSecAttrAccessGroup: Bundle.main.object(forInfoDictionaryKey: "OohkiShared") as? String ?? ""]
	}
	static func kept() -> Ring? {
		var found: CFTypeRef?
		guard SecItemCopyMatching(query.merging([kSecReturnData: true]) { $1 } as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
		return try? JSONDecoder().decode(Ring.self, from: data)
	}
	@discardableResult func keep() -> Bool {
		guard let data = try? JSONEncoder().encode(self) else { return false }
		let now = SecItemUpdate(Ring.query as CFDictionary, [kSecValueData: data] as CFDictionary)
		return now == errSecSuccess || now == errSecItemNotFound && SecItemAdd(Ring.query.merging([kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 } as CFDictionary, nil) == errSecSuccess
	}
	static func forget() { SecItemDelete(query as CFDictionary) }
}

/// Bytes as the computer writes them: base64url.
nonisolated extension Data {
	init?(words: String) { let s = words.replacing("-", with: "+").replacing("_", with: "/"); self.init(base64Encoded: s + String(repeating: "=", count: (4 - s.count % 4) % 4)) }
	var words: String { base64EncodedString().replacing("+", with: "-").replacing("/", with: "_").replacing("=", with: "") }
}

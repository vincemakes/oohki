// How this phone is called while the app is closed: that the person lets it be, the token Apple gives it, and what is to be seen of it.
import SwiftUI
import UserNotifications

@Observable final class Bell: NSObject {
	static let shared = Bell()
	/// What the person lets it do. Nil: not looked at yet.
	private(set) var may: UNAuthorizationStatus?
	/// The notice they tapped, until its conversation is there.
	var tapped: Notice?
	@ObservationIgnored weak var link: Link?
	@ObservationIgnored private var token: String?
	private var center: UNUserNotificationCenter { .current() }

	/// Whether it could be called, and is not because of them.
	var isOff: Bool { link?.known.notices != nil && (may == .notDetermined || may == .denied) }

	func look() async { may = await center.notificationSettings().authorizationStatus }
	/// iOS asks them once only. After that it is changed in its Settings.
	func turnOn() async {
		if may == .notDetermined { _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge]); await look(); await enrol() }
		else if let settings = URL(string: UIApplication.openNotificationSettingsURLString) { await UIApplication.shared.open(settings) }
	}

	/// Each time the computer is there again it is told how this phone is called. What did not get through is made up for the next time.
	func enrol() async {
		guard let link, link.state == .open, let n = link.known.notices else { return }
		await look()
		if var ring = Ring.kept() {
			// What was sent before this says nothing that is not known here.
			if ring.last < n { ring.last = n; ring.keep() }
			if may == .denied { if (try? await link.ask("notices", [String: String]())) != nil { Ring.forget() }; return }
		}
		guard may == .authorized || may == .provisional || may == .ephemeral else { return }
		if token == nil { UIApplication.shared.registerForRemoteNotifications() } else { await tell() }
	}
	private func tell() async {
		struct Wanted: Encodable { var token: String; var sandbox: Bool; var key: String }
		guard let link, link.state == .open, let token else { return }
		var ring = Ring.kept() ?? Ring()
		if let n = link.known.notices { ring.last = max(ring.last, n) }
		// Kept first: a notice that came before would not be opened.
		if ring.keep() { _ = try? await link.ask("notices", Wanted(token: token, sandbox: Bell.isSandbox, key: ring.key)) }
	}
	func got(_ token: Data) { self.token = token.map { String(format: "%02x", $0) }.joined(); Task { await tell() } }

	/// What does not wait any more is taken away, and the number is what the computer says.
	func clear(but waits: [String]) async {
		let old = await center.deliveredNotifications().filter { one in !(Notice(shown: one.request.content.userInfo).map { waits.contains($0.id) } ?? false) }.map(\.request.identifier)
		center.removeDeliveredNotifications(withIdentifiers: old)
		try? await center.setBadgeCount(waits.count)
	}
	/// This phone belongs to no computer any more.
	func forget() {
		Ring.forget(); tapped = nil; token = nil
		UIApplication.shared.unregisterForRemoteNotifications()
		center.removeAllDeliveredNotifications(); center.setBadgeCount(0)
	}

	/// Apple has two services, and this copy is called by the one that it was signed for. One from the store holds no such paper.
	static let isSandbox: Bool = {
		#if targetEnvironment(simulator)
		true
		#else
		isSandbox(Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision").flatMap { try? Data(contentsOf: $0) })
		#endif
	}()
	static func isSandbox(_ paper: Data?) -> Bool {
		guard let paper, let from = paper.range(of: Data("<plist".utf8)), let to = paper.range(of: Data("</plist>".utf8)), from.lowerBound < to.upperBound,
			let all = try? PropertyListSerialization.propertyList(from: paper[from.lowerBound..<to.upperBound], format: nil) as? [String: Any] else { return false }
		return (all["Entitlements"] as? [String: Any])?["aps-environment"] as? String == "development"
	}
}

/// Only what SwiftUI has no word for.
final class AtStart: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
	func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool { UNUserNotificationCenter.current().delegate = self; return true }
	func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) { Bell.shared.got(token) }
	/// In the app itself everything is to be seen already, unless the computer cannot be reached.
	nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler show: @escaping (UNNotificationPresentationOptions) -> Void) {
		nonisolated(unsafe) let show = show
		Task { @MainActor in show(Bell.shared.link?.state == .open ? [] : [.banner, .list, .sound, .badge]) }
	}
	nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
		let its = Notice(shown: response.notification.request.content.userInfo)
		nonisolated(unsafe) let done = done
		Task { @MainActor in Bell.shared.tapped = its; done() }
	}
}

extension View {
	/// Keeps what is to be seen of notices in step with the computer, and goes to what was tapped.
	func called(_ link: Link, _ bell: Bell, go: @escaping (Place) -> Void) -> some View {
		onChange(of: link.state == .open, initial: true) { _, open in bell.link = link; if open { Task { await bell.enrol() } } }
			.onChange(of: link.state == .open ? link.known.wants.map(\.id) : nil) { _, waits in if let waits { Task { await bell.clear(but: waits) } } }
			.onChange(of: bell.tapped, initial: true) { _, notice in if let notice, link.paired != nil { go(.bot(notice.bot)) } }
	}
}

/// That they are not called, and the way to change it.
struct NotCalled: View {
	var later: (() -> Void)?
	@State private var bell = Bell.shared
	var body: some View {
		if bell.isOff {
			VStack(alignment: .leading, spacing: 16) {
				HStack(alignment: .top, spacing: 16) {
					Image(systemName: "bell").font(.of(19)).foregroundStyle(Color.mute)
					VStack(alignment: .leading, spacing: 3) { Text(Texts.called).font(.of(16, weight: .semibold)); Text(bell.may == .denied ? Texts.calledOff : Texts.calledMore).font(.of(14)).foregroundStyle(Color.mute) }
				}.accessibilityElement(children: .combine)
				// Beside each other for as long as their words have room.
				ViewThatFits(in: .horizontal) { HStack(spacing: 10) { ways.fixedSize() }; VStack(alignment: .leading, spacing: 10) { ways } }
			}.frame(maxWidth: .infinity, alignment: .leading).carded()
		}
	}
	@ViewBuilder private var ways: some View {
		Button(bell.may == .denied ? Texts.openSettings : Texts.turnOn) { Task { await bell.turnOn() } }.buttonStyle(Pill(strong: true))
		if let later { Button(Texts.notNow, action: later).buttonStyle(Pill()) }
	}
}

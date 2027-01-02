// Opens a notice before it is shown. iOS starts this for each one and ends it again; the app itself does not run.
import UserNotifications

final class NotificationService: UNNotificationServiceExtension {
	override func didReceive(_ request: UNNotificationRequest, withContentHandler show: @escaping (UNNotificationContent) -> Void) {
		var ring = Ring.kept()
		let had = ring, now = Notice.opened(request.content, with: &ring)
		if ring != had { ring?.keep() }
		show(now)
	}
}

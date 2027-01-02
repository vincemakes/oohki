// Oohki on the phone. No Bot runs here: they, their files and what they remember stay on the computer.
import SwiftUI

@main struct OohkiApp: App {
	@UIApplicationDelegateAdaptor private var start: AtStart
	@State private var link = Link()
	var body: some Scene { WindowGroup { Root().environment(link).tint(.ink) } }
}

private struct Root: View {
	@Environment(Link.self) private var link
	@Environment(\.scenePhase) private var phase
	@State private var offered: Invitation?
	@State private var path = NavigationPath()
	@State private var bell = Bell.shared
	@AppStorage("seen") private var seen = Data()
	@Environment(\.dynamicTypeSize) private var size

	var body: some View {
		ZStack {
			if link.paired == nil || link.removed || offered != nil { PairPage(offered: $offered).transition(.opacity) } else {
				NavigationStack(path: $path) {
					Home { path.append($0) } goal: { path.append($0) }
						.background { ByTheEdge() }
						.navigationDestination(for: Place.self) { to in TalkPage(place: to) { path.append($0) } about: { path.append($0) } }
						.navigationDestination(for: BotID.self) { BotPage(id: $0.id) }
						.navigationDestination(for: GoalID.self) { id in GoalPage(id: id.id) { path.append($0) } }
				}.hearsLate()
				// How large letters are is asked once for each of them, so all are made anew when the person changes it.
				.id(size)
			}
		}
		.animation(.easeOut(duration: 0.25), value: link.paired)
		.onOpenURL { if let invite = Invitation($0) { offered = invite } }
		.called(link, bell) { path = NavigationPath([$0]) }
		.onChange(of: phase, initial: true) { _, now in if now == .active { link.wake(); Task { await bell.look() } } else if now == .background { link.rest() } }
		.onChange(of: link.known.bots.map(\.id)) { Seen.note(link.known.bots, in: &seen) }
		.onChange(of: link.paired) { _, now in if now == nil { path = NavigationPath(); seen = Data(); Drafts.shared.all = [:] } }
	}
}

/// Back with a finger from the edge of the screen. The pages have a head of their own, and UIKit ends this with the bar that they hide.
private struct ByTheEdge: UIViewControllerRepresentable {
	final class Page: UIViewController, UIGestureRecognizerDelegate {
		override func viewWillAppear(_ animated: Bool) { super.viewWillAppear(animated); navigationController?.interactivePopGestureRecognizer?.delegate = self }
		/// From the first page there is no way back, and UIKit stands still when it is tried.
		func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool { (navigationController?.viewControllers.count ?? 0) > 1 }
	}
	func makeUIViewController(context: Context) -> Page { Page() }
	func updateUIViewController(_ page: Page, context: Context) {}
}

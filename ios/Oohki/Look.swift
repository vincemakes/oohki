// White and black, as in src/web/app.css. Colour is only ever a Bot's own.
import SwiftUI

extension Color {
	init(_ hex: UInt32) { self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
	/// Asked for on any thread, so it is bound to none.
	init(_ light: UInt32, _ dark: UInt32) { let day = UIColor(Color(light)), night = UIColor(Color(dark)); self.init(uiColor: UIColor { @Sendable in $0.userInterfaceStyle == .dark ? night : day }) }
	static let ground = Color(0xffffff, 0x0c0c0c), ink = Color(0x0a0a0a, 0xf3f3f1), ink2 = Color(0x3d3d3d, 0xc8c8c5), mute = Color(0x727270, 0x92928f), soft = Color(0xf4f4f3, 0x1c1c1c), line = Color(0xececea, 0x282828), shade = Color(uiColor: UIColor { @Sendable in $0.userInterfaceStyle == .dark ? .white.withAlphaComponent(0.10) : .black.withAlphaComponent(0.07) }), up = Color(0xffffff, 0x1c1c1c)
}

enum Colour: String, Codable, Hashable {
	case ink, blue, coral, green, violet, orange, pink
	static let each: [Colour] = [.ink, .blue, .coral, .green, .violet, .orange, .pink]
	/// One that nobody there has yet. Black is a chief's.
	static func free(of taken: [Colour]) -> Colour { each.first { $0 != .ink && !taken.contains($0) } ?? .blue }
	/// One that this app does not know yet is still a Bot.
	init(from decoder: Decoder) throws { self = Colour(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .blue }
	private static let all: [Colour: (body: UInt32, eyes: UInt32, on: UInt32)] = [.blue: (0x3d6bff, 0xffffff, 0xffffff), .coral: (0xff6f5e, 0xffffff, 0x2b0803), .green: (0x3fc795, 0x06281b, 0x06281b), .violet: (0x9b7fe0, 0xffffff, 0x170a35), .orange: (0xff9a3d, 0x331a02, 0x331a02), .pink: (0xf583b6, 0x3a0820, 0x3a0820)]
	func body(_ inverted: Bool = false) -> Color { Colour.all[self].map { Color($0.body) } ?? (inverted ? .ground : .ink) }
	func eyes(_ inverted: Bool = false) -> Color { Colour.all[self].map { Color($0.eyes) } ?? (inverted ? .ink : .ground) }
	/// Words on it.
	var on: Color { Colour.all[self].map { Color($0.on) } ?? .ground }
}

extension Font {
	/// Grows with the size of text that the person has chosen, up to half as large again.
	nonisolated static func of(_ size: CGFloat, weight: Font.Weight? = nil, design: Font.Design? = nil) -> Font { .system(size: min(UIFontMetrics.default.scaledValue(for: size), size * 1.5), weight: weight, design: design) }
}

extension View {
	/// Small words that are pressed can be met with a finger all the same. It takes no more room.
	func reach(_ by: CGFloat) -> some View { padding(by).contentShape(Rectangle()).padding(-by) }
	/// What lies over the page is lifted, and has no dark edge.
	func lifted(_ shape: some Shape = Capsule()) -> some View {
		background { shape.fill(Color.up).shadow(color: .black.opacity(0.10), radius: 12, y: 4) }.overlay { shape.stroke(Color(0x000000, 0xffffff).opacity(0.06), lineWidth: 0.5) }
	}
	/// What stays at the head of a page. What is moved under it has faded before it gets there.
	func head(@ViewBuilder _ what: () -> some View) -> some View {
		safeAreaInset(edge: .top, spacing: 0) {
			what().padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 16)
				.background { VStack(spacing: 0) { Color.ground; LinearGradient(colors: [.ground, .ground.opacity(0)], startPoint: .top, endPoint: .bottom).frame(height: 16) }.ignoresSafeArea() }
		}
	}
	/// A page whose title moves with it has nothing at its head, and yet nothing runs into the clock.
	func clear() -> some View {
		overlay(alignment: .top) { LinearGradient(colors: [.ground, .ground.opacity(0)], startPoint: .top, endPoint: .bottom).frame(height: 14).background(alignment: .bottom) { Color.ground.padding(.bottom, 14).ignoresSafeArea() }.allowsHitTesting(false) }
	}
	/// What floats at the foot of a page keeps as far from the edge of the screen as from its sides.
	func foot(@ViewBuilder _ what: () -> some View) -> some View {
		safeAreaInset(edge: .bottom, spacing: 0) {
			what().background { VStack(spacing: 0) { LinearGradient(colors: [.ground.opacity(0), .ground], startPoint: .top, endPoint: .bottom).frame(height: 24); Color.ground }.padding(.top, -16).ignoresSafeArea() }
		}.ignoresSafeArea(.container, edges: .bottom)
	}
}

struct RoundButton: View {
	let icon: String, name: String
	let does: () -> Void
	var body: some View {
		Button(action: does) { Image(systemName: icon).font(.of(17, weight: .medium)).foregroundStyle(Color.ink).frame(width: 44, height: 44).lifted(Circle()).contentShape(Circle()) }
			.buttonStyle(Press()).accessibilityLabel(name)
	}
}
struct Press: ButtonStyle { func makeBody(configuration: Configuration) -> some View { Felt(pressed: configuration.isPressed) { on in configuration.label.scaleEffect(on ? 0.96 : 1).opacity(on ? 0.7 : 1).animation(.easeOut(duration: 0.12), value: on) } } }
/// A short tap is over before it is seen, so what it shows stays a moment.
private struct Felt<Look: View>: View {
	let pressed: Bool
	@ViewBuilder let look: (Bool) -> Look
	@State private var on = false
	var body: some View {
		look(pressed || on).onChange(of: pressed) { _, now in if now { on = true } }
			.task(id: pressed) { if !pressed, on { try? await Task.sleep(for: .milliseconds(140)); if !Task.isCancelled { on = false } } }
	}
}

/// Two rows that are tapped in a hurry would open two pages, one over the other. Until the first has come, nothing else opens.
private enum OneAtATime {
	static var since = Date.distantPast
	static func may() -> Bool { let now = Date.now; if (0..<0.7).contains(now.timeIntervalSince(since)) { return false }; since = now; return true }
}

/// What opens something else. A quiet shade says which one was tapped: from the finger on, while the next page comes, and until one is back.
struct Opens<Words: View>: View {
	/// Where the shade lies: behind a row, and so much wider than it; from side to side of a panel, which cuts it at its corners; or over what has a ground and corners of its own.
	enum Shade { case row(_ left: CGFloat, _ right: CGFloat), panel(CGFloat), card(CGFloat) }
	var shade = Shade.row(10, 10)
	let does: () -> Void
	@ViewBuilder let words: Words
	@State private var went = false
	@Environment(\.front) private var front
	var body: some View {
		Button { if OneAtATime.may() { went = true; does() } } label: { words }.buttonStyle(Shaded(shade: shade, on: went))
			.onChange(of: front) { if front, went { went = false; OneAtATime.since = .distantPast } }
			// It led nowhere.
			.task(id: went) { if went { try? await Task.sleep(for: .seconds(1)); if !Task.isCancelled, front { went = false } } }
	}
	private struct Shaded: ButtonStyle {
		let shade: Shade, on: Bool
		func makeBody(configuration: Configuration) -> some View {
			let lit = configuration.isPressed || on
			let under = { (radius: CGFloat) in RoundedRectangle(cornerRadius: radius).fill(Color.shade).opacity(lit ? 1 : 0).animation(lit ? nil : .easeOut(duration: 0.6), value: lit) }
			switch shade {
			case .row(let left, let right): configuration.label.background { under(18).padding(.leading, -left).padding(.trailing, -right) }
			case .panel(let side): configuration.label.background { under(0).padding(.horizontal, -side) }
			case .card(let radius): configuration.label.overlay { under(radius).allowsHitTesting(false) }
			}
		}
	}
}
extension EnvironmentValues {
	/// This page is the one that is seen: no other has come over it.
	@Entry var front = true
}
private struct Fronts: ViewModifier {
	let covered: Bool
	@State private var here = true
	func body(content: Content) -> some View { content.environment(\.front, here && !covered).onAppear { here = true }.onDisappear { here = false } }
}
extension View {
	/// For each page and sheet that holds what opens something. `covered`: by a sheet of its own.
	func fronts(covered: Bool = false) -> some View { modifier(Fronts(covered: covered)) }
}

/// A button of words: black for what is suggested, else a shade.
struct Pill: ButtonStyle {
	var strong = false, wide = false
	func makeBody(configuration: Configuration) -> some View {
		Felt(pressed: configuration.isPressed) { on in
			configuration.label.font(.of(16, weight: .semibold)).foregroundStyle(strong ? Color.ground : Color.ink).padding(.horizontal, 20).frame(maxWidth: wide ? .infinity : nil, minHeight: 46)
				.background(strong ? Color.ink : Color(0xf4f4f3, 0x2c2c2c), in: Capsule()).overlay { if !strong { Capsule().fill(Color.shade).opacity(on ? 1 : 0) } }.opacity(on && strong ? 0.7 : 1).animation(.easeOut(duration: 0.12), value: on)
		}
	}
}

/// Three dots that say somebody is at it.
struct Dots: View {
	let colour: Colour
	@Environment(\.accessibilityReduceMotion) private var still
	var body: some View {
		TimelineView(.animation(minimumInterval: 1 / 12, paused: still)) { time in
			let t = time.date.timeIntervalSinceReferenceDate
			HStack(spacing: 4) { ForEach(0..<3, id: \.self) { i in Circle().fill(colour.body()).frame(width: 5, height: 5).opacity(still ? 1 - Double(i) * 0.3 : 0.3 + 0.7 * max(0, cos((t / 1.3 - Double(i) * 0.16) * 2 * .pi))) } }
		}.accessibilityLabel(Texts.working)
	}
}

/// The same in a list: one dot, as large as that of what is new, and it breathes.
struct Breath: View {
	let colour: Colour
	@Environment(\.accessibilityReduceMotion) private var still
	var body: some View {
		TimelineView(.animation(minimumInterval: 1 / 20, paused: still)) { time in
			if still { Circle().strokeBorder(colour.body(), lineWidth: 1.5) } else { Circle().fill(colour.body()).opacity(0.6 + 0.4 * cos(time.date.timeIntervalSinceReferenceDate / 2.2 * 2 * .pi)) }
		}.frame(width: 7, height: 7).accessibilityElement().accessibilityLabel(Texts.working)
	}
}

/// Something stands still until they say a word. What goes on without them never has this.
struct NeedsYou: View {
	let colour: Colour
	var body: some View { Text(Texts.needsYou).font(.of(14, weight: .semibold)).lineLimit(1).fixedSize().foregroundStyle(colour.on).padding(.horizontal, 11).frame(height: 26).background(colour.body(), in: Capsule()) }
}

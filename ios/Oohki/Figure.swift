// Oohki's body and its eyes: the same field and the same outline as src/web/figure.ts and src/web/avatar.ts, in points of 1/188 of its height.
import SwiftUI

struct Pose: Hashable { var lean = 0.0, left = 0.0, right = 0.0 }

/// The outline of a head, a trunk and two short arms that melt into each other.
enum Outline {
	private typealias Limb = (ax: Double, ay: Double, ra: Double, bx: Double, by: Double, rb: Double)
	private static let soft = 22.0, x0 = -135.0, y0 = -210.0, width = 270.0, height = 231.0
	private static let arms: [[Double]] = [[44, -62, 26, 84, -44], [44, -74, 22, 96, -112], [50, -82, 21, 104, -170]]
	private static func arm(_ side: Double, _ at: Double) -> Limb {
		let v = max(0, min(1.999, at)), a = arms[Int(v)], b = arms[Int(v) + 1], f = v - Double(Int(v))
		func n(_ i: Int) -> Double { a[i] + (b[i] - a[i]) * f }
		return (side * n(0), n(1), n(2), side * n(3), n(4), 13)
	}
	private static func from(_ l: Limb, _ x: Double, _ y: Double) -> Double {
		let dx = l.bx - l.ax, dy = l.by - l.ay, u = max(0, min(1, ((x - l.ax) * dx + (y - l.ay) * dy) / (dx * dx + dy * dy)))
		return hypot(x - l.ax - dx * u, y - l.ay - dy * u) - (l.ra + (l.rb - l.ra) * u)
	}
	/// For every way an outline can cross a square of the field: the edges it comes from and goes to.
	private static let cross = ["", "BL", "RB", "RL", "TR", "TLBR", "TB", "TL", "LT", "BT", "LBRT", "RT", "LR", "BR", "LB", ""].map(Array.init)
	private static var drawn: [String: Path] = [:]

	static func path(_ pose: Pose, step: Double = 2) -> Path {
		let key = String(format: "%.2f %.2f %.2f %.1f", pose.lean, pose.left, pose.right, step)
		if let known = drawn[key] { return known }
		let wide = Int((width / step).rounded(.up)), high = Int((height / step).rounded(.up)), row = wide + 1
		let limbs: [Limb] = [(pose.lean, -112, 66, 0, -68, 69), arm(-1, pose.left), arm(1, pose.right)]
		var field = [Double](repeating: 0, count: row * (high + 1))
		for j in 0...high { for i in 0...wide {
			let x = x0 + Double(i) * step, y = y0 + Double(j) * step
			field[j * row + i] = limbs.reduce(1e3) { d, l in let e = from(l, x, y), h = max(soft - abs(d - e), 0) / soft; return min(d, e) - h * h * soft / 4 }
		} }
		func at(_ i: Int, _ j: Int) -> Double { field[j * row + i] }
		// An edge by a number: those that lie are even, those that stand are odd.
		func edge(_ c: Character, _ i: Int, _ j: Int) -> (id: Int, p: CGPoint) {
			let lies = c == "T" || c == "B", a = c == "R" ? i + 1 : i, b = c == "B" ? j + 1 : j, v = at(a, b)
			return lies ? ((b * row + a) * 2, CGPoint(x: x0 + (Double(a) + v / (v - at(a + 1, b))) * step, y: y0 + Double(b) * step)) : ((b * row + a) * 2 + 1, CGPoint(x: x0 + Double(a) * step, y: y0 + (Double(b) + v / (v - at(a, b + 1))) * step))
		}
		var next: [Int: (p: CGPoint, to: Int)] = [:]
		for j in 0..<high { for i in 0..<wide {
			let c = cross[(at(i, j) < 0 ? 8 : 0) | (at(i + 1, j) < 0 ? 4 : 0) | (at(i + 1, j + 1) < 0 ? 2 : 0) | (at(i, j + 1) < 0 ? 1 : 0)]
			for k in stride(from: 0, to: c.count, by: 2) { let a = edge(c[k], i, j); next[a.id] = (a.p, edge(c[k + 1], i, j).id) }
		} }
		var path = Path()
		while let first = next.keys.first {
			var raw: [CGPoint] = [], id = first
			while let n = next.removeValue(forKey: id) { raw.append(n.p); id = n.to }
			let n = raw.count
			func of(_ list: [CGPoint], _ i: Int) -> CGPoint { list[(i + n) % n] }
			let p = raw.indices.map { i in CGPoint(x: (of(raw, i - 1).x + 2 * raw[i].x + of(raw, i + 1).x) / 4, y: (of(raw, i - 1).y + 2 * raw[i].y + of(raw, i + 1).y) / 4) }
			path.move(to: p[0])
			for i in 0..<n { let a = of(p, i - 1), b = p[i], c = of(p, i + 1), e = of(p, i + 2); path.addCurve(to: c, control1: CGPoint(x: b.x + (c.x - a.x) / 6, y: b.y + (c.y - a.y) / 6), control2: CGPoint(x: c.x - (e.x - b.x) / 6, y: c.y - (e.y - b.y) / 6)) }
			path.closeSubpath()
		}
		if drawn.count < 400 { drawn[key] = path }
		return path
	}
}

struct Avatar: View {
	enum State { case idle, working, sleep, done, ask, hello }
	private enum Eyes { case open, glad, shut }
	private struct Stand: Equatable { var pose = Pose(); var x = 13.0, y = 0.0; var eyes = Eyes.open }
	private static func stand(_ s: State) -> Stand {
		switch s {
		case .idle: Stand()
		case .working: Stand(x: 4, y: 12)
		case .sleep: Stand(x: 6, y: 8, eyes: .shut)
		case .done: Stand(eyes: .glad)
		case .ask: Stand(pose: Pose(lean: 4, right: 2), x: 10, y: -3)
		case .hello: Stand(pose: Pose(lean: 5, right: 1), x: 18, y: -1)
		}
	}

	var colour: Colour = .ink
	var state: State = .idle
	/// Its height. It is a quarter wider.
	var size: CGFloat
	/// On black it is white, and the other way round.
	var inverted = false

	@Environment(\.accessibilityReduceMotion) private var still
	@Environment(\.colorScheme) private var scheme
	// Named in full: older compilers take `State` for the one above.
	/// The way it stood when it was given the state it has now, and when that was. Nil: it stands.
	@SwiftUI.State private var was: (stand: Stand, at: Date)?
	/// When its eyes began to close.
	@SwiftUI.State private var blinks: Date?
	@SwiftUI.State private var seen = true

	/// From one way of standing to the next, a greeting, and a blink, in seconds: as in src/web/avatar.ts.
	private static let turning = 0.36, greeting = 2.4, blink = 0.21
	/// So small that a blink is a flicker of two dots.
	private var winks: Bool { !still && seen && size >= 24 && Avatar.stand(state).eyes == .open }
	/// What goes on for as long as it is in that state.
	private var goes: Bool { state == .working || state == .sleep }

	/// How it stands just now, somewhere between the last way and the next.
	private func stands(_ state: State, at now: Date) -> (stand: Stand, far: Double) {
		var to = Avatar.stand(state)
		let t = now.timeIntervalSinceReferenceDate
		guard !still else { return (to, 1) }
		var far = 1.0
		if let was {
			let s = max(0, now.timeIntervalSince(was.at))
			// In steps, so that each way in between is worked out once for all of them.
			far = 1 - pow(1 - min(1, (s / Avatar.turning * 11).rounded() / 11), 3)
			let a = was.stand, b = to, mix = { (k: KeyPath<Stand, Double>) in a[keyPath: k] + (b[keyPath: k] - a[keyPath: k]) * far }
			to = Stand(pose: Pose(lean: mix(\.pose.lean), left: mix(\.pose.left), right: mix(\.pose.right)), x: mix(\.x), y: mix(\.y), eyes: s < Avatar.turning * 0.28 ? a.eyes : b.eyes)
			if state == .hello, s < Avatar.greeting { to.pose.right += 0.24 * sin(s / 0.11) * min(1, s / 0.3, (Avatar.greeting - s) / 0.5) }
		}
		if state == .working { to.x += far * (2 + 10 * sin(t / 3.2 * 2 * .pi)) }
		return (to, far)
	}
	/// How far its eyes are open.
	private func lid(at now: Date) -> Double {
		guard let blinks else { return 1 }
		let s = now.timeIntervalSince(blinks)
		return s < 0 || s > Avatar.blink ? 1 : 1 - 0.88 * min(1, s / 0.08, (Avatar.blink - s) / 0.08)
	}

	var body: some View {
		TimelineView(.animation(minimumInterval: 1 / 30, paused: still || !seen || !goes && was == nil && blinks == nil)) { time in
			let (s, far) = stands(state, at: time.date), lid = lid(at: time.date), rests = s.pose == Avatar.stand(state).pose
			Canvas { c, area in
				let k = area.height / 188
				c.scaleBy(x: k, y: k); c.translateBy(x: 118, y: 186)
				if state == .sleep, !still { let b = far * (1 - cos(time.date.timeIntervalSinceReferenceDate / 3.8 * 2 * .pi)) / 2; c.scaleBy(x: 1 + 0.012 * b, y: 1 - 0.025 * b) }
				c.fill(Outline.path(s.pose, step: rests ? 2 : 4), with: .color(colour.body(inverted)))
				c.translateBy(x: s.x + s.pose.lean * 0.8, y: s.y - 123)
				// Small, it would have dots for eyes.
				if size < 48 { c.scaleBy(x: 1.4, y: 1.4) }
				for x in [-14.0, 14] { Avatar.eye(s.eyes, x, lid, in: c, .color(colour.eyes(inverted))) }
			}
		}
		.frame(width: size * 236 / 188, height: size)
		.onChange(of: state) { old, _ in let now = Date.now; was = (stands(old, at: now).stand, now) }
		.onAppear { if state == .hello, was == nil { was = (Avatar.stand(.hello), .now) } }
		.task(id: was?.at) { if was != nil { try? await Task.sleep(for: .seconds(state == .hello ? Avatar.greeting : Avatar.turning)); if !Task.isCancelled { was = nil } } }
		.task(id: winks) {
			while winks {
				try? await Task.sleep(for: .milliseconds(Int.random(in: 2_400...5_600))); if Task.isCancelled { break }
				blinks = .now
				try? await Task.sleep(for: .seconds(Avatar.blink + 0.05)); blinks = nil
			}
		}
		// In a list that is not a lazy one it is there also where nobody sees it.
		.onGeometryChange(for: Bool.self) { g in g.bounds(of: .scrollView).map { $0.intersects(CGRect(origin: .zero, size: g.size)) } ?? true } action: { seen = $0 }
		.accessibilityHidden(true)
	}
	private static func eye(_ eyes: Eyes, _ x: Double, _ lid: Double, in c: GraphicsContext, _ with: GraphicsContext.Shading) {
		if eyes == .open { c.fill(Path(ellipseIn: CGRect(x: x - 7.5, y: -12 * lid, width: 15, height: 24 * lid)), with: with); return }
		var p = Path(); let from = eyes == .glad ? 5.0 : -1, by = eyes == .glad ? -14.0 : 9
		p.move(to: CGPoint(x: x - 9, y: from)); p.addQuadCurve(to: CGPoint(x: x + 9, y: from), control: CGPoint(x: x, y: from + by))
		c.stroke(p, with: with, style: StrokeStyle(lineWidth: 6.5, lineCap: .round, lineJoin: .round))
	}
}

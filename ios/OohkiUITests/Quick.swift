// Touches at moments of their own. XCTest waits for the app to rest between two taps, and a finger does not.
import XCTest

/// By the names that XCTest has for it inside: there is no open way. It is in the tests only.
@MainActor enum Quick {
	/// Where, and how many seconds after the first.
	static func tap(_ points: [(at: CGPoint, after: TimeInterval)]) {
		let record = made("XCSynthesizedEventRecord").perform(NSSelectorFromString("initWithName:"), with: "quick")!.takeUnretainedValue() as! NSObject
		for p in points {
			let down = NSSelectorFromString("initForTouchAtPoint:offset:"), up = NSSelectorFromString("liftUpAtOffset:"), new = made("XCPointerEventPath")
			typealias Down = @convention(c) (NSObject, Selector, CGPoint, Double) -> NSObject
			typealias Up = @convention(c) (NSObject, Selector, Double) -> Void
			let path = unsafeBitCast(new.method(for: down), to: Down.self)(new, down, p.at, p.after)
			unsafeBitCast(path.method(for: up), to: Up.self)(path, up, p.after + 0.04)
			record.perform(NSSelectorFromString("addPointerEventPath:"), with: path)
		}
		let hand = XCUIDevice.shared.value(forKey: "eventSynthesizer") as! NSObject, does = NSSelectorFromString("synthesizeEvent:completion:"), done = XCTestExpectation(description: "touched")
		typealias Does = @convention(c) (NSObject, Selector, NSObject, @escaping @convention(block) (Bool, NSError?) -> Void) -> Void
		unsafeBitCast(hand.method(for: does), to: Does.self)(hand, does, record) { @Sendable _, wrong in if wrong == nil { done.fulfill() } }
		XCTAssertEqual(XCTWaiter.wait(for: [done], timeout: 10), .completed, "the touch did not arrive")
	}
	private static func made(_ name: String) -> NSObject { (NSClassFromString(name) as! NSObject.Type).perform(NSSelectorFromString("alloc"))!.takeUnretainedValue() as! NSObject }
}

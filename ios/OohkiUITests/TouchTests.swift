// What only the running app can show: what a finger sees, and what moves. Everything else is held in OohkiTests.
import UIKit
import XCTest

@MainActor final class TouchTests: XCTestCase {
	private let app = XCUIApplication()
	private var computer: Computer?

	override func setUp() async throws { continueAfterFailure = false }
	override func tearDown() async throws { app.terminate(); computer?.stop() }

	private func start(_ bots: [[String: Any]]) throws -> Computer {
		let c = try Computer(bots: bots); computer = c
		pair(c)
		XCTAssert(app.buttons["Connect"].waitForNonExistence(timeout: 10))
		return c
	}
	/// The link starts the app anew.
	private func pair(_ c: Computer) {
		app.open(c.link)
		let yes = app.buttons["Connect"]; XCTAssert(yes.waitForExistence(timeout: 10)); yes.tap()
	}
	private func row(_ name: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch }

	/// A quick tap, as a person does it: what was tapped has a shade behind it while the next page comes.
	func testATapShowsWhatWasTapped() throws {
		_ = try start([Computer.bot("oohki", "Oohki", colour: "ink"), Computer.bot("a", "Ada"), Computer.bot("b", "Ben")])
		let ada = row("Ada"); XCTAssert(ada.waitForExistence(timeout: 10))
		// Left of the figures, where nothing else is ever drawn. Measured against the next row, for a page that goes is darker as a whole.
		let at = CGPoint(x: 14, y: ada.frame.midY), other = CGPoint(x: 14, y: row("Ben").frame.midY)
		let film = Film(of: at, against: other, for: 2.5); ada.tap()
		let seen = film.end()
		XCTAssert(seen.contains { $0 > 0.03 }, "no shade in \(seen.count) pictures")
		XCTAssert(app.buttons["Back"].waitForExistence(timeout: 5)); app.buttons["Back"].tap()
		XCTAssert(ada.waitForExistence(timeout: 5)); Thread.sleep(forTimeInterval: 1.5)
		let now = Picture.now; XCTAssertEqual(now.light(at), now.light(other), accuracy: 0.01, "the shade stays when the page is back")
	}

	/// A hurried finger opens one page: one step back leads to the list again.
	func testTwoQuickTapsOpenOnePage() throws {
		_ = try start([Computer.bot("oohki", "Oohki", colour: "ink"), Computer.bot("a", "Ada"), Computer.bot("b", "Ben")])
		XCTAssert(row("Ben").waitForExistence(timeout: 10)); Thread.sleep(forTimeInterval: 0.5)
		let ada = CGPoint(x: 150, y: row("Ada").frame.midY), ben = CGPoint(x: 150, y: row("Ben").frame.midY), back = app.buttons["Back"]
		for (how, second) in [("one row", ada), ("two rows", ben)] {
			Quick.tap([(at: ada, after: 0), (at: second, after: 0.2)])
			XCTAssert(back.waitForExistence(timeout: 5), how); Thread.sleep(forTimeInterval: 1); back.tap()
			XCTAssert(back.waitForNonExistence(timeout: 4), "\(how): another page was under the first")
		}
	}

	/// They blink, each at a moment of its own.
	func testAFigureAtRestIsAlive() throws {
		_ = try start([Computer.bot("oohki", "Oohki", colour: "ink"), Computer.bot("a", "Ada"), Computer.bot("b", "Ben"), Computer.bot("c", "Cleo")])
		let ada = row("Ada"); XCTAssert(ada.waitForExistence(timeout: 10)); Thread.sleep(forTimeInterval: 1)
		let figures = CGRect(x: 0, y: ada.frame.minY, width: 76, height: row("Cleo").frame.maxY - ada.frame.minY), rest = Picture.now.part(figures)
		let end = Date.now.addingTimeInterval(20)
		while Date.now < end { if Picture.now.part(figures) != rest { return } }
		XCTFail("nothing has moved in 20 seconds")
	}

	/// What is scrolled away does not run through the clock.
	func testNothingRunsUnderTheClock() throws {
		_ = try start([Computer.bot("oohki", "Oohki", colour: "ink")] + (1...24).map { Computer.bot("b\($0)", "Bot \($0)") })
		XCTAssert(row("Bot 1").waitForExistence(timeout: 10))
		for _ in 0..<3 {
			app.swipeUp(velocity: .slow)
			XCTAssertFalse(Picture.now.hasColour(CGRect(x: 0, y: 0, width: 80, height: 18)), "a figure is under the clock")
		}
	}

	/// A phone that is paired already hears as well why a code was not taken.
	func testACodeThatIsNotTakenIsNotSilent() throws {
		let c = try start([Computer.bot("oohki", "Oohki", colour: "ink")])
		XCTAssert(row("Oohki").waitForExistence(timeout: 10)); pair(c)
		XCTAssert(app.staticTexts["This code is used up."].waitForExistence(timeout: 5))
		app.buttons["Cancel"].tap(); XCTAssert(row("Oohki").waitForExistence(timeout: 5))
	}

	func testAQuoteIsNoSign() throws {
		_ = try start([Computer.bot("oohki", "Oohki", colour: "ink"), Computer.bot("a", "Ada", says: "They wrote:\n\n> Come at ten.\n> Bring clay.")])
		XCTAssert(row("Ada").waitForExistence(timeout: 10)); row("Ada").tap()
		XCTAssert(app.staticTexts["Come at ten.\nBring clay."].waitForExistence(timeout: 5))
	}
}

/// The screen as it is at one moment, asked for points as the app counts them.
private struct Picture: Sendable {
	private let bytes: [UInt8], wide: Int, high: Int, scale: CGFloat
	static var now: Picture { Picture(XCUIScreen.main.screenshot()) }
	init(_ shot: XCUIScreenshot) {
		let image = shot.image, cg = image.cgImage!
		scale = image.scale; wide = cg.width; high = cg.height
		var all = [UInt8](repeating: 0, count: wide * high * 4)
		CGContext(data: &all, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: wide * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!.draw(cg, in: CGRect(x: 0, y: 0, width: wide, height: high))
		bytes = all
	}
	private func pixel(_ x: Int, _ y: Int) -> ArraySlice<UInt8> { let i = (min(max(y, 0), high - 1) * wide + min(max(x, 0), wide - 1)) * 4; return bytes[i..<i + 3] }
	func light(_ at: CGPoint) -> Double { pixel(Int(at.x * scale), Int(at.y * scale)).reduce(0) { $0 + Double($1) } / 765 }
	func part(_ r: CGRect) -> [UInt8] { stride(from: Int(r.minY * scale), to: Int(r.maxY * scale), by: 2).flatMap { y in stride(from: Int(r.minX * scale), to: Int(r.maxX * scale), by: 2).flatMap { pixel($0, y) } } }
	/// Only Bots are coloured.
	func hasColour(_ r: CGRect) -> Bool { let p = part(r); return stride(from: 0, to: p.count, by: 3).contains { Int(p[$0..<$0 + 3].max()!) - Int(p[$0..<$0 + 3].min()!) > 60 } }
}

/// How much darker one point is than another, again and again while the test does something else: what is there for a moment only is among them.
private final class Film: @unchecked Sendable {
	private let done = DispatchSemaphore(value: 0)
	private var seen: [Double] = []
	init(of at: CGPoint, against other: CGPoint, for seconds: Double) {
		let end = Date.now.addingTimeInterval(seconds)
		Thread.detachNewThread { [self] in while Date.now < end { autoreleasepool { let now = Picture.now; seen.append(now.light(other) - now.light(at)) } }; done.signal() }
	}
	func end() -> [Double] { done.wait(); return seen }
}

// What a Bot has written is not to be trusted. A page of its gets the files beside it or below, fetched from the computer one by one,
// and nothing else: no internet, no other address, nothing of the app's. As src/desktop/held.ts holds it there.
import CryptoKit
import SwiftUI
import WebKit

/// Hands a page its files. The key to the computer stays here; the page sees an address that leads nowhere.
final class PageFiles: NSObject, WKURLSchemeHandler {
	static let scheme = "oohki-page"
	private let root: String, link: Link
	private var under: [ObjectIdentifier: Task<Void, Never>] = [:]
	/// `at`: of the page itself, on the computer.
	init(at: String, link: Link) { root = at.split(separator: "/", omittingEmptySubsequences: false).dropLast().joined(separator: "/"); self.link = link }

	/// Its place on the computer. Nil: outside of what the page may have.
	static func place(of url: URL, in root: String) -> String? {
		let path = url.path(percentEncoded: false)
		guard url.scheme == scheme, url.host() == "page", path.hasPrefix("/"), !path.split(separator: "/").contains(where: { $0.hasPrefix(".") }) else { return nil }
		return root + path + (path.hasSuffix("/") ? "index.html" : "")
	}
	/// Whatever slips by the rules for the whole view is stopped by these.
	private static let rules = "default-src \(scheme): data: blob: 'unsafe-inline' 'unsafe-eval'; form-action 'none'"

	func webView(_ view: WKWebView, start task: any WKURLSchemeTask) {
		let id = ObjectIdentifier(task), url = task.request.url!
		under[id] = Task {
			var status = 200, type = "text/plain", data = Data()
			do throws(LinkError) {
				guard let at = PageFiles.place(of: url, in: root) else { throw .refused(status: 404, code: "not_found", message: "") }
				(data, type) = try await link.file(at)
			} catch {
				if case .refused(_, "folder", _) = error { type = "text/html"; data = Data("<!doctype html><script>location.replace(location.pathname + '/' + location.search + location.hash)</script>".utf8) } else { status = 404 }
			}
			// One that was stopped must not be answered.
			guard under.removeValue(forKey: id) != nil else { return }
			task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type, "Content-Length": "\(data.count)", "Content-Security-Policy": PageFiles.rules, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"])!)
			task.didReceive(data); task.didFinish()
		}
	}
	func webView(_ view: WKWebView, stop task: any WKURLSchemeTask) { under.removeValue(forKey: ObjectIdentifier(task))?.cancel() }
}

/// Goes nowhere but within the page.
final class Keeper: NSObject, WKNavigationDelegate {
	func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
		let scheme = action.request.url?.scheme ?? "", own = scheme == PageFiles.scheme
		return !action.shouldPerformDownload && (own || action.targetFrame?.isMainFrame == false && ["about", "data", "blob"].contains(scheme)) ? .allow : .cancel
	}
	func webViewWebContentProcessDidTerminate(_ view: WKWebView) { view.reload() }
}

enum Held {
	/// Nil: it could not be shut off from the internet, so it is not opened.
	static func page(at: String, link: Link, quiet: Bool) async -> WKWebView? {
		guard let shut = try? await WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "nothing outside", encodedContentRuleList: #"[{"trigger":{"url-filter":"^https?:"},"action":{"type":"block"}},{"trigger":{"url-filter":"^wss?:"},"action":{"type":"block"}}]"#) else { return nil }
		let c = WKWebViewConfiguration()
		c.setURLSchemeHandler(PageFiles(at: at, link: link), forURLScheme: PageFiles.scheme)
		c.websiteDataStore = .nonPersistent(); c.userContentController.add(shut)
		// A call to another computer goes by none of the rules above.
		c.userContentController.addUserScript(WKUserScript(source: "for (const x of ['RTCPeerConnection', 'webkitRTCPeerConnection']) delete window[x]", injectionTime: .atDocumentStart, forMainFrameOnly: false))
		c.allowsInlineMediaPlayback = true; c.mediaTypesRequiringUserActionForPlayback = quiet ? .all : []
		c.preferences.javaScriptCanOpenWindowsAutomatically = false; c.dataDetectorTypes = []
		let view = WKWebView(frame: .zero, configuration: c)
		view.allowsLinkPreview = false; view.isOpaque = false; view.backgroundColor = .white
		view.load(URLRequest(url: address(of: at)))
		return view
	}
	static func address(of at: String) -> URL { URL(string: "\(PageFiles.scheme)://page/")!.appending(path: (at as NSString).lastPathComponent) }
}

struct PageView: View {
	let at: String, link: Link
	@State private var view: WKWebView?
	@State private var keeper = Keeper()
	@State private var wrong = false
	private struct Holds: UIViewRepresentable { let view: WKWebView; func makeUIView(context: Context) -> WKWebView { view }; func updateUIView(_ v: WKWebView, context: Context) {} }
	var body: some View {
		ZStack { if let view { Holds(view: view) } else if wrong { Text(Texts.notFetched).font(.of(16)).foregroundStyle(Color.mute) } }
			.task { guard view == nil else { return }; if let page = await Held.page(at: at, link: link, quiet: false) { page.navigationDelegate = keeper; view = page } else { wrong = true } }
			// What it plays ends with it.
			.onDisappear { view?.stopLoading(); view?.loadHTMLString("", baseURL: nil); view = nil }
	}
}

/// How the pages look: each is opened once unseen, one after the other, and its picture is kept until it changes.
final class Portraits {
	static let shared = Portraits(), size = CGSize(width: 640, height: 400)
	private let folder = URL.cachesDirectory.appending(path: "Portraits"), kept = NSCache<NSString, UIImage>()
	private var busy = false

	func of(_ thing: Thing, _ link: Link) async -> UIImage? {
		let name = SHA256.hash(data: Data("\(thing.goal ?? 0) \(thing.bot ?? "") \(thing.path) \(thing.at)".utf8)).prefix(16).map { String(format: "%02x", $0) }.joined(), file = folder.appending(path: "\(name).jpg")
		if let had = kept.object(forKey: name as NSString) ?? UIImage(contentsOfFile: file.path) { kept.setObject(had, forKey: name as NSString); return had }
		while busy { try? await Task.sleep(for: .milliseconds(150)); if Task.isCancelled { return nil } }
		guard link.state == .open else { return nil }
		busy = true; defer { busy = false }
		guard let it = try? await link.thing(thing.which), it.kind == .page, let image = await paint(thing.which.place(of: it.path), link) else { return nil }
		kept.setObject(image, forKey: name as NSString)
		try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		try? image.jpegData(compressionQuality: 0.8)?.write(to: file, options: .completeFileProtectionUntilFirstUserAuthentication)
		return image
	}
	private func paint(_ at: String, _ link: Link) async -> UIImage? {
		guard let window = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first, let view = await Held.page(at: at, link: link, quiet: true) else { return nil }
		let keeper = Keeper(); view.navigationDelegate = keeper; view.frame = CGRect(origin: .zero, size: Portraits.size); view.isUserInteractionEnabled = false; view.scrollView.contentInsetAdjustmentBehavior = .never; if #available(iOS 26, *) { view.scrollView.topEdgeEffect.isHidden = true }; view.accessibilityElementsHidden = true
		// It is drawn only where there is a window, so it lies behind everything.
		window.insertSubview(view, at: 0); defer { view.stopLoading(); view.removeFromSuperview() }
		for _ in 0..<100 { try? await Task.sleep(for: .milliseconds(100)); if Task.isCancelled { return nil }; if !view.isLoading { break } }
		// A game draws its first picture a moment later.
		try? await Task.sleep(for: .milliseconds(1_200)); if Task.isCancelled || view.isLoading { return nil }
		let how = WKSnapshotConfiguration(); how.snapshotWidth = Portraits.size.width as NSNumber
		return try? await view.takeSnapshot(configuration: how)
	}
	func forget() { kept.removeAllObjects(); try? FileManager.default.removeItem(at: folder) }
}

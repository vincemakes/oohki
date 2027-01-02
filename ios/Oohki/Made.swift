// What the Bots have made, the newest day first, and the way to open it here: a page runs in a view of its own, everything else is
// shown by the system. Nothing of it stays on this phone but small pictures of the pages.
import QuickLook
import SwiftUI

/// Where something lies: in a goal's folder or in a Bot's own.
struct Which: Codable, Hashable { var bot: String?; var goal: Int?; var path: String }
/// A file that a Bot names in what it says.
struct Named: Codable, Hashable {
	var said: String; var bot: String?; var goal: Int?; var path: String; var how: String?
	var which: Which { Which(bot: bot, goal: goal, path: path) }
	/// What is only shown where it lies is nothing for a phone.
	var opens: Bool { how == "window" || how == "program" }
}
struct Thing: Codable, Hashable, Identifiable {
	enum Kind: String, Codable { case page, file, site }
	var bot: String?; var goal: Int?; var path: String; var title: String; var at: Double; var kind: Kind; var by: Hand; var aim: String?
	enum CodingKeys: String, CodingKey { case bot, goal, path, title, at, kind, by, aim = "for" }
	var which: Which { Which(bot: bot, goal: goal, path: path) }
	var id: Which { which }
}
struct Things: Codable, Equatable {
	struct More: Codable, Equatable { var made: Int; var papers: Int }
	var made: [Thing]; var papers: [Thing]; var more: More
	struct Day: Identifiable { var id: Date; var made: [Thing]; var papers: [Thing] }
	/// The newest first, in each of them too.
	func days(_ calendar: Calendar = .current) -> [Day] {
		func by(_ all: [Thing]) -> [Date: [Thing]] { Dictionary(grouping: all) { calendar.startOfDay(for: Date(timeIntervalSince1970: $0.at / 1000)) }.mapValues { $0.sorted { $0.at > $1.at } } }
		let made = by(made), papers = by(papers)
		return Set(made.keys).union(papers.keys).sorted(by: >).map { Day(id: $0, made: made[$0] ?? [], papers: papers[$0] ?? []) }
	}
}
/// What the computer says of one that is to be opened. `path`: of the file itself.
struct Opening: Decodable { var kind: Thing.Kind; var path: String }

extension Which {
	/// Where its files are fetched from.
	func place(of file: String) -> String { goal.map { "thing/goal/\($0)/\(file)" } ?? "thing/bot/\(bot ?? "")/\(file)" }
}

struct MadePage: View {
	@Environment(Link.self) private var link
	@State private var open: Thing?
	var body: some View {
		let all = link.things, away = link.state == .lost
		ScrollView {
			LazyVStack(alignment: .leading, spacing: 14) {
				Text(Texts.made).font(.of(34, weight: .bold)).tracking(-1).padding(.top, 14).accessibilityAddTraits(.isHeader)
				if away { Away() }
				if let all {
					ForEach(all.days()) { day in
						HStack(spacing: 8) { Text(When.day(day.id)).font(.of(17, weight: .semibold)); Text("\(day.made.count + day.papers.count)").font(.of(17)).foregroundStyle(Color.mute).monospacedDigit() }.padding(.top, 10).accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
						if let first = day.made.first { Tile(thing: first, large: true) { open = first } }
						if day.made.count > 1 { LazyVGrid(columns: [GridItem(spacing: 14, alignment: .top), GridItem(alignment: .top)], spacing: 18) { ForEach(day.made.dropFirst()) { t in Tile(thing: t) { open = t } } } }
						if !day.papers.isEmpty { Papers(all: day.papers, open: all.made.isEmpty) { open = $0 } }
					}
					let left = all.more.made + all.more.papers
					if left > 0 { Note(Texts.older(left)).padding(.vertical, 10) }
					if all.made.isEmpty, all.papers.isEmpty, !away {
						VStack(spacing: 8) { Avatar(colour: .ink, state: .idle, size: 96).padding(.bottom, 14); Text(Texts.nothingMade).font(.of(20, weight: .semibold)); Text(Texts.nothingMadeMore).font(.of(16)).foregroundStyle(Color.mute).multilineTextAlignment(.center) }.frame(maxWidth: .infinity).padding(.horizontal, 24).padding(.top, 90)
					}
				} else if !away { ProgressView().frame(maxWidth: .infinity).padding(.top, 120) }
			}.padding(.horizontal, 20).padding(.bottom, 24)
		}
		.scrollIndicators(.hidden).background(Color.ground).clear().toolbar(.hidden, for: .navigationBar).fronts(covered: open != nil)
		.task(id: link.state == .open) { await link.look() }.refreshable { await link.look() }
		.fullScreenCover(item: $open) { Opened(which: $0.which, title: $0.title) }
	}
}

/// One that is opened with a tap, with a small picture of it.
private struct Tile: View {
	let thing: Thing
	var large = false
	let open: () -> Void
	@Environment(Link.self) private var link
	var body: some View {
		let site = thing.kind == .site
		Button(action: open) {
			VStack(alignment: .leading, spacing: 10) {
				Portrait(thing: thing).clipShape(RoundedRectangle(cornerRadius: large ? 26 : 20)).overlay { RoundedRectangle(cornerRadius: large ? 26 : 20).stroke(Color.line, lineWidth: 1) }
				HStack(spacing: large ? 12 : 8) {
					// Whose it is. For a goal several have worked, and that is said once.
					if large || thing.aim == nil { Avatar(colour: thing.by.colour, size: large ? 34 : 24) }
					VStack(alignment: .leading, spacing: 2) {
						Text(thing.title).font(.of(large ? 17 : 15, weight: .semibold)).foregroundStyle(Color.ink)
						Text(site ? Texts.onComputer : large ? "\(thing.aim ?? thing.by.name) \u{00b7} \(When.time(thing.at))" : When.time(thing.at)).font(.of(large ? 14 : 13)).foregroundStyle(Color.mute)
					}.lineLimit(1)
					Spacer(minLength: 0)
					if large, !site { Text(Texts.open).font(.of(15, weight: .semibold)).foregroundStyle(Color.ground).padding(.horizontal, 18).frame(height: 38).background(Color.ink, in: Capsule()) }
				}.padding(.horizontal, 4)
			}.contentShape(Rectangle())
		}.buttonStyle(Press()).disabled(site || link.state != .open).accessibilityElement(children: .combine)
	}
}
struct Portrait: View {
	let thing: Thing
	@Environment(Link.self) private var link
	@State private var image: UIImage?
	var body: some View {
		Color.soft.aspectRatio(Portraits.size.width / Portraits.size.height, contentMode: .fit)
			.overlay { if let image { Image(uiImage: image).resizable().scaledToFill() } else { Image(systemName: thing.kind == .site ? "desktopcomputer" : "globe").font(.system(size: 22)).foregroundStyle(Color.mute.opacity(0.6)) } }
			.clipped().accessibilityHidden(true)
			.task(id: "\(thing.at) \(link.state == .open)") { if thing.kind == .page, let now = await Portraits.shared.of(thing, link) { withAnimation(.easeOut(duration: 0.2)) { image = now } } }
	}
}

/// The papers of a day are many. Where there is nothing else they are what was made.
private struct Papers: View {
	let all: [Thing]
	@State var open: Bool
	let show: (Thing) -> Void
	var body: some View {
		VStack(spacing: 0) {
			Button { withAnimation(.snappy) { open.toggle() } } label: {
				HStack(spacing: 8) { Text(Texts.papers(all.count)).font(.of(16, weight: .semibold)).fixedSize(); if !open { Text(all.prefix(3).map(\.title).joined(separator: ", ")).font(.of(14)).foregroundStyle(Color.mute).lineLimit(1) }; Spacer(minLength: 4); Image(systemName: "chevron.down").font(.of(12, weight: .semibold)).foregroundStyle(Color.mute).rotationEffect(.degrees(open ? 180 : 0)) }.frame(minHeight: 54).contentShape(Rectangle())
			}.buttonStyle(Press()).accessibilityElement(children: .combine)
			if open { ForEach(all) { t in Rectangle().fill(Color.line).frame(height: 1); MadeRow(thing: t) { show(t) } } }
		}.foregroundStyle(Color.ink).padding(.horizontal, 18).background(Color.soft).clipShape(RoundedRectangle(cornerRadius: 22))
	}
}
struct MadeRow: View {
	let thing: Thing
	let open: () -> Void
	@Environment(Link.self) private var link
	var body: some View {
		let site = thing.kind == .site
		Opens(shade: .panel(18), does: open) {
			HStack(spacing: 14) {
				Image(systemName: site ? "desktopcomputer" : icon(of: thing.path, page: thing.kind == .page)).font(.of(17)).frame(width: 26)
				VStack(alignment: .leading, spacing: 2) { Text(thing.title).font(.of(16)); Text(site ? Texts.onComputer : "\(thing.by.name) \u{00b7} \(When.brief(thing.at))").font(.of(13)).foregroundStyle(Color.mute) }.lineLimit(1)
				Spacer(minLength: 0)
			}.foregroundStyle(Color.ink).frame(minHeight: 58).contentShape(Rectangle())
		}.disabled(site || link.state != .open).accessibilityElement(children: .combine)
	}
}
/// What kind of thing it is, by its name.
func icon(of path: String, page: Bool) -> String {
	if page { return "globe" }
	switch (path as NSString).pathExtension.lowercased() {
	case "csv", "tsv", "xlsx": return "tablecells"
	case "png", "jpg", "jpeg", "gif", "webp", "heic", "svg": return "photo"
	case "mp3", "wav", "m4a", "aac": return "waveform"
	case "mp4", "mov": return "film"
	case "pptx": return "rectangle.on.rectangle"
	default: return "doc.text"
	}
}

/// Beneath what a Bot said: the files that it names, to be opened.
struct NamedFiles: View {
	let names: [Named]?
	/// Those that are seen there already.
	var shown: [Shown]?
	@State private var open: Named?
	@Environment(Link.self) private var link
	private var all: [Named] { var had = Set<Which>(); return (names ?? []).filter { n in n.opens && !(shown ?? []).contains { $0.said == n.said } && had.insert(n.which).inserted } }
	var body: some View {
		let some = all
		if !some.isEmpty {
			VStack(alignment: .leading, spacing: 8) { ForEach(some.prefix(6), id: \.which) { n in
				Opens(shade: .card(40)) { open = n } words: {
					HStack(spacing: 10) { Image(systemName: icon(of: n.path, page: n.how == "window")).font(.of(15)); Text((n.path as NSString).lastPathComponent).font(.of(15, weight: .medium)).lineLimit(1).truncationMode(.middle); Image(systemName: "chevron.right").font(.of(11, weight: .semibold)).foregroundStyle(Color.mute) }
						.foregroundStyle(Color.ink).padding(.horizontal, 16).frame(minHeight: 44).lifted().contentShape(Capsule())
				}.disabled(link.state != .open).accessibilityElement(children: .combine)
			} }.fronts(covered: open != nil).fullScreenCover(item: $open) { Opened(which: $0.which, title: ($0.path as NSString).lastPathComponent) }
		}
	}
}
extension Named: Identifiable { var id: Which { which } }

/// The whole screen for one thing.
struct Opened: View {
	let which: Which, title: String
	private enum What { case page(String), words(String), rows([[String]]), file(URL) }
	@Environment(Link.self) private var link
	@Environment(\.dismiss) private var dismiss
	@State private var what: What?
	@State private var wrong: String?
	@State private var folder: URL?
	var body: some View {
		VStack(spacing: 0) {
			ZStack {
				Text(title).font(.of(16, weight: .semibold)).lineLimit(1).padding(.horizontal, 64).accessibilityAddTraits(.isHeader)
				HStack {
					RoundButton(icon: "xmark", name: Texts.close) { dismiss() }; Spacer()
					if let file = folder?.appending(path: name) { share(file) }
				}
			}.padding(.horizontal, 16).padding(.vertical, 6)
			Group {
				switch what {
				case .page(let at): PageView(at: at, link: link)
				case .words(let text): ScrollView { Marks(text, paper: true).foregroundStyle(Color.ink).frame(maxWidth: .infinity, alignment: .leading).padding(20) }
				case .rows(let rows): ScrollView { VStack(alignment: .leading, spacing: 14) { Rows(rows: rows) }.foregroundStyle(Color.ink).frame(maxWidth: .infinity, alignment: .leading).padding(20) }
				case .file(let file): Preview(file: file)
				case nil: if let wrong { VStack(spacing: 14) { Avatar(colour: .ink, state: .sleep, size: 84); Text(wrong).font(.of(16)).foregroundStyle(Color.mute).multilineTextAlignment(.center) }.padding(40) } else { ProgressView() }
				}
			}.frame(maxWidth: .infinity, maxHeight: .infinity)
		}
		.background(Color.ground)
		.task { do { try await fetch() } catch { wrong = LinkError.words(error) ?? Texts.notFetched } }
		.onDisappear { if let folder { try? FileManager.default.removeItem(at: folder) } }
	}
	private var name: String { (which.path as NSString).lastPathComponent }
	private func share(_ file: URL) -> some View { ShareLink(item: file) { Image(systemName: "square.and.arrow.up").font(.of(17, weight: .medium)).foregroundStyle(Color.ink).frame(width: 44, height: 44).lifted(Circle()).contentShape(Circle()) }.buttonStyle(Press()).accessibilityLabel(Texts.share) }
	private func fetch() async throws(LinkError) {
		let it = try await link.thing(which), at = which.place(of: it.path)
		if it.kind == .page { what = .page(at); return }
		let (data, _) = try await link.file(at), dir = URL.temporaryDirectory.appending(path: UUID().uuidString), to = dir.appending(path: name)
		do { try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true); try data.write(to: to, options: .completeFileProtectionUntilFirstUserAuthentication) } catch { throw .away }
		folder = dir
		let text = String(data: data, encoding: .utf8)
		what = switch ((it.path as NSString).pathExtension.lowercased(), text) { case ("md", let text?), ("txt", let text?): .words(text); case ("csv", let text?): .rows(Rows.read(text, by: ",")); case ("tsv", let text?): .rows(Rows.read(text, by: "\t")); default: .file(to) }
	}
}
private struct Preview: UIViewControllerRepresentable {
	let file: URL
	final class Source: NSObject, QLPreviewControllerDataSource {
		let file: URL
		init(_ file: URL) { self.file = file }
		func numberOfPreviewItems(in controller: QLPreviewController) -> Int { 1 }
		func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> any QLPreviewItem { file as NSURL }
	}
	func makeCoordinator() -> Source { Source(file) }
	func makeUIViewController(context: Context) -> QLPreviewController { let c = QLPreviewController(); c.dataSource = context.coordinator; return c }
	func updateUIViewController(_ c: QLPreviewController, context: Context) {}
}

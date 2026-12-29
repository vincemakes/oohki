// Where one writes. What was begun stays when one looks elsewhere.
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

@Observable final class Drafts {
	static let shared = Drafts()
	struct Draft {
		var text = ""; var pictures: [Data] = []; var files: [Paper] = []
		/// So many more go with it, and so many bytes.
		var left: Int { Shots.together - pictures.count - files.count }
		var room: Int { Shots.together * Shots.most - pictures.reduce(0) { $0 + $1.count } - files.reduce(0) { $0 + $1.data.count } }
		/// The card they had before them when they began with it. A mere yes or no is the answer to that one, and to no later one.
		private(set) var card: String?
		mutating func write(_ now: String, seeing: String?) { if text.allSatisfy(\.isWhitespace) { card = seeing }; text = now }
	}
	var all: [AnyHashable: Draft] = [:]
	static func put(_ text: String, in place: Place) { shared.all[place, default: Draft()].text = text }
}

struct Composer: View {
	let place: AnyHashable, name: String
	/// An answer to a question is words only.
	var pictures = true
	/// To write at once.
	var now = false
	/// The card that a mere yes or no would answer, if there is one.
	var seeing: () -> String? = { nil }
	let send: (String, Drafts.Draft) -> Void
	@State private var chosen: [PhotosPickerItem] = []
	@State private var photos = false
	@State private var papers = false
	/// Why something was not added.
	@State private var wrong: String?
	@FocusState private var here: Bool
	private var draft: Binding<Drafts.Draft> { Binding { Drafts.shared.all[place] ?? .init() } set: { Drafts.shared.all[place] = $0 } }

	var body: some View {
		let d = draft.wrappedValue, words = d.text.trimmingCharacters(in: .whitespacesAndNewlines), sent = !d.pictures.isEmpty || !d.files.isEmpty, ready = !words.isEmpty || sent
		VStack(alignment: .leading, spacing: 0) {
			if let wrong { Text(wrong).font(.of(13)).foregroundStyle(Color.mute).padding(.horizontal, 20).padding(.top, 12) }
			if sent {
				ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 8) {
					ForEach(d.pictures, id: \.self) { p in if let image = UIImage(data: p) { Image(uiImage: image).resizable().scaledToFill().frame(width: 68, height: 68).clipShape(RoundedRectangle(cornerRadius: 14)).overlay(alignment: .topTrailing) { leave { $0.pictures.removeAll { $0 == p } } } } }
					ForEach(d.files, id: \.self) { f in Called(name: f.name).padding(.trailing, 20).frame(maxWidth: 210).frame(height: 68).background(Color.soft, in: RoundedRectangle(cornerRadius: 14)).overlay(alignment: .topTrailing) { leave { $0.files.removeAll { $0 == f } } } }
				}.padding(.horizontal, 14).padding(.top, 14) }
			}
			HStack(alignment: .bottom, spacing: 2) {
				if pictures { Menu { Button(Texts.photos, systemImage: "photo") { photos = true }; Button(Texts.files, systemImage: "doc") { papers = true } } label: { Image(systemName: "plus").font(.of(18, weight: .medium)).frame(width: 46, height: 54) }.tint(.ink).accessibilityLabel(Texts.add).disabled(d.left < 1) } else { Color.clear.frame(width: 18, height: 1) }
				TextField(name, text: Binding { draft.wrappedValue.text } set: { draft.wrappedValue.write($0, seeing: seeing()) }, prompt: Text(name).foregroundStyle(Color.mute), axis: .vertical).focused($here).font(.of(17)).lineLimit(1...6).padding(.vertical, 16)
				if ready {
					Button { send(words, d); Drafts.shared.all[place] = nil; wrong = nil } label: { Image(systemName: "arrow.up").font(.of(16, weight: .bold)).foregroundStyle(Color.ground).frame(width: 38, height: 38).background(Color.ink, in: Circle()) }
						.buttonStyle(Press()).padding(8).accessibilityLabel(Texts.send).transition(.scale(scale: 0.6).combined(with: .opacity))
				} else { Color.clear.frame(width: 14, height: 1) }
			}
		}
		.animation(.snappy(duration: 0.18), value: ready).onAppear { if now { here = true } }
		.lifted(RoundedRectangle(cornerRadius: 28)).padding(.horizontal, 16).padding(.top, 6).padding(.bottom, 8)
		.background { LinearGradient(colors: [.ground.opacity(0), .ground], startPoint: .top, endPoint: .center).ignoresSafeArea() }
		.photosPicker(isPresented: $photos, selection: $chosen, maxSelectionCount: max(1, d.left), matching: .images)
		.onChange(of: chosen) { _, items in
			guard !items.isEmpty else { return }
			chosen = []; wrong = nil
			Task { for i in items { if let data = try? await i.loadTransferable(type: Data.self), let good = await Shots.ready(data) { add(good) } else { wrong = Texts.noPicture } } }
		}
		.fileImporter(isPresented: $papers, allowedContentTypes: [.data], allowsMultipleSelection: true) { got in
			wrong = nil
			Task { for at in (try? got.get()) ?? [] {
				guard let file = await Paper.read(at) else { wrong = Texts.noFile; continue }
				// A picture out of a folder is a picture all the same.
				if UTType(filenameExtension: at.pathExtension)?.conforms(to: .image) == true, let good = await Shots.ready(file.data) { add(good) } else { add(file) }
			} }
		}
	}
	private func leave(_ out: @escaping (inout Drafts.Draft) -> Void) -> some View {
		Button { out(&draft.wrappedValue) } label: { Image(systemName: "xmark").font(.of(10, weight: .bold)).foregroundStyle(.white).frame(width: 22, height: 22).background(.black.opacity(0.65), in: Circle()).padding(4) }.accessibilityLabel(Texts.leaveOut)
	}
	private func add(_ picture: Data) { let d = draft.wrappedValue; if d.pictures.contains(picture) { return }; if d.left < 1 || picture.count > d.room { wrong = Texts.tooMuch } else { draft.wrappedValue.pictures.append(picture) } }
	private func add(_ file: Paper) { let d = draft.wrappedValue; if d.files.contains(file) { return }; if d.left < 1 || file.data.count > d.room { wrong = Texts.tooMuch } else { draft.wrappedValue.files.append(file) } }
}

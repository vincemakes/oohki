// Where one writes. What was begun stays when one looks elsewhere.
import PhotosUI
import SwiftUI

@Observable final class Drafts {
	static let shared = Drafts()
	struct Draft {
		var text = ""; var pictures: [Data] = []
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
	let send: (String, [Data], String?) -> Void
	@State private var chosen: [PhotosPickerItem] = []
	@State private var wrong = false
	@FocusState private var here: Bool
	private var draft: Binding<Drafts.Draft> { Binding { Drafts.shared.all[place] ?? .init() } set: { Drafts.shared.all[place] = $0 } }

	var body: some View {
		let d = draft.wrappedValue, words = d.text.trimmingCharacters(in: .whitespacesAndNewlines), ready = !words.isEmpty || !d.pictures.isEmpty
		VStack(alignment: .leading, spacing: 0) {
			if wrong { Text(Texts.noPicture).font(.of(13)).foregroundStyle(Color.mute).padding(.horizontal, 20).padding(.top, 12) }
			if !d.pictures.isEmpty {
				ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 8) { ForEach(Array(d.pictures.enumerated()), id: \.element) { i, p in
					if let image = UIImage(data: p) {
						Image(uiImage: image).resizable().scaledToFill().frame(width: 68, height: 68).clipShape(RoundedRectangle(cornerRadius: 14)).overlay(alignment: .topTrailing) {
							Button { draft.wrappedValue.pictures.remove(at: i) } label: { Image(systemName: "xmark").font(.of(10, weight: .bold)).foregroundStyle(.white).frame(width: 22, height: 22).background(.black.opacity(0.65), in: Circle()).padding(4) }.accessibilityLabel(Texts.leaveOut)
						}
					}
				} }.padding(.horizontal, 14).padding(.top, 14) }
			}
			HStack(alignment: .bottom, spacing: 2) {
				if pictures { PhotosPicker(selection: $chosen, maxSelectionCount: max(1, Shots.together - d.pictures.count), matching: .images) { Image(systemName: "plus").font(.of(18, weight: .medium)).frame(width: 46, height: 54) }.tint(.ink).accessibilityLabel(Texts.photos).disabled(d.pictures.count >= Shots.together) } else { Color.clear.frame(width: 18, height: 1) }
				TextField(name, text: Binding { draft.wrappedValue.text } set: { draft.wrappedValue.write($0, seeing: seeing()) }, prompt: Text(name).foregroundStyle(Color.mute), axis: .vertical).focused($here).font(.of(17)).lineLimit(1...6).padding(.vertical, 16)
				if ready {
					Button { send(words, d.pictures, d.card); Drafts.shared.all[place] = nil; wrong = false } label: { Image(systemName: "arrow.up").font(.of(16, weight: .bold)).foregroundStyle(Color.ground).frame(width: 38, height: 38).background(Color.ink, in: Circle()) }
						.buttonStyle(Press()).padding(8).accessibilityLabel(Texts.send).transition(.scale(scale: 0.6).combined(with: .opacity))
				} else { Color.clear.frame(width: 14, height: 1) }
			}
		}
		.animation(.snappy(duration: 0.18), value: ready).onAppear { if now { here = true } }
		.lifted(RoundedRectangle(cornerRadius: 28)).padding(.horizontal, 16).padding(.top, 6).padding(.bottom, 8)
		.background { LinearGradient(colors: [.ground.opacity(0), .ground], startPoint: .top, endPoint: .center).ignoresSafeArea() }
		.onChange(of: chosen) { _, items in
			guard !items.isEmpty else { return }
			chosen = []; wrong = false
			Task { for i in items { if let data = try? await i.loadTransferable(type: Data.self), let good = await Shots.ready(data) { if !(draft.wrappedValue.pictures.contains(good)) { draft.wrappedValue.pictures.append(good) } } else { wrong = true } } }
		}
	}
}

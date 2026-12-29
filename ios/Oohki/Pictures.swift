// Pictures both ways: made small enough to be sent, and shown where they were said.
import AVKit
import PhotosUI
import SwiftUI

enum Shots {
	/// As src/web/pictures.tsx: a longer side is made smaller by every model anyway.
	static let side: CGFloat = 2_000, most = 3_500_000, together = 8
	private static let kept = NSCache<NSString, UIImage>()

	/// Nil: this is no picture, or none that can be opened here.
	nonisolated static func ready(_ data: Data) async -> Data? {
		guard let source = CGImageSourceCreateWithData(data as CFData, nil), let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2_000] as CFDictionary) else { return nil }
		// Drawn anew, so where and with what a photo was taken does not go along. Writing stays sharp in the one, a photo small in the other.
		let picture = UIImage(cgImage: image), isShot = CGImageSourceGetType(source).map { $0 as String == "public.png" } ?? false
		if isShot, let png = picture.pngData(), png.count <= 3_500_000 { return png }
		for quality in [0.85, 0.6, 0.35] { if let jpeg = picture.jpegData(compressionQuality: quality), jpeg.count <= 3_500_000 { return jpeg } }
		return nil
	}
	static func image(_ name: String, _ link: Link) async -> UIImage? {
		if let had = kept.object(forKey: name as NSString) { return had }
		guard let data = try? await link.picture(name), let image = await UIImage(data: data)?.byPreparingForDisplay() else { return nil }
		kept.setObject(image, forKey: name as NSString)
		return image
	}
	static func forget() { kept.removeAllObjects() }
}

/// A file that is no picture, on its way to the computer.
struct Paper: Codable, Hashable {
	var name: String
	var data: Data
	/// Where it lies belongs to somebody else, and is lent for as long as it is read.
	nonisolated static func read(_ at: URL) async -> Paper? {
		let lent = at.startAccessingSecurityScopedResource(); defer { if lent { at.stopAccessingSecurityScopedResource() } }
		return (try? Data(contentsOf: at)).map { Paper(name: at.lastPathComponent, data: $0) }
	}
	/// As the computer says it of a line that has no words. src/bot/turns.ts, `unsaid`.
	static func unsaid(_ files: [String]) -> String { files.isEmpty ? Texts.noWords : files.map { ($0 as NSString).lastPathComponent }.joined(separator: ", ") }
}
/// A file by its name.
struct Called: View {
	let name: String
	var body: some View { HStack(spacing: 9) { Image(systemName: "doc").font(.of(17)).opacity(0.6); Text((name as NSString).lastPathComponent).font(.of(14)).lineLimit(2).truncationMode(.middle).multilineTextAlignment(.leading) }.padding(.horizontal, 13).accessibilityElement(children: .combine) }
}

struct Shot: View {
	let name: String
	var what = ""
	@Environment(Link.self) private var link
	@State private var image: UIImage?
	@State private var large = false
	/// A video is fetched when it is to be seen, not before: it can be large.
	private var film: Bool { ["mp4", "mov", "webm"].contains((name as NSString).pathExtension) }
	var body: some View {
		Button { large = true } label: {
			ZStack {
				if let image { Image(uiImage: image).resizable().scaledToFit() } else { Color.mute.opacity(0.25).frame(height: 150) }
				if film { Image(systemName: "play.fill").font(.of(20)).foregroundStyle(Color.ink).frame(width: 54, height: 54).background(Color.ground, in: Circle()) }
			}
			.clipShape(RoundedRectangle(cornerRadius: 18))
		}
		.buttonStyle(Press()).disabled(!film && image == nil).accessibilityLabel(what.isEmpty ? Texts.picture : what)
		// Asked for again when the computer is back.
		.task(id: link.state == .open) { if image == nil, !film { image = await Shots.image(name, link) } }
		.fullScreenCover(isPresented: $large) { if let image { Large(image: image) } else { Film(name: name) } }
	}
}
private struct Film: View {
	let name: String
	@Environment(Link.self) private var link
	@State private var player: AVPlayer?
	@State private var file: URL?
	@State private var wrong = false
	var body: some View {
		ZStack(alignment: .topTrailing) {
			Color.black.ignoresSafeArea()
			Group { if let player { VideoPlayer(player: player) } else if wrong { Text(Texts.noFilm).font(.of(16)).foregroundStyle(.white) } else { ProgressView().tint(.white) } }.frame(maxWidth: .infinity, maxHeight: .infinity)
			CloseLarge()
		}
		.task {
			let to = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).\((name as NSString).pathExtension)")
			guard let data = try? await link.picture(name), (try? data.write(to: to)) != nil else { wrong = true; return }
			file = to
			guard (try? await AVURLAsset(url: to).load(.isPlayable)) == true else { wrong = true; return }
			player = AVPlayer(url: to); player?.play()
		}
		.onDisappear { player?.pause(); if let file { try? FileManager.default.removeItem(at: file) } }
	}
}
private struct CloseLarge: View {
	@Environment(\.dismiss) private var dismiss
	var body: some View { Button { dismiss() } label: { Image(systemName: "xmark").font(.of(16, weight: .semibold)).foregroundStyle(.white).frame(width: 44, height: 44).background(.white.opacity(0.18), in: Circle()) }.padding(16).accessibilityLabel(Texts.close) }
}
private struct Large: View {
	let image: UIImage
	@State private var scale = 1.0
	@GestureState private var pinch = 1.0
	var body: some View {
		ZStack(alignment: .topTrailing) {
			Color.black.ignoresSafeArea()
			Image(uiImage: image).resizable().scaledToFit().scaleEffect(max(1, scale * pinch)).frame(maxWidth: .infinity, maxHeight: .infinity)
				.gesture(MagnifyGesture().updating($pinch) { v, s, _ in s = v.magnification }.onEnded { scale = min(5, max(1, scale * $0.magnification)) }).onTapGesture(count: 2) { withAnimation { scale = scale > 1 ? 1 : 2.5 } }
			CloseLarge()
		}
	}
}

// The first page: the code on the computer is read, and nothing has to be typed.
@preconcurrency import AVFoundation
import SwiftUI

struct PairPage: View {
	@Environment(Link.self) private var link
	/// One that came by a link from somewhere else. Then the person is asked first: any page can hold such a link.
	@Binding var offered: Invitation?
	@State private var allowed = AVCaptureDevice.authorizationStatus(for: .video) != .denied
	@State private var busy = false
	@State private var wrong: String?

	var body: some View {
		ZStack(alignment: .bottom) {
			RadialGradient(colors: [Color(0x3a3a40), Color(0x141416)], center: .init(x: 0.5, y: 0.32), startRadius: 10, endRadius: 460).ignoresSafeArea()
			Scanner { invite in if !busy, offered == nil { go(invite) } } denied: { allowed = false }.ignoresSafeArea()
			VStack(spacing: 0) {
				Spacer()
				ZStack { if busy { Avatar(colour: .ink, state: .hello, size: 92, inverted: true).environment(\.colorScheme, .light) } else { Corners() } }.frame(width: 270, height: 270)
				Spacer()
				words
			}
		}
		.sheet(item: $offered) { invite in Sure(invite: invite) { offered = nil; go(invite) } no: { offered = nil } }
	}
	private var words: some View {
		VStack(alignment: .leading, spacing: 0) {
			Text(busy ? Texts.connecting : Texts.scan).font(.of(26, weight: .bold)).tracking(-0.6)
			Text(allowed ? Texts.scanMore : Texts.noCamera).font(.of(16)).foregroundStyle(Color.mute).padding(.top, 8)
			if !allowed { Button(Texts.openSettings) { UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!) }.buttonStyle(Pill(strong: true)).padding(.top, 16) }
			HStack(alignment: .top, spacing: 14) {
				Image(systemName: wrong == nil && !link.removed ? "lock" : "exclamationmark.circle").font(.of(17)).padding(.top, 1)
				Text(wrong ?? (link.removed ? Texts.removed : Texts.safe)).font(.of(15)).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
			}
			.foregroundStyle(Color.ink2).padding(18).frame(maxWidth: .infinity, alignment: .leading).background(Color.soft, in: RoundedRectangle(cornerRadius: 20)).padding(.top, 24)
		}
		.padding(28).padding(.top, 4).frame(maxWidth: .infinity, alignment: .leading)
		.background { UnevenRoundedRectangle(topLeadingRadius: 38, topTrailingRadius: 38).fill(Color.ground).ignoresSafeArea() }
	}
	private func go(_ invite: Invitation) {
		busy = true; wrong = nil
		Task {
			defer { busy = false }
			do { try await link.pair(invite, name: UIDevice.current.name); UINotificationFeedbackGenerator().notificationOccurred(.success) } catch { wrong = LinkError.words(error) ?? Texts.cannotReach }
		}
	}
}

private struct Sure: View {
	let invite: Invitation, yes: () -> Void, no: () -> Void
	var body: some View {
		VStack(spacing: 0) {
			Avatar(state: .ask, size: 84).padding(.bottom, 18)
			Text(Texts.connectTo(invite.address.host() ?? "")).font(.of(22, weight: .bold)).multilineTextAlignment(.center)
			Text(Texts.connectMore).font(.of(15)).foregroundStyle(Color.mute).multilineTextAlignment(.center).padding(.top, 8).padding(.bottom, 24)
			HStack(spacing: 10) { Button(Texts.cancel, action: no).buttonStyle(Pill(wide: true)); Button(Texts.connect, action: yes).buttonStyle(Pill(strong: true, wide: true)) }
		}
		.padding(24).presentationDetents([.height(318)]).presentationDragIndicator(.visible).presentationCornerRadius(38).presentationBackground(Color.ground)
	}
}

/// Where to hold the code.
private struct Corners: View {
	var body: some View {
		ZStack { ForEach(0..<4, id: \.self) { i in
			Path { p in p.move(to: CGPoint(x: 0, y: 40)); p.addLine(to: CGPoint(x: 0, y: 20)); p.addQuadCurve(to: CGPoint(x: 20, y: 0), control: .zero); p.addLine(to: CGPoint(x: 40, y: 0)) }
				.stroke(.white, style: StrokeStyle(lineWidth: 4, lineCap: .round)).frame(width: 270, height: 270).rotationEffect(.degrees(Double(i) * 90))
		} }.accessibilityHidden(true)
	}
}

/// The camera, which looks for our own codes only. Where there is none, as in the simulator, nothing is seen.
private struct Scanner: UIViewRepresentable {
	let found: (Invitation) -> Void, denied: () -> Void
	final class Eye: UIView, AVCaptureMetadataOutputObjectsDelegate {
		let session = AVCaptureSession()
		var found: ((Invitation) -> Void)?
		override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
		func open() {
			guard let camera = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: camera), session.canAddInput(input) else { return }
			let output = AVCaptureMetadataOutput()
			session.addInput(input); guard session.canAddOutput(output) else { return }
			session.addOutput(output); output.setMetadataObjectsDelegate(self, queue: .main); output.metadataObjectTypes = [.qr]
			let layer = layer as! AVCaptureVideoPreviewLayer; layer.session = session; layer.videoGravity = .resizeAspectFill
			let s = session; DispatchQueue.global(qos: .userInitiated).async { s.startRunning() }
		}
		nonisolated func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
			guard let words = objects.lazy.compactMap({ ($0 as? AVMetadataMachineReadableCodeObject)?.stringValue }).first else { return }
			MainActor.assumeIsolated { if let link = URL(string: words), let invite = Invitation(link) { found?(invite) } }
		}
	}
	func makeUIView(context: Context) -> Eye {
		let eye = Eye(); eye.found = found
		Task { if AVCaptureDevice.default(for: .video) == nil { return }; if await AVCaptureDevice.requestAccess(for: .video) { eye.open() } else { denied() } }
		return eye
	}
	func updateUIView(_ eye: Eye, context: Context) { eye.found = found }
	static func dismantleUIView(_ eye: Eye, coordinator: ()) { let s = eye.session; DispatchQueue.global().async { s.stopRunning() } }
}

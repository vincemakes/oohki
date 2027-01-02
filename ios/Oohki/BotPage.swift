// One Bot: what it runs on, what it remembers, what it does on its own; and a new one.
import SwiftUI

struct BotID: Hashable { let id: String }

/// What is done at a set time, on a card and in the list.
protocol Often { var time: String { get }; var days: [String] { get }; var date: String? { get }; var until: String? { get }; /** Minutes from one look to the next, instead of a time. */ var every: Int? { get } }
extension Often {
	var every: Int? { nil }
	func rhythm(_ calendar: Calendar = .current) -> String {
		func on(_ day: String) -> String {
			let p = day.split(separator: "-").compactMap { Int($0) }
			guard p.count == 3, let d = calendar.date(from: DateComponents(year: p[0], month: p[1], day: p[2])) else { return day }
			return d.formatted(.dateTime.day().month(.abbreviated))
		}
		if let date { return Texts.once(on(date), time) }
		let week = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
		// Sunday is the first of the calendar's.
		let often = every.map(Texts.looks) ?? (days.isEmpty || days.count == 7 ? Texts.daily(time) : days == Array(week.prefix(5)) ? Texts.weekdays(time)
			: Texts.onDays(days.compactMap { week.firstIndex(of: $0) }.map { calendar.shortWeekdaySymbols[($0 + 1) % 7] }.joined(separator: ", "), time))
		return until.map { Texts.until(often, on($0)) } ?? often
	}
}

/// What is asked for when its page is opened. None of it comes by itself.
struct About: Decodable, Equatable {
	struct Fact: Decodable, Equatable, Identifiable { var n: Int; var quote: String; var note: String?; /// All Bots know it.
		var all: Bool?; var id: Int { n } }
	struct Time: Decodable, Equatable, Identifiable, Often {
		var id: Int; var title: String; var time: String; var days: [String]; var date: String?; var until: String?; var every: Int?; var next: Double?; var paused: Bool; /** Its command does not work just now. */ var blind: Bool?
		/// Once, and that is over.
		var isOver: Bool { paused && next == nil }
	}
	struct Provider: Decodable, Equatable { var source: String; var address: String?; var name: String; var models: [Offer] }
	struct Offer: Decodable, Equatable {
		var id: String; var name: String?; var efforts: [String]?
		/// What the plan comes with. It is another one's second name.
		static let usual = "default"
		var title: String { let name = name ?? id; return id == Offer.usual ? name == Offer.usual ? Texts.plan : Texts.asPlan(name) : name }
	}
	var kept: [Fact]; var times: [Time]; var providers: [Provider]

	func provider(of runs: Runs?) -> Provider? { providers.first { $0.source == runs?.source && $0.address == runs?.address } }
	func offer(of runs: Runs?) -> Offer? { provider(of: runs)?.models.first { $0.id == runs?.model } }
	func name(of runs: Runs) -> String { let its = offer(of: runs)?.name ?? runs.model; return its == Offer.usual ? Texts.plan : its }
	/// All that can be chosen, by where it comes from. The plan's own is there only while it is what holds.
	func choices(for text: String, now: Runs?) -> [Provider] {
		let words = text.lowercased().split(separator: " ")
		return providers.compactMap { p in
			var left = p; left.models = p.models.filter { m in (m.id != Offer.usual || provider(of: now) == p && now?.model == Offer.usual) && words.allSatisfy { "\(p.name) \(m.title) \(m.id)".lowercased().contains($0) } }
			return left.models.isEmpty ? nil : left
		}
	}
	/// Another model, as hard as before where it knows that.
	static func runs(_ p: Provider, _ m: Offer, as now: Runs?) -> Runs { Runs(source: p.source, address: p.address, model: m.id, effort: now?.effort.flatMap { (m.efforts ?? []).contains($0) ? $0 : nil }) }
}
extension Link {
	func about(_ bot: String) async throws(LinkError) -> About {
		let data = try await ask("about", ["bot": bot])
		guard let it = try? JSONDecoder().decode(About.self, from: data) else { throw .away }
		return it
	}
	/// Nil: what the others use.
	func run(_ bot: String, on runs: Runs?) async throws(LinkError) {
		struct Want: Encodable { var bot: String; var source: String; var address: String?; var model: String; var effort: String? }
		if let runs { try await ask("connect", Want(bot: bot, source: runs.source, address: runs.address, model: runs.model, effort: runs.effort)) } else { try await ask("share", ["bot": bot]) }
	}
}

struct BotPage: View {
	let id: String
	@Environment(Link.self) private var link
	@Environment(\.dismiss) private var dismiss
	@State private var about: About?
	@State private var all = false
	@State private var choosing = false
	@State private var wrong: String?
	/// What was asked for and is not heard of yet.
	@State private var wanted: Runs?
	@State private var busy = false

	var body: some View {
		let bot = link.known.bot(id)
		ScrollView { if let bot { parts(of: bot).padding(.horizontal, 20).padding(.bottom, 24) } }
			.scrollIndicators(.hidden).background(Color.ground).toolbar(.hidden, for: .navigationBar).fronts(covered: choosing)
			.head { HStack { RoundButton(icon: "chevron.left", name: Texts.back) { dismiss() }; Spacer() } }
			.foot { if let bot { foot(bot) } }
			.onChange(of: bot == nil) { _, gone in if gone { dismiss() } }
			.task(id: "\(link.state == .open) \(bot?.turns.last { !$0.isBusy }?.id ?? 0)") { if link.state == .open, let now = try? await link.about(id) { about = now } }
			.onChange(of: bot?.model) { wanted = nil }
			.sheet(isPresented: $choosing) { if let about, let bot { Models(about: about, now: bot.model, usual: link.known.model) { runs in choosing = false; choose(runs) } } }
			.alert(wrong ?? "", isPresented: Binding { wrong != nil } set: { if !$0 { wrong = nil } }) { Button("OK") {} }
	}
	private func choose(_ runs: Runs?) {
		guard runs != link.known.bot(id)?.model else { return }
		wanted = runs ?? link.known.model
		attempt { () throws(LinkError) in try await link.run(id, on: runs) }
	}
	/// `after`: as it is shown until it is so, and as it was when it was refused.
	private func attempt(as after: About? = nil, _ does: @escaping () async throws(LinkError) -> Void) {
		let before = about; busy = true
		if let after { about = after }
		Task {
			do { try await does(); if let now = try? await link.about(id) { about = now } } catch { about = before; wrong = LinkError.words(error) ?? Texts.gone }
			wanted = nil; busy = false
		}
	}

	@ViewBuilder private func parts(of bot: Bot) -> some View {
		let off = link.state != .open || busy, faint = link.state == .lost ? 0.45 : 1
		VStack(alignment: .leading, spacing: 12) {
			VStack(spacing: 4) {
				Avatar(colour: bot.colour, state: link.known.mood(bot, open: link.state != .lost).face, size: 112).padding(.bottom, 10)
				Text(bot.name).font(.of(28, weight: .bold)).tracking(-0.6).multilineTextAlignment(.center).accessibilityAddTraits(.isHeader)
				Text(under(bot)).font(.of(16)).foregroundStyle(Color.mute).multilineTextAlignment(.center)
			}.frame(maxWidth: .infinity).padding(.bottom, 14)
			if link.state == .lost { Away() }
			if let about {
				let now = wanted ?? bot.model ?? link.known.model, efforts = about.offer(of: now)?.efforts ?? []
				Panel {
					Opens(shade: .panel(18)) { choosing = true } words: { Line(Texts.model) { value(now.map { about.name(of: $0) } ?? Texts.none, icon: "chevron.right") } }.disabled(off || about.providers.isEmpty).opacity(faint)
					if let now, !efforts.isEmpty {
						Rule()
						Menu {
							Picker(Texts.effort, selection: Binding { now.effort ?? "" } set: { var runs = now; runs.effort = $0.isEmpty ? nil : $0; if runs != now { choose(runs) } }) { ForEach([""] + efforts, id: \.self) { Text(Texts.effort($0)) } }
						} label: { Line(Texts.effort) { value(Texts.effort(now.effort ?? ""), icon: "chevron.up.chevron.down") } }.disabled(off).opacity(faint)
					}
				}
				// The model that it was begun with, unless that one does not answer. Then the new one takes over at once.
				if bot.turns.contains(where: { $0.isBusy && $0.trying == nil }) { Text(Texts.later).font(.of(14)).foregroundStyle(Color.mute).padding(.horizontal, 18) }
				if !about.kept.isEmpty {
					title(Texts.remembers, about.kept.count)
					Panel {
						let few = 2, newest = Array(about.kept.sorted { $0.n > $1.n }), shown = all || newest.count <= few ? newest : Array(newest.prefix(few))
						ForEach(shown) { f in
							if f.id != shown.first?.id { Rule() }
							VStack(alignment: .leading, spacing: 3) { Text(f.quote).font(.of(16)); if let note = f.note { Text(note).font(.of(14)).foregroundStyle(Color.mute) }; if f.all == true { Text(Texts.forAll).font(.of(14)).foregroundStyle(Color.mute) } }.fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 14).textSelection(.enabled)
						}
						if shown.count < newest.count { Rule(); Button { withAnimation(.snappy) { all = true } } label: { Text(Texts.seeAll(newest.count)).font(.of(16)).foregroundStyle(Color.mute).frame(maxWidth: .infinity, minHeight: 50, alignment: .leading).contentShape(Rectangle()) }.buttonStyle(Press()) }
					}
				}
				if !about.times.isEmpty {
					title(Texts.onItsOwn)
					Panel { ForEach(about.times) { t in
						if t.id != about.times.first?.id { Rule() }
						Toggle(isOn: Binding { !t.paused } set: { on in
							struct Set: Encodable { var bot: String; var id: Int; var what: String }
							var after = about; if let i = after.times.firstIndex(where: { $0.id == t.id }) { after.times[i].paused = !on }
							attempt(as: after) { () throws(LinkError) in try await link.ask("time", Set(bot: id, id: t.id, what: on ? "on" : "pause")) }
						}) { VStack(alignment: .leading, spacing: 3) { Text(t.title).font(.of(16)); Text((t.blind == true && !t.paused ? "\(Texts.blind) \u{b7} " : "") + t.rhythm()).font(.of(14)).foregroundStyle(Color.mute) } }.toggleStyle(Switch()).padding(.vertical, 12).disabled(off || t.isOver).opacity(t.isOver ? 0.45 : faint)
					} }
				}
			}
		}
	}
	private func under(_ bot: Bot) -> String {
		let what = [bot.job == bot.name ? "" : bot.job, bot.does].filter { !$0.isEmpty }.first, team = link.known.led.first { $0.id == bot.team }.map(\.name).flatMap { $0.isEmpty ? nil : $0 }
		return bot.id == link.known.bots.first?.id ? Texts.oohkiDoes : [bot.isChief ? Texts.chief : what, team].compactMap { $0 }.joined(separator: " \u{b7} ")
	}
	private func value(_ text: String, icon: String) -> some View { HStack(spacing: 8) { Text(text).lineLimit(1).truncationMode(.middle); Image(systemName: icon).font(.of(12, weight: .semibold)) }.foregroundStyle(Color.mute) }
	private func title(_ text: String, _ n: Int? = nil) -> some View { HStack(spacing: 8) { Text(text).font(.of(16, weight: .semibold)); if let n { Text("\(n)").font(.of(15)).foregroundStyle(Color.mute) } }.padding(.horizontal, 6).padding(.top, 14).accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader) }

	private func foot(_ bot: Bot) -> some View {
		let lines = link.state == .lost ? [] : bot.turns.filter(\.isBusy).map(\.id)
		return HStack(spacing: 10) {
			// Only while there is something to stop.
			if !lines.isEmpty {
				Button { attempt { () throws(LinkError) in struct Stop: Encodable { var bot: String; var line: Int }; for l in lines { try await link.ask("stop", Stop(bot: bot.id, line: l)) } } } label: { Label(Texts.stop, systemImage: "stop.fill").font(.of(16, weight: .semibold)).imageScale(.small).foregroundStyle(Color.ink).padding(.horizontal, 22).frame(height: 54).lifted() }.buttonStyle(Press()).disabled(link.state != .open || busy)
			}
			Button { dismiss() } label: { Label(Texts.messageIt, systemImage: "bubble.left").font(.of(16, weight: .semibold)).foregroundStyle(Color.ground).frame(maxWidth: .infinity).frame(height: 54).background(Color.ink, in: Capsule()) }.buttonStyle(Press())
		}
		.animation(.snappy, value: lines.isEmpty).padding([.horizontal, .bottom], 16).padding(.top, 6)
	}
}

/// Lines that belong together, on a shade.
private struct Panel<Content: View>: View {
	@ViewBuilder let content: Content
	var body: some View { VStack(alignment: .leading, spacing: 0) { content }.foregroundStyle(Color.ink).padding(.horizontal, 18).background(Color.soft).clipShape(RoundedRectangle(cornerRadius: 24)) }
}
private struct Rule: View { var body: some View { Rectangle().fill(Color(0xe6e6e3, 0x303030)).frame(height: 1) } }
private struct Line<End: View>: View {
	let name: String
	@ViewBuilder let end: End
	init(_ name: String, @ViewBuilder end: () -> End) { self.name = name; self.end = end() }
	var body: some View { HStack(spacing: 14) { Text(name).foregroundStyle(Color.ink); Spacer(minLength: 0); end }.font(.of(16)).frame(minHeight: 54).contentShape(Rectangle()) }
}
/// Black when it is on. Only Bots have a colour.
private struct Switch: ToggleStyle {
	func makeBody(configuration: Configuration) -> some View {
		Button { configuration.isOn.toggle() } label: {
			HStack(spacing: 14) {
				configuration.label.frame(maxWidth: .infinity, alignment: .leading).multilineTextAlignment(.leading)
				Capsule().fill(configuration.isOn ? Color.ink : Color(0xcfcfcb, 0x4a4a4a)).frame(width: 50, height: 30)
					.overlay(alignment: configuration.isOn ? .trailing : .leading) { Circle().fill(configuration.isOn ? Color.ground : .white).padding(3) }.animation(.snappy(duration: 0.2), value: configuration.isOn)
			}.contentShape(Rectangle())
		}.buttonStyle(.plain).accessibilityRepresentation { Toggle(isOn: configuration.$isOn) { configuration.label } }
	}
}

/// All that is connected, by where it comes from. To connect more is for the computer.
private struct Models: View {
	let about: About, now: Runs?, usual: Runs?
	let pick: (Runs?) -> Void
	@Environment(\.dismiss) private var dismiss
	@State private var text = ""
	var body: some View {
		let many = about.providers.reduce(0) { $0 + $1.models.count } > 12, found = about.choices(for: text, now: now ?? usual)
		ScrollView {
			LazyVStack(alignment: .leading, spacing: 0) {
				if let usual, text.isEmpty { row(Texts.usual, more: about.name(of: usual), on: now == nil) { pick(nil) } }
				ForEach(found, id: \.self.key) { p in
					Text(p.name).font(.of(14, weight: .medium)).foregroundStyle(Color.mute).padding(.top, 20).padding(.bottom, 2).accessibilityAddTraits(.isHeader)
					ForEach(p.models, id: \.id) { m in row(m.title, on: now.map { about.provider(of: $0) == about.provider(of: Runs(source: p.source, address: p.address, model: m.id)) && $0.model == m.id } ?? false) { pick(About.runs(p, m, as: now ?? usual)) } }
				}
				if found.isEmpty { Text(Texts.foundNone).font(.of(16)).foregroundStyle(Color.mute).padding(.vertical, 24) }
				Text(Texts.moreModels).font(.of(14)).foregroundStyle(Color.mute).padding(.top, 22)
			}.padding(.horizontal, 20).padding(.bottom, 24)
		}
		.scrollDismissesKeyboard(.interactively).background(Color.ground)
		.safeAreaInset(edge: .top, spacing: 0) {
			VStack(spacing: 12) {
				HStack { Text(Texts.model).font(.of(24, weight: .bold)).tracking(-0.5).accessibilityAddTraits(.isHeader); Spacer(); RoundButton(icon: "xmark", name: Texts.close) { dismiss() } }
				if many { HStack(spacing: 10) { Image(systemName: "magnifyingglass").foregroundStyle(Color.mute); TextField(Texts.search, text: $text).autocorrectionDisabled().textInputAutocapitalization(.never) }.font(.of(16)).padding(.horizontal, 16).frame(height: 46).background(Color.soft, in: Capsule()) }
			}.padding(.horizontal, 20).padding(.top, 20).padding(.bottom, 8).background(Color.ground)
		}
		.presentationDetents([.medium, .large]).presentationDragIndicator(.hidden).presentationCornerRadius(32)
	}
	private func row(_ name: String, more: String? = nil, on: Bool, does: @escaping () -> Void) -> some View {
		Button(action: does) {
			HStack(spacing: 8) { Text(name).font(.of(17, weight: on ? .semibold : nil)); if let more { Text(more).font(.of(16)).foregroundStyle(Color.mute) }; Spacer(minLength: 8); if on { Image(systemName: "checkmark").font(.of(15, weight: .semibold)) } }
				.lineLimit(1).foregroundStyle(Color.ink).frame(minHeight: 50).contentShape(Rectangle())
		}.buttonStyle(Press()).accessibilityElement(children: .combine).accessibilityAddTraits(on ? .isSelected : [])
	}
}
private extension About.Provider { var key: String { "\(source) \(address ?? "")" } }

/// What the form is for: a new Bot of this team, a team with a chief of its own, or another look for a Bot there is.
enum Making: Hashable, Identifiable { case bot(String), team, change(Bot); var id: Self { self } }

/// A new Bot: what it is there for, in a word and in a sentence. Of a team: what that is for, and who leads it. All else they can be told.
struct Make: View {
	let what: Making
	let made: (String) -> Void
	@Environment(Link.self) private var link
	@Environment(\.dismiss) private var dismiss
	/// The job of a new Bot, the nickname of one there is, or the name of a team.
	@State private var name = ""
	@State private var does = ""
	@State private var chief: String?
	@State private var colour: Colour?
	@State private var busy = false
	@State private var wrong: String?
	@FocusState private var typing: Bool

	init(what: Making, made: @escaping (String) -> Void) {
		self.what = what; self.made = made
		if case .change(let bot) = what { _name = State(initialValue: bot.name == bot.job ? "" : bot.name); _does = State(initialValue: bot.does); _colour = State(initialValue: bot.colour) }
	}
	private var old: Bot? { if case .change(let bot) = what { bot } else { nil } }

	var body: some View {
		let known = link.known, isTeam = what == .team, leads = chief ?? Texts.chiefs.first { n in !known.bots.contains { $0.name == n } } ?? "", shade = colour ?? Colour.free(of: near.map(\.colour)), said = { (s: String) in !s.trimmingCharacters(in: .whitespaces).isEmpty }, ready = (old != nil || said(name)) && (!isTeam || said(leads)) && !busy && link.state == .open
		ScrollView {
			VStack(alignment: .leading, spacing: 18) {
				HStack { Text(title).font(.of(24, weight: .bold)).tracking(-0.5).accessibilityAddTraits(.isHeader); Spacer(); RoundButton(icon: "xmark", name: Texts.close) { dismiss() } }
				Avatar(colour: shade, state: .hello, size: 104).frame(maxWidth: .infinity).animation(.easeOut(duration: 0.2), value: shade)
				if link.state == .lost { Away() }
				if isTeam {
					field(Texts.teamFor) { TextField(Texts.teamHint, text: $name).focused($typing) }
					field(Texts.chiefName) { TextField("", text: Binding { leads } set: { chief = $0 }).focused($typing) }
				} else if let old {
					field(Texts.nickname) { TextField(old.job, text: $name).focused($typing) }
					// What a chief is there for is to lead.
					if !old.isChief { field(Texts.does) { TextField(Texts.doesHint, text: $does, axis: .vertical).lineLimit(2...5).focused($typing) } }
				} else {
					ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 8) { ForEach(Texts.ideas.filter { i in !known.bots.contains { $0.job == i.job } }, id: \.job) { i in
						Button { name = i.job; does = i.does; colour = i.colour; typing = false } label: { HStack(spacing: 8) { Avatar(colour: i.colour, size: 18); Text(i.job).font(.of(15, weight: .medium)) }.foregroundStyle(Color.ink).padding(.horizontal, 14).frame(height: 42).background(Color.soft, in: Capsule()).overlay { if name == i.job { Capsule().strokeBorder(Color.ink, lineWidth: 1.5) } } }.buttonStyle(Press()).accessibilityAddTraits(name == i.job ? .isSelected : [])
					} } }.scrollClipDisabled()
					field(Texts.job) { TextField(Texts.jobHint, text: $name).focused($typing) }
					field(Texts.does) { TextField(Texts.doesHint, text: $does, axis: .vertical).lineLimit(2...5).focused($typing) }
				}
				VStack(alignment: .leading, spacing: 10) {
					Text(Texts.colour).font(.of(14, weight: .medium)).foregroundStyle(Color.mute)
					HStack(spacing: 0) { ForEach(Colour.each, id: \.self) { c in
						Button { colour = c } label: { Circle().fill(c.body()).frame(width: 30, height: 30).padding(5).overlay { if c == shade { Circle().strokeBorder(Color.ink, lineWidth: 1.5) } }.frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }.buttonStyle(Press()).accessibilityLabel(Texts.name(of: c)).accessibilityAddTraits(c == shade ? .isSelected : [])
					} }
				}
				if old == nil { Text(isTeam ? Texts.newTeamMore : Texts.newBotMore).font(.of(14)).foregroundStyle(Color.mute) }
			}.padding(20)
		}
		.scrollIndicators(.hidden).scrollDismissesKeyboard(.interactively).background(Color.ground)
		.foot {
			VStack(spacing: 12) {
				// Beside the button, where the keyboard does not cover it.
				if let wrong { Text(wrong).font(.of(15, weight: .medium)).foregroundStyle(Color.ink).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true) }
				Button(old == nil ? Texts.create : Texts.save) { make(leads, shade) }.buttonStyle(Pill(strong: true, wide: true)).disabled(!ready).opacity(ready ? 1 : 0.35)
			}.padding([.horizontal, .bottom], 20).padding(.top, 8)
		}
		.presentationDetents([.large]).presentationDragIndicator(.hidden).presentationCornerRadius(32)
	}
	/// Oohki's own are in no team.
	private var title: String {
		if let old { return Texts.editing(old.name) }
		guard case .bot(let id) = what else { return Texts.newTeam }
		guard let team = link.known.led.first(where: { $0.id == id }) else { return Texts.newBot }
		return Texts.addTo(team.name.isEmpty ? link.known.members(of: id).first?.name ?? "" : team.name)
	}
	/// Beside whom it will stand.
	private var near: [Bot] { switch what { case .bot(let team): link.known.members(of: team); case .team: link.known.bots.filter(\.isChief); case .change: [] } }
	private func field(_ name: String, @ViewBuilder _ what: () -> some View) -> some View {
		VStack(alignment: .leading, spacing: 8) { Text(name).font(.of(14, weight: .medium)).foregroundStyle(Color.mute); what().font(.of(17)).padding(.horizontal, 16).padding(.vertical, 14).background(Color.soft, in: RoundedRectangle(cornerRadius: 18)) }
	}
	private func make(_ chief: String, _ colour: Colour) {
		struct NewBot: Encodable { var team: String; var name = ""; var job: String; var does: String; var colour: Colour }
		struct NewTeam: Encodable { var name: String; var chief: String; var colour: Colour }
		struct Now: Encodable { var id: String; var name: String; var does: String; var colour: Colour }
		struct Got: Decodable { var id: String }
		busy = true; wrong = nil
		Task {
			do throws(LinkError) {
				let data = switch what { case .bot(let team): try await link.ask("hire", NewBot(team: team, job: name, does: does, colour: colour)); case .team: try await link.ask("team", NewTeam(name: name, chief: chief, colour: colour)); case .change(let bot): try await link.ask("change", Now(id: bot.id, name: name, does: does, colour: colour)) }
				if let got = try? JSONDecoder().decode(Got.self, from: data) { made(got.id) } else { dismiss() }
			} catch { wrong = LinkError.words(error) ?? Texts.gone }
			busy = false
		}
	}
}

// Everybody one can talk to, Oohki first.
import SwiftUI

enum Place: Hashable { case bot(String), team(String) }

struct ChatPage: View {
	@Environment(Link.self) private var link
	let go: (Place) -> Void
	@AppStorage("seen") private var seen = Data()
	/// The teams of which more than the chief is seen.
	@AppStorage("teams shown") private var shown = ""
	/// They do not want to be asked here whether they are called. Under Now it still stands.
	@AppStorage("not called") private var later = false
	@State private var making: Making?
	/// The team that gets another name, and what is typed for it.
	@State private var naming: Team?
	@State private var name = ""
	@State private var wrong: String?

	var body: some View {
		let known = link.known
		ScrollView {
			LazyVStack(alignment: .leading, spacing: 0) {
				Text(Texts.chat).font(.of(34, weight: .bold)).tracking(-1).accessibilityAddTraits(.isHeader).padding(.top, 14).padding(.bottom, 10)
				if link.state == .lost { Away().padding(.vertical, 8).padding(.trailing, 10) } else if !later { NotCalled { withAnimation(.snappy) { later = true } }.padding(.vertical, 8).padding(.trailing, 10) }
				if let oohki = known.bots.first {
					let own = known.members(of: oohki.id).dropFirst()
					HStack(spacing: 2) {
						row(.bot(oohki.id)) { BotRow(bot: oohki, big: true, fresh: isFresh(oohki)) }
						more(oohki) { Button(Texts.newBot, systemImage: "person.badge.plus") { making = .bot(oohki.id) }; Button(Texts.newTeam, systemImage: "person.2.badge.plus") { making = .team } }
					}
					ForEach(own) { line($0, big: true) }
					if known.bots.count == 1, oohki.turns.isEmpty { Starts { go(.bot(oohki.id)); Drafts.put($0, in: .bot(oohki.id)) }.padding(.leading, 66).padding(.top, 8) }
				}
				if !known.led.isEmpty { Text(Texts.teams).font(.of(15, weight: .semibold)).foregroundStyle(Color.mute).padding(.top, 20).padding(.bottom, 2).accessibilityAddTraits(.isHeader) }
				ForEach(known.led) { group($0) }
			}
			.padding(.leading, 20).padding(.trailing, 10).padding(.bottom, 40)
		}
		.scrollIndicators(.hidden).background(Color.ground).clear().toolbar(.hidden, for: .navigationBar).fronts()
		.sheet(item: $making) { what in Make(what: what) { making = nil; go(.bot($0)) } }
		.alert(Texts.rename, isPresented: Binding { naming != nil } set: { if !$0 { naming = nil } }, presenting: naming) { team in
			TextField(Texts.teamHint, text: $name)
			Button(Texts.cancel, role: .cancel) {}
			Button(Texts.save) { let now = name; Task { do { _ = try await link.ask("nameTeam", ["team": team.id, "name": now]) } catch { wrong = LinkError.words(error) ?? Texts.gone } } }
		} message: { _ in Text(Texts.teamFor) }
		.alert(wrong ?? "", isPresented: Binding { wrong != nil } set: { if !$0 { wrong = nil } }) { Button("OK") {} }
	}
	/// A team is its chief, with whom one talks. Who else is in it is seen when one wants to; that one of them waits for the person, or is at work, always is.
	@ViewBuilder private func group(_ team: Team) -> some View {
		let known = link.known, open = shown.split(separator: " ").contains { $0 == team.id }, members = known.members(of: team.id), others = members.dropFirst()
		if let chief = members.first {
			let within = { (mood: Mood) in open ? nil : others.first { known.mood($0, open: link.state != .lost) == mood } }, waits = known.mood(chief, open: true) == .needsYou ? nil : within(.needsYou)
			HStack(spacing: 2) {
				row(.bot(waits?.id ?? chief.id)) { BotRow(bot: chief, big: true, team: team, folds: !others.isEmpty, waits: waits, works: within(.working), fresh: isFresh(chief) || !open && others.contains(where: isFresh)) }
					// It stands in the row and is pressed for itself.
					.overlayPreferenceValue(Behind.self) { at in
						if let at { GeometryReader { all in
							Button { withAnimation(.snappy) { shown = (shown.split(separator: " ").filter { $0 != team.id } + (open ? [] : [Substring(team.id)])).joined(separator: " ") } } label: {
								Image(systemName: "chevron.right").font(.of(12, weight: .semibold)).foregroundStyle(Color.mute).rotationEffect(.degrees(open ? 90 : 0)).frame(width: 44, height: 44).contentShape(Rectangle())
							}.buttonStyle(Press()).accessibilityLabel(Texts.inside(chief.name)).accessibilityValue("\(others.count)").accessibilityAddTraits(open ? .isSelected : []).position(x: all[at].midX, y: all[at].midY)
						} }
					}
				more(chief) { Button(Texts.addBot, systemImage: "plus") { making = .bot(team.id) }; change(chief); Button(Texts.rename, systemImage: "character.cursor.ibeam") { name = team.name; naming = team } }
			}
			if open, !others.isEmpty {
				VStack(alignment: .leading, spacing: 0) {
					// It ends where the others do, though nothing is pressed there.
					row(.team(team.id)) { TeamRow(team: team, members: members) }.padding(.trailing, link.state == .lost ? 0 : 46)
					ForEach(others) { line($0, big: false) }
				}.padding(.leading, 16)
			}
		}
	}
	private func line(_ bot: Bot, big: Bool) -> some View { HStack(spacing: 2) { row(.bot(bot.id)) { BotRow(bot: bot, big: big, fresh: isFresh(bot)) }; more(bot) { change(bot) } } }
	private func change(_ bot: Bot) -> some View { Button(Texts.edit, systemImage: "pencil") { making = .change(bot) } }
	/// What else one can do, at the end of a row. Nothing can be done while the computer is away.
	@ViewBuilder private func more(_ bot: Bot, @ViewBuilder _ ways: () -> some View) -> some View {
		if link.state != .lost { Menu(content: ways) { AtEnd { Image(systemName: "ellipsis").font(.of(17, weight: .semibold)).foregroundStyle(Color.mute) } }.accessibilityLabel(Texts.more(bot.name)) }
	}
	/// Its shade goes on under what stands at its end.
	private func row(_ to: Place, @ViewBuilder _ what: () -> some View) -> some View { let ends = link.state == .lost; return Opens(shade: .row(10, ends ? 10 : 46)) { go(to) } words: { what() }.padding(.trailing, ends ? 10 : 0) }
	private func isFresh(_ bot: Bot) -> Bool { let last = bot.turns.last { $0.state == "done" && !$0.reply.isEmpty }?.id ?? 0; return last > (Seen.all(seen)[bot.id] ?? .max) }
}
/// What stands at the end of a row and is pressed for itself.
private struct AtEnd<Content: View>: View { @ViewBuilder let content: Content; var body: some View { content.padding(.trailing, 14).frame(minWidth: 44, minHeight: 56, alignment: .trailing).contentShape(Rectangle()) } }

/// Where the arrow of a team stands: behind its name, however long that is.
private struct Behind: PreferenceKey { static var defaultValue: Anchor<CGRect>? { nil }; static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) { value = value ?? nextValue() } }

/// Up to which line something was read. What was there before this phone came is not new.
enum Seen {
	static func all(_ data: Data) -> [String: Int] { (try? JSONDecoder().decode([String: Int].self, from: data)) ?? [:] }
	static func note(_ bots: [Bot], open: String? = nil, in data: inout Data) {
		var now = all(data); let was = now
		for b in bots { let last = b.turns.last?.id ?? 0; if b.id == open || now[b.id] == nil { now[b.id] = last } }
		if now != was { data = (try? JSONEncoder().encode(now)) ?? data }
	}
}

struct Away: View {
	/// The notice that led here. Its words are known already, and the rest is not.
	var notice: Notice?
	@Environment(Link.self) private var link
	var body: some View {
		VStack(alignment: .leading, spacing: 14) {
			if let notice { Text(notice.body).font(.of(16)).lineLimit(8); Rectangle().fill(Color.line).frame(height: 1) }
			HStack(spacing: 16) {
				Image(systemName: "moon").font(.of(19)).foregroundStyle(Color.mute)
				VStack(alignment: .leading, spacing: 3) { Text(Texts.away).font(.of(16, weight: .semibold)); Text(notice == nil ? Texts.awayMore : Texts.reach).font(.of(14)).foregroundStyle(Color.mute); if let at = link.heard { Text(Texts.lastSeen(When.heading(at))).font(.of(14)).foregroundStyle(Color.mute) } }
				Spacer(minLength: 0)
			}
		}
		.padding(18).background(Color.soft, in: RoundedRectangle(cornerRadius: 24)).accessibilityElement(children: .combine)
	}
}

private struct BotRow: View {
	let bot: Bot
	var big = false
	/// That it leads.
	var team: Team?
	/// That there is somebody in it to be seen.
	var folds = false
	/// Somebody in there who waits for them, or is at work, and is not seen here.
	var waits: Bot?
	var works: Bot?
	let fresh: Bool
	@Environment(Link.self) private var link
	var body: some View {
		let known = link.known, mood = known.mood(bot, open: link.state != .lost), late = link.unsent.contains { $0.to == .bot(bot.id) }
		Row(at: team == nil && !late ? bot.turns.last?.at : nil) {
			Avatar(colour: bot.colour, state: mood.face, size: big ? 46 : 38)
		} title: {
			let what = team?.name ?? (bot.id == bot.team ? nil : [bot.job, bot.does].first { !$0.isEmpty && $0 != bot.name && $0.count <= 28 }) ?? ""
			// Beside a long name there is room for a letter or two of it. Then it is left out.
			ViewThatFits(in: .horizontal) { if !what.isEmpty { named(what) }; named() }.layoutPriority(1)
		} news: { waits.map { "\($0.name): \(known.news($0))" } ?? known.news(bot) } asks: { !known.questions(for: bot).isEmpty } end: {
			if let who = waits ?? (mood == .needsYou ? bot : nil) { NeedsYou(colour: who.colour) } else if let who = mood == .working ? bot : works { Breath(colour: who.colour) } else if late { Image(systemName: "clock").font(.of(13)).foregroundStyle(Color.mute).accessibilityLabel(Texts.late) } else if fresh { Circle().fill(bot.colour.body()).frame(width: 7, height: 7).accessibilityElement().accessibilityLabel(Texts.fresh) }
		}
	}
}
private extension BotRow {
	func named(_ what: String? = nil) -> some View {
		HStack(spacing: 7) {
			Text(bot.name).font(.of(17, weight: .semibold)).layoutPriority(1)
			if let what { Text(what).font(.of(15)).foregroundStyle(Color.mute).frame(idealWidth: 44) }
			if folds { Color.clear.frame(width: 14, height: 14).anchorPreference(key: Behind.self, value: .bounds) { $0 } }
		}
	}
}
private struct TeamRow: View {
	let team: Team, members: [Bot]
	@Environment(Link.self) private var link
	var body: some View {
		Row(at: team.chat.posts.last?.at) { Faces(bots: members) } title: { Text(Texts.everyone).font(.of(17, weight: .semibold)) } news: { link.known.news(team) } end: { if link.state != .lost, let who = link.known.asking(in: team) { NeedsYou(colour: who.colour) } }
	}
}
/// The time stands beside the name, and what there is to say to them beside the words: neither takes room from the other.
private struct Row<Face: View, Title: View, End: View>: View {
	let at: Double?
	@ViewBuilder let face: Face
	@ViewBuilder let title: Title
	let news: () -> String
	/// They are asked something: that is no news like the others.
	var asks: () -> Bool = { false }
	@ViewBuilder let end: End
	var body: some View {
		HStack(spacing: 14) {
			face.frame(width: 52)
			VStack(alignment: .leading, spacing: 2) {
				HStack(spacing: 7) { title; Spacer(minLength: 4); if let at { Text(When.brief(at)).font(.of(14)).foregroundStyle(Color.mute).fixedSize() } }.lineLimit(1)
				HStack(spacing: 7) { Text(news()).font(.of(15, weight: asks() ? .medium : nil)).foregroundStyle(asks() ? Color.ink : .mute).lineLimit(1); Spacer(minLength: 4); end }.frame(minHeight: 26)
			}
		}
		.frame(minHeight: 66).foregroundStyle(Color.ink).contentShape(Rectangle()).accessibilityElement(children: .combine)
	}
}
struct Faces: View {
	let bots: [Bot]
	var body: some View {
		let four = Array(bots.prefix(4))
		Grid(horizontalSpacing: 0, verticalSpacing: 3) { ForEach(0..<2, id: \.self) { r in GridRow { ForEach(four.dropFirst(r * 2).prefix(2)) { Avatar(colour: $0.colour, size: 21) } } } }.accessibilityHidden(true)
	}
}

struct Starts: View {
	let take: (String) -> Void
	var body: some View {
		VStack(alignment: .leading, spacing: 9) { ForEach(Texts.starts, id: \.self) { s in Button { take(s) } label: { Text(s).font(.of(16)).foregroundStyle(Color.ink).multilineTextAlignment(.leading).padding(.horizontal, 18).padding(.vertical, 8).frame(minHeight: 44).background(Color.soft, in: RoundedRectangle(cornerRadius: 22)) }.buttonStyle(Press()) } }
	}
}

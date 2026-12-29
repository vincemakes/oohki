// Everybody one can talk to, Oohki first.
import SwiftUI

enum Place: Hashable { case bot(String), team(String) }

struct ChatPage: View {
	@Environment(Link.self) private var link
	let go: (Place) -> Void
	@AppStorage("seen") private var seen = Data()
	@State private var hires = false

	var body: some View {
		let known = link.known, alone = known.bots.count < 2
		ScrollView {
			LazyVStack(alignment: .leading, spacing: 0) {
				HStack { Text(Texts.chat).font(.of(34, weight: .bold)).tracking(-1).accessibilityAddTraits(.isHeader); Spacer(); if link.state != .lost, !known.teams.isEmpty { RoundButton(icon: "plus", name: Texts.newBot) { hires = true } } }.padding(.top, 14).padding(.bottom, 10)
				if link.state == .lost { Away().padding(.vertical, 8) }
				ForEach(known.teams) { team in
					let members = known.members(of: team.id), busy = members.count { known.mood($0, open: link.state != .lost) == .working }
					if !alone {
						HStack(spacing: 8) { Text(known.name(of: team)).font(.of(15, weight: .semibold)); if busy > 0 { Text(Texts.atWork(busy)).font(.of(15)).foregroundStyle(Color.mute) } }
							.padding(.top, team.id == known.teams.first?.id ? 8 : 24).padding(.bottom, 4).accessibilityAddTraits(.isHeader)
					}
					ForEach(members) { bot in
						row(.bot(bot.id)) { BotRow(bot: bot, chief: bot.isChief && !alone, fresh: isFresh(bot)) }
						if bot.isChief, members.count > 1 { row(.team(team.id)) { TeamRow(team: team, members: members) } }
					}
				}
				if alone, let chief = known.bots.first, chief.turns.isEmpty { Starts { go(.bot(chief.id)); Drafts.put($0, in: .bot(chief.id)) }.padding(.leading, 66).padding(.top, 8) }
			}
			.padding(.horizontal, 20).padding(.bottom, 40)
		}
		.scrollIndicators(.hidden).background(Color.ground).toolbar(.hidden, for: .navigationBar)
		.sheet(isPresented: $hires) { Hire { hires = false; go(.bot($0)) } }
	}
	private func row(_ to: Place, @ViewBuilder _ what: () -> some View) -> some View { NavigationLink(value: to, label: what).buttonStyle(Press()) }
	private func isFresh(_ bot: Bot) -> Bool { let last = bot.turns.last { $0.state == "done" && !$0.reply.isEmpty }?.id ?? 0; return last > (Seen.all(seen)[bot.id] ?? .max) }
}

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
	@Environment(Link.self) private var link
	var body: some View {
		HStack(spacing: 16) {
			Image(systemName: "moon").font(.of(19)).foregroundStyle(Color.mute)
			VStack(alignment: .leading, spacing: 3) { Text(Texts.away).font(.of(16, weight: .semibold)); Text(Texts.awayMore).font(.of(14)).foregroundStyle(Color.mute); if let at = link.heard { Text(Texts.lastSeen(When.heading(at))).font(.of(14)).foregroundStyle(Color.mute) } }
			Spacer(minLength: 0)
		}
		.padding(18).background(Color.soft, in: RoundedRectangle(cornerRadius: 24)).accessibilityElement(children: .combine)
	}
}

private struct BotRow: View {
	let bot: Bot, chief: Bool, fresh: Bool
	@Environment(Link.self) private var link
	var body: some View {
		let known = link.known, mood = known.mood(bot, open: link.state != .lost), waiting = link.unsent.contains { $0.to == .bot(bot.id) }
		Row {
			Avatar(colour: bot.colour, state: mood.face, size: 44)
		} title: {
			Text(bot.name).font(.of(17, weight: .semibold))
			if !chief, let what = [bot.job, bot.does].first(where: { !$0.isEmpty && $0 != bot.name && $0.count <= 28 }) { Text(what).font(.of(15)).foregroundStyle(Color.mute) }
		} news: { known.news(bot) } asks: { !known.questions(for: bot).isEmpty } end: {
			switch mood {
			case .needsYou: NeedsYou(colour: bot.colour)
			case .working: Dots(colour: bot.colour)
			default:
				VStack(alignment: .trailing, spacing: 7) {
					if waiting { Image(systemName: "clock").font(.of(13)).foregroundStyle(Color.mute).accessibilityLabel(Texts.late) } else if let at = bot.turns.last?.at { Text(When.brief(at)).font(.of(14)).foregroundStyle(Color.mute) }
					if fresh { Circle().fill(bot.colour.body()).frame(width: 9, height: 9) }
				}
			}
		}
	}
}
private struct TeamRow: View {
	let team: Team, members: [Bot]
	@Environment(Link.self) private var link
	var body: some View {
		Row { Faces(bots: members) } title: { Text(Texts.everyone).font(.of(17, weight: .semibold)) } news: { link.known.news(team) } end: { if link.state != .lost, let who = link.known.asking(in: team) { NeedsYou(colour: who.colour) } else if let at = team.chat.posts.last?.at { Text(When.brief(at)).font(.of(14)).foregroundStyle(Color.mute) } }
	}
}
private struct Row<Face: View, Title: View, End: View>: View {
	@ViewBuilder let face: Face
	@ViewBuilder let title: Title
	let news: () -> String
	/// They are asked something: that is no news like the others.
	var asks: () -> Bool = { false }
	@ViewBuilder let end: End
	var body: some View {
		HStack(spacing: 14) {
			face.frame(width: 52)
			VStack(alignment: .leading, spacing: 3) { HStack(spacing: 7) { title }.lineLimit(1); Text(news()).font(.of(15, weight: asks() ? .medium : nil)).foregroundStyle(asks() ? Color.ink : .mute).lineLimit(1) }
			Spacer(minLength: 6)
			end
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
		VStack(alignment: .leading, spacing: 9) { ForEach(Texts.starts, id: \.self) { s in Button { take(s) } label: { Text(s).font(.of(16)).foregroundStyle(Color.ink).padding(.horizontal, 18).frame(height: 42).background(Color.soft, in: Capsule()) }.buttonStyle(Press()) } }
	}
}

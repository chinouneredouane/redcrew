import SwiftUI

struct BriefingsListView: View {
    @Environment(RosterStore.self) private var store
    @Environment(AppSettings.self) private var settings
    @State private var archive = BriefingArchive.shared

    var body: some View {
        NavigationStack {
            List {
                Section("Upcoming flights") {
                    let legs = store.upcomingLegs()
                    if legs.isEmpty {
                        Text("No flights in the next 7 days").foregroundStyle(.secondary)
                    }
                    ForEach(legs) { item in
                        NavigationLink { BriefingView(leg: item.leg) } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(item.leg.flightNumber)  \(item.leg.routeText)").font(.subheadline.weight(.semibold))
                                Text("\(Fmt.longDay(item.duty.day)) · \(Fmt.time(item.leg.departure, utc: settings.useUTC))")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                if !archive.items.isEmpty {
                    Section("Archive") {
                        ForEach(archive.items) { b in
                            NavigationLink { BriefingDocument(briefing: b) } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("\(b.flightNumber)  \(b.route)").font(.subheadline)
                                    Text("Generated \(Fmt.relative(b.createdAt))").font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                        .onDelete { archive.delete(at: $0) }
                    }
                }
            }
            .navigationTitle("Briefings")
        }
    }
}

/// Generates (or regenerates) a briefing for a leg, then shows it.
struct BriefingView: View {
    let leg: FlightLeg
    @Environment(AppSettings.self) private var settings
    @State private var briefing: Briefing?

    var body: some View {
        Group {
            if let briefing {
                BriefingDocument(briefing: briefing)
            } else {
                VStack(spacing: 14) {
                    ProgressView()
                    Text("Reading METAR, TAF and NOTAMs…").font(.callout).foregroundStyle(.secondary)
                }
            }
        }
        .task(id: settings.hiddenNotamCategories) {
            let b = await BriefingService.makeBriefing(leg: leg, hidden: settings.hiddenNotamCategories)
            BriefingArchive.shared.save(b)
            withAnimation { briefing = b }
        }
    }
}

struct BriefingDocument: View {
    let briefing: Briefing
    @State private var speech = SpeechReader()
    @State private var showFilters = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 10) {
                    Label("AI SUMMARY", systemImage: "sparkles").font(.caption.weight(.bold)).opacity(0.85)
                    Text(briefing.summary).font(.title3.weight(.semibold))
                    Text("\(briefing.flightNumber) · \(briefing.route) · \(Fmt.longDay(briefing.departure))")
                        .font(.caption).opacity(0.8)
                }
                .foregroundStyle(.white)
                .padding(18)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.horizon, in: RoundedRectangle(cornerRadius: 20, style: .continuous))

                ForEach(briefing.sections, id: \.title) { section in
                    Card {
                        VStack(alignment: .leading, spacing: 6) {
                            Label(section.title, systemImage: section.symbol).font(.headline)
                            Text(section.body).font(.callout)
                        }
                    }
                }

                HStack {
                    Text("NOTAMs").font(.headline)
                    Spacer()
                    Button { showFilters = true } label: {
                        Label("Filter", systemImage: "line.3.horizontal.decrease.circle")
                    }
                }
                .padding(.top, 4)

                ForEach(briefing.notams) { n in
                    Card {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Label(n.category.rawValue, systemImage: n.category.symbol).font(.caption.weight(.semibold))
                                Spacer()
                                if n.isCritical { Pill(text: "CRITICAL", color: .red) }
                                Text("\(AirportDB.iata(n.icao)) · \(n.id)").font(.caption2).foregroundStyle(.secondary)
                            }
                            Text(n.text).font(.system(.footnote, design: .monospaced))
                        }
                    }
                }
            }
            .padding()
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Briefing")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { speech.toggle(briefing.spokenText) } label: {
                    Image(systemName: speech.isSpeaking ? "stop.circle.fill" : "speaker.wave.2.circle")
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                ShareLink(item: briefing.spokenText) { Image(systemName: "square.and.arrow.up") }
            }
        }
        .sheet(isPresented: $showFilters) { NavigationStack { NotamFilterView() }.presentationDetents([.medium, .large]) }
    }
}

struct NotamFilterView: View {
    @Environment(AppSettings.self) private var settings

    var body: some View {
        List {
            Section {
                ForEach(NOTAM.Category.allCases, id: \.self) { cat in
                    Toggle(isOn: Binding(
                        get: { !settings.hiddenNotamCategories.contains(cat.rawValue) },
                        set: { show in
                            if show { settings.hiddenNotamCategories.remove(cat.rawValue) }
                            else { settings.hiddenNotamCategories.insert(cat.rawValue) }
                        })) {
                        Label(cat.rawValue, systemImage: cat.symbol)
                    }
                }
            } footer: {
                Text("Hidden categories are left out of new briefings.")
            }
        }
        .navigationTitle("Show NOTAMs")
        .navigationBarTitleDisplayMode(.inline)
    }
}

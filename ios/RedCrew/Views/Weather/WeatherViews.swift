import SwiftUI

struct WeatherListView: View {
    @Environment(RosterStore.self) private var store
    @AppStorage("wx.favorites") private var favoritesRaw = "EGLL,KJFK"
    @State private var stations: [StationWeather] = []
    @State private var query = ""
    @State private var isLoading = false

    private var favorites: [String] { favoritesRaw.split(separator: ",").map(String.init).filter { !$0.isEmpty } }
    private var allICAOs: [String] {
        var list = store.airportsOfInterest
        for f in favorites where !list.contains(f) { list.append(f) }
        return list
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    if stations.contains(where: \.isSample) {
                        Label("Offline – showing sample data", systemImage: "wifi.slash")
                            .font(.caption).foregroundStyle(.orange)
                    }
                    sectionTitle("Your next 7 days")
                    ForEach(stations.filter { store.airportsOfInterest.contains($0.icao) }) { row($0) }
                    let favs = stations.filter { !store.airportsOfInterest.contains($0.icao) }
                    if !favs.isEmpty {
                        sectionTitle("Favourites")
                        ForEach(favs) { station in
                            row(station).contextMenu {
                                Button("Remove", systemImage: "trash", role: .destructive) { remove(station.icao) }
                            }
                        }
                    }
                }
                .padding()
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Weather")
            .navigationDestination(for: String.self) { StationDetailView(icao: $0) }
            .searchable(text: $query, prompt: "Add airport (ICAO, e.g. LFPG)")
            .textInputAutocapitalization(.characters)
            .onSubmit(of: .search) { add(query) }
            .refreshable { await load(force: true) }
            .overlay { if isLoading && stations.isEmpty { ProgressView() } }
            .task(id: allICAOs) { await load() }
        }
    }

    private func sectionTitle(_ s: String) -> some View {
        Text(s).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary).padding(.top, 6)
    }

    private func row(_ s: StationWeather) -> some View {
        NavigationLink(value: s.icao) { StationCard(station: s) }.buttonStyle(.plain)
    }

    private func load(force: Bool = false) async {
        isLoading = true
        stations = await WeatherService.shared.weather(for: allICAOs, force: force)
        isLoading = false
    }

    private func add(_ code: String) {
        let icao = code.trimmingCharacters(in: .whitespaces).uppercased()
        guard icao.count == 4, icao.allSatisfy(\.isLetter), !favorites.contains(icao) else { return }
        favoritesRaw = (favorites + [icao]).joined(separator: ",")
        query = ""
    }

    private func remove(_ icao: String) {
        favoritesRaw = favorites.filter { $0 != icao }.joined(separator: ",")
    }
}

struct StationCard: View {
    let station: StationWeather

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .firstTextBaseline) {
                    Text(station.icao).font(.system(.title3, design: .rounded, weight: .bold))
                    Text(AirportDB.airport(station.icao)?.city ?? station.metar?.stationName ?? "")
                        .font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                    Spacer()
                    let cat = station.metar?.category ?? .unknown
                    Pill(text: cat.rawValue, color: cat.color)
                }
                if let m = station.metar {
                    HStack(spacing: 16) {
                        WxValue(symbol: "wind", text: m.decoded.windText)
                        WxValue(symbol: "eye", text: m.decoded.visibilityText)
                        WxValue(symbol: "cloud", text: m.decoded.ceilingText)
                        if let t = m.decoded.temperatureC { WxValue(symbol: "thermometer.medium", text: "\(t)°") }
                    }
                    Text(m.raw)
                        .font(.system(.caption, design: .monospaced))
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                } else {
                    Text("No METAR available").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}

private struct WxValue: View {
    let symbol: String
    let text: String
    var body: some View {
        Label(text, systemImage: symbol).font(.caption.weight(.medium)).labelStyle(.titleAndIcon)
    }
}

struct StationDetailView: View {
    let icao: String
    @State private var station: StationWeather?

    var body: some View {
        List {
            if let s = station {
                if let m = s.metar {
                    Section {
                        HStack {
                            Text("Flight category")
                            Spacer()
                            Pill(text: m.category.rawValue, color: m.category.color)
                        }
                        LabeledContent("Wind", value: m.decoded.windText)
                        LabeledContent("Visibility", value: m.decoded.visibilityText)
                        LabeledContent("Ceiling", value: m.decoded.ceilingText)
                        if !m.decoded.clouds.isEmpty {
                            LabeledContent("Clouds", value: m.decoded.clouds.joined(separator: ", "))
                        }
                        if let t = m.decoded.temperatureC, let dp = m.decoded.dewpointC {
                            LabeledContent("Temp / Dewpoint", value: "\(t)° / \(dp)°")
                        }
                        if let q = m.decoded.qnh { LabeledContent("QNH", value: q) }
                        if let obs = m.observed { LabeledContent("Observed", value: Fmt.relative(obs)) }
                    } header: { Text("Decoded") }

                    Section("METAR") { RawText(m.raw) }
                }
                if let t = s.taf {
                    Section("TAF") {
                        ForEach(t.formattedLines, id: \.self) { RawText($0) }
                    }
                }
                Section {
                    Text("VFR > 3000 ft & > 5 SM · MVFR 1000–3000 ft or 3–5 SM · IFR 500–999 ft or 1–3 SM · LIFR < 500 ft or < 1 SM")
                        .font(.caption2).foregroundStyle(.secondary)
                }
            }
        }
        .overlay { if station == nil { ProgressView() } }
        .navigationTitle(AirportDB.airport(icao).map { "\($0.iata) · \($0.city)" } ?? icao)
        .navigationBarTitleDisplayMode(.inline)
        .task { station = await WeatherService.shared.weather(for: [icao]).first }
        .refreshable { station = await WeatherService.shared.weather(for: [icao], force: true).first }
    }
}

private struct RawText: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text).font(.system(.footnote, design: .monospaced)).textSelection(.enabled)
    }
}

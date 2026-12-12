import SwiftUI

struct LegDetailView: View {
    let leg: FlightLeg
    @Environment(AppSettings.self) private var settings
    @State private var weather: [StationWeather] = []

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                LegCard(leg: leg)

                HStack(spacing: 10) {
                    NavigationLink { FlightTrackView(leg: leg) } label: {
                        ActionTile(title: "Live track", symbol: "dot.radiowaves.up.forward")
                    }
                    NavigationLink { BriefingView(leg: leg) } label: {
                        ActionTile(title: "AI briefing", symbol: "sparkles")
                    }
                }
                .buttonStyle(.plain)

                Card {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Schedule").font(.headline)
                        LabeledContent("Off-blocks", value: Fmt.time(leg.departure, utc: settings.useUTC))
                        LabeledContent("On-blocks", value: Fmt.time(leg.arrival, utc: settings.useUTC))
                        LabeledContent("Block time", value: Fmt.duration(leg.blockTime))
                        LabeledContent("Distance", value: "\(Int(AirportDB.distanceKm(leg.from, leg.to) / 1.852)) nm")
                    }
                    .font(.subheadline)
                }

                ForEach(weather) { station in
                    NavigationLink { StationDetailView(icao: station.icao) } label: {
                        StationCard(station: station)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(leg.flightNumber)
        .navigationBarTitleDisplayMode(.inline)
        .task { weather = await WeatherService.shared.weather(for: [leg.from, leg.to]) }
    }
}

struct ActionTile: View {
    let title: String
    let symbol: String
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: symbol).font(.title2).foregroundStyle(Color.accentColor)
            Text(title).font(.subheadline.weight(.semibold))
        }
        .frame(maxWidth: .infinity, minHeight: 84)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Theme.corner))
    }
}

import SwiftUI
import UIKit

/// Overview of a whole trip: every day, every sector, crew, hotels and actions.
struct PairingDetailView: View {
    let duty: Duty
    @Environment(RosterStore.self) private var store
    @Environment(AppSettings.self) private var settings
    @State private var showCheckIn = false

    private var days: [Duty] {
        guard let code = duty.pairingCode else { return [duty] }
        let p = store.pairing(code)
        return p.isEmpty ? [duty] : p
    }
    /// Latest copy of the tapped duty (check-in state may have changed).
    private var current: Duty { store.duties.first { $0.id == duty.id } ?? duty }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                header
                checkInCard
                ForEach(days) { day in
                    DaySection(day: day, isSelected: day.id == duty.id)
                }
                CrewSection(crew: duty.crew)
            }
            .padding()
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(duty.pairingCode ?? "Duty")
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: FlightLeg.self) { LegDetailView(leg: $0) }
        .navigationDestination(for: CrewMember.self) { ColleagueScheduleView(member: $0) }
        .confirmationDialog("Check in for \(Fmt.longDay(current.day))?", isPresented: $showCheckIn, titleVisibility: .visible) {
            Button("Check in") {
                store.checkIn(current.id)
                UINotificationFeedbackGenerator().notificationOccurred(.success)
            }
        } message: {
            Text("This confirms to Crew Control that you are fit for duty and reporting as rostered.")
        }
    }

    private var header: some View {
        let block = days.reduce(0) { $0 + $1.blockTime }
        let sectors = days.reduce(0) { $0 + $1.legs.count }
        let legs = days.flatMap(\.legs)
        let stops = (legs.first.map { [$0.from] } ?? []) + legs.map(\.to)
        let route = stops.map { AirportDB.iata($0) }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 12) {
            Text(route).font(.headline).foregroundStyle(.white)
            HStack {
                StatTile(value: "\(days.count)", label: days.count == 1 ? "Day" : "Days")
                StatTile(value: "\(sectors)", label: "Sectors")
                StatTile(value: Fmt.duration(block), label: "Block")
                StatTile(value: Fmt.duration((days.last?.end ?? .now).timeIntervalSince(days.first?.start ?? .now)),
                         label: "Away")
            }
            .foregroundStyle(.white)
        }
        .environment(\.colorScheme, .dark)
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.horizon, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    @ViewBuilder
    private var checkInCard: some View {
        if let report = current.reportTime, current.end > .now {
            Card {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(current.checkedIn ? "Checked in" : "Report \(Fmt.time(report, utc: settings.useUTC))")
                            .font(.headline)
                        Text(current.checkedIn ? "Have a great flight." : "Check-in opens 2 h before report.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    if current.checkedIn {
                        Image(systemName: "checkmark.seal.fill").font(.title).foregroundStyle(.green)
                    } else {
                        // For training purposes check-in is always enabled.
                        Button("Check in") { showCheckIn = true }
                            .buttonStyle(.borderedProminent)
                    }
                }
            }
        }
    }
}

private struct DaySection: View {
    let day: Duty
    let isSelected: Bool
    @Environment(AppSettings.self) private var settings

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Day \(day.pairingDay ?? 1) · \(Fmt.longDay(day.day))").font(.subheadline.weight(.semibold))
                Spacer()
                if let r = day.reportTime { Text("Report \(Fmt.time(r, utc: settings.useUTC))").font(.caption) }
            }
            .foregroundStyle(isSelected ? Color.accentColor : .secondary)

            ForEach(day.legs) { leg in
                NavigationLink(value: leg) { LegCard(leg: leg) }.buttonStyle(.plain)
            }

            if let hotel = day.hotel {
                Label(hotel, systemImage: "bed.double")
                    .font(.footnote).foregroundStyle(.secondary)
                    .padding(.horizontal, 4)
            }
        }
    }
}

struct LegCard: View {
    let leg: FlightLeg
    @Environment(AppSettings.self) private var settings

    var body: some View {
        Card {
            VStack(spacing: 12) {
                HStack {
                    Text(leg.flightNumber).font(.subheadline.weight(.bold))
                    if leg.isDeadhead { Pill(text: "DHD", color: .orange) }
                    Spacer()
                    Text("\(leg.aircraftType) · \(leg.registration)").font(.caption).foregroundStyle(.secondary)
                    Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
                }
                HStack {
                    AirportCode(icao: leg.from, time: Fmt.time(leg.departure, utc: settings.useUTC))
                    Spacer()
                    VStack(spacing: 2) {
                        Image(systemName: "airplane").foregroundStyle(Color.accentColor)
                        Text(Fmt.duration(leg.blockTime)).font(.caption2.monospacedDigit()).foregroundStyle(.secondary)
                    }
                    Spacer()
                    AirportCode(icao: leg.to, time: Fmt.time(leg.arrival, utc: settings.useUTC), alignment: .trailing)
                }
            }
        }
    }
}

private struct CrewSection: View {
    let crew: [CrewMember]
    var body: some View {
        if !crew.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text("Crew").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
                VStack(spacing: 0) {
                    ForEach(crew) { member in
                        NavigationLink(value: member) {
                            HStack(spacing: 12) {
                                Text(initials(member.name))
                                    .font(.caption.weight(.bold))
                                    .frame(width: 36, height: 36)
                                    .background((member.role.isFlightDeck ? Color.accentColor : .purple).opacity(0.15),
                                                in: Circle())
                                VStack(alignment: .leading) {
                                    Text(member.name).font(.subheadline)
                                    Text("\(member.role.title) · #\(member.id)").font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: "calendar").foregroundStyle(.secondary)
                            }
                            .padding(12)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        if member.id != crew.last?.id { Divider().padding(.leading, 60) }
                    }
                }
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Theme.corner))
            }
        }
    }

    private func initials(_ name: String) -> String {
        name.split(separator: " ").compactMap(\.first).map { String($0) }.joined()
    }
}

/// Shows a colleague's (mock) roster for the current month.
struct ColleagueScheduleView: View {
    let member: CrewMember
    @Environment(RosterStore.self) private var store
    @State private var duties: [Duty] = []

    var body: some View {
        List {
            Section {
                LabeledContent("Role", value: member.role.title)
                LabeledContent("Staff no.", value: member.id)
            }
            Section("Next 14 days") {
                ForEach(duties) { duty in DutyRow(duty: duty).listRowInsets(.init(top: 4, leading: 8, bottom: 4, trailing: 8)) }
            }
        }
        .navigationTitle(member.name)
        .navigationBarTitleDisplayMode(.inline)
        .overlay { if duties.isEmpty { ProgressView() } }
        .task {
            let all = (try? await store.provider.fetchRoster(for: member.id)) ?? []
            let today = Fmt.utcCal.startOfDay(for: .now)
            duties = Array(all.filter { $0.day >= today }.prefix(14))
        }
    }
}

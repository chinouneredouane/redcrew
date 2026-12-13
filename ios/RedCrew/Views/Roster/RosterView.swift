import SwiftUI

struct RosterView: View {
    @Environment(RosterStore.self) private var store
    @Environment(AppSettings.self) private var settings
    @State private var month = Fmt.utcCal.date(from: Fmt.utcCal.dateComponents([.year, .month], from: .now))!
    @State private var exportMessage: String?

    private var monthDuties: [Duty] { store.duties(inMonth: month) }
    private var isCurrentMonth: Bool { Fmt.utcCal.isDate(month, equalTo: .now, toGranularity: .month) }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 10) {
                        if isCurrentMonth, let next = store.nextDuty {
                            NavigationLink(value: next) { NextDutyCard(duty: next) }
                                .buttonStyle(.plain)
                        }
                        MonthStats(duties: monthDuties)
                        StatusLine()

                        if monthDuties.isEmpty && !store.isLoading {
                            ContentUnavailableView("No roster yet", systemImage: "calendar.badge.exclamationmark",
                                                   description: Text("Published months appear here."))
                                .padding(.top, 40)
                        }
                        ForEach(monthDuties) { duty in
                            NavigationLink(value: duty) { DutyRow(duty: duty) }
                                .buttonStyle(.plain)
                                .id(duty.id)
                        }
                    }
                    .padding(.horizontal)
                    .padding(.bottom, 24)
                }
                .background(Color(.systemGroupedBackground))
                .refreshable { await store.refresh() }
                .onAppear { scrollToToday(proxy) }
                .onChange(of: store.snapshot?.fetchedAt) { _, _ in scrollToToday(proxy) }
            }
            .navigationTitle(Fmt.month(month))
            .navigationDestination(for: Duty.self) { duty in
                if duty.pairingCode != nil { PairingDetailView(duty: duty) } else { DutyDetailView(duty: duty) }
            }
            .toolbar { toolbar }
            .overlay { if store.isLoading && store.snapshot == nil { ProgressView("Fetching roster…") } }
            .alert("Calendar", isPresented: .constant(exportMessage != nil), presenting: exportMessage) { _ in
                Button("OK") { exportMessage = nil }
            } message: { Text($0) }
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarLeading) {
            Button { shiftMonth(-1) } label: { Image(systemName: "chevron.left") }
            Button { shiftMonth(1) } label: { Image(systemName: "chevron.right") }
        }
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                Button { Task { await store.refresh() } } label: { Label("Refresh", systemImage: "arrow.clockwise") }
                Button { export() } label: { Label("Export month to Calendar", systemImage: "calendar.badge.plus") }
                Toggle(isOn: Bindable(settings).useUTC) { Label("Show times in UTC", systemImage: "globe") }
            } label: {
                Image(systemName: "ellipsis.circle")
            }
        }
    }

    private func shiftMonth(_ delta: Int) {
        withAnimation { month = Fmt.utcCal.date(byAdding: .month, value: delta, to: month)! }
    }

    private func scrollToToday(_ proxy: ScrollViewProxy) {
        guard isCurrentMonth else { return }
        let key = Fmt.dayKey.string(from: .now)
        DispatchQueue.main.async { proxy.scrollTo(key, anchor: .center) }
    }

    private func export() {
        Task {
            do {
                let n = try await CalendarExporter.export(monthDuties)
                exportMessage = "Added \(n) events to your calendar."
            } catch {
                exportMessage = error.localizedDescription
            }
        }
    }
}

// MARK: - Pieces

private struct StatusLine: View {
    @Environment(RosterStore.self) private var store
    var body: some View {
        HStack(spacing: 6) {
            if store.isLoading {
                ProgressView().controlSize(.mini)
                Text("Updating…")
            } else if let err = store.lastError {
                Image(systemName: "wifi.slash").foregroundStyle(.orange)
                Text(err)
            } else if let at = store.snapshot?.fetchedAt {
                Image(systemName: "checkmark.icloud").foregroundStyle(.green)
                Text("Updated \(Fmt.relative(at)) · available offline")
            }
            Spacer()
        }
        .font(.caption)
        .foregroundStyle(.secondary)
        .padding(.horizontal, 4)
    }
}

private struct MonthStats: View {
    let duties: [Duty]
    var body: some View {
        let block = duties.reduce(0) { $0 + $1.blockTime }
        let sectors = duties.reduce(0) { $0 + $1.legs.count }
        Card {
            HStack {
                StatTile(value: Fmt.duration(block), label: "Block hrs")
                StatTile(value: "\(sectors)", label: "Sectors")
                StatTile(value: "\(duties.filter(\.kind.isWorking).count)", label: "Duty days")
                StatTile(value: "\(duties.filter { !$0.kind.isWorking }.count)", label: "Days off")
            }
        }
    }
}

struct NextDutyCard: View {
    let duty: Duty
    @Environment(AppSettings.self) private var settings

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Label("NEXT DUTY", systemImage: duty.kind.symbol).font(.caption.weight(.bold))
                Spacer()
                if let report = duty.reportTime {
                    Text(report, style: .relative).font(.caption.monospacedDigit())
                }
            }
            .opacity(0.85)

            if let first = duty.legs.first, let last = duty.legs.last {
                HStack(alignment: .center) {
                    AirportCode(icao: first.from, time: Fmt.time(first.departure, utc: settings.useUTC))
                    Spacer()
                    VStack(spacing: 4) {
                        Image(systemName: "airplane")
                        Text(duty.legs.count == 1 ? first.flightNumber : "\(duty.legs.count) sectors")
                            .font(.caption2.weight(.semibold))
                    }
                    Spacer()
                    AirportCode(icao: last.to, time: Fmt.time(last.arrival, utc: settings.useUTC), alignment: .trailing)
                }
            } else {
                Text(duty.kind.title).font(.title2.bold())
            }

            HStack {
                Text(Fmt.longDay(duty.day))
                Spacer()
                if let r = duty.reportTime { Text("Report \(Fmt.time(r, utc: settings.useUTC))") }
            }
            .font(.footnote.weight(.medium))
            .opacity(0.85)
        }
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
        .padding(18)
        .background(Theme.horizon, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .shadow(color: .red.opacity(0.25), radius: 12, y: 6)
    }
}

struct DutyRow: View {
    let duty: Duty
    @Environment(AppSettings.self) private var settings
    private var isToday: Bool { Fmt.utcCal.isDateInToday(duty.day) }

    var body: some View {
        HStack(spacing: 14) {
            VStack(spacing: 2) {
                Text(Fmt.weekday(duty.day)).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                Text(Fmt.dayNumber(duty.day)).font(.title3.weight(.bold)).monospacedDigit()
            }
            .frame(width: 40)
            .foregroundStyle(isToday ? Color.accentColor : .primary)

            RoundedRectangle(cornerRadius: 2).fill(duty.kind.color).frame(width: 4)

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Image(systemName: duty.kind.symbol).foregroundStyle(duty.kind.color)
                    Text(duty.kind == .flight ? duty.routeText : (duty.label ?? duty.kind.title))
                        .font(.subheadline.weight(.semibold)).lineLimit(1)
                }
                if let report = duty.reportTime, let release = duty.releaseTime {
                    HStack(spacing: 8) {
                        Text("\(Fmt.time(report, utc: settings.useUTC)) – \(Fmt.time(release, utc: settings.useUTC))")
                            .monospacedDigit()
                        if let code = duty.pairingCode, let d = duty.pairingDay, let n = duty.pairingLength {
                            Text("· \(code) \(d)/\(n)")
                        }
                        if let lay = duty.layover { Text("· 🛏 \(AirportDB.iata(lay))") }
                    }
                    .font(.caption).foregroundStyle(.secondary)
                }
            }
            Spacer()
            if duty.kind == .flight {
                Text(Fmt.duration(duty.blockTime)).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            if duty.checkedIn { Image(systemName: "checkmark.seal.fill").foregroundStyle(.green) }
        }
        .padding(.vertical, duty.kind.isWorking ? 12 : 8)
        .padding(.horizontal, 12)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay {
            if isToday {
                RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.accentColor, lineWidth: 1.5)
            }
        }
        .opacity(duty.kind.isWorking ? 1 : 0.75)
        .contentShape(Rectangle())
    }
}

/// Detail for non-flight duties (standby, reserve, training, off).
struct DutyDetailView: View {
    let duty: Duty
    @Environment(AppSettings.self) private var settings

    var body: some View {
        List {
            Section {
                Label(duty.label ?? duty.kind.title, systemImage: duty.kind.symbol).foregroundStyle(duty.kind.color)
                LabeledContent("Date", value: Fmt.longDay(duty.day))
                if let r = duty.reportTime, let e = duty.releaseTime {
                    LabeledContent("Start", value: Fmt.time(r, utc: settings.useUTC))
                    LabeledContent("End", value: Fmt.time(e, utc: settings.useUTC))
                    LabeledContent("Duration", value: Fmt.duration(e.timeIntervalSince(r)))
                }
            }
            if duty.kind == .standby || duty.kind == .reserve {
                Section("Callout") {
                    Text("Be ready to report within 90 minutes of a call from Crew Control.")
                        .font(.callout).foregroundStyle(.secondary)
                }
            }
        }
        .navigationTitle(duty.kind.title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

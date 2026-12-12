import SwiftUI

struct SettingsView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(RosterStore.self) private var store
    @State private var showPaywall = false
    @State private var confirmReset = false

    var body: some View {
        @Bindable var settings = settings
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 14) {
                        Image(systemName: "person.crop.circle.fill").font(.system(size: 44)).foregroundStyle(.tint)
                        VStack(alignment: .leading) {
                            Text(settings.crewName.isEmpty ? "Crew member" : settings.crewName).font(.headline)
                            Text("\(settings.airline) · #\(settings.staffID)").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }

                Section {
                    Link(destination: AppSettings.eCrewURL) {
                        HStack {
                            Label("Open eCrew portal", systemImage: "arrow.up.right.square")
                            Spacer()
                            Text(settings.airline).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                } footer: {
                    Text("Your official crew schedule. RedCrew never asks for your eCrew password.")
                }

                Section {
                    Button { showPaywall = true } label: {
                        HStack {
                            Label(settings.isPro ? "RedCrew Pro – active" : "Upgrade to Pro", systemImage: "star.circle.fill")
                            Spacer()
                            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
                        }
                    }
                }

                Section("Display") {
                    Toggle("Show times in UTC", isOn: $settings.useUTC)
                }

                Section {
                    Toggle("Roster change alerts", isOn: $settings.notificationsEnabled)
                        .onChange(of: settings.notificationsEnabled) { _, on in
                            if on { Task { await NotificationManager.requestAuthorization() } }
                        }
                    NavigationLink("NOTAM filters") { NotamFilterView() }
                } header: { Text("Notifications & briefings") }

                Section("Diagnostics") {
                    LabeledContent("Last sync", value: store.snapshot.map { Fmt.relative($0.fetchedAt) } ?? "Never")
                    LabeledContent("Cached days", value: "\(store.duties.count)")
                    LabeledContent("Saved versions", value: "\(store.history.count)")
                    LabeledContent("Offline cache", value: ByteCountFormatter.string(fromByteCount: Int64(DiskCache().sizeOnDisk), countStyle: .file))
                    Button("Reset local data", role: .destructive) { confirmReset = true }
                }

                Section {
                    Button("Sign out", role: .destructive) {
                        store.resetAll()
                        settings.signOut()
                    }
                } footer: {
                    Text("RedCrew is a training project. Demo data only — not for operational use.")
                }
            }
            .navigationTitle("Settings")
            .sheet(isPresented: $showPaywall) { PaywallView() }
            .confirmationDialog("Delete cached roster and history?", isPresented: $confirmReset, titleVisibility: .visible) {
                Button("Reset", role: .destructive) {
                    store.resetAll()
                    Task { await store.refresh(notify: false) }
                }
            }
        }
    }
}

/// Subscription screen (UI only). Wire up StoreKit 2 `Product.products(for:)` + `purchase()` to make it real.
struct PaywallView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(\.dismiss) private var dismiss
    @State private var selected = Plan.yearly

    enum Plan: String, CaseIterable, Identifiable {
        case monthly, quarterly, yearly
        var id: String { rawValue }
        var title: String { rawValue.capitalized }
        var price: String {
            switch self {
            case .monthly: "$4.99"
            case .quarterly: "$12.99"
            case .yearly: "$44.99"
            }
        }
        var detail: String {
            switch self {
            case .monthly: "per month"
            case .quarterly: "every 3 months"
            case .yearly: "per year · save 25%"
            }
        }
    }

    private struct Feature: Hashable { let icon: String; let text: String }
    private let features: [Feature] = [
        Feature(icon: "bell.badge", text: "Instant roster change alerts"),
        Feature(icon: "sparkles", text: "AI briefings with text-to-speech"),
        Feature(icon: "cloud.sun", text: "Live METAR & TAF with flight category"),
        Feature(icon: "dot.radiowaves.up.forward", text: "Live flight tracking"),
        Feature(icon: "calendar.badge.plus", text: "Calendar export"),
        Feature(icon: "person.2", text: "See your crew’s schedules"),
    ]

    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                VStack(spacing: 10) {
                    Image(systemName: "airplane.circle.fill").font(.system(size: 64))
                    Text("RedCrew Pro").font(.largeTitle.bold())
                    Text("Everything you need between report and release.").font(.subheadline).opacity(0.85)
                }
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 36)
                .background(Theme.horizon)

                VStack(alignment: .leading, spacing: 14) {
                    ForEach(features, id: \.self) { f in
                        Label(f.text, systemImage: f.icon).font(.callout)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 24)

                VStack(spacing: 10) {
                    ForEach(Plan.allCases) { plan in
                        Button { selected = plan } label: {
                            HStack {
                                Image(systemName: selected == plan ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(selected == plan ? Color.accentColor : .secondary)
                                VStack(alignment: .leading) {
                                    Text(plan.title).font(.headline)
                                    Text(plan.detail).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Text(plan.price).font(.headline)
                            }
                            .padding()
                            .background(RoundedRectangle(cornerRadius: 14).fill(Color(.secondarySystemBackground)))
                            .overlay(RoundedRectangle(cornerRadius: 14)
                                .stroke(selected == plan ? Color.accentColor : .clear, lineWidth: 2))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal)

                Button {
                    settings.isPro = true
                    dismiss()
                } label: {
                    Text("Start 14-day free trial").font(.headline)
                        .frame(maxWidth: .infinity, minHeight: 52)
                }
                .buttonStyle(.borderedProminent)
                .padding(.horizontal)

                Text("Demo only — no purchase is made. Cancel anytime in Settings.")
                    .font(.caption2).foregroundStyle(.secondary)
            }
        }
        .ignoresSafeArea(edges: .top)
        .overlay(alignment: .topTrailing) {
            Button { dismiss() } label: {
                Image(systemName: "xmark.circle.fill").font(.title2).symbolRenderingMode(.hierarchical)
                    .foregroundStyle(.white)
            }
            .padding()
        }
    }
}

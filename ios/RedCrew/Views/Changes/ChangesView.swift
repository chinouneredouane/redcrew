import SwiftUI

/// Roster change history: what crew control changed and when we noticed.
struct ChangesView: View {
    @Environment(RosterStore.self) private var store
    @State private var isSimulating = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button {
                        isSimulating = true
                        Task {
                            await store.simulateCrewControlChange()
                            isSimulating = false
                        }
                    } label: {
                        HStack {
                            Label("Simulate crew control change", systemImage: "wand.and.stars")
                            Spacer()
                            if isSimulating { ProgressView() }
                        }
                    }
                    .disabled(isSimulating)
                } footer: {
                    Text("Training helper: alters a future duty, re-fetches the roster and runs change detection + notification.")
                }

                if store.changes.isEmpty {
                    ContentUnavailableView("No changes", systemImage: "checkmark.circle",
                                           description: Text("You’ll be notified when your roster changes."))
                        .listRowBackground(Color.clear)
                }

                ForEach(groups) { group in
                    Section("Detected \(Fmt.relative(group.date))") {
                        ForEach(group.items) { ChangeRow(change: $0) }
                    }
                }

                if !store.history.isEmpty {
                    Section("Previous versions") {
                        ForEach(store.history, id: \.fetchedAt) { snap in
                            LabeledContent(snap.fetchedAt.formatted(date: .abbreviated, time: .shortened),
                                           value: "\(snap.duties.count) days")
                        }
                    }
                }
            }
            .navigationTitle("Changes")
            .toolbar {
                if !store.changes.isEmpty {
                    Menu {
                        Button("Mark all as read", systemImage: "envelope.open") { store.markAllSeen() }
                        Button("Clear history", systemImage: "trash", role: .destructive) { store.clearChanges() }
                    } label: { Image(systemName: "ellipsis.circle") }
                }
            }
            .onDisappear { store.markAllSeen() }
        }
    }

    /// Changes grouped by detection time, newest first.
    private var groups: [ChangeGroup] {
        Dictionary(grouping: store.changes, by: \.detectedAt)
            .map { ChangeGroup(date: $0.key, items: $0.value.sorted { $0.day < $1.day }) }
            .sorted { $0.date > $1.date }
    }
}

private struct ChangeGroup: Identifiable {
    let date: Date
    let items: [RosterChange]
    var id: Date { date }
}

private struct ChangeRow: View {
    let change: RosterChange

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Circle().fill(change.seen ? .clear : Color.accentColor).frame(width: 8, height: 8)
                Text(Fmt.longDay(change.day)).font(.subheadline.weight(.semibold))
                Spacer()
                Pill(text: change.kind.rawValue.uppercased(), color: color)
            }
            if let before = change.before {
                Text(before).strikethrough().foregroundStyle(.red.opacity(0.8))
            }
            if let after = change.after {
                Text(after).foregroundStyle(.green)
            }
        }
        .font(.system(.caption, design: .monospaced))
        .padding(.vertical, 4)
    }

    private var color: Color {
        switch change.kind {
        case .added: .green
        case .removed: .red
        case .modified: .orange
        }
    }
}

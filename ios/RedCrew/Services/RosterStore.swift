import Foundation
import Observation

/// Single source of truth for the roster: offline cache, refresh, change history.
@Observable @MainActor
final class RosterStore {
    static let shared = RosterStore()

    private(set) var snapshot: RosterSnapshot?
    private(set) var history: [RosterSnapshot] = []      // previous versions (newest first)
    private(set) var changes: [RosterChange] = []
    private(set) var isLoading = false
    private(set) var lastError: String?

    private let cache = DiskCache()
    private(set) var profile: CrewProfile?
    var isSignedIn: Bool { Keychain.load() != nil }

    var duties: [Duty] { snapshot?.duties ?? [] }
    var unseenChanges: Int { changes.filter { !$0.seen }.count }

    // MARK: Lifecycle

    func bootstrap() async {
        if snapshot == nil {
            snapshot = cache.load(RosterSnapshot.self, "roster.json")
            history = cache.load([RosterSnapshot].self, "history.json") ?? []
            changes = cache.load([RosterChange].self, "changes.json") ?? []
            profile = cache.load(CrewProfile.self, "profile.json")
        }
        guard isSignedIn else { return }
        let isStale = snapshot.map { Date().timeIntervalSince($0.fetchedAt) > 30 * 60 } ?? true
        if isStale { await refresh() }
    }

    /// Logs in to eCrew with the crew ID and password, saves them in the Keychain and loads the roster.
    func signIn(user: String, password: String) async throws {
        isLoading = true
        defer { isLoading = false }
        let result = try await ECrewClient.shared.fetchRoster(user: user, password: password)
        Keychain.save(user: user, password: password)
        apply(result, notify: false)
    }

    /// Use the session from a manual login on the eCrew page (fallback).
    func importAfterManualLogin() async throws {
        isLoading = true
        defer { isLoading = false }
        apply(try await ECrewClient.shared.fetchRoster(user: nil, password: nil), notify: true)
    }

    @discardableResult
    private func apply(_ result: ECrewClient.Result, notify: Bool) -> [RosterChange] {
        let fresh = ECrewParser.duties(from: result.events)
        if let p = ECrewParser.profile(from: result.header) {
            profile = p
            AppSettings.shared.crewName = p.name
            AppSettings.shared.staffID = p.staff
        }
        let found = snapshot.map { Self.diff(old: $0.duties, new: fresh) } ?? []
        if let old = snapshot, !found.isEmpty {
            history.insert(old, at: 0)
            history = Array(history.prefix(12))
        }
        snapshot = RosterSnapshot(fetchedAt: .now, duties: fresh)
        changes.insert(contentsOf: found, at: 0)
        lastError = nil
        persist()
        if notify && !found.isEmpty && AppSettings.shared.notificationsEnabled {
            Task { await NotificationManager.notify(changes: found) }
        }
        return found
    }

    /// Fetches the latest roster, diffs it against the cached one and notifies on changes.
    @discardableResult
    func refresh(notify: Bool = true) async -> [RosterChange] {
        guard !isLoading else { return [] }
        isLoading = true
        defer { isLoading = false }
        do {
            guard let creds = Keychain.load() else { return [] }
            let result = try await ECrewClient.shared.fetchRoster(user: creds.user, password: creds.password)
            return apply(result, notify: notify)
        } catch {
            lastError = (error as? LocalizedError)?.errorDescription ?? "Couldn’t update roster. Showing saved copy."
            return []
        }
    }

    /// Compares two rosters day by day, only for days from today onward.
    nonisolated static func diff(old: [Duty], new: [Duty], now: Date = .now) -> [RosterChange] {
        let today = Fmt.utcCal.startOfDay(for: now)
        let oldByID = Dictionary(old.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let newByID = Dictionary(new.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        // Only compare the window both rosters cover, so a month rolling over isn't a "change".
        guard let lo = [old.map(\.day).min(), new.map(\.day).min(), today].compactMap({ $0 }).max(),
              let hi = [old.map(\.day).max(), new.map(\.day).max()].compactMap({ $0 }).min(),
              lo <= hi else { return [] }

        var out: [RosterChange] = []
        for id in Set(oldByID.keys).union(newByID.keys).sorted() {
            let o = oldByID[id], n = newByID[id]
            guard let day = (n ?? o)?.day, day >= lo, day <= hi else { continue }
            switch (o, n) {
            case let (o?, n?) where o.signature != n.signature:
                out.append(RosterChange(detectedAt: now, kind: .modified, dutyID: id, day: day,
                                        before: o.signature, after: n.signature))
            case let (nil, n?):
                out.append(RosterChange(detectedAt: now, kind: .added, dutyID: id, day: day, after: n.signature))
            case let (o?, nil):
                out.append(RosterChange(detectedAt: now, kind: .removed, dutyID: id, day: day, before: o.signature))
            default: break
            }
        }
        return out
    }

    // MARK: Actions

    func markAllSeen() {
        for i in changes.indices { changes[i].seen = true }
        persist()
    }

    func clearChanges() { changes.removeAll(); persist() }

    func checkIn(_ dutyID: String) {
        guard var snap = snapshot, let i = snap.duties.firstIndex(where: { $0.id == dutyID }) else { return }
        snap.duties[i].checkedIn = true
        snapshot = snap
        persist()
    }

    func resetAll() {
        snapshot = nil; history = []; changes = []
        profile = nil
        Keychain.delete()
        Task { await ECrewClient.shared.signOut() }
        cache.clear()
    }

    // MARK: Queries

    func duties(inMonth month: Date) -> [Duty] {
        let cal = Fmt.utcCal
        return duties.filter { cal.isDate($0.day, equalTo: month, toGranularity: .month) }
    }

    func pairing(_ code: String) -> [Duty] {
        duties.filter { $0.pairingCode == code }.sorted { $0.day < $1.day }
    }

    func upcomingLegs(days: Int = 7) -> [UpcomingLeg] {
        let now = Date()
        let limit = now.addingTimeInterval(TimeInterval(days * 86_400))
        return duties.flatMap { d in d.legs.map { UpcomingLeg(duty: d, leg: $0) } }
            .filter { $0.leg.arrival > now && $0.leg.departure < limit }
    }

    var nextDuty: Duty? {
        duties.first { $0.kind.isWorking && $0.end > .now }
    }

    /// Airports used by the next week of flying – drives the weather tab.
    var airportsOfInterest: [String] {
        var seen: [String] = [MockRosterProvider.base]
        for item in upcomingLegs() {
            for a in [item.leg.from, item.leg.to] where !seen.contains(a) { seen.append(a) }
        }
        return seen
    }

    private func persist() {
        cache.save(snapshot, "roster.json")
        cache.save(history, "history.json")
        cache.save(changes, "changes.json")
        cache.save(profile, "profile.json")
    }
}

struct UpcomingLeg: Identifiable, Hashable {
    let duty: Duty
    let leg: FlightLeg
    var id: String { leg.id }
}

/// JSON files in Application Support – the offline store.
struct DiskCache {
    private let dir: URL = {
        let url = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("RedCrew", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }()

    private var encoder: JSONEncoder { let e = JSONEncoder(); e.dateEncodingStrategy = .iso8601; return e }
    private var decoder: JSONDecoder { let d = JSONDecoder(); d.dateDecodingStrategy = .iso8601; return d }

    func save<T: Encodable>(_ value: T?, _ name: String) {
        let url = dir.appendingPathComponent(name)
        guard let value else { try? FileManager.default.removeItem(at: url); return }
        try? encoder.encode(value).write(to: url, options: .atomic)
    }

    func load<T: Decodable>(_ type: T.Type, _ name: String) -> T? {
        guard let data = try? Data(contentsOf: dir.appendingPathComponent(name)) else { return nil }
        return try? decoder.decode(T.self, from: data)
    }

    var sizeOnDisk: Int {
        let files = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files.reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }

    func clear() {
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }
}

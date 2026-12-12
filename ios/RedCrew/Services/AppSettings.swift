import Foundation
import Observation

/// User preferences persisted in UserDefaults.
@Observable @MainActor
final class AppSettings {
    static let shared = AppSettings()
    private let d = UserDefaults.standard

    var hasOnboarded: Bool { didSet { d.set(hasOnboarded, forKey: "hasOnboarded") } }
    var staffID: String { didSet { d.set(staffID, forKey: "staffID") } }
    var crewName: String { didSet { d.set(crewName, forKey: "crewName") } }
    var airline: String { didSet { d.set(airline, forKey: "airline") } }
    var useUTC: Bool { didSet { d.set(useUTC, forKey: "useUTC") } }
    var notificationsEnabled: Bool { didSet { d.set(notificationsEnabled, forKey: "notifications") } }
    var isPro: Bool { didSet { d.set(isPro, forKey: "isPro") } }
    var hiddenNotamCategories: Set<String> {
        didSet { d.set(Array(hiddenNotamCategories), forKey: "hiddenNotams") }
    }

    nonisolated static let airlines = ["Domestic Airlines"]
    /// Company crew portal (AIMS eCrew). Opened in Safari – the app never handles eCrew passwords.
    nonisolated static let eCrewURL = URL(string: "https://nwecrew.tassiliairlines.com/eCrew/Login?=%2FeCrew%2FDashboard")!

    private init() {
        hasOnboarded = d.bool(forKey: "hasOnboarded")
        staffID = d.string(forKey: "staffID") ?? "48213"
        crewName = d.string(forKey: "crewName") ?? ""
        airline = d.string(forKey: "airline").flatMap { Self.airlines.contains($0) ? $0 : nil } ?? Self.airlines[0]
        useUTC = d.bool(forKey: "useUTC")
        notificationsEnabled = d.object(forKey: "notifications") as? Bool ?? true
        isPro = d.bool(forKey: "isPro")
        hiddenNotamCategories = Set(d.stringArray(forKey: "hiddenNotams") ?? [])
    }

    func signOut() {
        hasOnboarded = false
        crewName = ""
    }
}

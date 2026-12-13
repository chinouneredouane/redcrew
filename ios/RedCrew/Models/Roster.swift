import Foundation
import SwiftUI

enum DutyKind: String, Codable, CaseIterable {
    case flight, standby, reserve, training, off, leave

    var title: String {
        switch self {
        case .flight: "Flight Duty"
        case .standby: "Home Standby"
        case .reserve: "Airport Reserve"
        case .training: "Training"
        case .off: "Day Off"
        case .leave: "Annual Leave"
        }
    }

    var symbol: String {
        switch self {
        case .flight: "airplane"
        case .standby: "phone.badge.waveform"
        case .reserve: "building.2"
        case .training: "graduationcap"
        case .off: "moon.zzz"
        case .leave: "sun.max"
        }
    }

    var color: Color {
        switch self {
        case .flight: Theme.flight
        case .standby: .orange
        case .reserve: .yellow
        case .training: .purple
        case .off: .gray
        case .leave: .teal
        }
    }

    var isWorking: Bool { self != .off && self != .leave }
}

enum CrewRole: String, Codable, CaseIterable {
    case captain = "CPT", firstOfficer = "FO", purser = "PUR", cabinCrew = "CC"
    var title: String {
        switch self {
        case .captain: "Captain"
        case .firstOfficer: "First Officer"
        case .purser: "Purser"
        case .cabinCrew: "Cabin Crew"
        }
    }
    var isFlightDeck: Bool { self == .captain || self == .firstOfficer }
}

struct CrewMember: Codable, Hashable, Identifiable {
    let id: String          // staff number
    let name: String
    let role: CrewRole
}

struct FlightLeg: Codable, Hashable, Identifiable {
    var id: String { "\(flightNumber)-\(Int(departure.timeIntervalSince1970))" }
    var flightNumber: String
    var from: String        // ICAO
    var to: String          // ICAO
    var departure: Date     // scheduled off-blocks (UTC instant)
    var arrival: Date       // scheduled on-blocks
    var aircraftType: String
    var registration: String
    var isDeadhead: Bool = false
    var estimated: Bool? = nil     // sector times estimated from report/debrief (eCrew schedule view)

    var blockTime: TimeInterval { arrival.timeIntervalSince(departure) }
    var routeText: String { "\(AirportDB.iata(from)) → \(AirportDB.iata(to))" }

    /// Compact text used for change detection.
    var signature: String {
        "\(flightNumber) \(routeText) \(Fmt.time(departure, utc: true))-\(Fmt.time(arrival, utc: true))"
    }
}

/// One roster entry per calendar day (UTC). Multi-day trips share a `pairingCode`.
struct Duty: Codable, Hashable, Identifiable {
    var id: String          // "yyyy-MM-dd" – stable key used for diffing
    var kind: DutyKind
    var day: Date           // start of day UTC
    var start: Date
    var end: Date
    var pairingCode: String?
    var pairingDay: Int?    // 1-based index inside the pairing
    var pairingLength: Int?
    var legs: [FlightLeg] = []
    var crew: [CrewMember] = []
    var layover: String?    // ICAO where the day ends, if not base
    var hotel: String?
    var checkedIn: Bool = false
    var label: String? = nil       // eCrew duty text, e.g. "SBY · Alerte Maison" or flight number

    var reportTime: Date? { kind == .off || kind == .leave ? nil : start }
    var releaseTime: Date? { kind == .off || kind == .leave ? nil : end }
    var blockTime: TimeInterval { legs.reduce(0) { $0 + $1.blockTime } }

    var routeText: String {
        guard let first = legs.first else { return kind.title }
        return ([first.from] + legs.map(\.to)).map(AirportDB.iata).joined(separator: " → ")
    }

    var signature: String {
        switch kind {
        case .flight: "FLT " + legs.map(\.signature).joined(separator: " | ")
        case .standby, .reserve, .training:
            "\(kind.rawValue.uppercased()) \(Fmt.time(start, utc: true))-\(Fmt.time(end, utc: true))"
        case .off, .leave: kind.rawValue.uppercased()
        }
    }
}

struct RosterSnapshot: Codable, Hashable {
    var fetchedAt: Date
    var duties: [Duty]
}

struct RosterChange: Codable, Hashable, Identifiable {
    enum Kind: String, Codable { case added, removed, modified }
    var id = UUID()
    var detectedAt: Date
    var kind: Kind
    var dutyID: String
    var day: Date
    var before: String?
    var after: String?
    var seen = false
}

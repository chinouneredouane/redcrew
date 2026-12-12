import SwiftUI

enum FlightCategory: String, Codable, CaseIterable {
    case vfr = "VFR", mvfr = "MVFR", ifr = "IFR", lifr = "LIFR", unknown = "—"

    /// Standard FAA colour coding.
    var color: Color {
        switch self {
        case .vfr: .green
        case .mvfr: .blue
        case .ifr: .red
        case .lifr: Color(red: 0.85, green: 0.2, blue: 0.85)
        case .unknown: .gray
        }
    }

    /// Ceiling in feet (nil = no ceiling), visibility in statute miles (nil = unknown).
    static func from(visibilitySM: Double?, ceilingFt: Int?) -> FlightCategory {
        if visibilitySM == nil && ceilingFt == nil { return .unknown }
        let vis = visibilitySM ?? 10
        let ceil = ceilingFt ?? Int.max
        if ceil < 500 || vis < 1 { return .lifr }
        if ceil < 1000 || vis < 3 { return .ifr }
        if ceil <= 3000 || vis <= 5 { return .mvfr }
        return .vfr
    }
}

struct METARReport: Identifiable, Hashable {
    var id: String { icao }
    let icao: String
    let stationName: String?
    let raw: String
    let observed: Date?
    let decoded: METARParser.Decoded
    var category: FlightCategory { decoded.category }
}

struct TAFReport: Identifiable, Hashable {
    var id: String { icao }
    let icao: String
    let raw: String

    /// Splits a TAF into readable lines at change groups.
    var formattedLines: [String] {
        let markers = ["FM", "TEMPO", "BECMG", "PROB30", "PROB40"]
        var lines: [String] = []
        var current: [String] = []
        for token in raw.split(separator: " ").map(String.init) {
            if markers.contains(where: { token.hasPrefix($0) }) && !current.isEmpty
                && !(current.last?.hasPrefix("PROB") ?? false) {
                lines.append(current.joined(separator: " "))
                current = []
            }
            current.append(token)
        }
        if !current.isEmpty { lines.append(current.joined(separator: " ")) }
        return lines
    }
}

struct StationWeather: Identifiable, Hashable {
    var id: String { icao }
    let icao: String
    var metar: METARReport?
    var taf: TAFReport?
    var isSample = false
}

import Foundation

/// One entry of eCrew's "My Schedule" scheduler (AIMS DayPilot data).
struct ECrewEvent: Codable, Hashable {
    let t: String   // type: Flight, Default, Hotel, Off, Standby…
    let s: String   // start "2026-12-02T05:45:00" (UTC)
    let e: String   // end
    let x: String   // text, e.g. "1854\r\nALG -TMR -ALG" or "SBY \r\nAlerte Maison"
    let l: String   // location
    let r: String   // report time
    let d: String   // debrief time
    let h: Int      // deadhead

    var key: String { "\(t)|\(s)|\(x)" }
}

struct CrewProfile: Codable, Hashable {
    var name: String
    var staff: String
    var rank: String
    var base: String
    var fleet: String
}

/// Converts eCrew entries into RedCrew duties (one per UTC day).
enum ECrewParser {
    private static let fmt: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        return f
    }()

    private static let codeKind: [String: DutyKind] = [
        "RLH": .off, "OFF": .off, "/": .off, "DO": .off, "RDO": .off, "REPOS": .off,
        "SBY": .standby, "EOS": .standby, "HSBY": .standby,
        "AVLB": .reserve, "RES": .reserve, "ASBY": .reserve,
        "CA": .leave, "AL": .leave, "CONGE": .leave, "MAL": .leave,
        "SIM": .training, "TRG": .training, "GRD": .training, "CRM": .training, "MED": .training, "LPC": .training, "OPC": .training,
    ]
    private static let typeKind: [String: DutyKind] = [
        "Off": .off, "Standby": .standby, "Vacation": .leave, "Leave": .leave, "Training": .training, "Ground": .training, "Simulator": .training,
    ]

    private struct Flight { let s: Date; let e: Date; let number: String; let route: String; let deadhead: Bool }
    private struct Hotel { let s: Date; let name: String }
    private struct Other { let s: Date; let e: Date; let kind: DutyKind; let label: String }
    private final class Day { var flights: [Flight] = []; var hotels: [Hotel] = []; var others: [Other] = [] }

    static func duties(from events: [ECrewEvent]) -> [Duty] {
        let cal = Fmt.utcCal
        var days: [Date: Day] = [:]
        func day(_ d: Date) -> Day {
            let k = cal.startOfDay(for: d)
            if let x = days[k] { return x }
            let x = Day(); days[k] = x; return x
        }

        for ev in events {
            guard let s = parse(ev.s) else { continue }
            let e = parse(ev.e) ?? s
            let lines = ev.x.components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
            let first = lines.first ?? "", second = lines.count > 1 ? lines[1] : ""
            let routeLike = second.range(of: #"^[A-Z]{3,4}\s*-"#, options: .regularExpression) != nil
            if (ev.t == "Flight" || ev.t == "Default") && routeLike {
                day(s).flights.append(Flight(s: s, e: e, number: first, route: second, deadhead: ev.h == 1))
            } else if ev.t == "Hotel" {
                var name = first.replacingOccurrences(of: #"^Rest\s*"#, with: "", options: [.regularExpression, .caseInsensitive])
                name = name.replacingOccurrences(of: #"\(\d{1,2}:\d{2}\)\s*$"#, with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces)
                day(s).hotels.append(Hotel(s: s, name: name))
            } else {
                let code = first.split(separator: " ").first.map(String.init)?.uppercased() ?? ""
                let kind = codeKind[code] ?? typeKind[ev.t] ?? .standby
                let label = [first, second].filter { !$0.isEmpty }.joined(separator: " · ")
                day(s).others.append(Other(s: s, e: e, kind: kind, label: label))
            }
        }

        // Base = most common first departure.
        var counts: [String: Int] = [:]
        for d in days.values { for f in d.flights { if let a = stops(f.route).first { counts[a, default: 0] += 1 } } }
        let base = AirportDB.icao(fromCode: counts.max { $0.value < $1.value }?.key ?? "ALG")

        var out: [Duty] = []
        var pairing: String?
        for key in days.keys.sorted() {
            let d = days[key]!
            let id = Fmt.dayKey.string(from: key)
            if !d.flights.isEmpty {
                let flights = d.flights.sorted { $0.s < $1.s }
                let legs = flights.flatMap(estimateLegs)
                guard let firstLeg = legs.first, let lastLeg = legs.last else { continue }
                if pairing == nil || firstLeg.from == base { pairing = "T" + id.dropFirst(5).replacingOccurrences(of: "-", with: "") }
                let layover = lastLeg.to != base ? lastLeg.to : nil
                let hotel = d.hotels.last.map { $0.name.isEmpty ? "Rest" : $0.name }
                var numbers: [String] = []
                for f in flights where !numbers.contains(f.number) { numbers.append(f.number) }
                out.append(Duty(id: id, kind: .flight, day: key, start: flights.first!.s, end: flights.last!.e,
                                pairingCode: pairing, legs: legs, layover: layover,
                                hotel: layover != nil ? (hotel ?? "Rest") : nil, label: numbers.joined(separator: " / ")))
                if layover == nil { pairing = nil }
            } else if let o = d.others.sorted(by: { $0.s < $1.s }).first {
                pairing = nil
                let allDay = o.e.timeIntervalSince(o.s) >= 23.9 * 3600
                out.append(Duty(id: id, kind: o.kind, day: key,
                                start: allDay ? key : o.s, end: allDay ? key.addingTimeInterval(86_400) : o.e, label: o.label))
            }
        }
        // Number the days of each trip.
        var byCode: [String: [Int]] = [:]
        for (i, d) in out.enumerated() { if let c = d.pairingCode { byCode[c, default: []].append(i) } }
        for idx in byCode.values {
            for (n, i) in idx.enumerated() { out[i].pairingDay = n + 1; out[i].pairingLength = idx.count }
        }
        return out
    }

    /// "CHINOUNE, REDOUANE - 40745 / Captain - ALG - DH8D" → profile.
    static func profile(from header: String) -> CrewProfile? {
        let pattern = #"([A-Z][A-Z' .-]+),\s*([A-Z][A-Z' .-]+?)\s*-\s*(\d{3,7})\s*\n\s*([A-Za-zÀ-ÿ /]+?)\s*-\s*([A-Z]{3,4})\s*-\s*([A-Z0-9]{2,5})"#
        guard let re = try? NSRegularExpression(pattern: pattern),
              let m = re.firstMatch(in: header, range: NSRange(header.startIndex..., in: header)) else { return nil }
        func g(_ i: Int) -> String { Range(m.range(at: i), in: header).map { String(header[$0]).trimmingCharacters(in: .whitespaces) } ?? "" }
        let name = "\(g(2).capitalized) \(g(1).capitalized)"
        return CrewProfile(name: name, staff: g(3), rank: g(4), base: g(5), fleet: g(6))
    }

    // MARK: - Helpers

    private static func parse(_ s: String) -> Date? { fmt.date(from: String(s.prefix(19))) }

    private static func stops(_ route: String) -> [String] {
        var out: [String] = []
        for c in route.split(separator: "-").map({ $0.trimmingCharacters(in: .whitespaces).uppercased() }) where !c.isEmpty {
            if out.last != c { out.append(c) }
        }
        return out
    }

    /// eCrew's schedule gives report/debrief and route, not sector times: sector times are estimated
    /// (report 60 min before first departure, debrief 30 min after last arrival, ~550 km/h + 15 min).
    private static func estimateLegs(_ f: Flight) -> [FlightLeg] {
        let codes = stops(f.route).map(AirportDB.icao(fromCode:))
        guard codes.count >= 2 else { return [] }
        let pairs = zip(codes, codes.dropFirst()).map { ($0, $1) }
        let blocks = pairs.map { max(35, (AirportDB.distanceKm($0.0, $0.1) / 550 * 60 + 15).rounded()) * 60 }
        let windowStart = f.s.addingTimeInterval(3600)
        let windowEnd = max(windowStart.addingTimeInterval(1800), f.e.addingTimeInterval(-1800))
        let span = windowEnd.timeIntervalSince(windowStart)
        let total = blocks.reduce(0, +)
        let scale = total > span ? span / total : 1
        let ground = pairs.count > 1 ? max(0, (span - total * scale) / Double(pairs.count - 1)) : 0
        var t = windowStart
        var legs: [FlightLeg] = []
        for (i, p) in pairs.enumerated() {
            let dep = t, arr = t.addingTimeInterval(blocks[i] * scale)
            legs.append(FlightLeg(flightNumber: f.number, from: p.0, to: p.1, departure: round(dep), arrival: round(arr),
                                  aircraftType: "—", registration: "—", isDeadhead: f.deadhead, estimated: true))
            t = arr.addingTimeInterval(ground)
        }
        return legs
    }

    private static func round(_ d: Date) -> Date {
        Date(timeIntervalSince1970: (d.timeIntervalSince1970 / 60).rounded() * 60)
    }
}

import Foundation

/// Anything that can return a crew member's roster. Swap the mock for a real
/// airline integration (crew portal scraping, AIMS/Sabre/Jeppesen exports, etc.).
protocol RosterProvider {
    func fetchRoster(for staffID: String) async throws -> [Duty]
}

/// Deterministic, offline roster generator. The same staff ID always yields the
/// same roster; bumping `revision` applies simulated "crew control" changes.
final class MockRosterProvider: RosterProvider {
    static let base = "EIDW"

    var revision: Int {
        get { UserDefaults.standard.integer(forKey: "mock.revision") }
        set { UserDefaults.standard.set(newValue, forKey: "mock.revision") }
    }

    func fetchRoster(for staffID: String) async throws -> [Duty] {
        try await Task.sleep(for: .milliseconds(600))   // feel like a network call
        let cal = Fmt.utcCal
        let monthStart = cal.date(from: cal.dateComponents([.year, .month], from: .now))!
        let end = cal.date(byAdding: .month, value: 2, to: monthStart)!
        var duties = Self.generate(seed: staffID, from: monthStart, to: end)
        if revision > 0 {
            for r in 1...revision { Self.mutate(&duties, revision: r) }
        }
        return duties
    }

    // MARK: Generation

    static func generate(seed: String, from start: Date, to end: Date) -> [Duty] {
        var rng = SeededRNG(seed: seed)
        let cal = Fmt.utcCal
        let destinations = AirportDB.all.map(\.icao).filter { $0 != base }
        var duties: [Duty] = []
        var day = start

        func add(_ duty: Duty) { if duty.day < end { duties.append(duty) } }
        func next() { day = cal.date(byAdding: .day, value: 1, to: day)! }

        while day < end {
            let roll = Int.random(in: 0..<10, using: &rng)
            switch roll {
            case 0...4:
                let length = [1, 1, 2, 3, 4].randomElement(using: &rng)!
                let code = "P\(Int.random(in: 1000...9999, using: &rng))"
                let crew = makeCrew(&rng)
                var origin = base
                for index in 0..<length {
                    let isLast = index == length - 1
                    var legs: [FlightLeg] = []
                    let depHour = Int.random(in: 6...15, using: &rng)
                    var dep = cal.date(bySettingHour: depHour, minute: [0, 15, 30, 45].randomElement(using: &rng)!,
                                       second: 0, of: day)!
                    if length == 1 {
                        let dest = destinations.randomElement(using: &rng)!
                        let out = makeLeg(origin, dest, dep, &rng)
                        dep = out.arrival.addingTimeInterval(50 * 60)
                        legs = [out, makeLeg(dest, base, dep, &rng)]
                    } else {
                        let dest = isLast ? base : destinations.filter { $0 != origin }.randomElement(using: &rng)!
                        legs = [makeLeg(origin, dest, dep, &rng)]
                        origin = dest
                    }
                    let layover = isLast ? nil : legs.last!.to
                    add(Duty(id: Fmt.dayKey.string(from: day), kind: .flight, day: day,
                             start: legs.first!.departure.addingTimeInterval(-60 * 60),
                             end: legs.last!.arrival.addingTimeInterval(30 * 60),
                             pairingCode: code, pairingDay: index + 1, pairingLength: length,
                             legs: legs, crew: crew, layover: layover,
                             hotel: layover.map { "\(AirportDB.airport($0)?.city ?? $0) Airport Hotel" }))
                    next()
                }
                // Rest after a trip
                for _ in 0..<Int.random(in: 1...2, using: &rng) {
                    add(simple(.off, day)); next()
                }
            case 5: add(simple(.standby, day, hours: (5, 17))); next()
            case 6: add(simple(.reserve, day, hours: (6, 14))); next()
            case 7: add(simple(.training, day, hours: (8, 16))); next()
            default:
                if Int.random(in: 0..<100, using: &rng) < 12 {
                    for _ in 0..<3 { add(simple(.leave, day)); next() }
                } else {
                    add(simple(.off, day)); next()
                }
            }
        }
        return duties
    }

    private static func simple(_ kind: DutyKind, _ day: Date, hours: (Int, Int) = (0, 24)) -> Duty {
        let start = day.addingTimeInterval(TimeInterval(hours.0 * 3600))
        let end = day.addingTimeInterval(TimeInterval(hours.1 * 3600))
        return Duty(id: Fmt.dayKey.string(from: day), kind: kind, day: day, start: start, end: end)
    }

    private static func makeLeg(_ from: String, _ to: String, _ dep: Date, _ rng: inout SeededRNG) -> FlightLeg {
        let km = AirportDB.distanceKm(from, to)
        let minutes = (km / 800 * 60 + 25).rounded() // cruise + taxi
        let block = TimeInterval(Int(minutes / 5) * 5 * 60)
        let letters = "ABCDEFGHJKLMNPRSTUVWXYZ"
        let reg = "EI-" + String((0..<3).map { _ in letters.randomElement(using: &rng)! })
        return FlightLeg(flightNumber: "SR\(Int.random(in: 100...999, using: &rng))",
                         from: from, to: to, departure: dep, arrival: dep.addingTimeInterval(block),
                         aircraftType: km > 3000 ? "A330-300" : ["A320neo", "A321neo"].randomElement(using: &rng)!,
                         registration: reg)
    }

    private static let firstNames = ["Aoife", "Liam", "Sofia", "Karim", "Niamh", "Lucas", "Yasmine", "Conor",
                                     "Elena", "Mateo", "Sara", "Owen", "Amira", "Jonas", "Clara", "Rayan"]
    private static let lastNames = ["Byrne", "Martin", "Rossi", "Benali", "Kelly", "Dubois", "Haddad", "Walsh",
                                    "García", "Novak", "Silva", "Murphy", "Larsen", "Costa", "Meyer", "Doyle"]

    private static func makeCrew(_ rng: inout SeededRNG) -> [CrewMember] {
        let roles: [CrewRole] = [.captain, .firstOfficer, .purser, .cabinCrew, .cabinCrew, .cabinCrew]
        return roles.map { role in
            let name = "\(firstNames.randomElement(using: &rng)!) \(lastNames.randomElement(using: &rng)!)"
            return CrewMember(id: String(Int.random(in: 10000...99999, using: &rng)), name: name, role: role)
        }
    }

    // MARK: Simulated changes

    static func mutate(_ duties: inout [Duty], revision: Int) {
        var rng = SeededRNG(seed: "rev-\(revision)")
        let today = Fmt.utcCal.startOfDay(for: .now)
        let future = duties.indices.filter { duties[$0].day > today }
        guard !future.isEmpty else { return }

        switch Int.random(in: 0..<3, using: &rng) {
        case 0: // retime a flight duty
            guard let i = future.filter({ duties[$0].kind == .flight }).randomElement(using: &rng) else { return }
            let shift = TimeInterval([-60, -30, 45, 90].randomElement(using: &rng)! * 60)
            duties[i].legs = duties[i].legs.map {
                var l = $0; l.departure += shift; l.arrival += shift; return l
            }
            duties[i].start += shift; duties[i].end += shift
        case 1: // day off becomes standby
            guard let i = future.filter({ duties[$0].kind == .off }).randomElement(using: &rng) else { return }
            let d = duties[i].day
            duties[i] = simple(.standby, d, hours: (6, 18))
        default: // flight number / aircraft swap
            guard let i = future.filter({ duties[$0].kind == .flight }).randomElement(using: &rng),
                  !duties[i].legs.isEmpty else { return }
            duties[i].legs[0].flightNumber = "SR\(Int.random(in: 100...999, using: &rng))"
            duties[i].legs[0].registration = "EI-FN\(["A", "B", "C"].randomElement(using: &rng)!)"
        }
    }
}

/// SplitMix64 – tiny deterministic PRNG.
struct SeededRNG: RandomNumberGenerator {
    private var state: UInt64
    init(seed: String) {
        // FNV-1a hash of the seed string (String.hashValue is randomised per launch).
        var h: UInt64 = 0xcbf29ce484222325
        for b in seed.utf8 { h = (h ^ UInt64(b)) &* 0x100000001b3 }
        state = h
    }
    mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}

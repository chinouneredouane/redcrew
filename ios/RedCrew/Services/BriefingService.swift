import Foundation
import AVFoundation
import Observation

struct NOTAM: Identifiable, Hashable, Codable {
    enum Category: String, CaseIterable, Codable {
        case runway = "Runway", taxiway = "Taxiway", navaid = "Navaid", lighting = "Lighting",
             obstacle = "Obstacle", airspace = "Airspace", procedure = "Procedure"
        var symbol: String {
            switch self {
            case .runway: "road.lanes"
            case .taxiway: "arrow.triangle.turn.up.right.diamond"
            case .navaid: "dot.radiowaves.left.and.right"
            case .lighting: "lightbulb"
            case .obstacle: "exclamationmark.triangle"
            case .airspace: "circle.dashed"
            case .procedure: "list.bullet.rectangle"
            }
        }
    }
    var id: String
    var icao: String
    var category: Category
    var text: String
    var isCritical: Bool
}

struct Briefing: Identifiable, Hashable, Codable {
    struct Section: Hashable, Codable {
        var title: String
        var symbol: String
        var body: String
    }
    var id = UUID()
    var createdAt: Date
    var flightNumber: String
    var route: String
    var departure: Date
    var summary: String
    var sections: [Section]
    var notams: [NOTAM]

    var spokenText: String {
        ([ "Briefing for \(flightNumber), \(route).", summary ] + sections.map { "\($0.title). \($0.body)" })
            .joined(separator: " ")
    }
}

/// Builds a pre-flight briefing from weather + NOTAMs.
/// The summariser is rule-based so it runs offline; you can replace `summarise`
/// with Apple's on-device Foundation Models framework (iOS 26+) or a server LLM.
enum BriefingService {
    static func makeBriefing(leg: FlightLeg, hidden: Set<String>) async -> Briefing {
        let wx = await WeatherService.shared.weather(for: [leg.from, leg.to])
        let dep = wx.first { $0.icao == leg.from }
        let arr = wx.first { $0.icao == leg.to }
        let notams = (mockNOTAMs(leg.from) + mockNOTAMs(leg.to))
            .filter { !hidden.contains($0.category.rawValue) }

        var sections: [Briefing.Section] = []
        for (label, station) in [("Departure", dep), ("Arrival", arr)] {
            guard let station, let m = station.metar else { continue }
            let d = m.decoded
            var body = "\(AirportDB.iata(station.icao)) is \(m.category.rawValue). Wind \(d.windText), visibility \(d.visibilityText), ceiling \(d.ceilingText)."
            if let t = d.temperatureC { body += " Temperature \(t)°C." }
            if let taf = station.taf, taf.raw.contains("TEMPO") || taf.raw.contains("PROB") {
                body += " Forecast includes temporary deteriorations – review the TAF."
            }
            sections.append(.init(title: "\(label) weather", symbol: "cloud.sun", body: body))
        }
        let critical = notams.filter(\.isCritical)
        sections.append(.init(
            title: "NOTAMs", symbol: "doc.text.magnifyingglass",
            body: critical.isEmpty
                ? "\(notams.count) NOTAMs shown, none flagged as critical."
                : critical.map { "\(AirportDB.iata($0.icao)): \($0.text)" }.joined(separator: " ")))

        return Briefing(createdAt: .now, flightNumber: leg.flightNumber, route: leg.routeText,
                        departure: leg.departure,
                        summary: summarise(dep: dep, arr: arr, critical: critical.count),
                        sections: sections, notams: notams)
    }

    static func summarise(dep: StationWeather?, arr: StationWeather?, critical: Int) -> String {
        let cats = [dep?.metar?.category, arr?.metar?.category].compactMap { $0 }
        var lines: [String] = []
        if cats.contains(.lifr) || cats.contains(.ifr) {
            lines.append("Instrument conditions expected – check alternates and fuel.")
        } else if cats.contains(.mvfr) {
            lines.append("Marginal conditions at one end; generally workable.")
        } else if !cats.isEmpty {
            lines.append("Good weather at both ends.")
        }
        if let g = [dep?.metar?.decoded.gustKt, arr?.metar?.decoded.gustKt].compactMap({ $0 }).max(), g >= 25 {
            lines.append("Gusts up to \(g) kt – brief crosswind technique.")
        }
        lines.append(critical == 0 ? "No critical NOTAMs." : "\(critical) critical NOTAM\(critical == 1 ? "" : "s") to review.")
        return lines.joined(separator: " ")
    }

    static func mockNOTAMs(_ icao: String) -> [NOTAM] {
        var rng = SeededRNG(seed: icao + Fmt.dayKey.string(from: .now))
        let templates: [(NOTAM.Category, String, Bool)] = [
            (.runway, "RWY 10/28 CLSD 0100-0500 DUE TO MAINT", true),
            (.taxiway, "TWY B BTN B2 AND B4 CLSD", false),
            (.navaid, "ILS RWY 28 GP U/S", true),
            (.lighting, "RWY 16 APCH LGT U/S", false),
            (.obstacle, "CRANE 2.1NM E OF ARP 320FT AMSL, LGTD", false),
            (.airspace, "TEMPO RESTRICTED AREA ACTIVE SFC-FL095", false),
            (.procedure, "RNP APCH RWY 34 NOT AVBL", false),
        ]
        return templates.shuffled(using: &rng).prefix(Int.random(in: 2...5, using: &rng)).enumerated().map { i, t in
            NOTAM(id: "\(icao)-A\(1000 + i)/26", icao: icao, category: t.0, text: t.1, isCritical: t.2)
        }
    }
}

/// Saved briefings (the "archive").
@Observable @MainActor
final class BriefingArchive {
    static let shared = BriefingArchive()
    private(set) var items: [Briefing] = []
    private let cache = DiskCache()

    private init() { items = cache.load([Briefing].self, "briefings.json") ?? [] }

    func save(_ b: Briefing) {
        items.removeAll { $0.flightNumber == b.flightNumber && $0.departure == b.departure }
        items.insert(b, at: 0)
        items = Array(items.prefix(30))
        cache.save(items, "briefings.json")
    }

    func delete(at offsets: IndexSet) {
        items.remove(atOffsets: offsets)
        cache.save(items, "briefings.json")
    }
}

/// Text-to-speech for briefings.
@Observable @MainActor
final class SpeechReader: NSObject, AVSpeechSynthesizerDelegate {
    private(set) var isSpeaking = false
    @ObservationIgnored private let synth = AVSpeechSynthesizer()

    override init() {
        super.init()
        synth.delegate = self
    }

    func toggle(_ text: String) {
        if synth.isSpeaking {
            synth.stopSpeaking(at: .immediate)
            return
        }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        let u = AVSpeechUtterance(string: text)
        u.rate = AVSpeechUtteranceDefaultSpeechRate * 1.05
        u.voice = AVSpeechSynthesisVoice(language: "en-GB")
        synth.speak(u)
    }

    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        Task { @MainActor in self.isSpeaking = true }
    }
    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in self.isSpeaking = false }
    }
    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in self.isSpeaking = false }
    }
}

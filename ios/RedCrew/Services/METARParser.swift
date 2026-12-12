import Foundation

/// Minimal METAR decoder – enough to compute flight category and show the key elements.
/// Handles US (statute miles) and ICAO (metres / CAVOK) formats.
enum METARParser {
    struct Decoded: Hashable {
        var windDirection: Int?      // nil = variable
        var windSpeedKt: Int?
        var gustKt: Int?
        var visibilitySM: Double?
        var ceilingFt: Int?          // lowest BKN / OVC / VV layer
        var clouds: [String] = []    // e.g. "BKN 2500 ft"
        var temperatureC: Int?
        var dewpointC: Int?
        var qnh: String?
        var isCAVOK = false

        var category: FlightCategory {
            FlightCategory.from(visibilitySM: visibilitySM, ceilingFt: isCAVOK ? nil : ceilingFt)
        }

        var windText: String {
            guard let speed = windSpeedKt else { return "—" }
            if speed == 0 { return "Calm" }
            let dir = windDirection.map { String(format: "%03d°", $0) } ?? "VRB"
            let gust = gustKt.map { "G\($0)" } ?? ""
            return "\(dir) \(speed)\(gust) kt"
        }

        var visibilityText: String {
            if isCAVOK { return "CAVOK" }
            guard let v = visibilitySM else { return "—" }
            if v >= 6 { return "10+ km" }
            let km = v * 1.609
            return km < 5 ? String(format: "%.1f km", km) : String(format: "%.0f km", km)
        }

        var ceilingText: String {
            if isCAVOK { return "None" }
            return ceilingFt.map { "\($0) ft" } ?? "None"
        }
    }

    static func decode(_ raw: String) -> Decoded {
        var d = Decoded()
        let stopWords: Set<String> = ["RMK", "TEMPO", "BECMG", "NOSIG"]
        var tokens: [String] = []
        for t in raw.split(separator: " ").map(String.init) {
            if stopWords.contains(t) { break }
            tokens.append(t)
        }

        var i = 0
        while i < tokens.count {
            let t = tokens[i]

            if t == "CAVOK" {
                d.isCAVOK = true
                d.visibilitySM = 10
            } else if let m = t.wholeMatch(of: /(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)/) {
                let factor = m.output.4 == "MPS" ? 1.944 : 1.0
                d.windDirection = Int(m.output.1)
                d.windSpeedKt = Int((Double(m.output.2) ?? 0) * factor)
                d.gustKt = m.output.3.flatMap { Double($0) }.map { Int($0 * factor) }
            } else if t.hasSuffix("SM"), d.visibilitySM == nil {
                var value = fraction(String(t.dropLast(2)))
                // "1 1/2SM" – whole number in previous token
                if i > 0, let whole = Int(tokens[i - 1]), whole < 10, t.contains("/") {
                    value = (value ?? 0) + Double(whole)
                }
                d.visibilitySM = value
            } else if let m = t.wholeMatch(of: /(\d{4})(?:NDV)?/), d.visibilitySM == nil {
                let metres = Double(m.output.1) ?? 0
                d.visibilitySM = metres >= 9999 ? 10 : metres / 1609.34
            } else if let m = t.wholeMatch(of: /(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?/) {
                let cover = String(m.output.1)
                if let hundreds = Int(m.output.2) {
                    let base = hundreds * 100
                    d.clouds.append("\(cover) \(base) ft" + (m.output.3.map { " \($0)" } ?? ""))
                    if ["BKN", "OVC", "VV"].contains(cover) {
                        d.ceilingFt = min(d.ceilingFt ?? .max, base)
                    }
                }
            } else if let m = t.wholeMatch(of: /(M?\d{2})\/(M?\d{2})?/) {
                d.temperatureC = signed(String(m.output.1))
                d.dewpointC = m.output.2.map { signed(String($0)) }
            } else if t.wholeMatch(of: /[QA]\d{4}/) != nil {
                d.qnh = t.hasPrefix("Q") ? "\(t.dropFirst()) hPa" : "\(t.dropFirst(1).prefix(2)).\(t.suffix(2)) inHg"
            } else if t == "SKC" || t == "CLR" || t == "NSC" || t == "NCD" {
                d.clouds.append(t)
            }
            i += 1
        }
        return d
    }

    /// "1/2" -> 0.5, "M1/4" -> 0.25, "P6" -> 6, "10" -> 10
    private static func fraction(_ s: String) -> Double? {
        let clean = s.trimmingCharacters(in: CharacterSet(charactersIn: "MP"))
        let parts = clean.split(separator: "/")
        if parts.count == 2, let n = Double(parts[0]), let den = Double(parts[1]), den != 0 { return n / den }
        return Double(clean)
    }

    private static func signed(_ s: String) -> Int {
        s.hasPrefix("M") ? -(Int(s.dropFirst()) ?? 0) : (Int(s) ?? 0)
    }
}

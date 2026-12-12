import Foundation

/// Fetches live METAR/TAF from the free NOAA Aviation Weather Center API.
/// Docs: https://aviationweather.gov/data/api/
actor WeatherService {
    static let shared = WeatherService()

    private struct APIMetar: Decodable {
        let icaoId: String?
        let rawOb: String?
        let name: String?
        let obsTime: Int?
    }
    private struct APITaf: Decodable {
        let icaoId: String?
        let rawTAF: String?
    }

    private var cache: [String: (StationWeather, Date)] = [:]
    private let ttl: TimeInterval = 10 * 60
    private let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 12
        return URLSession(configuration: c)
    }()

    func weather(for icaos: [String], force: Bool = false) async -> [StationWeather] {
        let ids = Array(Set(icaos.map { $0.uppercased() })).sorted()
        let stale = ids.filter { id in
            guard !force, let entry = cache[id] else { return true }
            return Date().timeIntervalSince(entry.1) > ttl
        }

        if !stale.isEmpty {
            do {
                async let metars = fetchMETARs(stale)
                async let tafs = fetchTAFs(stale)
                let (m, t) = try await (metars, tafs)
                for id in stale {
                    cache[id] = (StationWeather(icao: id, metar: m[id], taf: t[id]), Date())
                }
            } catch {
                // Offline: fall back to cached or bundled sample data so the UI still works.
                for id in stale where cache[id] == nil {
                    cache[id] = (SampleWeather.station(id), Date.distantPast)
                }
            }
        }
        return ids.compactMap { cache[$0]?.0 }
    }

    private func url(_ product: String, _ ids: [String]) -> URL {
        var c = URLComponents(string: "https://aviationweather.gov/api/data/\(product)")!
        c.queryItems = [.init(name: "ids", value: ids.joined(separator: ",")), .init(name: "format", value: "json")]
        return c.url!
    }

    private func fetchMETARs(_ ids: [String]) async throws -> [String: METARReport] {
        let (data, _) = try await session.data(from: url("metar", ids))
        if data.isEmpty { return [:] }
        let items = try JSONDecoder().decode([APIMetar].self, from: data)
        var out: [String: METARReport] = [:]
        for item in items {
            guard let id = item.icaoId, let raw = item.rawOb, out[id] == nil else { continue }
            out[id] = METARReport(icao: id, stationName: item.name, raw: raw,
                                  observed: item.obsTime.map { Date(timeIntervalSince1970: TimeInterval($0)) },
                                  decoded: METARParser.decode(raw))
        }
        return out
    }

    private func fetchTAFs(_ ids: [String]) async throws -> [String: TAFReport] {
        let (data, _) = try await session.data(from: url("taf", ids))
        if data.isEmpty { return [:] }
        let items = try JSONDecoder().decode([APITaf].self, from: data)
        var out: [String: TAFReport] = [:]
        for item in items {
            guard let id = item.icaoId, let raw = item.rawTAF, out[id] == nil else { continue }
            out[id] = TAFReport(icao: id, raw: raw)
        }
        return out
    }
}

enum SampleWeather {
    static func station(_ icao: String) -> StationWeather {
        let samples = [
            "\(icao) 121230Z 24012KT 9999 FEW030 SCT045 09/04 Q1018 NOSIG",
            "\(icao) 121230Z 19018G28KT 6000 -RA BKN012 OVC025 11/09 Q1004",
            "\(icao) 121230Z 00000KT 0400 FG VV002 03/03 Q1027",
            "\(icao) 121230Z 31008KT CAVOK 14/02 Q1021",
        ]
        let raw = samples[icao.unicodeScalars.reduce(0) { $0 + Int($1.value) } % samples.count]
        let taf = "TAF \(icao) 121100Z 1212/1318 23012KT 9999 SCT030 TEMPO 1214/1218 5000 SHRA BKN014 BECMG 1300/1302 30008KT"
        return StationWeather(
            icao: icao,
            metar: METARReport(icao: icao, stationName: AirportDB.airport(icao)?.name, raw: raw,
                               observed: nil, decoded: METARParser.decode(raw)),
            taf: TAFReport(icao: icao, raw: taf),
            isSample: true)
    }
}

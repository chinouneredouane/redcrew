import Foundation
import CoreLocation

struct Airport: Codable, Hashable, Identifiable {
    let icao: String
    let iata: String
    let name: String
    let city: String
    let lat: Double
    let lon: Double

    var id: String { icao }
    var coordinate: CLLocationCoordinate2D { .init(latitude: lat, longitude: lon) }
}

/// Small built-in airport database. A real app would ship a full dataset (e.g. OurAirports CSV).
enum AirportDB {
    static let all: [Airport] = [
        Airport(icao: "EIDW", iata: "DUB", name: "Dublin", city: "Dublin", lat: 53.4213, lon: -6.2701),
        Airport(icao: "EGLL", iata: "LHR", name: "Heathrow", city: "London", lat: 51.4700, lon: -0.4543),
        Airport(icao: "LFPG", iata: "CDG", name: "Charles de Gaulle", city: "Paris", lat: 49.0097, lon: 2.5479),
        Airport(icao: "EHAM", iata: "AMS", name: "Schiphol", city: "Amsterdam", lat: 52.3105, lon: 4.7683),
        Airport(icao: "LEMD", iata: "MAD", name: "Barajas", city: "Madrid", lat: 40.4983, lon: -3.5676),
        Airport(icao: "LEBL", iata: "BCN", name: "El Prat", city: "Barcelona", lat: 41.2974, lon: 2.0833),
        Airport(icao: "LIRF", iata: "FCO", name: "Fiumicino", city: "Rome", lat: 41.8003, lon: 12.2389),
        Airport(icao: "EDDF", iata: "FRA", name: "Frankfurt", city: "Frankfurt", lat: 50.0379, lon: 8.5622),
        Airport(icao: "LPPT", iata: "LIS", name: "Humberto Delgado", city: "Lisbon", lat: 38.7742, lon: -9.1342),
        Airport(icao: "DAAG", iata: "ALG", name: "Houari Boumediene", city: "Algiers", lat: 36.6910, lon: 3.2154),
        Airport(icao: "KJFK", iata: "JFK", name: "John F. Kennedy", city: "New York", lat: 40.6413, lon: -73.7781),
        Airport(icao: "KBOS", iata: "BOS", name: "Logan", city: "Boston", lat: 42.3656, lon: -71.0096),
    ]

    private static let byICAO = Dictionary(uniqueKeysWithValues: all.map { ($0.icao, $0) })

    static func airport(_ icao: String) -> Airport? { byICAO[icao.uppercased()] }
    static func iata(_ icao: String) -> String { byICAO[icao]?.iata ?? icao }

    /// Great-circle distance in km.
    static func distanceKm(_ a: String, _ b: String) -> Double {
        guard let x = airport(a), let y = airport(b) else { return 800 }
        let l1 = CLLocation(latitude: x.lat, longitude: x.lon)
        let l2 = CLLocation(latitude: y.lat, longitude: y.lon)
        return l1.distance(from: l2) / 1000
    }
}

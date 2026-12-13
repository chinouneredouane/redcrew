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
        // Algeria + Domestic Airlines network (coordinates approximate)
        Airport(icao: "DAOO", iata: "ORN", name: "Es Sénia", city: "Oran", lat: 35.6239, lon: -0.6212),
        Airport(icao: "DABC", iata: "CZL", name: "Mohamed Boudiaf", city: "Constantine", lat: 36.276, lon: 6.6204),
        Airport(icao: "DABB", iata: "AAE", name: "Rabah Bitat", city: "Annaba", lat: 36.8222, lon: 7.8092),
        Airport(icao: "DAUH", iata: "HME", name: "Oued Irara", city: "Hassi Messaoud", lat: 31.673, lon: 6.1404),
        Airport(icao: "DAAT", iata: "TMR", name: "Aguenar", city: "Tamanrasset", lat: 22.8115, lon: 5.4511),
        Airport(icao: "DAAV", iata: "GJL", name: "Ferhat Abbas", city: "Jijel", lat: 36.7951, lon: 5.8736),
        Airport(icao: "DAAE", iata: "BJA", name: "Soummam", city: "Béjaïa", lat: 36.712, lon: 5.0699),
        Airport(icao: "DAON", iata: "TLM", name: "Zenata", city: "Tlemcen", lat: 35.0167, lon: -1.45),
        Airport(icao: "DAUE", iata: "ELG", name: "El Golea", city: "El Menia", lat: 30.5713, lon: 2.8596),
        Airport(icao: "DAUU", iata: "OGX", name: "Ain Beida", city: "Ouargla", lat: 31.9172, lon: 5.4128),
        Airport(icao: "DAUZ", iata: "IAM", name: "Zarzaitine", city: "In Amenas", lat: 28.0515, lon: 9.6429),
        Airport(icao: "DAUA", iata: "AZR", name: "Touat", city: "Adrar", lat: 27.8376, lon: -0.1864),
        Airport(icao: "DAUK", iata: "TGR", name: "Sidi Mahdi", city: "Touggourt", lat: 33.0678, lon: 6.0887),
        Airport(icao: "DAAP", iata: "VVZ", name: "Takhamalt", city: "Illizi", lat: 26.7235, lon: 8.6225),
        Airport(icao: "DAUG", iata: "GHA", name: "Noumérat", city: "Ghardaïa", lat: 32.3841, lon: 3.7941),
        Airport(icao: "DAUB", iata: "BSK", name: "Mohamed Khider", city: "Biskra", lat: 34.7933, lon: 5.7382),
        Airport(icao: "DAUI", iata: "INZ", name: "In Salah", city: "In Salah", lat: 27.251, lon: 2.512),
        Airport(icao: "DAOF", iata: "TIN", name: "Commandant Ferradj", city: "Tindouf", lat: 27.7004, lon: -8.1671),
        Airport(icao: "DAUT", iata: "TMX", name: "Cheikh Sidi Ameur", city: "Timimoun", lat: 29.2371, lon: 0.276),
        Airport(icao: "DABT", iata: "BLJ", name: "Mostépha Ben Boulaid", city: "Batna", lat: 35.7521, lon: 6.3086),
        Airport(icao: "DAAS", iata: "QSF", name: "8 Mai 1945", city: "Sétif", lat: 36.1781, lon: 5.3245),
        Airport(icao: "DAOR", iata: "CBH", name: "Boudghene Ben Ali Lotfi", city: "Béchar", lat: 31.6457, lon: -2.2699),
        Airport(icao: "DAAJ", iata: "DJG", name: "Tiska", city: "Djanet", lat: 24.2928, lon: 9.4524),
        Airport(icao: "DABS", iata: "TEE", name: "Cheikh Larbi Tébessi", city: "Tébessa", lat: 35.4316, lon: 8.1207),
        Airport(icao: "DAFH", iata: "HRM", name: "Tilrempt", city: "Hassi R'Mel", lat: 32.9304, lon: 3.3115),
        Airport(icao: "DAUL", iata: "LOO", name: "Molay Ahmed Medeghri", city: "Laghouat", lat: 33.7644, lon: 2.9283),
        Airport(icao: "DAOY", iata: "EBH", name: "El Bayadh", city: "El Bayadh", lat: 33.7217, lon: 1.0925),
        Airport(icao: "DAOB", iata: "TID", name: "Abdelhafid Boussouf", city: "Tiaret", lat: 35.3411, lon: 1.4632),
        Airport(icao: "LFML", iata: "MRS", name: "Provence", city: "Marseille", lat: 43.4393, lon: 5.2214),
        Airport(icao: "LFLL", iata: "LYS", name: "Saint-Exupéry", city: "Lyon", lat: 45.7256, lon: 5.0811),
        Airport(icao: "LFPO", iata: "ORY", name: "Orly", city: "Paris", lat: 48.7262, lon: 2.3652),
        Airport(icao: "LTFM", iata: "IST", name: "Istanbul", city: "Istanbul", lat: 41.2753, lon: 28.7519),
        Airport(icao: "DTTA", iata: "TUN", name: "Carthage", city: "Tunis", lat: 36.851, lon: 10.2272),
    ]

    private static let byICAO = Dictionary(uniqueKeysWithValues: all.map { ($0.icao, $0) })

    static func airport(_ icao: String) -> Airport? { byICAO[icao.uppercased()] }
    private static let byIATA = Dictionary(all.map { ($0.iata, $0) }, uniquingKeysWith: { a, _ in a })
    /// "ALG" → "DAAG"; ICAO codes and unknown codes are returned unchanged.
    static func icao(fromCode code: String) -> String {
        let c = code.uppercased()
        if byICAO[c] != nil { return c }
        return byIATA[c]?.icao ?? c
    }
    static func iata(_ icao: String) -> String { byICAO[icao]?.iata ?? icao }

    /// Great-circle distance in km.
    static func distanceKm(_ a: String, _ b: String) -> Double {
        guard let x = airport(a), let y = airport(b) else { return 800 }
        let l1 = CLLocation(latitude: x.lat, longitude: x.lon)
        let l2 = CLLocation(latitude: y.lat, longitude: y.lon)
        return l1.distance(from: l2) / 1000
    }
}

import SwiftUI
import MapKit
import Combine

/// Simulated ADS-B tracking: the aircraft moves along the great-circle route
/// according to schedule. Swap `position(at:)` for a real feed
/// (e.g. OpenSky Network REST API, ADS-B Exchange) keyed on the registration's ICAO24 hex.
struct FlightTrackView: View {
    let leg: FlightLeg
    @State private var progress: Double = 0
    @State private var isLive = true
    @State private var camera: MapCameraPosition = .automatic

    private let timer = Timer.publish(every: 5, on: .main, in: .common).autoconnect()

    private var from: Airport? { AirportDB.airport(leg.from) }
    private var to: Airport? { AirportDB.airport(leg.to) }

    var body: some View {
        ZStack(alignment: .bottom) {
            Map(position: $camera) {
                if let from, let to {
                    MapPolyline(MKGeodesicPolyline(coordinates: [from.coordinate, to.coordinate], count: 2))
                        .stroke(Color.accentColor.opacity(0.6), style: StrokeStyle(lineWidth: 3, dash: [6, 6]))
                    Marker(from.iata, systemImage: "airplane.departure", coordinate: from.coordinate)
                    Marker(to.iata, systemImage: "airplane.arrival", coordinate: to.coordinate)
                    Annotation(leg.flightNumber, coordinate: Geo.interpolate(from.coordinate, to.coordinate, progress)) {
                        Image(systemName: "airplane")
                            .font(.title2)
                            .foregroundStyle(.white)
                            .padding(8)
                            .background(Color.accentColor, in: Circle())
                            .rotationEffect(.degrees(Geo.bearing(from.coordinate, to.coordinate, at: progress) - 90))
                    }
                }
            }
            .mapStyle(.standard(elevation: .realistic, pointsOfInterest: .excludingAll))

            panel
        }
        .navigationTitle("\(leg.flightNumber) · \(leg.registration)")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear(perform: updateFromClock)
        .onReceive(timer) { _ in if isLive { updateFromClock() } }
    }

    private var panel: some View {
        let km = AirportDB.distanceKm(leg.from, leg.to)
        let remaining = Int(km * (1 - progress) / 1.852)
        let alt = progress < 0.1 ? Int(progress / 0.1 * 36000) : progress > 0.88 ? Int((1 - progress) / 0.12 * 36000) : 36000
        return VStack(spacing: 12) {
            HStack {
                StatTile(value: phase, label: "Phase")
                StatTile(value: progress > 0 && progress < 1 ? "FL\(alt / 100)" : "—", label: "Altitude")
                StatTile(value: "\(remaining) nm", label: "To go")
            }
            ProgressView(value: progress).tint(Color.accentColor)
            HStack {
                Toggle("Live", isOn: $isLive).toggleStyle(.button).font(.caption)
                Slider(value: $progress, in: 0...1, onEditingChanged: { _ in isLive = false })
            }
            Text(isLive ? "Simulated position from schedule" : "Scrubbing — drag to preview route")
                .font(.caption2).foregroundStyle(.secondary)
        }
        .padding()
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .padding()
    }

    private var phase: String {
        switch progress {
        case ..<0.001: "Scheduled"
        case ..<0.1: "Climb"
        case ..<0.88: "Cruise"
        case ..<0.999: "Descent"
        default: "Landed"
        }
    }

    private func updateFromClock() {
        let total = leg.arrival.timeIntervalSince(leg.departure)
        let elapsed = Date().timeIntervalSince(leg.departure)
        withAnimation(.easeInOut) { progress = min(max(elapsed / total, 0), 1) }
    }
}

/// Great-circle helpers.
enum Geo {
    private static func rad(_ d: Double) -> Double { d * .pi / 180 }
    private static func deg(_ r: Double) -> Double { r * 180 / .pi }

    static func interpolate(_ a: CLLocationCoordinate2D, _ b: CLLocationCoordinate2D, _ f: Double) -> CLLocationCoordinate2D {
        let φ1 = rad(a.latitude), λ1 = rad(a.longitude), φ2 = rad(b.latitude), λ2 = rad(b.longitude)
        let d = 2 * asin(sqrt(pow(sin((φ2 - φ1) / 2), 2) + cos(φ1) * cos(φ2) * pow(sin((λ2 - λ1) / 2), 2)))
        guard d > 0 else { return a }
        let A = sin((1 - f) * d) / sin(d), B = sin(f * d) / sin(d)
        let x = A * cos(φ1) * cos(λ1) + B * cos(φ2) * cos(λ2)
        let y = A * cos(φ1) * sin(λ1) + B * cos(φ2) * sin(λ2)
        let z = A * sin(φ1) + B * sin(φ2)
        return .init(latitude: deg(atan2(z, sqrt(x * x + y * y))), longitude: deg(atan2(y, x)))
    }

    /// Initial bearing (degrees from north) at fraction `f` of the route.
    static func bearing(_ a: CLLocationCoordinate2D, _ b: CLLocationCoordinate2D, at f: Double) -> Double {
        let p = interpolate(a, b, min(f, 0.999))
        let φ1 = rad(p.latitude), φ2 = rad(b.latitude), Δλ = rad(b.longitude - p.longitude)
        let y = sin(Δλ) * cos(φ2)
        let x = cos(φ1) * sin(φ2) - sin(φ1) * cos(φ2) * cos(Δλ)
        return deg(atan2(y, x))
    }
}

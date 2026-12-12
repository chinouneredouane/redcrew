import SwiftUI

enum Theme {
    static let flight = Color.accentColor
    static let night = Color(red: 0.16, green: 0.02, blue: 0.04)
    static let horizon = LinearGradient(
        colors: [Color(red: 0.24, green: 0.03, blue: 0.06), Color(red: 0.84, green: 0.15, blue: 0.18)],
        startPoint: .topLeading, endPoint: .bottomTrailing)
    static let corner: CGFloat = 16
}

// MARK: - Formatting

enum Fmt {
    private static func formatter(_ format: String, utc: Bool) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = format
        f.timeZone = utc ? TimeZone(identifier: "UTC") : .current
        return f
    }
    private static let timeUTC = formatter("HH:mm", utc: true)
    private static let timeLocal = formatter("HH:mm", utc: false)
    static let dayKey = formatter("yyyy-MM-dd", utc: true)

    static func time(_ date: Date, utc: Bool) -> String {
        (utc ? timeUTC : timeLocal).string(from: date) + (utc ? "Z" : "")
    }
    static func duration(_ t: TimeInterval) -> String {
        let m = Int(t / 60)
        return String(format: "%d:%02d", m / 60, m % 60)
    }

    static func dayNumber(_ d: Date) -> String { utcCal.component(.day, from: d).description }
    static func weekday(_ d: Date) -> String { formatter("EEE", utc: true).string(from: d).uppercased() }
    static func longDay(_ d: Date) -> String { formatter("EEEE d MMMM", utc: true).string(from: d) }
    static func month(_ d: Date) -> String { formatter("MMMM yyyy", utc: true).string(from: d) }

    static func relative(_ d: Date) -> String {
        RelativeDateTimeFormatter().localizedString(for: d, relativeTo: .now)
    }

    static var utcCal: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()
}

// MARK: - Reusable components

struct Card<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }
}

struct Pill: View {
    let text: String
    let color: Color
    var body: some View {
        Text(text)
            .font(.caption.weight(.bold))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .foregroundStyle(color)
            .background(color.opacity(0.15), in: Capsule())
    }
}

struct StatTile: View {
    let value: String
    let label: String
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.title3.weight(.semibold)).monospacedDigit()
            Text(label).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct AirportCode: View {
    let icao: String
    let time: String
    var alignment: HorizontalAlignment = .leading
    var body: some View {
        VStack(alignment: alignment, spacing: 2) {
            Text(AirportDB.iata(icao)).font(.system(.title, design: .rounded, weight: .bold))
            Text(time).font(.subheadline).monospacedDigit().foregroundStyle(.secondary)
            Text(AirportDB.airport(icao)?.city ?? icao).font(.caption2).foregroundStyle(.tertiary)
        }
    }
}

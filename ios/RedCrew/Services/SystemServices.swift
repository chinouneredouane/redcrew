import Foundation
import UserNotifications
import EventKit
import BackgroundTasks

// MARK: - Local notifications

enum NotificationManager {
    @discardableResult
    static func requestAuthorization() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    static func notify(changes: [RosterChange]) async {
        guard let first = changes.first else { return }
        let content = UNMutableNotificationContent()
        content.title = changes.count == 1 ? "Roster changed" : "\(changes.count) roster changes"
        content.body = changes.count == 1
            ? "\(Fmt.longDay(first.day)): \(first.after ?? "removed")"
            : "Duties updated from \(Fmt.longDay(first.day)). Tap to review."
        content.sound = .default
        let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        try? await UNUserNotificationCenter.current().add(request)
    }

    /// Reminder before report time, e.g. 90 minutes before.
    static func scheduleReportReminder(for duty: Duty, minutesBefore: Int = 90) async {
        guard let report = duty.reportTime else { return }
        let fire = report.addingTimeInterval(TimeInterval(-minutesBefore * 60))
        guard fire > .now else { return }
        let content = UNMutableNotificationContent()
        content.title = "Report in \(minutesBefore) min"
        content.body = duty.routeText
        let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
        let request = UNNotificationRequest(identifier: "report-\(duty.id)", content: content,
                                            trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false))
        try? await UNUserNotificationCenter.current().add(request)
    }
}

// MARK: - Apple Calendar export

enum CalendarExporter {
    enum ExportError: LocalizedError {
        case denied
        var errorDescription: String? { "Calendar access was denied. Enable it in Settings." }
    }

    /// Writes every working duty in `duties` to the default calendar. Returns number of events added.
    static func export(_ duties: [Duty]) async throws -> Int {
        let store = EKEventStore()
        guard try await store.requestWriteOnlyAccessToEvents() else { throw ExportError.denied }
        var count = 0
        for duty in duties where duty.kind.isWorking {
            if duty.kind == .flight {
                for leg in duty.legs {
                    let e = EKEvent(eventStore: store)
                    e.title = "✈︎ \(leg.flightNumber) \(leg.routeText)"
                    e.startDate = leg.departure
                    e.endDate = leg.arrival
                    e.notes = "\(leg.aircraftType) \(leg.registration)\nPairing \(duty.pairingCode ?? "-")"
                    e.calendar = store.defaultCalendarForNewEvents
                    try store.save(e, span: .thisEvent, commit: false)
                    count += 1
                }
            } else {
                let e = EKEvent(eventStore: store)
                e.title = duty.kind.title
                e.startDate = duty.start
                e.endDate = duty.end
                e.calendar = store.defaultCalendarForNewEvents
                try store.save(e, span: .thisEvent, commit: false)
                count += 1
            }
        }
        try store.commit()
        return count
    }
}

// MARK: - Background refresh (detects roster changes while the app is closed)

enum BackgroundRefresh {
    static let identifier = "com.example.RedCrew.refresh"

    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
            schedule()
            let work = Task { @MainActor in
                await RosterStore.shared.bootstrap()
                _ = await RosterStore.shared.refresh()
                task.setTaskCompleted(success: true)
            }
            task.expirationHandler = { work.cancel() }
        }
    }

    static func schedule() {
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 30 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }
}

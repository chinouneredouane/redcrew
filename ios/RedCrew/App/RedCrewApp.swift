import SwiftUI

@main
struct RedCrewApp: App {
    @State private var store = RosterStore.shared
    @State private var settings = AppSettings.shared
    @Environment(\.scenePhase) private var scenePhase

    init() {
        BackgroundRefresh.register()
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if settings.hasOnboarded {
                    RootTabView()
                        .task { await store.bootstrap() }
                } else {
                    OnboardingView()
                }
            }
            .environment(store)
            .environment(settings)
            .animation(.default, value: settings.hasOnboarded)
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { BackgroundRefresh.schedule() }
            if phase == .active, settings.hasOnboarded { Task { await store.bootstrap() } }
        }
    }
}

struct RootTabView: View {
    @Environment(RosterStore.self) private var store

    var body: some View {
        TabView {
            RosterView()
                .tabItem { Label("Roster", systemImage: "calendar") }
            WeatherListView()
                .tabItem { Label("Weather", systemImage: "cloud.sun") }
            BriefingsListView()
                .tabItem { Label("Briefings", systemImage: "doc.text.magnifyingglass") }
            ChangesView()
                .tabItem { Label("Changes", systemImage: "arrow.triangle.2.circlepath") }
                .badge(store.unseenChanges)
            SettingsView()
                .tabItem { Label("Settings", systemImage: "gearshape") }
        }
    }
}

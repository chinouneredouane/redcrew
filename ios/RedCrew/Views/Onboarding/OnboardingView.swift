import SwiftUI

/// Mock airline sign-in. A real app would authenticate against the airline's crew portal.
struct OnboardingView: View {
    @Environment(AppSettings.self) private var settings
    @State private var airline = AppSettings.airlines[0]
    @State private var staffID = ""
    @State private var password = ""
    @State private var isSigningIn = false
    @FocusState private var focused: Bool

    private var canSignIn: Bool { staffID.count >= 4 && password.count >= 4 }

    var body: some View {
        ZStack {
            Theme.horizon.ignoresSafeArea()
            VStack(spacing: 28) {
                Spacer()
                VStack(spacing: 10) {
                    Image(systemName: "airplane.departure")
                        .font(.system(size: 54, weight: .semibold))
                        .padding(22)
                        .background(.white.opacity(0.15), in: Circle())
                    Text("RedCrew").font(.largeTitle.bold())
                    Text("Your roster, weather and briefings — in your pocket.")
                        .font(.subheadline).multilineTextAlignment(.center).opacity(0.8)
                }
                .foregroundStyle(.white)

                VStack(spacing: 12) {
                    Menu {
                        Picker("Airline", selection: $airline) {
                            ForEach(AppSettings.airlines, id: \.self) { Text($0) }
                        }
                    } label: {
                        HStack {
                            Image(systemName: "building.columns")
                            Text(airline)
                            Spacer()
                            Image(systemName: "chevron.up.chevron.down").font(.caption)
                        }
                        .field()
                    }
                    TextField("Staff number", text: $staffID)
                        .keyboardType(.numberPad).focused($focused).field()
                    SecureField("Demo password (not eCrew)", text: $password)
                        .focused($focused).field()
                }
                .foregroundStyle(.primary)

                Button {
                    signIn()
                } label: {
                    Group {
                        if isSigningIn { ProgressView().tint(Theme.night) } else { Text("Sign in") }
                    }
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(.white, in: RoundedRectangle(cornerRadius: 14))
                    .foregroundStyle(Theme.night)
                }
                .disabled(!canSignIn || isSigningIn)
                .opacity(canSignIn ? 1 : 0.6)

                Link("Open the official eCrew portal ↗", destination: AppSettings.eCrewURL)
                    .font(.footnote.weight(.semibold)).foregroundStyle(.white)

                Text("Training project · uses demo data, any 4+ characters work")
                    .font(.caption2).foregroundStyle(.white.opacity(0.6))
                Spacer()
            }
            .padding(24)
        }
        .onTapGesture { focused = false }
    }

    private func signIn() {
        focused = false
        isSigningIn = true
        Task {
            try? await Task.sleep(for: .seconds(1))
            await NotificationManager.requestAuthorization()
            settings.airline = airline
            settings.staffID = staffID
            settings.crewName = "Crew \(staffID)"
            RosterStore.shared.resetAll()
            settings.hasOnboarded = true
            isSigningIn = false
        }
    }
}

private extension View {
    func field() -> some View {
        padding(.horizontal, 16)
            .frame(height: 52)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
    }
}

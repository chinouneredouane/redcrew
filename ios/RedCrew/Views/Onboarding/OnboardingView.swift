import SwiftUI
import WebKit

/// eCrew sign-in: crew ID + password. RedCrew logs in to eCrew from this iPhone and loads the real roster.
struct OnboardingView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(RosterStore.self) private var store
    @State private var crewID = ""
    @State private var password = ""
    @State private var isSigningIn = false
    @State private var error: String?
    @State private var showManual = false
    @FocusState private var focused: Bool

    private var canSignIn: Bool { crewID.count >= 3 && !password.isEmpty && !isSigningIn }

    var body: some View {
        ZStack {
            Theme.horizon.ignoresSafeArea()
            ScrollView {
                VStack(spacing: 24) {
                    Spacer(minLength: 40)
                    VStack(spacing: 10) {
                        Image(systemName: "airplane")
                            .font(.system(size: 50, weight: .semibold))
                            .rotationEffect(.degrees(-45))
                            .padding(24)
                            .background(.white.opacity(0.15), in: Circle())
                        Text("RedCrew").font(.largeTitle.bold())
                        Text("Domestic Airlines · eCrew").font(.subheadline).opacity(0.85)
                    }
                    .foregroundStyle(.white)

                    VStack(spacing: 12) {
                        TextField("Crew ID", text: $crewID)
                            .keyboardType(.numberPad)
                            .textContentType(.username)
                            .focused($focused)
                            .field()
                        SecureField("eCrew password", text: $password)
                            .textContentType(.password)
                            .focused($focused)
                            .submitLabel(.go)
                            .onSubmit { if canSignIn { signIn() } }
                            .field()
                    }

                    if let error {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .font(.footnote.weight(.medium))
                            .foregroundStyle(.white)
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(.black.opacity(0.25), in: RoundedRectangle(cornerRadius: 12))
                    }

                    Button(action: signIn) {
                        Group {
                            if isSigningIn {
                                HStack(spacing: 10) { ProgressView().tint(Theme.night); Text("Connecting to eCrew…") }
                            } else {
                                Text("Sign in")
                            }
                        }
                        .font(.headline)
                        .frame(maxWidth: .infinity, minHeight: 54)
                        .background(.white, in: RoundedRectangle(cornerRadius: 14))
                        .foregroundStyle(Theme.night)
                    }
                    .disabled(!canSignIn)
                    .opacity(canSignIn || isSigningIn ? 1 : 0.6)

                    Button("Trouble signing in? Log in on the eCrew page") { showManual = true }
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.white.opacity(0.9))

                    Text("Your password is stored only in this iPhone’s Keychain and is sent only to eCrew.")
                        .font(.caption2)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.white.opacity(0.65))
                    Spacer(minLength: 20)
                }
                .padding(24)
            }
        }
        .onTapGesture { focused = false }
        .sheet(isPresented: $showManual) {
            ManualECrewLogin { imported in
                showManual = false
                if imported { settings.hasOnboarded = true }
            }
        }
    }

    private func signIn() {
        focused = false
        error = nil
        isSigningIn = true
        Task {
            do {
                try await store.signIn(user: crewID.trimmingCharacters(in: .whitespaces), password: password)
                await NotificationManager.requestAuthorization()
                settings.hasOnboarded = true
            } catch {
                self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
            isSigningIn = false
        }
    }
}

/// Fallback: shows the real eCrew page so the crew member can log in by hand (e.g. if eCrew asks for
/// something extra). Afterwards RedCrew reads the schedule from that session.
struct ManualECrewLogin: View {
    var done: (Bool) -> Void
    @Environment(RosterStore.self) private var store
    @State private var isImporting = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ECrewWebView()
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle("eCrew")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { done(false) } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button(isImporting ? "Reading…" : "Use my roster") { importRoster() }
                            .disabled(isImporting)
                    }
                }
                .safeAreaInset(edge: .top) {
                    Text(error ?? "Log in, then tap “Use my roster”.")
                        .font(.footnote)
                        .foregroundStyle(error == nil ? Color.secondary : Color.red)
                        .padding(8)
                        .frame(maxWidth: .infinity)
                        .background(.bar)
                }
        }
    }

    private func importRoster() {
        isImporting = true
        error = nil
        Task {
            do {
                try await store.importAfterManualLogin()
                done(true)
            } catch {
                self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
            isImporting = false
        }
    }
}

struct ECrewWebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let web = ECrewClient.shared.webView
        web.removeFromSuperview()
        web.alpha = 1
        web.isUserInteractionEnabled = true
        if web.url == nil || !(web.url?.host?.contains("tassiliairlines") ?? false) {
            web.load(URLRequest(url: ECrewClient.loginURL))
        }
        return web
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

private extension View {
    func field() -> some View {
        padding(.horizontal, 16)
            .frame(height: 54)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
    }
}

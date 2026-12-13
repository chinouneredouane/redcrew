import Foundation
import WebKit
import UIKit

/// Talks to the company's AIMS eCrew portal from this iPhone.
///
/// It uses eCrew's own web pages inside an invisible WKWebView – the same thing Safari does –
/// so eCrew handles the password exactly as it does in the browser. After logging in it reads
/// the schedule data that eCrew's "My Schedule" page already contains.
@MainActor
final class ECrewClient {
    static let shared = ECrewClient()

    static let base = "https://nwecrew.tassiliairlines.com"
    static let dashboardURL = URL(string: base + "/eCrew/Dashboard")!
    static let loginURL = URL(string: base + "/eCrew/Login?=%2FeCrew%2FDashboard")!
    static let scheduleURL = URL(string: base + "/eCrew/CrewSchedule")!

    let webView: WKWebView

    enum Failure: LocalizedError {
        case unreachable, loginFailed, noSchedule
        var errorDescription: String? {
            switch self {
            case .unreachable: "eCrew is not reachable. Check your internet connection."
            case .loginFailed: "eCrew login failed. Check your crew ID and password."
            case .noSchedule: "Logged in, but no schedule was found in eCrew."
            }
        }
    }

    struct Result {
        let events: [ECrewEvent]
        let header: String
    }

    private init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        webView = WKWebView(frame: UIScreen.main.bounds, configuration: config)
        webView.customUserAgent = nil
    }

    /// Logs in (if needed) and returns the schedule for the current and next period.
    /// Pass nil credentials to use an existing session (e.g. after logging in manually).
    func fetchRoster(user: String?, password: String?) async throws -> Result {
        attachHidden()
        defer { detachIfHidden() }

        load(Self.dashboardURL)
        guard await waitFor("document.readyState === 'complete' && !!document.body", timeout: 30) else { throw Failure.unreachable }
        _ = await waitFor("!!document.querySelector('input[type=password]') || location.pathname.indexOf('/Dashboard') >= 0", timeout: 15)

        if await bool("!!document.querySelector('input[type=password]')") {
            guard let user, let password else { throw Failure.loginFailed }
            _ = try? await webView.callAsyncJavaScript(Self.loginJS, arguments: ["u": user, "p": password], contentWorld: .page)
            let ok = await waitFor("location.pathname.indexOf('/Login') < 0 && !document.querySelector('input[type=password]')", timeout: 40)
            guard ok else { throw Failure.loginFailed }
        }
        try? await Task.sleep(for: .seconds(2))
        let header = (try? await webView.callAsyncJavaScript("return document.body.innerText.slice(0, 400)", contentWorld: .page) as? String) ?? ""

        load(Self.scheduleURL)
        guard await waitFor("!!(window.dp && dp.events && dp.events.list && dp.events.list.length)", timeout: 40) else {
            if await bool("!!document.querySelector('input[type=password]')") { throw Failure.loginFailed }
            throw Failure.noSchedule
        }
        var events = try await readEvents()

        // Next period, if published.
        let lastStart = (try? await webView.callAsyncJavaScript("return dp.events.list[dp.events.list.length-1].start", contentWorld: .page) as? String) ?? ""
        let clicked = (try? await webView.callAsyncJavaScript(Self.nextPeriodJS, contentWorld: .page) as? Bool) ?? false
        if clicked, await waitFor("dp.events.list.length && dp.events.list[dp.events.list.length-1].start !== \(Self.jsString(lastStart))", timeout: 15) {
            try? await Task.sleep(for: .seconds(1))
            let next = (try? await readEvents()) ?? []
            let seen = Set(events.map(\.key))
            events += next.filter { !seen.contains($0.key) }
        }
        return Result(events: events, header: header)
    }

    func signOut() async {
        let store = WKWebsiteDataStore.default()
        let records = await store.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: records.filter { $0.displayName.contains("tassiliairlines") })
    }

    // MARK: - Helpers

    private func load(_ url: URL) { webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)) }

    private func readEvents() async throws -> [ECrewEvent] {
        guard let json = try await webView.callAsyncJavaScript(Self.extractJS, contentWorld: .page) as? String,
              let data = json.data(using: .utf8) else { throw Failure.noSchedule }
        return try JSONDecoder().decode([ECrewEvent].self, from: data)
    }

    private func bool(_ expr: String) async -> Bool {
        ((try? await webView.callAsyncJavaScript("return !!(\(expr))", contentWorld: .page)) as? Bool) ?? false
    }

    private func waitFor(_ expr: String, timeout: TimeInterval) async -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if await bool("(function(){ try { return \(expr); } catch (e) { return false; } })()") { return true }
            try? await Task.sleep(for: .milliseconds(500))
        }
        return false
    }

    private var isHiddenAttached = false
    /// WebKit lays pages out properly only inside a window, so the web view sits invisibly behind the app.
    private func attachHidden() {
        guard webView.superview == nil,
              let window = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first else { return }
        webView.frame = window.bounds
        webView.alpha = 0.01
        webView.isUserInteractionEnabled = false
        window.insertSubview(webView, at: 0)
        isHiddenAttached = true
    }

    private func detachIfHidden() {
        guard isHiddenAttached else { return }
        webView.removeFromSuperview()
        webView.alpha = 1
        webView.isUserInteractionEnabled = true
        isHiddenAttached = false
    }

    private static func jsString(_ s: String) -> String {
        let data = try? JSONSerialization.data(withJSONObject: [s])
        let arr = data.flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        return String(arr.dropFirst().dropLast())
    }

    // MARK: - Page scripts

    /// Fills eCrew's own login form and presses "Log in". eCrew hashes the password itself.
    private static let loginJS = """
    const vis = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
    const pw = [...document.querySelectorAll('input[type=password]')].find(vis) || document.querySelector('input[type=password]');
    const us = [...document.querySelectorAll('input')].find(e => vis(e) && !['password','hidden','checkbox','button','submit','radio'].includes(e.type));
    if (!pw || !us) return 'noform';
    const set = (el, v) => {
      el.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, v);
      for (const t of ['input', 'change', 'keyup', 'blur']) el.dispatchEvent(new Event(t, { bubbles: true }));
    };
    set(us, u); set(pw, p);
    const btn = [...document.querySelectorAll('button, input[type=button], input[type=submit], .webix_button, [role=button]')]
      .find(b => /log\\s*in|connexion|se connecter|sign in/i.test((b.innerText || b.value || '').trim()));
    if (btn) { btn.click(); return 'clicked'; }
    pw.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    pw.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    return 'enter';
    """

    private static let extractJS = """
    return JSON.stringify(window.dp.events.list.map(e => ({
      t: e.type || '', s: e.start || '', e: e.end || '', x: e.text || '',
      l: (e.location || '').trim(), r: e.report || '', d: e.debrief || '', h: e.IsDeadhead ? 1 : 0
    })));
    """

    private static let nextPeriodJS = """
    const el = [...document.querySelectorAll('button, .webix_button, [role=button], a, div, span')]
      .find(b => (b.innerText || '').trim() === 'Next Period');
    if (!el) return false;
    el.click();
    return true;
    """
}

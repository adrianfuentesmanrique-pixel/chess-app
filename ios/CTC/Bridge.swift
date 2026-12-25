import UIKit
import WebKit
import GoogleSignIn
import UserNotifications

// window.CTCNative for the iPhone: the same methods as the Android app's
// CtcBridge.java, so js/native.js needs no second path. Android answers some
// calls synchronously; WKWebView cannot, except through prompt(), so those go
// through the text-input panel (see WebViewController.runJavaScriptTextInputPanel).
// Answers that take time come back through window.CTCNativeDone(id, json).
final class Bridge: NSObject, WKScriptMessageHandler {
    static let syncPrefix = "ctc-sync:"
    // Google sign-in: the iPhone client, and the web client so the ID token is
    // the one Firebase already accepts from the Android app.
    static let iosClientID = "250476356665-la996o2031eev3jaqmvlj4k5fu2kpvfm.apps.googleusercontent.com"
    static let webClientID = "250476356665-i6mrgp8oupn49eco6nattt4dbo1ee388.apps.googleusercontent.com"

    weak var controller: WebViewController?
    private var notifyStatus = "default"
    private var saving: (url: URL, handle: FileHandle)?
    private var lastSaved: URL?

    static let script = """
    (function () {
      if (window.CTCNative) return;
      var list = function (a) { return Array.prototype.slice.call(a); };
      var post = function (m, a) { window.webkit.messageHandlers.ctc.postMessage({ m: m, a: list(a) }); };
      var sync = function (m, a) { return prompt('\(syncPrefix)' + JSON.stringify({ m: m, a: list(a) })); };
      window.CTCNative = {
        platform: 'ios',
        googleSignIn: function () { post('googleSignIn', arguments); },
        requestNotifyPermission: function () { post('requestNotifyPermission', arguments); },
        shareFiles: function () { post('shareFiles', arguments); return true; },
        shareText: function () { post('shareText', arguments); },
        shareSaved: function () { post('shareSaved', arguments); },
        setBars: function () { post('setBars', arguments); },
        setReminder: function () { post('setReminder', arguments); },
        openExternal: function () { post('openExternal', arguments); },
        pageStyled: function () {},
        notifyPermission: function () { return sync('notifyPermission', arguments) || 'default'; },
        takeIncomingFile: function () { return sync('takeIncomingFile', arguments) || ''; },
        saveBegin: function () { return sync('saveBegin', arguments) === '1'; },
        saveChunk: function () { return sync('saveChunk', arguments) === '1'; },
        saveEnd: function () { return sync('saveEnd', arguments) === '1'; }
      };
    })();
    """

    func attach(to ucc: WKUserContentController) {
        ucc.add(self, name: "ctc")
        ucc.addUserScript(WKUserScript(source: Self.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: Self.iosClientID, serverClientID: Self.webClientID)
        refreshNotifyStatus()
        NotificationCenter.default.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.refreshNotifyStatus()
        }
    }

    // MARK: answers

    private func done(_ id: String, _ result: [String: Any]) {
        guard let idJSON = Self.json(id), let body = Self.json(result) else { return }
        controller?.web.evaluateJavaScript("window.CTCNativeDone && window.CTCNativeDone(\(idJSON), \(body))")
    }

    private static func json(_ v: Any) -> String? {
        guard let d = try? JSONSerialization.data(withJSONObject: v, options: [.fragmentsAllowed]) else { return nil }
        return String(data: d, encoding: .utf8)
    }

    // MARK: asynchronous calls (postMessage)

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let m = body["m"] as? String else { return }
        let a = body["a"] as? [Any] ?? []
        let s = { (i: Int) -> String in a.count > i ? (a[i] as? String ?? "") : "" }
        DebugLog.write("bridge: \(m)")
        switch m {
        case "googleSignIn": googleSignIn(id: s(0))
        case "requestNotifyPermission": requestNotify(id: s(0))
        case "shareText": share([s(0)])
        case "shareFiles": shareFiles(json: s(0))
        case "shareSaved": if let u = lastSaved { share([u]) }
        case "setBars":
            let light = a.count > 1 ? (a[1] as? Bool ?? false) : false
            controller?.setBars(background: s(0), light: light)
        case "setReminder": setReminder(json: s(0))
        case "openExternal": if let u = URL(string: s(0)) { controller?.openOutside(u) }
        default: break
        }
    }

    private func googleSignIn(id: String) {
        guard let vc = controller else { return }
        GIDSignIn.sharedInstance.signIn(withPresenting: vc) { [weak self] result, error in
            if let token = result?.user.idToken?.tokenString {
                self?.done(id, ["idToken": token])
                return
            }
            let cancelled = (error as? GIDSignInError)?.code == .canceled
            DebugLog.write("bridge: googleSignIn failed \(error?.localizedDescription ?? "-")")
            self?.done(id, ["error": cancelled ? "cancelled" : "failed"])
        }
    }

    // MARK: share sheet and files

    private func share(_ items: [Any]) {
        guard let vc = controller else { return }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        if let pop = sheet.popoverPresentationController {   // iPad
            pop.sourceView = vc.view
            pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1)
        }
        vc.present(sheet, animated: true)
    }

    private static func safeName(_ name: String) -> String {
        let bad = CharacterSet(charactersIn: "/\\:?%*|\"<>").union(.newlines)
        let clean = name.components(separatedBy: bad).joined(separator: "-").trimmingCharacters(in: .whitespaces)
        return clean.isEmpty ? "ctc-file" : String(clean.prefix(120))
    }

    // [{name, mime, data(base64)}] → temporary files → share sheet.
    private func shareFiles(json: String) {
        guard let data = json.data(using: .utf8),
              let list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var urls: [URL] = []
        for f in list {
            guard let b64 = f["data"] as? String, let bytes = Data(base64Encoded: b64) else { continue }
            let u = dir.appendingPathComponent(Self.safeName(f["name"] as? String ?? "file"))
            if (try? bytes.write(to: u)) != nil { urls.append(u) }
        }
        if !urls.isEmpty { share(urls) }
    }

    // A big backup, piece by piece, into the app's Documents (seen in Files → On My iPhone → CTC).
    private func saveBegin(_ name: String) -> Bool {
        if let old = saving { try? old.handle.close(); try? FileManager.default.removeItem(at: old.url) }
        saving = nil
        guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return false }
        let u = docs.appendingPathComponent(Self.safeName(name))
        try? FileManager.default.removeItem(at: u)
        guard FileManager.default.createFile(atPath: u.path, contents: nil),
              let h = try? FileHandle(forWritingTo: u) else { return false }
        saving = (u, h)
        return true
    }

    private func saveChunk(_ b64: String) -> Bool {
        guard let s = saving, let bytes = Data(base64Encoded: b64) else { return false }
        do { try s.handle.write(contentsOf: bytes); return true } catch { return false }
    }

    private func saveEnd(_ ok: Bool) -> Bool {
        guard let s = saving else { return false }
        saving = nil
        try? s.handle.close()
        if ok { lastSaved = s.url; return true }
        try? FileManager.default.removeItem(at: s.url)
        return false
    }

    // MARK: synchronous calls (prompt)

    func answerSync(_ prompt: String) -> String? {
        guard prompt.hasPrefix(Self.syncPrefix),
              let data = prompt.dropFirst(Self.syncPrefix.count).data(using: .utf8),
              let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let m = o["m"] as? String else { return nil }
        let a = o["a"] as? [Any] ?? []
        switch m {
        case "notifyPermission": return notifyStatus
        case "takeIncomingFile": return ""
        case "saveBegin": return saveBegin(a.first as? String ?? "backup") ? "1" : "0"
        case "saveChunk": return saveChunk(a.first as? String ?? "") ? "1" : "0"
        case "saveEnd": return saveEnd(a.first as? Bool ?? false) ? "1" : "0"
        default: return nil
        }
    }

    // MARK: the daily streak reminder

    private func refreshNotifyStatus() {
        UNUserNotificationCenter.current().getNotificationSettings { [weak self] st in
            let v: String
            switch st.authorizationStatus {
            case .authorized, .provisional, .ephemeral: v = "granted"
            case .denied: v = "denied"
            default: v = "default"
            }
            DispatchQueue.main.async { self?.notifyStatus = v }
        }
    }

    private func requestNotify(id: String) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { [weak self] ok, _ in
            DispatchQueue.main.async {
                self?.notifyStatus = ok ? "granted" : "denied"
                self?.done(id, ["value": ok ? "granted" : "denied"])
            }
        }
    }

    // {on, hour, lastDate 'YYYY-MM-DD', title, body}. Like Android's Reminder: it
    // rings at `hour` only while the streak is alive and today is not done yet,
    // i.e. lastDate = the day before. Without code running at that hour, iOS gets
    // one notification for the next day that can qualify; the site sends a fresh
    // one after every credited day, which replaces it.
    private func setReminder(json: String) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["ctc-streak"])
        guard let data = json.data(using: .utf8),
              let r = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              r["on"] as? Bool == true else { return }
        let hour = r["hour"] as? Int ?? 19
        let last = r["lastDate"] as? String ?? ""
        let cal = Calendar.current
        let fmt = DateFormatter()
        fmt.calendar = cal; fmt.locale = Locale(identifier: "en_US_POSIX"); fmt.dateFormat = "yyyy-MM-dd"
        let now = Date()
        let today = cal.startOfDay(for: now)
        let day = { (n: Int) in fmt.string(from: cal.date(byAdding: .day, value: n, to: today)!) }
        var fire: Date?
        if last == day(-1), let t = cal.date(bySettingHour: hour, minute: 0, second: 0, of: today), t > now { fire = t }
        else if last == day(0) { fire = cal.date(bySettingHour: hour, minute: 0, second: 0, of: cal.date(byAdding: .day, value: 1, to: today)!) }
        guard let when = fire else { return }
        let content = UNMutableNotificationContent()
        content.title = r["title"] as? String ?? ""
        content.body = r["body"] as? String ?? ""
        content.sound = .default
        let parts = cal.dateComponents([.year, .month, .day, .hour, .minute], from: when)
        center.add(UNNotificationRequest(identifier: "ctc-streak", content: content,
                                         trigger: UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)))
    }
}

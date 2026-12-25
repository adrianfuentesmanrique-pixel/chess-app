import UIKit
import WebKit

// The site in the app's own web view, like the Android app's MainActivity.
// It loads chesstrainingcenter.app; the site's service worker keeps it working
// offline after the first start (app-bound domains, see project.yml).
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    static let home = URL(string: "https://chesstrainingcenter.app/")!

    private(set) var web: WKWebView!
    private let bridge = Bridge()
    private var barStyle: UIStatusBarStyle = .darkContent
    private let cover = UIView()
    private let message = UILabel()
    private let retry = UIButton(type: .system)

    override func loadView() {
        let cfg = WKWebViewConfiguration()
        cfg.limitsNavigationsToAppBoundDomains = true
        cfg.allowsInlineMediaPlayback = true
        cfg.websiteDataStore = .default()
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
        cfg.applicationNameForUserAgent = "Mobile CTCiOS/\(version)"
        #if DEBUG
        DebugLog.attach(to: cfg.userContentController)
        #endif
        bridge.controller = self
        bridge.attach(to: cfg.userContentController)

        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = UIColor(named: "LaunchBackground")
        web.scrollView.backgroundColor = web.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never   // the site pads itself (viewport-fit=cover)
        web.allowsBackForwardNavigationGestures = true
        if #available(iOS 16.4, *) { web.isInspectable = true }
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        buildCover()
        web.load(URLRequest(url: Self.home))
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.hideCover() }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { barStyle }

    // CTCNative.setBars(background, light): the page's colours (js/appearance.js).
    func setBars(background: String, light: Bool) {
        barStyle = light ? .darkContent : .lightContent
        setNeedsStatusBarAppearanceUpdate()
        if let c = UIColor(hex: background) { web.backgroundColor = c; web.scrollView.backgroundColor = c }
    }

    // MARK: cover (splash until the page draws, and the offline message)

    private func buildCover() {
        cover.backgroundColor = UIColor(named: "LaunchBackground")
        cover.frame = view.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        let logo = UIImageView(image: UIImage(named: "LaunchLogo"))
        logo.translatesAutoresizingMaskIntoConstraints = false
        logo.contentMode = .scaleAspectFit
        message.translatesAutoresizingMaskIntoConstraints = false
        message.textColor = UIColor(red: 0.15, green: 0.24, blue: 0.37, alpha: 1)
        message.font = .preferredFont(forTextStyle: .body)
        message.numberOfLines = 0
        message.textAlignment = .center
        message.isHidden = true
        retry.translatesAutoresizingMaskIntoConstraints = false
        retry.tintColor = UIColor(red: 0.15, green: 0.24, blue: 0.37, alpha: 1)
        retry.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        retry.isHidden = true
        retry.addTarget(self, action: #selector(tryAgain), for: .touchUpInside)
        cover.addSubview(logo); cover.addSubview(message); cover.addSubview(retry)
        NSLayoutConstraint.activate([
            logo.centerXAnchor.constraint(equalTo: cover.centerXAnchor),
            logo.centerYAnchor.constraint(equalTo: cover.centerYAnchor, constant: -40),
            logo.widthAnchor.constraint(equalToConstant: 150),
            logo.heightAnchor.constraint(equalToConstant: 170),
            message.topAnchor.constraint(equalTo: logo.bottomAnchor, constant: 28),
            message.leadingAnchor.constraint(equalTo: cover.leadingAnchor, constant: 32),
            message.trailingAnchor.constraint(equalTo: cover.trailingAnchor, constant: -32),
            retry.topAnchor.constraint(equalTo: message.bottomAnchor, constant: 16),
            retry.centerXAnchor.constraint(equalTo: cover.centerXAnchor),
        ])
        view.addSubview(cover)
    }

    private func hideCover() {
        guard cover.superview != nil, message.isHidden else { return }
        UIView.animate(withDuration: 0.25, animations: { self.cover.alpha = 0 }) { _ in self.cover.removeFromSuperview() }
    }

    private var spanish: Bool { Locale.preferredLanguages.first?.hasPrefix("es") ?? false }

    private func showOffline() {
        if cover.superview == nil { cover.alpha = 1; view.addSubview(cover) }
        message.text = spanish
            ? "La primera vez la app necesita internet para prepararse. Después funciona sin conexión."
            : "The first time, the app needs the internet to set itself up. After that it works offline."
        retry.setTitle(spanish ? "Reintentar" : "Try again", for: .normal)
        message.isHidden = false
        retry.isHidden = false
    }

    @objc private func tryAgain() {
        message.isHidden = true
        retry.isHidden = true
        web.load(URLRequest(url: Self.home))
    }

    // MARK: navigation

    private static func isInside(_ url: URL?) -> Bool {
        guard let host = url?.host?.lowercased() else { return false }
        return host == "chesstrainingcenter.app" || host.hasSuffix(".chesstrainingcenter.app")
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let scheme = url?.scheme?.lowercased() ?? ""
        let mainFrame = action.targetFrame?.isMainFrame ?? true
        if scheme == "about" || scheme == "blob" || scheme == "data" { decisionHandler(.allow); return }
        if !mainFrame { decisionHandler(.allow); return }               // Google's frames (App Check)
        if Self.isInside(url) { decisionHandler(.allow); return }
        decisionHandler(.cancel)
        openOutside(url)
    }

    // window.open / target=_blank: our own pages stay here, the rest leave the app.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if Self.isInside(action.request.url) { webView.load(action.request) } else { openOutside(action.request.url) }
        return nil
    }

    // Only web, mail, phone-store and maps links leave the app (same idea as Android's OUTSIDE_SCHEMES).
    func openOutside(_ url: URL?) {
        guard let url, ["https", "http", "mailto", "itms-apps"].contains(url.scheme?.lowercased() ?? "") else { return }
        UIApplication.shared.open(url)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        DebugLog.write("native: didFinish \(webView.url?.absoluteString ?? "-")")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in self?.hideCover() }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        DebugLog.write("native: didFailProvisional \(error.localizedDescription)")
        if (error as NSError).code == NSURLErrorCancelled { return }
        showOffline()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        DebugLog.write("native: didFail \(error.localizedDescription)")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        DebugLog.write("native: web process terminated, reloading")
        webView.reload()
    }

    // prompt(): the bridge's synchronous calls (Bridge.answerSync); a real prompt() gets a text field.
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        if prompt.hasPrefix(Bridge.syncPrefix) { completionHandler(bridge.answerSync(prompt)); return }
        let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText }
        a.addAction(UIAlertAction(title: spanish ? "Cancelar" : "Cancel", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
        present(a, animated: true)
    }

    // alert() / confirm() from the page.
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage text: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage text: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: spanish ? "Cancelar" : "Cancel", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }
}

extension UIColor {
    // "#0e131a" or "#fff"; nil for anything else (rgb(), names).
    convenience init?(hex: String) {
        var h = hex.trimmingCharacters(in: .whitespaces)
        guard h.hasPrefix("#") else { return nil }
        h.removeFirst()
        if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
        self.init(red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255,
                  blue: CGFloat(v & 0xff) / 255, alpha: 1)
    }
}

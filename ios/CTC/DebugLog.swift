import Foundation
import WebKit

// What the page and the web view did, in Documents/console.log. Only debug
// builds forward the page's console (the cloud simulator run reads the file);
// write() is a no-op in release builds.
enum DebugLog {
    private static let start = Date()
    private static let file: URL? = FileManager.default
        .urls(for: .documentDirectory, in: .userDomainMask).first?
        .appendingPathComponent("console.log")

    static func write(_ line: String) {
        #if DEBUG
        guard let file else { return }
        let text = String(format: "%7.2fs ", Date().timeIntervalSince(start)) + line + "\n"
        NSLog("CTC %@", line)
        if let h = try? FileHandle(forWritingTo: file) {
            h.seekToEndOfFile(); h.write(Data(text.utf8)); try? h.close()
        } else {
            try? Data(text.utf8).write(to: file)
        }
        #endif
    }

    #if DEBUG
    private final class Sink: NSObject, WKScriptMessageHandler {
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
            DebugLog.write("page: \(m.body)")
        }
    }

    static func attach(to ucc: WKUserContentController) {
        write("native: launch")
        ucc.add(Sink(), name: "ctclog")
        let js = """
        (function () {
          var send = function (k, a) {
            try {
              var parts = Array.prototype.map.call(a, function (x) {
                if (x && x.stack) return String(x.stack);
                try { return typeof x === 'string' ? x : JSON.stringify(x); } catch (e) { return String(x); }
              });
              webkit.messageHandlers.ctclog.postMessage(k + ' ' + parts.join(' ').slice(0, 2000));
            } catch (e) {}
          };
          ['log', 'info', 'warn', 'error'].forEach(function (k) {
            var o = console[k];
            console[k] = function () { send(k, arguments); return o.apply(console, arguments); };
          });
          addEventListener('error', function (e) { send('onerror', [e.message, (e.filename || '') + ':' + e.lineno, e.error]); }, true);
          addEventListener('unhandledrejection', function (e) { send('rejection', [e.reason]); });
          var state = function (when) {
            var sp = document.getElementById('splash');
            send('state', [when, 'ready=' + document.readyState,
              'splash=' + (sp ? (sp.className || 'shown') + '/' + getComputedStyle(sp).display : 'gone'),
              'sw=' + (navigator.serviceWorker ? (navigator.serviceWorker.controller ? 'controlled' : 'none') : 'unsupported'),
              'body=' + (document.body ? document.body.className : '-')]);
          };
          [3000, 10000, 20000, 40000].forEach(function (t) { setTimeout(function () { state(t / 1000 + 's'); }, t); });
        })();
        """
        ucc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    #endif
}

// 문서 HTML로 A4 PDF 파일을 만드는 앱 안 플러그인(웹의 docExport.js가 부르고, 만든 파일은 웹이 공유 창으로 보낸다).
import Capacitor
import WebKit

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PdfExportPlugin())
    }
}

private class A4Renderer: UIPrintPageRenderer {
    var watermark = ""
    override var paperRect: CGRect { CGRect(x: 0, y: 0, width: 595.28, height: 841.89) }
    // 문서의 @page 여백과 같은 18mm
    override var printableRect: CGRect { paperRect.insetBy(dx: 51.02, dy: 51.02) }

    override func drawPage(at page: Int, in rect: CGRect) {
        super.drawPage(at: page, in: rect)
        // 문서의 .watermark처럼 오른쪽 아래 10mm. 본문을 가리지 않는 여백 안이다
        let text = NSAttributedString(string: watermark, attributes: [.font: UIFont.systemFont(ofSize: 8), .foregroundColor: UIColor(white: 0.6, alpha: 1)])
        text.draw(at: CGPoint(x: rect.maxX - 28.35 - text.size().width, y: rect.maxY - 28.35 - text.size().height))
    }
}

@objc(PdfExportPlugin)
class PdfExportPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate {
    let identifier = "PdfExportPlugin"
    let jsName = "PdfExport"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "export", returnType: CAPPluginReturnPromise)]
    private var job: CAPPluginCall?
    private var page: WKWebView?

    @objc func export(_ call: CAPPluginCall) {
        guard let html = call.getString("html"), call.getString("name") != nil else { return call.reject("html and name must be provided") }
        DispatchQueue.main.async {
            (self.job, self.page) = (call, nil)
            // 답이 없으면 웹의 내보내기 줄(shareMade)이 앱을 다시 켤 때까지 멈춘다
            DispatchQueue.main.asyncAfter(deadline: .now() + 30) { if self.job === call { self.finish(self.page) { _ in throw CocoaError(.fileWriteUnknown) } } }
            // JavaScript를 꺼도 그림과 스타일은 네트워크에서 읽는다. 모든 주소를 막는다
            WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "PdfExport", encodedContentRuleList: #"[{"trigger":{"url-filter":".*"},"action":{"type":"block"}}]"#) { rules, error in
                guard self.job === call else { return }
                guard let rules = rules else { return self.finish(nil) { _ in throw error ?? CocoaError(.fileWriteUnknown) } }
                let configuration = WKWebViewConfiguration()
                configuration.defaultWebpagePreferences.allowsContentJavaScript = false
                configuration.websiteDataStore = .nonPersistent()
                configuration.userContentController.add(rules)
                let webView = WKWebView(frame: A4Renderer().printableRect, configuration: configuration)
                webView.navigationDelegate = self
                self.page = webView
                // 문서의 @page 여백은 WebKit에 따라 printableRect에 더해지거나(iOS 27) 그것을 대신한다. auto면 어느 쪽이든 printableRect만 남는다
                webView.loadHTMLString(html + "<style>@page{margin:auto}</style>", baseURL: nil)
            }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        finish(webView) { call in
            let renderer = A4Renderer()
            renderer.watermark = call.getString("watermark") ?? ""
            renderer.addPrintFormatter(webView.viewPrintFormatter(), startingAtPageAt: 0)
            let pages = renderer.numberOfPages
            guard pages > 0 else { throw CocoaError(.fileWriteUnknown) }
            renderer.prepare(forDrawingPages: NSRange(location: 0, length: pages))
            let pdf = UIGraphicsPDFRenderer(bounds: renderer.paperRect).pdfData { context in
                for page in 0..<pages {
                    context.beginPage()
                    renderer.drawPage(at: page, in: renderer.paperRect)
                }
            }
            // 웹(saveBlob.mjs)이 만들기 직전에 이 폴더를 통째로 지운다
            let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("exports")
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let file = folder.appendingPathComponent(call.getString("name")!)
            try pdf.write(to: file)
            call.resolve(["uri": file.absoluteString])
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish(webView) { _ in throw error } }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish(webView) { _ in throw error } }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { finish(webView) { _ in throw CocoaError(.fileWriteUnknown) } }

    private func finish(_ source: WKWebView?, _ make: (CAPPluginCall) throws -> Void) {
        // 시간이 지나 끝낸 뒤 늦게 온 답은 버린다
        guard let call = job, source === page else { return }
        job = nil
        page = nil
        do { try make(call) } catch { call.reject("Could not make the PDF", nil, error) }
    }
}

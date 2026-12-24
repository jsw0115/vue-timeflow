// 문서 HTML을 시스템 인쇄 화면으로 넘기는 앱 안 플러그인(웹의 docExport.js가 부른다). PDF로 저장할지는 그 화면에서 고른다.
package kr.timeflow.app;

import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintJob;
import android.print.PrintManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PdfExport")
public class PdfExportPlugin extends Plugin {

    // 인쇄 화면은 이 웹뷰에서 쪽을 다시 그린다. 화면이 닫힐 때까지 잡아 둔다
    private WebView page;
    // 인쇄 화면이 닫히기를 기다리는 호출
    private PluginCall printing;

    @PluginMethod
    public void export(PluginCall call) {
        String html = call.getString("html");
        String name = call.getString("name");
        if (html == null || name == null || name.isEmpty()) {
            call.reject("html and name must be provided");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (page != null) {
                call.reject("Already printing");
                return;
            }
            // 여기서 던진 예외는 앱을 끝낸다
            try {
                page = new WebView(getActivity());
                WebSettings settings = page.getSettings();
                settings.setJavaScriptEnabled(false);
                settings.setAllowFileAccess(false);
                settings.setAllowContentAccess(false);
                settings.setBlockNetworkLoads(true);
                // 기기의 글자 크기 설정이 문서 크기를 바꾸지 않게 한다
                settings.setTextZoom(100);
                page.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        try {
                            print(call, name);
                        } catch (RuntimeException ex) {
                            close();
                            call.reject("Could not open the print screen", ex);
                        }
                    }
                });
                page.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            } catch (RuntimeException ex) {
                close();
                call.reject("Could not prepare the document", ex);
            }
        });
    }

    private void print(PluginCall call, String name) {
        PrintDocumentAdapter document = page.createPrintDocumentAdapter(name);
        PrintAttributes a4 = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
        PrintManager printer = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
        PrintJob job = printer.print(name, new PrintDocumentAdapter() {
            @Override
            public void onStart() {
                document.onStart();
            }

            @Override
            public void onLayout(PrintAttributes before, PrintAttributes after, CancellationSignal cancel, LayoutResultCallback callback, Bundle extras) {
                document.onLayout(before, after, cancel, callback, extras);
            }

            @Override
            public void onWrite(PageRange[] pages, ParcelFileDescriptor file, CancellationSignal cancel, WriteResultCallback callback) {
                document.onWrite(pages, file, cancel, callback);
            }

            @Override
            public void onFinish() {
                document.onFinish();
                // 앱 화면이 먼저 돌아와 끝낸 뒤 새 인쇄가 시작됐을 수 있다
                if (printing == call) done();
            }
        }, a4);
        // 인쇄 기능이 없거나 관리자가 막았거나 화면을 띄우지 못하면 예외 없이 null을 준다
        if (job == null) throw new IllegalStateException("The print screen did not open");
        printing = call;
    }

    // 인쇄 서비스가 죽으면 onFinish가 오지 않는다. 그대로 두면 앱을 다시 켤 때까지 PDF를 만들 수 없어 앱 화면이 다시 보일 때도 끝낸다
    @Override
    protected void handleOnResume() {
        done();
    }

    // 저장했는지 취소했는지는 알 수 없다
    private void done() {
        if (printing == null) return;
        printing.resolve(new JSObject().put("status", "printed"));
        printing = null;
        close();
    }

    @Override
    protected void handleOnDestroy() {
        close();
    }

    private void close() {
        if (page != null) page.destroy();
        page = null;
    }
}

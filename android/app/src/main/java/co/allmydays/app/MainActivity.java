package co.allmydays.app;

import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void onStart() {
        super.onStart();
        refreshWebViewSurface();
    }

    @Override
    public void onResume() {
        super.onResume();
        refreshWebViewSurface();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            refreshWebViewSurface();
        }
    }

    private void refreshWebViewSurface() {
        refreshWebViewSurfaceAfter(0);
        refreshWebViewSurfaceAfter(80);
        refreshWebViewSurfaceAfter(240);
    }

    private void refreshWebViewSurfaceAfter(long delayMs) {
        mainHandler.postDelayed(() -> {
            if (getBridge() == null) {
                return;
            }

            WebView webView = getBridge().getWebView();
            if (webView == null) {
                return;
            }

            View decorView = getWindow().getDecorView();
            decorView.requestApplyInsets();
            decorView.invalidate();
            webView.onResume();
            webView.resumeTimers();
            webView.requestFocus();
            webView.requestLayout();
            webView.invalidate();
        }, delayMs);
    }
}

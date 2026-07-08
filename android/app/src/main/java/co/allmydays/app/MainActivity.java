package co.allmydays.app;

import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySurfaceFallbacks();
    }

    @Override
    public void onStart() {
        super.onStart();
        applySurfaceFallbacks();
        refreshWebViewSurface();
    }

    @Override
    public void onResume() {
        super.onResume();
        applySurfaceFallbacks();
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
            applySurfaceFallbacks(webView);
            webView.onResume();
            webView.resumeTimers();
            webView.requestFocus();
            webView.requestLayout();
            webView.invalidate();
        }, delayMs);
    }

    private void applySurfaceFallbacks() {
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        applySurfaceFallbacks(webView);
    }

    private void applySurfaceFallbacks(WebView webView) {
        int backgroundColor = getColor(R.color.app_window_background);
        getWindow().setBackgroundDrawable(new ColorDrawable(backgroundColor));
        getWindow().setStatusBarColor(backgroundColor);
        getWindow().setNavigationBarColor(backgroundColor);
        getWindow().getDecorView().setBackgroundColor(backgroundColor);
        if (webView != null) {
            webView.setBackgroundColor(backgroundColor);
        }
    }
}

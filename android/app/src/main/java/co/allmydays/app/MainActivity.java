package co.allmydays.app;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final long SNAPSHOT_HIDE_AFTER_VISUAL_STATE_MS = 450L;
    private static final long SNAPSHOT_HIDE_FALLBACK_MS = 1_200L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private ImageView resumeSnapshotOverlay;
    private Bitmap resumeSnapshotBitmap;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySurfaceFallbacks();
        ensureResumeSnapshotOverlay();
    }

    @Override
    public void onStart() {
        super.onStart();
        applySurfaceFallbacks();
    }

    @Override
    public void onResume() {
        super.onResume();
        applySurfaceFallbacks();
        hideResumeSnapshotWhenWebViewIsReady();
    }

    @Override
    public void onPause() {
        showResumeSnapshotOverlay();
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applySurfaceFallbacks();
        }
    }

    @Override
    public void onDestroy() {
        recycleResumeSnapshot();
        super.onDestroy();
    }

    private void ensureResumeSnapshotOverlay() {
        if (resumeSnapshotOverlay != null) {
            return;
        }

        FrameLayout content = findViewById(android.R.id.content);
        if (content == null) {
            return;
        }

        ImageView overlay = new ImageView(this);
        overlay.setVisibility(View.GONE);
        overlay.setClickable(false);
        overlay.setFocusable(false);
        overlay.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        overlay.setScaleType(ImageView.ScaleType.FIT_XY);
        overlay.setBackgroundColor(getColor(R.color.app_window_background));
        content.addView(overlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        resumeSnapshotOverlay = overlay;
    }

    private void showResumeSnapshotOverlay() {
        ensureResumeSnapshotOverlay();
        if (resumeSnapshotOverlay == null) {
            return;
        }

        FrameLayout content = findViewById(android.R.id.content);
        if (content == null || content.getWidth() <= 0 || content.getHeight() <= 0) {
            return;
        }

        resumeSnapshotOverlay.setVisibility(View.GONE);
        recycleResumeSnapshot();

        Bitmap snapshot = Bitmap.createBitmap(content.getWidth(), content.getHeight(), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(snapshot);
        content.draw(canvas);

        resumeSnapshotBitmap = snapshot;
        resumeSnapshotOverlay.setImageBitmap(snapshot);
        resumeSnapshotOverlay.setVisibility(View.VISIBLE);
        resumeSnapshotOverlay.bringToFront();
    }

    private void hideResumeSnapshotWhenWebViewIsReady() {
        if (resumeSnapshotOverlay == null || resumeSnapshotOverlay.getVisibility() != View.VISIBLE) {
            return;
        }

        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView != null) {
            webView.postVisualStateCallback(System.nanoTime(), (new WebView.VisualStateCallback() {
                @Override
                public void onComplete(long requestId) {
                    hideResumeSnapshotAfter(SNAPSHOT_HIDE_AFTER_VISUAL_STATE_MS);
                }
            }));
        }
        hideResumeSnapshotAfter(SNAPSHOT_HIDE_FALLBACK_MS);
    }

    private void hideResumeSnapshotAfter(long delayMs) {
        mainHandler.postDelayed(() -> {
            if (resumeSnapshotOverlay == null || resumeSnapshotOverlay.getVisibility() != View.VISIBLE) {
                return;
            }
            resumeSnapshotOverlay.setVisibility(View.GONE);
            resumeSnapshotOverlay.setImageDrawable(null);
            recycleResumeSnapshot();
        }, delayMs);
    }

    private void recycleResumeSnapshot() {
        if (resumeSnapshotBitmap == null) {
            return;
        }
        resumeSnapshotBitmap.recycle();
        resumeSnapshotBitmap = null;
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

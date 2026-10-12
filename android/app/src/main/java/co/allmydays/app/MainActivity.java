package co.allmydays.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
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

    private final Runnable hideResumeSnapshotRunnable = () -> {
        if (resumeSnapshotOverlay == null || resumeSnapshotOverlay.getVisibility() != View.VISIBLE) {
            return;
        }
        resumeSnapshotOverlay.setVisibility(View.GONE);
        resumeSnapshotOverlay.setImageDrawable(null);
        recycleResumeSnapshot();
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeConfigPlugin.class);
        super.onCreate(savedInstanceState);
        ensureReminderNotificationChannel();
        applySurfaceFallbacks(true);
        configureWebViewHardening();
        ensureResumeSnapshotOverlay();
    }

    private void ensureReminderNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(
            getString(R.string.default_notification_channel_id), "Reminders", NotificationManager.IMPORTANCE_HIGH);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        // Creating an existing channel preserves the user's OS notification settings.
        manager.createNotificationChannel(channel);
    }

    @Override
    public void onStart() {
        super.onStart();
        applySurfaceFallbacks(false);
        configureWebViewHardening();
    }

    @Override
    public void onResume() {
        super.onResume();
        applySurfaceFallbacks(false);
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
            applySurfaceFallbacks(false);
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(hideResumeSnapshotRunnable);
        recycleResumeSnapshot();
        super.onDestroy();
    }

    private void applySurfaceFallbacks(boolean includeSystemBars) {
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        applySurfaceFallbacks(webView, includeSystemBars);
    }

    @SuppressWarnings("deprecation") // System bar colors remain required on Android 14 and earlier.
    private void applySurfaceFallbacks(WebView webView, boolean includeSystemBars) {
        int backgroundColor = getColor(R.color.app_window_background);
        getWindow().setBackgroundDrawable(new ColorDrawable(backgroundColor));
        // Resource colors cover the launch window only. Once the WebView is
        // running, useNativeCapabilities owns status-bar color and foreground;
        // reapplying the OS day/night resource on focus can invert app-selected
        // themes until the next JavaScript lifecycle event.
        if (includeSystemBars && Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            getWindow().setStatusBarColor(getColor(R.color.status_bar_background));
            getWindow().setNavigationBarColor(backgroundColor);
        }
        getWindow().getDecorView().setBackgroundColor(backgroundColor);
        if (webView != null) {
            webView.setBackgroundColor(backgroundColor);
        }
    }

    private void configureWebViewHardening() {
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView == null) {
            return;
        }

        applySurfaceFallbacks(webView, false);
        // The mobile shell renders its own transient scroll indicator. Keeping the
        // WebView indicators enabled would render a second thumb for the same scroll.
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            webView.getSettings().setOffscreenPreRaster(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }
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
        mainHandler.removeCallbacks(hideResumeSnapshotRunnable);
        if (resumeSnapshotOverlay == null) {
            return;
        }

        FrameLayout content = findViewById(android.R.id.content);
        if (content == null || content.getWidth() <= 0 || content.getHeight() <= 0) {
            resumeSnapshotOverlay.setVisibility(View.GONE);
            recycleResumeSnapshot();
            return;
        }

        resumeSnapshotOverlay.setVisibility(View.GONE);
        recycleResumeSnapshot();

        try {
            Bitmap snapshot = Bitmap.createBitmap(content.getWidth(), content.getHeight(), Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(snapshot);
            content.draw(canvas);

            resumeSnapshotBitmap = snapshot;
            resumeSnapshotOverlay.setImageBitmap(snapshot);
            resumeSnapshotOverlay.setVisibility(View.VISIBLE);
            resumeSnapshotOverlay.bringToFront();
        } catch (OutOfMemoryError | RuntimeException error) {
            resumeSnapshotOverlay.setImageDrawable(null);
            resumeSnapshotOverlay.setVisibility(View.GONE);
            recycleResumeSnapshot();
        }
    }

    private void hideResumeSnapshotWhenWebViewIsReady() {
        if (resumeSnapshotOverlay == null || resumeSnapshotOverlay.getVisibility() != View.VISIBLE) {
            return;
        }

        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            webView.postVisualStateCallback(System.nanoTime(), new WebView.VisualStateCallback() {
                @Override
                public void onComplete(long requestId) {
                    hideResumeSnapshotAfter(SNAPSHOT_HIDE_AFTER_VISUAL_STATE_MS);
                }
            });
        }
        hideResumeSnapshotAfter(SNAPSHOT_HIDE_FALLBACK_MS);
    }

    private void hideResumeSnapshotAfter(long delayMs) {
        mainHandler.removeCallbacks(hideResumeSnapshotRunnable);
        mainHandler.postDelayed(hideResumeSnapshotRunnable, delayMs);
    }

    private void recycleResumeSnapshot() {
        if (resumeSnapshotBitmap == null) {
            return;
        }
        resumeSnapshotBitmap.recycle();
        resumeSnapshotBitmap = null;
    }
}

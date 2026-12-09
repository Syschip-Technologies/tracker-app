package co.allmydays.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AllMyDaysNativeConfig")
public class NativeConfigPlugin extends Plugin {
    @PluginMethod
    public void getCapabilities(PluginCall call) {
        int googleAppId = getContext()
            .getResources()
            .getIdentifier("google_app_id", "string", getContext().getPackageName());

        JSObject result = new JSObject();
        result.put("pushNotificationsConfigured", googleAppId != 0);
        result.put("notificationMediaVersion", googleAppId != 0 ? BuildConfig.NOTIFICATION_MEDIA_VERSION : 0);
        call.resolve(result);
    }

    /**
     * Opens a play.google.com link in the Play Store app. An implicit https intent can resolve to a browser,
     * depending on the device's link settings; Google's guidance is to target the Play Store package and fall
     * back to the plain link when Play is missing.
     */
    @PluginMethod
    public void openPlayStore(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://play.google.com/")) {
            call.reject("Not a Play Store link");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        intent.setPackage("com.android.vending");
        try {
            getActivity().startActivity(intent);
        } catch (ActivityNotFoundException playMissing) {
            intent.setPackage(null);
            try {
                getActivity().startActivity(intent);
            } catch (ActivityNotFoundException noHandler) {
                call.reject("No app can open the link");
                return;
            }
        }
        call.resolve();
    }
}

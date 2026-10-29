package co.allmydays.app;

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
}

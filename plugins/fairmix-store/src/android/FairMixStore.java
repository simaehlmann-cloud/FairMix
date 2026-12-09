package de.fairmix.store;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;
import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;
import org.json.JSONException;

/** Android remains a paid app (or the separate existing Lite app).
 * No billing library and no changes to the Android entitlement model. */
public class FairMixStore extends CordovaPlugin {
    @Override public boolean execute(String action, JSONArray args, CallbackContext cb) throws JSONException {
        switch (action) {
            case "review":
                cordova.getActivity().runOnUiThread(() -> {
                    try {
                        ReviewManager manager = ReviewManagerFactory.create(cordova.getActivity());
                        manager.requestReviewFlow().addOnCompleteListener(request -> {
                            if (!request.isSuccessful()) { cb.error("review-unavailable"); return; }
                            manager.launchReviewFlow(cordova.getActivity(), request.getResult()).addOnCompleteListener(result -> {
                                if (result.isSuccessful()) cb.success(); else cb.error("review-unavailable");
                            });
                        });
                    } catch (RuntimeException e) { cb.error("review-unavailable"); }
                });
                return true;
            case "openReview":
                cordova.getActivity().runOnUiThread(() -> {
                    String id = cordova.getActivity().getPackageName();
                    try {
                        cordova.getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id)));
                        cb.success();
                    } catch (RuntimeException e) {
                        try {
                            cordova.getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + id)));
                            cb.success();
                        } catch (RuntimeException ignored) { cb.error("open-failed"); }
                    }
                });
                return true;
            case "copy":
                final String text = args.getString(0);
                cordova.getActivity().runOnUiThread(() -> {
                    try {
                        ClipboardManager clipboard = (ClipboardManager) cordova.getActivity().getSystemService(Context.CLIPBOARD_SERVICE);
                        clipboard.setPrimaryClip(ClipData.newPlainText("FairMix",text));
                        cb.success();
                    } catch (RuntimeException e) { cb.error("copy-failed"); }
                });
                return true;
            default: return false;
        }
    }
}

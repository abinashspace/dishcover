package app.dishcover;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.View;
import android.widget.FrameLayout;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Banner on the home screen and an occasional full-screen ad after closing a dish.
 *  The ad IDs are in res/values/ads.xml. */
class Ads {
    private static final String TAG = "DishcoverAds";

    /* ---- Full-screen ad limits: change these numbers to change how often it shows. ---- */
    private static final int EVERY_N_CLOSES = 5;
    private static final long MIN_GAP_MS = 3 * 60 * 1000L;
    private static final int MAX_PER_DAY = 3;
    private static final boolean SKIP_FIRST_SESSION = true;

    private final Activity activity;
    private final SharedPreferences prefs;
    private final FrameLayout slot;
    private final Runnable onBannerChange;
    private AdView banner;
    private InterstitialAd interstitial;
    private boolean bannerLoaded, bannerWanted, loading;

    Ads(Activity activity, FrameLayout slot, boolean newSession, Runnable onBannerChange) {
        this.activity = activity;
        this.slot = slot;
        this.onBannerChange = onBannerChange;
        prefs = activity.getSharedPreferences("ads", Context.MODE_PRIVATE);
        if (newSession) prefs.edit().putInt("sessions", prefs.getInt("sessions", 0) + 1).apply();
        MobileAds.initialize(activity, status -> {});
        loadBanner();
        loadInterstitial();
    }

    private void loadBanner() {
        DisplayMetrics m = activity.getResources().getDisplayMetrics();
        banner = new AdView(activity);
        banner.setAdUnitId(activity.getString(R.string.ad_unit_banner));
        banner.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, (int) (m.widthPixels / m.density)));
        banner.setAdListener(new AdListener() {
            @Override
            public void onAdLoaded() {
                Log.i(TAG, "banner loaded");
                bannerLoaded = true;
                updateBanner();
            }

            @Override
            public void onAdFailedToLoad(LoadAdError error) {
                Log.w(TAG, "banner failed: " + error.getCode() + " " + error.getMessage());
            }
        });
        slot.addView(banner);
        banner.loadAd(new AdRequest.Builder().build());
    }

    /** The banner takes space only when it has an ad and the home list is on screen. */
    void showBanner(boolean wanted) {
        bannerWanted = wanted;
        updateBanner();
    }

    boolean bannerVisible() {
        return slot.getVisibility() == View.VISIBLE;
    }

    private void updateBanner() {
        int v = bannerWanted && bannerLoaded ? View.VISIBLE : View.GONE;
        if (slot.getVisibility() == v) return;
        slot.setVisibility(v);
        onBannerChange.run();
    }

    private void loadInterstitial() {
        if (loading || interstitial != null) return;
        loading = true;
        InterstitialAd.load(activity, activity.getString(R.string.ad_unit_interstitial), new AdRequest.Builder().build(),
                new InterstitialAdLoadCallback() {
                    @Override
                    public void onAdLoaded(InterstitialAd ad) {
                        loading = false;
                        interstitial = ad;
                        Log.i(TAG, "interstitial loaded");
                    }

                    @Override
                    public void onAdFailedToLoad(LoadAdError error) {
                        loading = false;
                        Log.w(TAG, "interstitial failed: " + error.getCode() + " " + error.getMessage());
                    }
                });
    }

    void dishClosed() {
        int closes = prefs.getInt("closes", 0) + 1;
        prefs.edit().putInt("closes", closes).apply();
        if (interstitial == null) {
            loadInterstitial();
            return;
        }
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        int shownToday = today.equals(prefs.getString("day", "")) ? prefs.getInt("shown", 0) : 0;
        long now = System.currentTimeMillis();
        if (SKIP_FIRST_SESSION && prefs.getInt("sessions", 0) <= 1) return;
        if (closes < EVERY_N_CLOSES || shownToday >= MAX_PER_DAY || now - prefs.getLong("last", 0) < MIN_GAP_MS) return;
        InterstitialAd ad = interstitial;
        interstitial = null;
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdShowedFullScreenContent() {
                prefs.edit().putInt("closes", 0).putString("day", today).putInt("shown", shownToday + 1)
                        .putLong("last", System.currentTimeMillis()).apply();
            }

            @Override
            public void onAdDismissedFullScreenContent() {
                loadInterstitial();
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError error) {
                loadInterstitial();
            }
        });
        ad.show(activity);
    }

    void pause() { if (banner != null) banner.pause(); }

    void resume() { if (banner != null) banner.resume(); }

    void destroy() { if (banner != null) banner.destroy(); }
}

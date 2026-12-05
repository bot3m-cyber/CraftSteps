package com.bot3m.craftsteps;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;
import androidx.webkit.WebViewAssetLoader;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ENTRY = "https://" + HOST + "/assets/cinematic.html";
    private static final int FILE_PICKER = 1337;
    private static final String CLIENT_URL = "https://piston-data.mojang.com/v1/objects/30c73b1c5da787909b2f73340419fdf13b9def88/client.jar";
    private static final String CLIENT_SHA256 = "499f6897d1837516680f3114072d8106e11c9adcd933fe5cf051b551089b0c99";
    private static final int CLIENT_SIZE = 26836906;
    private static final int MAX_CLIENT_SIZE = 50 * 1024 * 1024;
    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();
    private volatile boolean downloadRunning = false;
    private WebView web;
    private ValueCallback<Uri[]> pendingChooser;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(12, 13, 14));
        getWindow().setNavigationBarColor(Color.rgb(12, 13, 14));

        web = new WebView(this);
        web.addJavascriptInterface(new OfficialAssetsBridge(), "CraftStepsAndroid");
        web.setBackgroundColor(Color.rgb(12, 13, 14));
        setContentView(web);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/assets/minecraft/", path -> {
                if (!"client.jar".equals(path)) return null;
                File client = verifiedClientFile();
                if (client == null) return null;
                try {
                    return new WebResourceResponse("application/java-archive", null,
                        new FileInputStream(client));
                } catch (Exception ignored) {
                    return null;
                }
            })
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (HOST.equalsIgnoreCase(uri.getHost())) return false;
                String scheme = uri.getScheme();
                if ("https".equals(scheme) || "http".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException ignored) { }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                        WebChromeClient.FileChooserParams params) {
                if (pendingChooser != null) pendingChooser.onReceiveValue(null);
                pendingChooser = callback;
                try {
                    Intent intent = params.createIntent();
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(intent, FILE_PICKER);
                    return true;
                } catch (ActivityNotFoundException ex) {
                    pendingChooser.onReceiveValue(null);
                    pendingChooser = null;
                    return false;
                }
            }
        });
        if (state != null) web.restoreState(state);
        else web.loadUrl(ENTRY);
    }

    private File clientFile() {
        File dir = new File(getFilesDir(), "minecraft-assets");
        return new File(dir, "client-1.21.1.jar");
    }

    private File verifiedClientFile() {
        File file = clientFile();
        return file.isFile() && file.length() == CLIENT_SIZE ? file : null;
    }

    private final class OfficialAssetsBridge {
        @JavascriptInterface
        public boolean hasOfficialClient() {
            return verifiedClientFile() != null;
        }

        @JavascriptInterface
        public void downloadOfficialClient() {
            synchronized (MainActivity.this) {
                if (downloadRunning) return;
                downloadRunning = true;
            }
            downloadExecutor.execute(() -> {
                try {
                    if (verifiedClientFile() == null) downloadClientSecurely();
                    sendDownloadResult(true, "");
                } catch (Exception failure) {
                    sendDownloadResult(false, failure.getMessage() == null
                        ? "Minecraft-Datei konnte nicht geladen werden."
                        : failure.getMessage());
                } finally {
                    downloadRunning = false;
                }
            });
        }
    }

    private void sendDownloadResult(boolean ok, String error) {
        final String js = "window.dispatchEvent(new CustomEvent('craftsteps:native-client',"
            + "{detail:{ok:" + ok + ",error:" + JSONObject.quote(error) + "}}))";
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript(js, null);
        });
    }

    // Only the pinned official Mojang 1.21.1 client is downloaded, following
    // an explicit user interaction. Never include these bytes in the APK.
    private void downloadClientSecurely() throws Exception {
        File dest = clientFile();
        File dir = dest.getParentFile();
        if (dir == null || (!dir.isDirectory() && !dir.mkdirs())) {
            throw new java.io.IOException("Privater Android-Speicher nicht verfügbar.");
        }
        File partial = new File(dir, "download.tmp");
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(CLIENT_URL).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Accept", "application/java-archive,application/octet-stream");
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK)
                throw new java.io.IOException("Die offizielle Minecraft-Quelle antwortet mit HTTP " + conn.getResponseCode());
            int length = conn.getContentLength();
            if (length > MAX_CLIENT_SIZE || (length >= 0 && length != CLIENT_SIZE))
                throw new java.io.IOException("Ungewöhnliche Dateigröße bei der Minecraft-Quelle.");
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            int count = 0;
            try (InputStream input = conn.getInputStream();
                 FileOutputStream output = new FileOutputStream(partial)) {
                byte[] buffer = new byte[16384];
                for (int n; (n = input.read(buffer)) != -1;) {
                    count += n;
                    if (count > MAX_CLIENT_SIZE) throw new java.io.IOException("Datei ist zu groß.");
                    sha.update(buffer, 0, n);
                    output.write(buffer, 0, n);
                }
                output.getFD().sync();
            }
            StringBuilder digest = new StringBuilder(64);
            for (byte b : sha.digest()) digest.append(String.format(java.util.Locale.ROOT, "%02x", b & 0xff));
            if (count != CLIENT_SIZE || !CLIENT_SHA256.equals(digest.toString())) {
                throw new SecurityException("Die Minecraft-Datei entspricht nicht der geprüften Version 1.21.1.");
            }
            if (!partial.renameTo(dest)) throw new java.io.IOException("Datei konnte nicht sicher gespeichert werden.");
        } finally {
            if (conn != null) conn.disconnect();
            if (partial.exists()) partial.delete();
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_PICKER && pendingChooser != null) {
            Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            pendingChooser.onReceiveValue(result);
            pendingChooser = null;
        }
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onSaveInstanceState(Bundle outState) {
        if (web != null) web.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override protected void onDestroy() {
        if (pendingChooser != null) {
            pendingChooser.onReceiveValue(null);
            pendingChooser = null;
        }
        downloadExecutor.shutdownNow();
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}

package org.patternstudio.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends AppCompatActivity {

    private static final String APP_ORIGIN = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + APP_ORIGIN + "/assets/www/index.html";
    private static final String FOLDER_NAME = "PatternStudio";
    private static final int REQ_WRITE_STORAGE = 1001;
    private static final int BG_COLOR = Color.parseColor("#121315");

    private WebView webView;
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();

    private String pendingDataUrl;
    private String pendingFilename;
    private ValueCallback<Uri[]> fileChooserCallback;

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (fileChooserCallback == null) return;
                Uri[] uris = null;
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                        int count = data.getClipData().getItemCount();
                        uris = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            uris[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        uris = new Uri[]{data.getData()};
                    }
                }
                fileChooserCallback.onReceiveValue(uris);
                fileChooserCallback = null;
            });

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG_COLOR);

        webView = new WebView(this);
        webView.setBackgroundColor(BG_COLOR);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        root.addView(webView);
        setContentView(root);

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets safe = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        configureWebView();
        webView.loadUrl(START_URL);
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);

        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(APP_ORIGIN)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(
                    WebView view, WebResourceRequest request) {
                String host = request.getUrl().getHost();
                return !APP_ORIGIN.equals(host);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams) {
                if (fileChooserCallback != null) {
                    fileChooserCallback.onReceiveValue(null);
                }
                fileChooserCallback = filePathCallback;
                try {
                    fileChooserLauncher.launch(fileChooserParams.createIntent());
                    return true;
                } catch (Exception e) {
                    fileChooserCallback = null;
                    return false;
                }
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
    }

    private void saveExport(@NonNull String dataUrl, @NonNull String rawFilename) {
        String filename = sanitizeFilename(rawFilename);
        String lower = filename.toLowerCase(Locale.ROOT);
        boolean isImage = lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg");
        String mimeType = lower.endsWith(".svg") ? "image/svg+xml"
                : (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) ? "image/jpeg"
                : "image/png";

        ioExecutor.execute(() -> {
            try {
                byte[] bytes = decodeDataUrl(dataUrl);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    saveViaMediaStore(bytes, filename, mimeType, isImage);
                } else {
                    saveViaLegacyStorage(bytes, filename, mimeType, isImage);
                }
                String dest = (isImage ? "Pictures/" : "Download/") + FOLDER_NAME;
                notifyJsSaveResult(true, "已保存：" + dest + "/" + filename);
            } catch (Exception e) {
                notifyJsSaveResult(false, "保存失败：" + e.getMessage());
            }
        });
    }

    private byte[] decodeDataUrl(@NonNull String dataUrl) throws IOException {
        int commaIdx = dataUrl.indexOf(',');
        if (commaIdx < 0) {
            throw new IOException("Invalid data URL");
        }
        String header = dataUrl.substring(0, commaIdx).toLowerCase(Locale.ROOT);
        String payload = dataUrl.substring(commaIdx + 1);
        if (header.contains(";base64")) {
            return Base64.decode(payload, Base64.DEFAULT);
        }
        return URLDecoder.decode(payload, "UTF-8").getBytes(StandardCharsets.UTF_8);
    }

    private void saveViaMediaStore(byte[] bytes, String filename, String mimeType, boolean isImage)
            throws IOException {
        ContentResolver resolver = getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
        String rootDir = isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS;
        values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                rootDir + File.separator + FOLDER_NAME);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);

        Uri collection = isImage
                ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
        Uri uri = resolver.insert(collection, values);
        if (uri == null) {
            throw new IOException("无法创建导出文件");
        }

        try (OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) {
                throw new IOException("无法写入导出文件");
            }
            out.write(bytes);
            out.flush();
        } catch (IOException e) {
            resolver.delete(uri, null, null);
            throw e;
        }

        ContentValues done = new ContentValues();
        done.put(MediaStore.MediaColumns.IS_PENDING, 0);
        resolver.update(uri, done, null, null);
    }

    @SuppressWarnings("deprecation")
    private void saveViaLegacyStorage(byte[] bytes, String filename, String mimeType, boolean isImage)
            throws IOException {
        File baseDir = Environment.getExternalStoragePublicDirectory(
                isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS);
        File targetDir = new File(baseDir, FOLDER_NAME);
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new IOException("无法创建导出目录");
        }

        File outFile = new File(targetDir, filename);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(bytes);
            fos.flush();
        }

        MediaScannerConnection.scanFile(
                this,
                new String[]{outFile.getAbsolutePath()},
                new String[]{mimeType},
                null
        );
    }

    private String sanitizeFilename(@Nullable String input) {
        String name = (input == null || input.trim().isEmpty())
                ? "pattern-" + System.currentTimeMillis() + ".png"
                : input.trim();
        name = name.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!name.contains(".")) {
            name = name + ".png";
        }
        return name;
    }

    private void notifyJsSaveResult(boolean ok, String message) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String script = "if (window.__onStudioSaveResult) { window.__onStudioSaveResult("
                    + ok + ", " + JSONObject.quote(message) + "); }";
            webView.evaluateJavascript(script, null);
        });
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_WRITE_STORAGE) {
            String data = pendingDataUrl;
            String file = pendingFilename;
            pendingDataUrl = null;
            pendingFilename = null;

            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED
                    && data != null && file != null) {
                saveExport(data, file);
            } else {
                notifyJsSaveResult(false, "未授予存储权限，无法保存文件");
            }
        }
    }

    @Override
    protected void onDestroy() {
        ioExecutor.shutdown();
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class AndroidBridge {
        @JavascriptInterface
        public void saveFile(String dataUrl, String filename) {
            if (dataUrl == null || dataUrl.isEmpty()) {
                notifyJsSaveResult(false, "导出数据为空");
                return;
            }
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                    && ContextCompat.checkSelfPermission(
                            MainActivity.this,
                            Manifest.permission.WRITE_EXTERNAL_STORAGE)
                    != PackageManager.PERMISSION_GRANTED) {
                pendingDataUrl = dataUrl;
                pendingFilename = filename;
                runOnUiThread(() -> ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                        REQ_WRITE_STORAGE
                ));
                return;
            }
            saveExport(dataUrl, filename);
        }
    }
}

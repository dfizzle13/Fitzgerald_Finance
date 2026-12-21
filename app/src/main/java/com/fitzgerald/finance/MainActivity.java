package com.fitzgerald.finance;

import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import android.os.Handler;
import android.os.Looper;
import android.os.Bundle;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceError;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.view.ViewGroup;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.fragment.app.FragmentActivity;
import androidx.core.view.WindowCompat;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public final class MainActivity extends FragmentActivity {
    private static final String LOCAL="file:///android_asset/www/index.html";
    private static final String OFFLINE = "file:///android_asset/www/server-unavailable.html";
    private static final long SERVER_LOAD_TIMEOUT_MS = 15000;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable loadTimeout = this::showServerUnavailable;
    private boolean loadingServer;
    private boolean downloadingUpdate;
    private WebView webView;
    private volatile String currentPage=LOCAL;
    private SharedPreferences connections;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        connections=getSharedPreferences("finance_connection",MODE_PRIVATE);
        WindowCompat.setDecorFitsSystemWindows(getWindow(),false);
        getWindow().setStatusBarColor(Color.rgb(243,246,241));getWindow().setNavigationBarColor(Color.rgb(243,246,241));
        webView=new WebView(this);webView.setBackgroundColor(Color.rgb(243,246,241));webView.setFitsSystemWindows(false);
        WebSettings settings=webView.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);settings.setDatabaseEnabled(true);settings.setAllowFileAccess(true);settings.setAllowContentAccess(false);settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setSupportMultipleWindows(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);settings.setMediaPlaybackRequiresUserGesture(true);
        webView.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return !allowed(request.getUrl().toString());}
            @Override public void onPageStarted(WebView view,String url,Bitmap favicon){currentPage=allowed(url)?url:"";}
            @Override public void onPageFinished(WebView view, String url) {
                if (loadingServer && isServerPage(url) && url.equals(currentPage)) {
                    finishServerLoad();
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && isServerPage(request.getUrl().toString())) {
                    showServerUnavailable();
                }
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && isServerPage(request.getUrl().toString())) {
                    showServerUnavailable();
                }
            }
        });
        webView.setWebChromeClient(new WebChromeClient());webView.addJavascriptInterface(new FinanceBiometricBridge(this,webView),"FitzgeraldAndroid");
        FrameLayout host=new FrameLayout(this);host.setBackgroundColor(Color.rgb(243,246,241));
        host.addView(webView,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
        // Own system-bar, cutout, and keyboard insets once, outside the WebView.
        // Android 15 enforces edge-to-edge even when decor fitting was requested.
        // Recalculate when rotation, navigation mode, or keyboard visibility changes.
        ViewCompat.setOnApplyWindowInsetsListener(host,(view,windowInsets)->{
            Insets bars=windowInsets.getInsets(WindowInsetsCompat.Type.systemBars()|WindowInsetsCompat.Type.displayCutout());
            Insets keyboard=windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left,bars.top,bars.right,Math.max(bars.bottom,keyboard.bottom));
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(host);
        WindowCompat.getInsetsController(getWindow(),getWindow().getDecorView()).setAppearanceLightStatusBars(true);
        WindowCompat.getInsetsController(getWindow(),getWindow().getDecorView()).setAppearanceLightNavigationBars(true);
        ViewCompat.requestApplyInsets(host);
        String server=serverUrl();if(server.isEmpty())webView.loadUrl(LOCAL);else loadServer(server);
    }
    @SuppressWarnings("deprecation")
    public int installedAppVersion() {
        if (!isServerPage(currentPage)) return 0;
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        } catch (android.content.pm.PackageManager.NameNotFoundException error) {
            return 0;
        }
    }

    public void installAppUpdate(int version) {
        int installed = installedAppVersion();
        if (installed <= 0 || version <= installed) return;
        runOnUiThread(() -> {
            if (downloadingUpdate || !isServerPage(currentPage)) return;
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                Toast.makeText(this, "Allow app installs, then tap Install update again.", Toast.LENGTH_LONG).show();
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                return;
            }
            downloadingUpdate = true;
            Toast.makeText(this, "Downloading Fitzgerald Finance update…", Toast.LENGTH_SHORT).show();
            new Thread(() -> downloadAppUpdate(version), "Finance app update").start();
        });
    }

    private String appUpdateUrl(int version) {
        return "https://github.com/dfizzle13/Fitzgerald_Finance/releases/download/android-v"
            + version + "/Fitzgerald-Finance.apk";
    }

    public void showAppUpdateLinkOptions(int version) {
        int installed = installedAppVersion();
        if (installed <= 0 || version <= installed) return;
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed() || !isServerPage(currentPage)) return;
            String url = appUpdateUrl(version);
            new AlertDialog.Builder(this)
                .setTitle("Download link")
                .setItems(new String[]{"Copy link", "Open in browser"}, (dialog, choice) -> {
                    if (choice == 0) {
                        ClipboardManager clipboard = getSystemService(ClipboardManager.class);
                        clipboard.setPrimaryClip(ClipData.newPlainText("Fitzgerald Finance update", url));
                        if (Build.VERSION.SDK_INT < 33) {
                            Toast.makeText(this, "Link copied.", Toast.LENGTH_SHORT).show();
                        }
                    } else {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));
                        } catch (android.content.ActivityNotFoundException error) {
                            Toast.makeText(this, "No browser is available.", Toast.LENGTH_LONG).show();
                        }
                    }
                }).setNegativeButton("Cancel", null).show();
        });
    }

    private void downloadAppUpdate(int version) {
        HttpURLConnection connection = null;
        File apk = new File(new File(getCacheDir(), "updates"), "Fitzgerald-Finance.apk");
        try {
            if (!apk.getParentFile().isDirectory() && !apk.getParentFile().mkdirs()) throw new IOException();
            connection = (HttpURLConnection) new URL(appUpdateUrl(version)).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            if (connection.getResponseCode() != 200) throw new IOException();
            try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(apk)) {
                byte[] buffer = new byte[8192];
                long total = 0;
                for (int count; (count = input.read(buffer)) != -1;) {
                    total += count;
                    if (total > 50L * 1024 * 1024) throw new IOException();
                    output.write(buffer, 0, count);
                }
                if (total == 0) throw new IOException();
            }
            runOnUiThread(() -> {
                downloadingUpdate = false;
                if (isFinishing() || isDestroyed()) return;
                Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".updates", apk);
                Intent install = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivity(install);
                } catch (android.content.ActivityNotFoundException error) {
                    Toast.makeText(this, "Android’s installer is unavailable.", Toast.LENGTH_LONG).show();
                }
            });
        } catch (IOException error) {
            apk.delete();
            runOnUiThread(() -> {
                downloadingUpdate = false;
                Toast.makeText(this, "Couldn’t download the update. Try again.", Toast.LENGTH_LONG).show();
            });
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    public void openPhoneAccounts(){
        if(!trustedPage())return;
        runOnUiThread(()->webView.loadUrl(LOCAL+"#device-transfer"));
    }
    public void setPhoneTransferId(String identifier){
        if(currentPage.startsWith(LOCAL)&&identifier!=null&&identifier.matches("[a-f0-9]{32}"))connections.edit().putString("pendingTransfer",identifier).apply();
    }
    public void finishPhoneTransfer(String identifier){
        if(!trustedScope(serverUrl()+"|transfer")||identifier==null||!identifier.equals(connections.getString("pendingTransfer","")))return;
        connections.edit().putBoolean("completeTransfer",true).apply();
        runOnUiThread(()->webView.loadUrl(LOCAL+"#complete-transfer"));
    }
    public boolean consumePhoneTransferCompletion(){
        if(!currentPage.startsWith(LOCAL)||!connections.getBoolean("completeTransfer",false))return false;
        connections.edit().remove("completeTransfer").remove("pendingTransfer").apply();return true;
    }
    public void returnToHouseholdServer(){
        if ((currentPage.startsWith(LOCAL) || OFFLINE.equals(currentPage)) && !serverUrl().isEmpty()) {
            runOnUiThread(() -> loadServer(serverUrl()));
        }
    }
    public String serverUrl(){return connections.getString("url","");}
    private boolean allowed(String url){
        if(url.startsWith("file:///android_asset/www/"))return true;
        String base=serverUrl();return !base.isEmpty()&&url.startsWith(base);
    }
    public boolean trustedPage(){return allowed(currentPage)&&!currentPage.isEmpty();}
    public boolean trustedScope(String scope){String base=serverUrl();return !base.isEmpty()&&currentPage.startsWith(base)&&scope!=null&&scope.startsWith(base+"|")&&scope.length()<1200;}
    private String normalize(String value)throws Exception{
        Uri parsed=Uri.parse(value.trim());String host=parsed.getHost();
        if(!"https".equalsIgnoreCase(parsed.getScheme())||host==null||parsed.getUserInfo()!=null||parsed.getQuery()!=null||parsed.getFragment()!=null)throw new Exception("Use your Finance HTTPS server address.");
        String path=parsed.getEncodedPath();if(path==null||path.isEmpty())path="/";
        if(path.contains("..")||path.contains("\\"))throw new Exception("Invalid server path.");
        if(!path.endsWith("/"))path+="/";
        String authority=host.toLowerCase(Locale.ROOT)+(parsed.getPort()>0&&parsed.getPort()!=443?":"+parsed.getPort():"");
        return new Uri.Builder().scheme("https").encodedAuthority(authority).encodedPath(path).build().toString();
    }
    private boolean isServerPage(String url) {
        String base = serverUrl();
        return !base.isEmpty() && url.startsWith(base);
    }

    private void loadServer(String url) {
        finishServerLoad();
        loadingServer = true;
        handler.postDelayed(loadTimeout, SERVER_LOAD_TIMEOUT_MS);
        Map<String, String> headers = new HashMap<>();
        headers.put("ngrok-skip-browser-warning", "1");
        webView.loadUrl(url, headers);
    }

    private void finishServerLoad() {
        loadingServer = false;
        handler.removeCallbacks(loadTimeout);
    }

    private void showServerUnavailable() {
        if (!loadingServer && !isServerPage(currentPage)) return;
        finishServerLoad();
        currentPage = OFFLINE;
        webView.stopLoading();
        webView.loadUrl(OFFLINE);
    }

    @Override protected void onDestroy() {
        finishServerLoad();
        super.onDestroy();
    }

    public void testServer(String value,String requestId,boolean connect){
        if(!trustedPage()||requestId==null||requestId.length()>100)return;
        new Thread(()->{
            HttpURLConnection connection=null;
            try{
                String url=normalize(value);connection=(HttpURLConnection)new URL(url+"api/status").openConnection();connection.setConnectTimeout(10000);connection.setReadTimeout(10000);connection.setInstanceFollowRedirects(false);connection.setRequestProperty("ngrok-skip-browser-warning","1");
                if(connection.getResponseCode()!=200)throw new Exception("Finance server did not respond successfully.");
                StringBuilder content=new StringBuilder();try(BufferedReader reader=new BufferedReader(new InputStreamReader(connection.getInputStream(),StandardCharsets.UTF_8))){String line;while((line=reader.readLine())!=null){content.append(line);if(content.length()>65536)throw new Exception("Unexpected server response.");}}
                JSONObject result=new JSONObject(content.toString());if(!"fitzgerald-finance".equals(result.optString("application"))||!result.optBoolean("shared"))throw new Exception("This is not a Fitzgerald Finance server. Include /finance/ in the shared ngrok address.");
                connectionCallback("success",requestId,"{\"ok\":true,\"application\":\"fitzgerald-finance\"}");
                if(connect)runOnUiThread(()->{connections.edit().putString("url",url).apply();loadServer(url);});
            }catch(Exception error){connectionCallback("error",requestId,error.getMessage()==null?"Could not connect to server.":error.getMessage());}
            finally{if(connection!=null)connection.disconnect();}
        },"Finance connection check").start();
    }
    private void connectionCallback(String method,String id,String message){String script="window.FinanceConnectionCallbacks&&window.FinanceConnectionCallbacks."+method+"("+JSONObject.quote(id)+","+JSONObject.quote(message)+")";runOnUiThread(()->webView.evaluateJavascript(script,null));}
    public void disconnectServer(){if(!trustedPage())return;runOnUiThread(()->{connections.edit().remove("url").apply();currentPage=LOCAL;webView.loadUrl(LOCAL);});}
    @Override public void onBackPressed(){if(webView!=null&&webView.canGoBack())webView.goBack();else super.onBackPressed();}
}

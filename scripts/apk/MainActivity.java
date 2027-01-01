package br.estatica.jogo;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;

/** Mostra o jogo, que vai inteiro dentro do APK, num WebView em tela cheia. Sem acesso à internet. */
public class MainActivity extends Activity {
  // Endereço fictício reservado para isso: os módulos ES e o salvamento precisam de uma origem https.
  private static final String HOST = "appassets.androidplatform.net";
  private WebView web;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    requestWindowFeature(Window.FEATURE_NO_TITLE);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);

    web = new WebView(this);
    web.setBackgroundColor(0xFF0B0C0D);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSupportZoom(false);
    s.setTextZoom(100); // fonte grande do sistema desmontaria o painel do jogo
    web.setWebChromeClient(new WebChromeClient());
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return serve(request.getUrl());
      }
      // Sem @Override: o android.jar usado (API 23) ainda não declara esta assinatura (é da 24).
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return !HOST.equals(request.getUrl().getHost());
      }
    });
    setContentView(web);
    web.loadUrl("https://" + HOST + "/index.html");
  }

  private WebResourceResponse serve(Uri url) {
    String path = url.getPath();
    if (path == null || path.equals("/")) path = "/index.html";
    if (HOST.equals(url.getHost())) {
      try {
        String type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css"
            : path.endsWith(".html") ? "text/html" : path.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
        return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, getAssets().open("www" + path));
      } catch (IOException ignored) {
        // cai no 404 abaixo
      }
    }
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
  }

  private void immersive() {
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }

  @Override public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    if (focused) immersive();
  }

  /** Voltar fecha a tela aberta ou pausa; no menu inicial, sai. */
  @Override public void onBackPressed() {
    web.evaluateJavascript("window.__appBack ? window.__appBack() : false", new ValueCallback<String>() {
      @Override public void onReceiveValue(String handled) {
        if (!"true".equals(handled)) finish();
      }
    });
  }

  @Override protected void onPause() {
    web.onPause();
    super.onPause();
  }

  @Override protected void onResume() {
    super.onResume();
    web.onResume();
  }

  @Override protected void onDestroy() {
    web.destroy();
    super.onDestroy();
  }
}

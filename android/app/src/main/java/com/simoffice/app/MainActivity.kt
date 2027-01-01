package com.simoffice.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

/**
 * SIM Office (심 오피스) — 메인 액티비티.
 * GitHub Pages 의 오피스 웹(https://jhsim2545.github.io/sim-office/)을 풀스크린 WebView 로 띄운다.
 * · domStorage / JavaScript 허용 (localStorage 오피스 상태 · BroadcastChannel 동기화에 필요)
 * · 상단에서 당겨서 새로고침(SwipeRefreshLayout) · 오프라인 안내 + 다시 시도
 * · 오른쪽 가운데 작은 ⚙ 버튼 → 위젯 설정(Supabase URL·anon key)
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var swipe: SwipeRefreshLayout
    private lateinit var offline: LinearLayout

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        web = findViewById(R.id.webView)
        swipe = findViewById(R.id.swipe)
        offline = findViewById(R.id.offlineBox)
        val msg = findViewById<TextView>(R.id.offlineMsg)
        val retry = findViewById<Button>(R.id.retryBtn)
        val gear = findViewById<TextView>(R.id.gear)

        swipe.setColorSchemeColors(Color.parseColor("#4f46e5"), Color.parseColor("#22d3ee"))
        swipe.setProgressBackgroundColorSchemeColor(Color.parseColor("#ffffff"))

        web.setBackgroundColor(Color.parseColor("#eef2fb"))
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            loadsImagesAutomatically = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
        }

        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                swipe.isRefreshing = false
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request != null && request.isForMainFrame) {
                    val d = error?.description?.toString() ?: "네트워크 오류"
                    swipe.isRefreshing = false
                    msg.text = "인터넷에 연결되지 않아 SIM Office 웹을 불러오지 못했어요.\n($d)\n\n와이파이·데이터를 확인한 뒤 다시 시도해 주세요."
                    offline.visibility = View.VISIBLE
                }
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (newProgress >= 100) swipe.isRefreshing = false
            }
        }

        // 당겨서 새로고침 (웹뷰가 맨 위일 때만)
        swipe.setOnRefreshListener {
            offline.visibility = View.GONE
            web.reload()
        }
        swipe.setOnChildScrollUpCallback { _, _ -> web.scrollY > 0 }

        retry.setOnClickListener {
            offline.visibility = View.GONE
            swipe.isRefreshing = true
            web.loadUrl(BuildConfig.OFFICE_URL)
        }
        gear.setOnClickListener { startActivity(Intent(this@MainActivity, SettingsActivity::class.java)) }

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState)
        } else {
            web.loadUrl(BuildConfig.OFFICE_URL)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (::web.isInitialized && web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        if (::web.isInitialized) web.destroy()
        super.onDestroy()
    }
}

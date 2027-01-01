package com.simoffice.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast

/**
 * 위젯 데이터 소스 설정.
 * · Supabase project URL + anon(public) key 를 넣으면 위젯이 office_presence / office_tasks 를 읽어 실시간으로 그린다.
 * · 값은 이 기기 SharedPreferences 에만 저장된다 (앱 코드·APK·공개 저장소에 포함되지 않음).
 * · 비워 두면 7인 조직도 데모 상태를 표시한다.
 */
class SettingsActivity : Activity() {
    private lateinit var urlEt: EditText
    private lateinit var keyEt: EditText
    private lateinit var statusTv: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_settings)
        urlEt = findViewById(R.id.urlEt)
        keyEt = findViewById(R.id.keyEt)
        statusTv = findViewById(R.id.statusTv)

        urlEt.setText(Prefs.supabaseUrl(this))
        keyEt.setText(Prefs.supabaseKey(this))
        refreshStatus()

        findViewById<Button>(R.id.saveBtn).setOnClickListener {
            val u = urlEt.text.toString().trim()
            val k = keyEt.text.toString().trim()
            if (u.isNotEmpty() && !u.startsWith("http")) {
                Toast.makeText(this, "URL 은 https:// 로 시작해야 해요", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            Prefs.saveSupabase(this, u, k)
            SimOfficeStatusWidget.requestUpdate(this)
            Toast.makeText(this, if (u.isEmpty() || k.isEmpty()) "저장 — 데모 모드로 표시합니다" else "저장 — 위젯을 새로 고칩니다", Toast.LENGTH_SHORT).show()
            refreshStatus()
        }

        findViewById<Button>(R.id.clearBtn).setOnClickListener {
            Prefs.clearSupabase(this)
            urlEt.setText("")
            keyEt.setText("")
            SimOfficeStatusWidget.requestUpdate(this)
            Toast.makeText(this, "연결 정보를 지웠어요 (데모 모드)", Toast.LENGTH_SHORT).show()
            refreshStatus()
        }

        findViewById<Button>(R.id.refreshBtn).setOnClickListener {
            SimOfficeStatusWidget.requestUpdate(this)
            Toast.makeText(this, "↻ 위젯을 새로 고치는 중…", Toast.LENGTH_SHORT).show()
            refreshStatus()
        }

        findViewById<Button>(R.id.openBtn).setOnClickListener {
            startActivity(Intent(this, MainActivity::class.java))
            finish()
        }
    }

    private fun refreshStatus() {
        val cached = WidgetRepo.loadCache(this)
        val lines = StringBuilder()
        lines.append(if (Prefs.isSupabaseConfigured(this)) "데이터 소스: Supabase 연결됨" else "데이터 소스: 데모 (Supabase 미설정)")
        if (cached != null) {
            lines.append("\n마지막 갱신: ").append(WidgetRepo.timeLabel(cached.updatedAt))
            lines.append(" · ").append(cached.rows.size).append("명")
        }
        statusTv.text = lines.toString()
    }
}

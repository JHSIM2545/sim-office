package com.simoffice.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** 위젯 7인 행 하나. */
data class AgentRow(
    val id: String,
    val mark: String,      // 아이콘 대신 쓰는 짧은 글자 (ㅋ · ✳ · ✦ · ⬡ · ♫ · ✉ · A.)
    val name: String,
    val color: Long,       // 0xFFRRGGBB
    val status: String,    // 작업 중 · 검수 대기 · 회의 중 · 휴식 중 · 졸고 있음 · 퇴근 · 대기 중
    val task: String,      // 현재 업무 제목 (또는 상태 메모)
    val progress: Int      // 0..100 (-1 = 진행률 없음)
)

data class WidgetSnapshot(
    val rows: List<AgentRow>,
    val updatedAt: Long,
    val source: String     // "supabase" | "demo" | "cache"
)

/**
 * 위젯 데이터 소스.
 * 1) 설정에 Supabase URL·anon key 가 있으면 REST 로 office_presence + office_tasks(working/review)를 읽어
 *    7인 행을 만든다. (RLS 읽기 공개 정책 기준 · 키는 기기 SharedPreferences 에만 있음)
 * 2) 미설정·실패 시: 마지막 캐시 → 없으면 7인 조직도 데모 스냅샷.
 */
object WidgetRepo {
    const val URL_OFFICE = "https://jhsim2545.github.io/sim-office/"

    data class Def(val id: String, val mark: String, val name: String, val color: Long)

    val DEFS = listOf(
        Def("pickle", "ㅋ", "피클 실장", 0xFF34D399),
        Def("claude", "✳", "클로드 대리", 0xFFFB923C),
        Def("gemini", "✦", "재미나이 대리", 0xFF818CF8),
        Def("gpt", "⬡", "GPT 사원", 0xFF2DD4BF),
        Def("muse", "♫", "뮤즈 과장", 0xFFF472B6),
        Def("bird", "✉", "버드 사원", 0xFF38BDF8),
        Def("all", "A.", "에이닷올 주임", 0xFF22D3EE)
    )

    private val STATUS_KO = mapOf(
        "working" to "작업 중",
        "review" to "검수 대기",
        "meeting" to "회의 중",
        "resting" to "휴식 중",
        "sleeping" to "졸고 있음",
        "off_duty" to "퇴근",
        "offduty" to "퇴근",
        "idle" to "대기 중",
        "done" to "완료",
        "reporting" to "보고 중",
        "handoff" to "전달 중",
        "assign" to "지시 중"
    )

    private val DEMO: List<AgentRow> = listOf(
        AgentRow("pickle", "ㅋ", "피클 실장", 0xFF34D399, "작업 중", "주간 마감 성과분석 요약", 52),
        AgentRow("claude", "✳", "클로드 대리", 0xFFFB923C, "작업 중", "야구게임 기능 버그 수정·빌드", 38),
        AgentRow("gemini", "✦", "재미나이 대리", 0xFF818CF8, "작업 중", "노원구 입찰공고 문서 정리", 64),
        AgentRow("gpt", "⬡", "GPT 사원", 0xFF2DD4BF, "졸고 있음", "대기 중 · 현수막 배경 그림 (무료 한도)", -1),
        AgentRow("muse", "♫", "뮤즈 과장", 0xFFF472B6, "휴식 중", "소파에서 휴식 · 일일 영업일보 대기", -1),
        AgentRow("bird", "✉", "버드 사원", 0xFF38BDF8, "검수 대기", "미읽음 중요 메일 분류·요약", 100),
        AgentRow("all", "A.", "에이닷올 주임", 0xFF22D3EE, "작업 중", "거래처 확인 전화 대신 걸기 · 통화 요약", 46)
    )

    fun demo(): WidgetSnapshot = WidgetSnapshot(DEMO, System.currentTimeMillis(), "demo")

    fun load(ctx: Context): WidgetSnapshot {
        if (!Prefs.isSupabaseConfigured(ctx)) {
            val s = demo()
            remember(ctx, s)
            return s
        }
        return try {
            val s = fetchSupabase(Prefs.supabaseUrl(ctx), Prefs.supabaseKey(ctx))
            remember(ctx, s)
            s
        } catch (e: Exception) {
            val cached = loadCache(ctx)
            if (cached != null) cached.copy(source = "cache") else demo()
        }
    }

    fun loadCache(ctx: Context): WidgetSnapshot? {
        val raw = Prefs.cacheJson(ctx)
        if (raw.isEmpty()) return null
        return try {
            val o = JSONObject(raw)
            val arr = o.optJSONArray("rows") ?: return null
            val rows = ArrayList<AgentRow>()
            for (i in 0 until arr.length()) {
                val r = arr.getJSONObject(i)
                rows.add(
                    AgentRow(
                        r.optString("id"), r.optString("mark"), r.optString("name"),
                        r.optLong("color", 0xFF94A3B8), r.optString("status"),
                        r.optString("task"), r.optInt("progress", -1)
                    )
                )
            }
            WidgetSnapshot(rows.ifEmpty { DEMO }, Prefs.cacheAt(ctx).takeIf { it > 0 } ?: System.currentTimeMillis(), Prefs.cacheSource(ctx).ifEmpty { "cache" })
        } catch (e: Exception) {
            null
        }
    }

    private fun remember(ctx: Context, s: WidgetSnapshot) {
        try {
            val arr = JSONArray()
            s.rows.forEach { r ->
                arr.put(
                    JSONObject()
                        .put("id", r.id).put("mark", r.mark).put("name", r.name)
                        .put("color", r.color).put("status", r.status)
                        .put("task", r.task).put("progress", r.progress)
                )
            }
            val o = JSONObject().put("rows", arr).put("updatedAt", s.updatedAt)
            Prefs.putCache(ctx, o.toString(), s.updatedAt, s.source)
        } catch (_: Exception) {
        }
    }

    private fun getJson(url: String, key: String): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = "GET"
        c.connectTimeout = 6000
        c.readTimeout = 6000
        c.setRequestProperty("apikey", key)
        c.setRequestProperty("Authorization", "Bearer $key")
        c.setRequestProperty("Accept", "application/json")
        try {
            val code = c.responseCode
            if (code !in 200..299) throw RuntimeException("HTTP $code")
            return c.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            c.disconnect()
        }
    }

    private fun fetchSupabase(base0: String, key: String): WidgetSnapshot {
        val base = base0.trimEnd('/')
        val presenceRaw = getJson("$base/rest/v1/office_presence?select=agent_id,status,current_note,current_task_id&limit=50", key)
        val tasksRaw = getJson("$base/rest/v1/office_tasks?select=title,assignee,status,progress&status=in.(working,review)&order=updated_at.desc&limit=40", key)

        val presence = HashMap<String, JSONObject>()
        val pArr = JSONArray(presenceRaw)
        for (i in 0 until pArr.length()) {
            val o = pArr.getJSONObject(i)
            presence[o.optString("agent_id")] = o
        }
        // 담당별 첫 번째(가장 최근) working/review 업무
        val taskBy = HashMap<String, JSONObject>()
        val tArr = JSONArray(tasksRaw)
        for (i in 0 until tArr.length()) {
            val o = tArr.getJSONObject(i)
            val a = o.optString("assignee")
            if (!taskBy.containsKey(a)) taskBy[a] = o
        }

        val rows = ArrayList<AgentRow>()
        for (d in DEFS) {
            val p = presence[d.id]
            val t = taskBy[d.id]
            var status = "대기 중"
            var task = "—"
            var progress = -1
            if (p != null) {
                status = STATUS_KO[p.optString("status")] ?: p.optString("status").ifEmpty { "대기 중" }
                val note = p.optString("current_note")
                if (note.isNotEmpty()) task = note
            }
            if (t != null) {
                val ts = t.optString("status")
                if (ts == "review") status = "검수 대기" else if (ts == "working" && status != "회의 중") status = "작업 중"
                val title = t.optString("title")
                if (title.isNotEmpty()) task = title
                progress = Math.round(t.optDouble("progress", 0.0)).toInt().coerceIn(0, 100)
            } else if (status == "작업 중" || status == "검수 대기") {
                progress = if (status == "검수 대기") 100 else 0
            }
            rows.add(AgentRow(d.id, d.mark, d.name, d.color, status, task, progress))
        }
        return WidgetSnapshot(rows, System.currentTimeMillis(), "supabase")
    }

    fun timeLabel(ts: Long): String = SimpleDateFormat("HH:mm", Locale.KOREA).format(Date(ts))
}

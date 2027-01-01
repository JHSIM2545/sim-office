package com.simoffice.app

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews

/** 대형 실시간 현황판 위젯(SimOfficeStatusWidget)을 그린다. */
object SimOfficeWidgetRenderer {
    val ROW_IDS = intArrayOf(R.id.row1, R.id.row2, R.id.row3, R.id.row4, R.id.row5, R.id.row6, R.id.row7)
    private val ICON_IDS = intArrayOf(R.id.row1_icon, R.id.row2_icon, R.id.row3_icon, R.id.row4_icon, R.id.row5_icon, R.id.row6_icon, R.id.row7_icon)
    private val NAME_IDS = intArrayOf(R.id.row1_name, R.id.row2_name, R.id.row3_name, R.id.row4_name, R.id.row5_name, R.id.row6_name, R.id.row7_name)
    private val STATUS_IDS = intArrayOf(R.id.row1_status, R.id.row2_status, R.id.row3_status, R.id.row4_status, R.id.row5_status, R.id.row6_status, R.id.row7_status)
    private val PCT_IDS = intArrayOf(R.id.row1_pct, R.id.row2_pct, R.id.row3_pct, R.id.row4_pct, R.id.row5_pct, R.id.row6_pct, R.id.row7_pct)
    private val TASK_IDS = intArrayOf(R.id.row1_task, R.id.row2_task, R.id.row3_task, R.id.row4_task, R.id.row5_task, R.id.row6_task, R.id.row7_task)
    private val BAR_IDS = intArrayOf(R.id.row1_bar, R.id.row2_bar, R.id.row3_bar, R.id.row4_bar, R.id.row5_bar, R.id.row6_bar, R.id.row7_bar)

    private fun statusColor(status: String): Int = when (status) {
        "작업 중" -> 0xFF7DD3FC.toInt()
        "검수 대기" -> 0xFFFBBF24.toInt()
        "보고 중", "전달 중" -> 0xFFFDBA74.toInt()
        "회의 중", "지시 중" -> 0xFFC4B5FD.toInt()
        "휴식 중" -> 0xFF5EEAD4.toInt()
        "졸고 있음" -> 0xFFA5B4FC.toInt()
        "완료" -> 0xFF86EFAC.toInt()
        "퇴근" -> 0xFF94A3B8.toInt()
        else -> 0xFF93A8D6.toInt()
    }

    private fun sourceLabel(ctx: Context, snap: WidgetSnapshot): String = when (snap.source) {
        "supabase" -> "실시간 연결"
        "cache" -> "오프라인 · 마지막 값"
        else -> if (Prefs.isSupabaseConfigured(ctx)) "데모 표시" else "데모 표시 · 설정에서 Supabase 연결"
    }

    fun build(ctx: Context, snap: WidgetSnapshot): RemoteViews {
        val rv = RemoteViews(ctx.packageName, R.layout.widget_sim_office)
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

        rv.setTextViewText(R.id.w_updated, "갱신 " + WidgetRepo.timeLabel(snap.updatedAt) + " · " + sourceLabel(ctx, snap))

        val refreshIntent = Intent(ctx, SimOfficeStatusWidget::class.java).setAction(SimOfficeStatusWidget.ACTION_WIDGET_REFRESH)
            .setData(Uri.parse("simoffice://refresh"))
        rv.setOnClickPendingIntent(R.id.w_refresh, PendingIntent.getBroadcast(ctx, 101, refreshIntent, piFlags))

        val openIntent = Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val openPi = PendingIntent.getActivity(ctx, 102, openIntent, piFlags)
        rv.setOnClickPendingIntent(R.id.w_open, openPi)
        rv.setOnClickPendingIntent(R.id.w_title, openPi)

        val settingsIntent = Intent(ctx, SettingsActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        rv.setOnClickPendingIntent(R.id.w_settings, PendingIntent.getActivity(ctx, 103, settingsIntent, piFlags))

        for (i in 0 until 7) {
            val ag = snap.rows.getOrNull(i)
            if (ag == null) {
                rv.setViewVisibility(ROW_IDS[i], View.GONE)
                continue
            }
            rv.setViewVisibility(ROW_IDS[i], View.VISIBLE)
            rv.setTextViewText(ICON_IDS[i], ag.mark)
            rv.setTextColor(ICON_IDS[i], ag.color.toInt())
            rv.setTextViewText(NAME_IDS[i], ag.name)
            rv.setTextViewText(STATUS_IDS[i], ag.status)
            rv.setTextColor(STATUS_IDS[i], statusColor(ag.status))
            rv.setTextViewText(TASK_IDS[i], ag.task)
            if (ag.progress >= 0) {
                rv.setViewVisibility(BAR_IDS[i], View.VISIBLE)
                rv.setProgressBar(BAR_IDS[i], 100, ag.progress, false)
                rv.setTextViewText(PCT_IDS[i], ag.progress.toString() + "%")
                rv.setTextColor(PCT_IDS[i], ag.color.toInt())
            } else {
                rv.setViewVisibility(BAR_IDS[i], View.GONE)
                rv.setTextViewText(PCT_IDS[i], "—")
                rv.setTextColor(PCT_IDS[i], 0xFF6F82AD.toInt())
            }
        }
        return rv
    }
}

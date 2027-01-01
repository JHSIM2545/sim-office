package com.simoffice.app

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

/**
 * SIM Office 대형 현황판 홈 위젯 (4×4 리사이즈).
 * · 15분 주기(updatePeriodMillis) + `↻ 새로고침` 탭 즉시 갱신
 * · [WidgetUpdateService] 가 office_presence / office_tasks(Supabase REST) 또는 데모 데이터로 7인 행을 그린다.
 */
class SimOfficeStatusWidget : AppWidgetProvider() {
    companion object {
        const val ACTION_WIDGET_REFRESH = "com.simoffice.app.action.WIDGET_REFRESH"

        fun requestUpdate(ctx: Context) {
            val i = Intent(ctx, WidgetUpdateService::class.java).setAction(WidgetUpdateService.ACTION_REFRESH)
            try {
                ctx.startService(i)
            } catch (_: Exception) {
            }
        }
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        requestUpdate(context)
    }

    override fun onReceive(context: Context, intent: Intent?) {
        super.onReceive(context, intent)
        if (intent?.action == ACTION_WIDGET_REFRESH) {
            // 탭 즉시 갱신: 캐시를 먼저 바로 그리고 곧바로 새로 받아온다
            val cached = WidgetRepo.loadCache(context)?.copy(source = "cache")
            if (cached != null) {
                val mgr = AppWidgetManager.getInstance(context)
                val ids = mgr.getAppWidgetIds(android.content.ComponentName(context, SimOfficeStatusWidget::class.java))
                if (ids.isNotEmpty()) {
                    val rv = SimOfficeWidgetRenderer.build(context, cached)
                    ids.forEach { mgr.updateAppWidget(it, rv) }
                }
            }
            requestUpdate(context)
        }
    }
}

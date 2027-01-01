package com.simoffice.app

import android.app.Service
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.os.IBinder
import kotlin.concurrent.thread

/** 위젯 갱신 서비스 — 데이터를 읽어 모든 SIM Office 위젯을 다시 그린다. */
class WidgetUpdateService : Service() {
    companion object {
        const val ACTION_REFRESH = "com.simoffice.app.action.REFRESH_WIDGETS"
        @Volatile private var running = false
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!running) {
            running = true
            thread(name = "simoffice-widget") {
                try {
                    val snap = WidgetRepo.load(applicationContext)
                    val mgr = AppWidgetManager.getInstance(applicationContext)
                    val ids = mgr.getAppWidgetIds(ComponentName(applicationContext, SimOfficeStatusWidget::class.java))
                    if (ids.isNotEmpty()) {
                        val rv = SimOfficeWidgetRenderer.build(applicationContext, snap)
                        ids.forEach { id -> mgr.updateAppWidget(id, rv) }
                    }
                } catch (_: Exception) {
                } finally {
                    running = false
                    stopSelf()
                }
            }
        }
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null
}

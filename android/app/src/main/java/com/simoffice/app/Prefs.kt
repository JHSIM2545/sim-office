package com.simoffice.app

import android.content.Context
import android.content.SharedPreferences

/**
 * SIM Office 앱 설정 저장소.
 * · Supabase URL / anon key 는 사용자가 [SettingsActivity]에서 직접 넣은 경우에만 이 기기의
 *   SharedPreferences 에 저장된다. (앱 코드·APK·저장소에 키를 하드코딩하지 않는다)
 * · 위젯 캐시(마지막 스냅샷 JSON)와 마지막 갱신 시각도 여기에 보관한다.
 */
object Prefs {
    private const val NAME = "sim_office_prefs"
    private const val KEY_URL = "supabase_url"
    private const val KEY_ANON = "supabase_anon_key"
    private const val KEY_CACHE = "widget_cache_json"
    private const val KEY_CACHE_AT = "widget_cache_at"
    private const val KEY_CACHE_SRC = "widget_cache_source"

    fun sp(ctx: Context): SharedPreferences = ctx.getSharedPreferences(NAME, Context.MODE_PRIVATE)

    fun supabaseUrl(ctx: Context): String = sp(ctx).getString(KEY_URL, "")?.trim().orEmpty()
    fun supabaseKey(ctx: Context): String = sp(ctx).getString(KEY_ANON, "")?.trim().orEmpty()
    fun isSupabaseConfigured(ctx: Context): Boolean =
        supabaseUrl(ctx).startsWith("http") && supabaseKey(ctx).isNotEmpty()

    fun saveSupabase(ctx: Context, url: String, key: String) {
        sp(ctx).edit().putString(KEY_URL, url.trim()).putString(KEY_ANON, key.trim()).apply()
    }

    fun clearSupabase(ctx: Context) {
        sp(ctx).edit().remove(KEY_URL).remove(KEY_ANON).apply()
    }

    fun cacheJson(ctx: Context): String = sp(ctx).getString(KEY_CACHE, "").orEmpty()
    fun cacheAt(ctx: Context): Long = sp(ctx).getLong(KEY_CACHE_AT, 0L)
    fun cacheSource(ctx: Context): String = sp(ctx).getString(KEY_CACHE_SRC, "").orEmpty()

    fun putCache(ctx: Context, json: String, at: Long, source: String) {
        sp(ctx).edit()
            .putString(KEY_CACHE, json)
            .putLong(KEY_CACHE_AT, at)
            .putString(KEY_CACHE_SRC, source)
            .apply()
    }
}

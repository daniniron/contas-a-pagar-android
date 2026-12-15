package br.com.fratelli.contas

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import java.text.NumberFormat
import java.util.Calendar
import java.util.Locale

object Store {
    private const val PREFS = "contas"
    private const val KEY = "json"
    private const val KEY_CODES = "alarm_codes"
    const val CHANNEL = "vencimentos"

    fun load(ctx: Context): String =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"

    fun save(ctx: Context, json: String) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
        schedule(ctx)
    }

    fun ensureChannel(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            val ch = NotificationChannel(CHANNEL, "Vencimentos de contas", NotificationManager.IMPORTANCE_HIGH)
            ch.description = "Aviso no dia e na véspera do vencimento"
            nm.createNotificationChannel(ch)
        }
    }

    private fun brl(v: Double): String = NumberFormat.getCurrencyInstance(Locale("pt", "BR")).format(v)

    /** Cancels every alarm set before and sets one for the day before and one for the due day of each open bill. */
    fun schedule(ctx: Context) {
        ensureChannel(ctx)
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val am = ctx.getSystemService(AlarmManager::class.java)
        val old = prefs.getStringSet(KEY_CODES, emptySet()) ?: emptySet()
        for (code in old) {
            val pi = PendingIntent.getBroadcast(
                ctx, code.toInt(), Intent(ctx, AlarmReceiver::class.java),
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            )
            if (pi != null) { am.cancel(pi); pi.cancel() }
        }
        val codes = mutableSetOf<String>()
        val now = System.currentTimeMillis()
        val arr = try { JSONArray(load(ctx)) } catch (e: Exception) { JSONArray() }
        for (i in 0 until arr.length()) {
            val c = arr.optJSONObject(i) ?: continue
            if (c.optBoolean("pago")) continue
            val venc = c.optString("venc")
            val parts = venc.split("-")
            if (parts.size != 3) continue
            val hora = c.optString("hora", "09").toIntOrNull() ?: 9
            val nome = c.optString("nome")
            val valor = brl(c.optDouble("valor", 0.0))
            for (antes in listOf(1, 0)) {
                val cal = Calendar.getInstance().apply {
                    set(parts[0].toInt(), parts[1].toInt() - 1, parts[2].toInt(), hora, 0, 0)
                    set(Calendar.MILLISECOND, 0)
                    add(Calendar.DAY_OF_MONTH, -antes)
                }
                if (cal.timeInMillis <= now) continue
                val code = (c.optString("id") + ":" + antes).hashCode()
                val title = if (antes == 0) "Vence hoje: $nome" else "Vence amanhã: $nome"
                val text = "$valor" + (c.optString("forn").takeIf { it.isNotBlank() }?.let { " para $it" } ?: "")
                val intent = Intent(ctx, AlarmReceiver::class.java)
                    .putExtra("title", title).putExtra("text", text).putExtra("code", code)
                val pi = PendingIntent.getBroadcast(
                    ctx, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
                codes.add(code.toString())
            }
        }
        prefs.edit().putStringSet(KEY_CODES, codes).apply()
    }
}

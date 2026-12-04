package ru.yoursanctuary.android

import android.content.Context
import org.json.JSONObject
import java.net.URI
import kotlin.random.Random

enum class Stage { SHADOW, ELEMENT, STILLNESS, HORIZON }
data class Scene(
    val id: String, val title: String, val stage: Stage, val author: String,
    val sourcePage: String, val license: String, val licenseUrl: String,
    val url: String, val duration: Double
)

object Catalog {
    fun load(context: Context): List<Scene> {
        val root = context.assets.open("catalog.json").bufferedReader().use { JSONObject(it.readText()) }
        require(root.getInt("schemaVersion") == 1)
        val list = root.getJSONArray("clips")
        return (0 until list.length()).mapNotNull { i ->
            val c = list.getJSONObject(i)
            val approved = c.optBoolean("releaseApproved") &&
                listOf("licenseVerified","technicalVerified","artVerified","thirdPartyRightsVerified","distributionVerified").all { c.optBoolean(it) } &&
                c.optString("approvalReference").isNotBlank()
            if (!approved && !(BuildConfig.DEBUG && c.optBoolean("internalCandidate") && c.optBoolean("licenseVerified"))) return@mapNotNull null
            val url = c.getString("playbackUrl")
            val uri = URI(url)
            val duration = c.getDouble("durationSeconds")
            if (uri.scheme != "https" || uri.host.isNullOrBlank() || uri.userInfo != null ||
                c.getInt("width") != 1080 || c.getInt("height") != 1920 || duration !in 8.0..30.0 ||
                c.getString("mime") !in setOf("video/mp4","video/webm")) return@mapNotNull null
            Scene(c.getString("id"),c.getString("title"),Stage.valueOf(c.getString("stage")),c.getString("author"),
                c.getString("sourcePage"),c.getString("license"),c.getString("licenseUrl"),url,duration)
        }.distinctBy { it.id }
    }
}

// Deliberate progression, not random autoplay; the user chooses the pace.
object Journey {
    fun create(catalog: List<Scene>, seed: Long = System.nanoTime()): List<Scene> {
        val rng = Random(seed)
        val quotas = listOf(Stage.SHADOW to 5,Stage.ELEMENT to 5,Stage.STILLNESS to 5,Stage.HORIZON to 5)
        return quotas.flatMap { (stage, count) ->
            catalog.filter { it.stage == stage }.shuffled(rng).take(count)
        }
    }
}

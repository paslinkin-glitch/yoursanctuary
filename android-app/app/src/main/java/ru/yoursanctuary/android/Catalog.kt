package ru.yoursanctuary.android

import android.content.Context
import org.json.JSONObject
import java.net.URI
import kotlin.random.Random

enum class Stage { SHADOW, ELEMENT, STILLNESS, HORIZON }
data class Scene(
    val id: String, val title: String, val stage: Stage, val author: String,
    val sourcePage: String, val license: String, val licenseUrl: String,
    val url: String, val duration: Double, val mime: String
)
object Catalog {
    private val gates = listOf("licenseVerified","technicalVerified","artVerified","thirdPartyRightsVerified","distributionVerified")
    private fun https(s: String): Boolean = runCatching {
        val uri = URI(s)
        uri.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null && uri.fragment == null
    }.getOrDefault(false)

    fun load(context: Context): List<Scene> = context.assets.open("catalog.json").bufferedReader().use {
        parse(it.readText(),BuildConfig.DEBUG)
    }

    // Fail closed per entry; malformed entries never poison the remaining catalogue.
    fun parse(json: String, internal: Boolean): List<Scene> {
        val root = JSONObject(json)
        require(root.getInt("schemaVersion") == 1)
        val list = root.getJSONArray("clips")
        val ids = mutableSetOf<String>()
        val urls = mutableSetOf<String>()
        return (0 until list.length()).mapNotNull { i ->
            val scene = runCatching {
                val c = list.getJSONObject(i)
                val approved = c.optBoolean("releaseApproved") &&
                    gates.all { c.optBoolean(it) } && c.optString("approvalReference").isNotBlank()
                val candidate = internal && c.optBoolean("internalCandidate") && c.optBoolean("licenseVerified")
                require(approved || candidate)
                val fields = listOf("id","title","author","sourcePage","license","licenseUrl","verifiedAt","playbackUrl")
                require(fields.all { c.optString(it).isNotBlank() })
                val url = c.getString("playbackUrl")
                val duration = c.getDouble("durationSeconds")
                require(https(url) && https(c.getString("sourcePage")) && https(c.getString("licenseUrl")))
                require(url != c.getString("sourcePage")) { "Source page is not a media URL" }
                require(c.getInt("width") == 1080 && c.getInt("height") == 1920 && duration in 8.0..30.0)
                require(c.getString("mime") in setOf("video/mp4","video/webm"))
                Scene(c.getString("id"),c.getString("title"),Stage.valueOf(c.getString("stage")),c.getString("author"),
                    c.getString("sourcePage"),c.getString("license"),c.getString("licenseUrl"),url,duration,c.getString("mime"))
            }.getOrNull() ?: return@mapNotNull null
            if (scene.id in ids || scene.url in urls) return@mapNotNull null
            ids.add(scene.id); urls.add(scene.url)
            scene
        }
    }
}

object Journey {
    fun create(catalog: List<Scene>, seed: Long = System.nanoTime()): List<Scene> {
        val rng = Random(seed)
        val distinct = catalog.distinctBy { it.id }.distinctBy { it.url }
        return Stage.entries.flatMap { stage ->
            distinct.filter { it.stage == stage }.shuffled(rng).take(5)
        }
    }
}

/** Saved independently of the current catalogue so recreation restores the same feed. */
enum class FeedCatalog {
    DEFAULT, CONTROL, PAGES;
    fun scenes(bundled:List<Scene>,imported:List<Scene>?,pages:List<Scene>):List<Scene> =
        when(this){
            DEFAULT -> imported ?: bundled
            CONTROL -> bundled
            PAGES -> pages
        }
}

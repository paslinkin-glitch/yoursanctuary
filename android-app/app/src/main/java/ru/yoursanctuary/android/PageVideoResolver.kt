package ru.yoursanctuary.android

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/** Read only explicit public VideoObject metadata. No page rendering, internal API,
 * guessed links, credentials, or access-control workarounds. Internal evaluation only. */
object PageVideoResolver {
    private val script = Regex("""<script\b([^>]*)>([\s\S]*?)</script\s*>""", RegexOption.IGNORE_CASE)
    private val jsonType = Regex("""\btype\s*=\s*["']application/ld\+json["']""", RegexOption.IGNORE_CASE)
    private val allowed = mapOf(
        "coverr.co" to setOf("cdn.coverr.co","storage.coverr.co"),
        "mixkit.co" to setOf("assets.mixkit.co")
    )

    private fun source(page:String):URI {
        val u=URI(page)
        require(u.scheme=="https" && u.host in allowed && u.userInfo==null && u.fragment==null &&
            u.port == -1 && u.query == null)
        require((u.host=="coverr.co" && u.path.startsWith("/videos/")) ||
            (u.host=="mixkit.co" && u.path.startsWith("/free-stock-video/")))
        return u
    }

    fun contentUrl(page:String,html:String):String? {
        val u=source(page)
        val found=mutableSetOf<String>()
        fun walk(node:Any?,depth:Int) {
            if(depth>20)return
            when(node) {
                is JSONObject -> {
                    val t=node.opt("@type")
                    val video=t=="VideoObject" || (t is JSONArray &&
                        (0 until t.length()).any{t.optString(it)=="VideoObject"})
                    if(video){
                        val raw=node.optString("contentUrl")
                        val uri=runCatching{URI(raw)}.getOrNull()
                        if(uri!=null && uri.scheme=="https" && uri.host in allowed.getValue(u.host) &&
                            uri.userInfo==null && uri.fragment==null && uri.port == -1 && !uri.path.isNullOrBlank())
                            found.add(raw)
                    }
                    val keys=node.keys()
                    while(keys.hasNext())walk(node.opt(keys.next()),depth+1)
                }
                is JSONArray -> for(i in 0 until node.length())walk(node.opt(i),depth+1)
            }
        }
        for(match in script.findAll(html)){
            if(!jsonType.containsMatchIn(match.groupValues[1]))continue
            val raw=match.groupValues[2].trim()
            runCatching { if(raw.startsWith("["))walk(JSONArray(raw),0) else walk(JSONObject(raw),0) }
        }
        // Never guess if a page describes multiple distinct videos.
        return found.singleOrNull()
    }

    fun resolve(page:String):String {
        check(BuildConfig.DEBUG)
        source(page)
        val started=android.os.SystemClock.elapsedRealtime()
        fun checkDeadline(){
            if(Thread.currentThread().isInterrupted)throw java.io.InterruptedIOException("page_cancelled")
            if(android.os.SystemClock.elapsedRealtime()-started>=7500)throw java.net.SocketTimeoutException("page_deadline")
        }
        checkDeadline()
        val connection=URL(page).openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects=false
            connection.useCaches=false
            connection.connectTimeout=3500
            connection.readTimeout=3000
            connection.setRequestProperty("User-Agent","YOURSANCTUARY-internal/0.1 (https://yoursanctuary.ru/)")
            connection.setRequestProperty("Accept","text/html")
            val code=connection.responseCode
            checkDeadline()
            if(code==401 || code==403 || code==429)throw SecurityException("source_access_restricted")
            if(code==404 || code==410)throw NoSuchElementException("source_unavailable")
            if(code!=200)throw java.io.IOException("source_http_"+code)
            if(!connection.contentType.orEmpty().startsWith("text/html",true))throw NoSuchElementException("not_html")
            val html=connection.inputStream.use { input ->
                val out=java.io.ByteArrayOutputStream()
                val buffer=ByteArray(8192)
                while(true){
                    checkDeadline()
                    val n=input.read(buffer)
                    if(n<0)break
                    if(out.size()+n>2*1024*1024)throw NoSuchElementException("metadata_size_limit")
                    out.write(buffer,0,n)
                }
                out.toString("UTF-8")
            }
            checkDeadline()
            return contentUrl(page,html) ?: throw NoSuchElementException("public_video_metadata_missing")
        } finally { connection.disconnect() }
    }
}

package ru.yoursanctuary.android

import android.content.Context
import org.json.JSONObject
import org.json.JSONArray
import java.net.URI
import java.net.URL
import java.net.URLEncoder
import javax.net.ssl.HttpsURLConnection
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.delay

data class SourceCandidate(val id:String,val stage:Stage,val source:String,val page:String) {
    val title get()=URI(page).path.trimEnd('/').substringAfterLast('/').replace('-',' ')
    // A page slug is only a proposed API ID. Accept it only if the returned ID matches uniquely.
    val proposedId get()=Regex("-([A-Za-z0-9]{10})$").find(URI(page).path.trimEnd('/'))?.groupValues?.get(1)
}
data class CoverrResult(val scenes:List<Scene>,val requested:Int,val unmatched:Int,val stop:String?)
object SourceCatalog {
    fun load(context:Context):List<SourceCandidate> {
        if(!BuildConfig.DEBUG)return emptyList()
        val arr=JSONArray(context.assets.open("workbook-sources.json").bufferedReader().use{it.readText()})
        return (0 until arr.length()).map { i->
            val c=arr.getJSONObject(i)
            SourceCandidate(c.getString("id"),Stage.valueOf(c.getString("stage")),c.getString("source"),c.getString("sourcePage"))
        }
    }
    private fun hostAllowed(url:String):Boolean = runCatching{
        val u=URI(url)
        u.scheme=="https" && u.userInfo==null && u.fragment==null &&
            u.host in setOf("storage.coverr.co","cdn.coverr.co") && u.path.isNotBlank()
    }.getOrDefault(false)
    fun matchHit(candidate:SourceCandidate, hit:JSONObject):Scene? {
        val proposed=candidate.proposedId ?: return null
        if(candidate.source!="Coverr" || !hit.optString("id").equals(proposed,ignoreCase=true))return null
        if(!hit.has("is_premium") || hit.optBoolean("is_premium",true) ||
            !hit.has("is_ai_generated") || hit.optBoolean("is_ai_generated",true) ||
            !hit.optBoolean("is_vertical"))return null
        val duration=hit.optDouble("duration")
        if(duration !in 8.0..30.0 || hit.optInt("max_width")<1080 || hit.optInt("max_height")<1920)return null
        val url=hit.optJSONObject("urls")?.optString("mp4").orEmpty()
        if(!hostAllowed(url))return null
        // API maximum dimensions are a candidate filter, not proof of rendition dimensions.
        // Media3 verifies actual decoded 1080x1920; no claim of public release eligibility.
        val title=hit.optString("title").ifBlank{candidate.title}
        return Scene(candidate.id,title,candidate.stage,"Автор указан на странице источника",
            candidate.page,"Coverr — внутренний API-тест","https://coverr.co/license/",url,duration,"video/mp4")
    }
    suspend fun resolve(key:String,candidates:List<SourceCandidate>):CoverrResult=withContext(Dispatchers.IO){
        require(BuildConfig.DEBUG && key.isNotBlank())
        val source=candidates.filter{it.source=="Coverr"}
        val eligible=source.filter{it.proposedId!=null}
        val scenes=mutableListOf<Scene>()
        var stop:String?=null
        // 10 IDs per request, below Demo quota. Do not retry or work around access denial.
        for(batch in eligible.chunked(10)){
            val ids=batch.mapNotNull{it.proposedId}
            val filter=URLEncoder.encode("id:"+ids.joinToString(",")+",is_premium:false,is_vertical:true,-is_ai_generated:true","UTF-8")
            val endpoint=URL("https://api.coverr.co/videos?filter="+filter+"&page_size=20&urls=true")
            val connection=endpoint.openConnection() as HttpsURLConnection
            try {
                connection.instanceFollowRedirects=false
                connection.connectTimeout=12000;connection.readTimeout=15000
                connection.setRequestProperty("x-api-key",key)
                connection.setRequestProperty("Accept","application/json")
                connection.setRequestProperty("User-Agent","YOURSANCTUARY-internal/0.1")
                val code=connection.responseCode
                if(code!=200){stop="API HTTP "+code;break}
                val body=connection.inputStream.use{input->
                    val buffer=ByteArray(8192);val out=java.io.ByteArrayOutputStream()
                    while(true){val n=input.read(buffer);if(n<0)break;require(out.size()+n<=2*1024*1024);out.write(buffer,0,n)}
                    out.toString("UTF-8")
                }
                val hits=JSONObject(body).getJSONArray("hits")
                for(c in batch){
                    val found=(0 until hits.length()).map{hits.getJSONObject(it)}.filter{it.optString("id").equals(c.proposedId,ignoreCase=true)}
                    if(found.size==1)matchHit(c,found.single())?.let{scenes.add(it)}
                }
            } catch(e:Exception){stop="Не удалось получить ответ API";break}
            finally{connection.disconnect()}
            delay(1000)
        }
        val unique=scenes.distinctBy{it.id}.distinctBy{it.url}
        CoverrResult(unique,source.size,source.size-unique.size,stop)
    }
}

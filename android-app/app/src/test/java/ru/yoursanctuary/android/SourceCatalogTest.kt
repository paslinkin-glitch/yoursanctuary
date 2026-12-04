package ru.yoursanctuary.android
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
class SourceCatalogTest {
    private val c=SourceCandidate("sheet-7",Stage.SHADOW,"Coverr","https://coverr.co/videos/misty-mountains-r7zbogkkty")
    private fun hit()=JSONObject().put("id","r7zbogkkty").put("title","Misty mountains")
        .put("is_premium",false).put("is_ai_generated",false).put("is_vertical",true)
        .put("max_width",1080).put("max_height",1920).put("duration",27)
        .put("urls",JSONObject().put("mp4","https://storage.coverr.co/videos/test"))
    @Test fun matchesExactId(){assertEquals(c.id,SourceCatalog.matchHit(c,hit())?.id)}
    @Test fun refusesDifferentId(){assertNull(SourceCatalog.matchHit(c,hit().put("id","wrong")))}
    @Test fun refusesPremium(){assertNull(SourceCatalog.matchHit(c,hit().put("is_premium",true)))}
    @Test fun refusesWrongHost(){assertNull(SourceCatalog.matchHit(c,hit().put("urls",JSONObject().put("mp4","https://example.invalid/video"))))}
    @Test fun refusesLandscape(){assertNull(SourceCatalog.matchHit(c,hit().put("is_vertical",false)))}
}

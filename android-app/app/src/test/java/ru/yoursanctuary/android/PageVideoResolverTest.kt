package ru.yoursanctuary.android
import org.junit.Assert.*
import org.junit.Test
class PageVideoResolverTest {
    private val page="https://coverr.co/videos/misty-mountains-r7zbogkkty"
    private val stream="https://cdn.coverr.co/videos/example.mp4"
    private fun html(url:String)="""<script type="application/ld+json">{"@type":"VideoObject","contentUrl":"$url"}</script>"""
    @Test fun explicitPublicMetadata(){assertEquals(stream,PageVideoResolver.contentUrl(page,html(stream)))}
    @Test fun extensionlessMixkit(){val p="https://mixkit.co/free-stock-video/example/";val u="https://assets.mixkit.co/video/example";assertEquals(u,PageVideoResolver.contentUrl(p,html(u)))}
    @Test fun noGuessedUrl(){assertNull(PageVideoResolver.contentUrl(page,"<video src=\"$stream\"></video>"))}
    @Test fun rejectsOtherHost(){assertNull(PageVideoResolver.contentUrl(page,html("https://example.invalid/file.mp4")))}
    @Test fun rejectsAmbiguous(){assertNull(PageVideoResolver.contentUrl(page,html(stream)+html("https://cdn.coverr.co/videos/other.mp4")))}
    @Test fun rejectsCredentials(){assertNull(PageVideoResolver.contentUrl(page,html("https://user@cdn.coverr.co/file.mp4")))}
    @Test fun noVideoType(){assertNull(PageVideoResolver.contentUrl(page,html(stream).replace("VideoObject","ImageObject")))}
}

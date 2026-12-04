package ru.yoursanctuary.android

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class CatalogTest {
    private fun clip(id:String,stage:Stage=Stage.ELEMENT):JSONObject = JSONObject()
        .put("id",id).put("title","Clip "+id).put("author","Test author")
        .put("stage",stage.name).put("sourcePage","https://example.invalid/page/"+id)
        .put("license","CC0").put("licenseUrl","https://creativecommons.org/publicdomain/zero/1.0/")
        .put("verifiedAt","2026-12-05").put("playbackUrl","https://example.invalid/video/"+id+".mp4")
        .put("mime","video/mp4").put("width",1080).put("height",1920).put("durationSeconds",15)
        .put("releaseApproved",true).put("licenseVerified",true).put("technicalVerified",true)
        .put("artVerified",true).put("thirdPartyRightsVerified",true).put("distributionVerified",true)
        .put("approvalReference","synthetic-test-only").put("internalCandidate",true)
    private fun json(vararg c:JSONObject):String = JSONObject().put("schemaVersion",1).put("clips",JSONArray(c.toList())).toString()
    @Test fun releaseRejectsCandidates(){assertTrue(Catalog.parse(json(clip("a").put("releaseApproved",false)),false).isEmpty())}
    @Test fun internalAcceptsLicensedCandidate(){assertEquals(1,Catalog.parse(json(clip("a").put("releaseApproved",false).put("technicalVerified",false)),true).size)}
    @Test fun internalRejectsUnlicensed(){assertTrue(Catalog.parse(json(clip("a").put("licenseVerified",false)),true).isEmpty())}
    @Test fun releaseRequiresAllGates(){for(g in listOf("licenseVerified","technicalVerified","artVerified","thirdPartyRightsVerified","distributionVerified"))assertTrue(Catalog.parse(json(clip("a").put(g,false)),false).isEmpty())}
    @Test fun releaseRequiresReference(){assertTrue(Catalog.parse(json(clip("a").put("approvalReference","")),false).isEmpty())}
    @Test fun excludesUnsafeUrls(){for(url in listOf("http://example.invalid/a","file:///a","https://user@example.invalid/a","https://example.invalid/a#b"))assertTrue(Catalog.parse(json(clip("a").put("playbackUrl",url)),false).isEmpty())}
    @Test fun rejectsPageAsPlaybackUrl(){val c=clip("a");c.put("playbackUrl",c.getString("sourcePage"));assertTrue(Catalog.parse(json(c),true).isEmpty())}
    @Test fun supportsExtensionlessDirectVideoUrl(){val c=clip("a").put("playbackUrl","https://example.invalid/stream/opaque-token");assertEquals("video/mp4",Catalog.parse(json(c),true).single().mime)}
    @Test fun excludesWrongDimensions(){assertTrue(Catalog.parse(json(clip("a").put("width",1920).put("height",1080)),false).isEmpty())}
    @Test fun excludesWrongDuration(){for(d in listOf(7,31))assertTrue(Catalog.parse(json(clip("a").put("durationSeconds",d)),false).isEmpty())}
    @Test fun malformedEntryDoesNotPoisonCatalog(){assertEquals(listOf("b"),Catalog.parse(json(clip("a").put("stage","BAD"),clip("b")),false).map{it.id})}
    @Test fun deduplicatesIdsAndUrls(){assertEquals(listOf("a"),Catalog.parse(json(clip("a"),clip("a"),clip("b").put("playbackUrl","https://example.invalid/video/a.mp4")),false).map{it.id})}
    @Test fun fullCatalogJourneyHas20UniqueScenesInOrder(){
        val entries = Stage.entries.flatMap{stage -> (0 until (if(stage.ordinal<2)25 else 20)).map{clip(stage.name+it,stage)}}.toTypedArray()
        val catalog=Catalog.parse(json(*entries),false)
        assertEquals(90,catalog.size)
        val route=Journey.create(catalog,123)
        assertEquals(20,route.size);assertEquals(20,route.map{it.id}.toSet().size)
        assertEquals(Stage.entries.flatMap{stage->List(5){stage}},route.map{it.stage})
        assertEquals(route,Journey.create(catalog,123))
    }
    @Test fun controlNeverUsesImportedCatalog(){
        val bundled=Catalog.parse(json(clip("control")),true)
        val imported=Catalog.parse(json(clip("imported")),true)
        assertEquals(bundled,FeedCatalog.CONTROL.scenes(bundled,imported,emptyList()))
        assertEquals(imported,FeedCatalog.DEFAULT.scenes(bundled,imported,emptyList()))
    }
    @Test fun restoredPageModeKeepsPageCatalog(){
        val bundled=Catalog.parse(json(clip("control")),true)
        val pages=Catalog.parse(json(clip("page")),true)
        val restored=FeedCatalog.valueOf(FeedCatalog.PAGES.name)
        assertEquals(pages,restored.scenes(bundled,null,pages))
        assertEquals(bundled,FeedCatalog.DEFAULT.scenes(bundled,null,pages))
    }
    @Test fun unavailableControlDoesNotFallBackToImported(){
        val imported=Catalog.parse(json(clip("imported")),true)
        assertTrue(FeedCatalog.CONTROL.scenes(emptyList(),imported,emptyList()).isEmpty())
    }
    @Test fun partialCatalogDoesNotInventClips(){val list=Catalog.parse(json(clip("a"),clip("b")),false);assertEquals(2,Journey.create(list,123).size)}
}

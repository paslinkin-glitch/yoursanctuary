package ru.yoursanctuary.android

import org.junit.Assert.*
import org.junit.Test
import ys.prototype.NextPageWarmup
import ys.prototype.PageStartupBudget
import ys.prototype.MobilePlaybackProfile
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class FastStartupTest {
    @Test fun warmupAndSelectionShareARequest(){
        val w=NextPageWarmup()
        val calls=AtomicInteger()
        val started=CountDownLatch(1)
        val release=CountDownLatch(1)
        try{
            assertTrue(w.warm("next"){calls.incrementAndGet();started.countDown();release.await(2,TimeUnit.SECONDS);"https://example.invalid/clip.mp4"})
            assertTrue(started.await(2,TimeUnit.SECONDS))
            assertFalse(w.warm("next"){error("duplicate request")})
            val selected=w.matching("next")!!
            release.countDown()
            assertEquals("https://example.invalid/clip.mp4",selected.get(2,TimeUnit.SECONDS).getOrThrow())
            assertEquals(1,calls.get())
        }finally{release.countDown();w.close()}
    }
    @Test fun unrelatedSwipeDropsWarmup(){
        val w=NextPageWarmup()
        try{
            assertTrue(w.warm("old"){"https://example.invalid/old"})
            val old=w.matching("old")!!
            w.cancelExcept("new")
            assertNull(w.matching("old"))
            assertTrue(w.warm("new"){"https://example.invalid/new"})
            assertEquals("https://example.invalid/new",w.matching("new")!!.get(2,TimeUnit.SECONDS).getOrThrow())
            assertTrue(old.isDone)
        }finally{w.close()}
    }
    @Test fun prefetchAccessDenialCannotBeConvertedToSuccess(){
        val w=NextPageWarmup()
        try{
            w.warm("denied"){throw SecurityException("source_access_restricted")}
            assertTrue(w.matching("denied")!!.get(2,TimeUnit.SECONDS).exceptionOrNull() is SecurityException)
        }finally{w.close()}
    }
    @Test fun pageAndMediaShareOneBudgetAcrossRetries(){
        val b=PageStartupBudget()
        b.begin(2,1000,15000)
        assertEquals(7500L,b.remaining(8500))
        b.begin(2,9000,15000)
        assertEquals(7000L,b.remaining(9000))
        assertEquals(0L,b.remaining(16000))
        b.begin(3,16000,15000)
        assertEquals(15000L,b.remaining(16000))
    }
    @Test fun explicitReselectionAndNetworkRecoveryResetBudget(){
        val b=PageStartupBudget()
        b.begin(2,0,12000)
        b.reset()
        b.begin(2,12000,15000)
        assertEquals(15000L,b.remaining(12000))
    }
    @Test fun fastBufferDoesNotReduceRebufferProtection(){
        val cell=MobilePlaybackProfile.choose(true,true)
        assertEquals(350,cell.startBufferMs)
        assertEquals(2000,cell.rebufferMs)
        assertEquals(250,MobilePlaybackProfile.choose(false,false).startBufferMs)
    }
}

package ru.yoursanctuary.android

import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import ys.prototype.LatestPageRequests

class LatestPageRequestsTest {
    @Test fun nextSwipeDoesNotWaitForUninterruptibleOldRequest(){
        val q=LatestPageRequests()
        val oldStarted=CountDownLatch(1)
        val release=CountDownLatch(1)
        val nextStarted=CountDownLatch(1)
        try {
            q.submit{
                oldStarted.countDown()
                while(release.count>0){
                    try{release.await()}catch(_:InterruptedException){}
                }
            }
            assertTrue(oldStarted.await(2,TimeUnit.SECONDS))
            q.submit{nextStarted.countDown()}
            assertTrue("latest request blocked by cancelled network read",nextStarted.await(2,TimeUnit.SECONDS))
        } finally {release.countDown();q.close()}
    }
    @Test fun rapidSwipesDiscardQueuedObsoleteRequests(){
        val q=LatestPageRequests()
        val release=CountDownLatch(1)
        val a=CountDownLatch(1);val b=CountDownLatch(1)
        val obsolete=CountDownLatch(1);val latest=CountDownLatch(1)
        fun block(start:CountDownLatch){
            start.countDown()
            while(release.count>0){try{release.await()}catch(_:InterruptedException){}}
        }
        try{
            q.submit{block(a)};assertTrue(a.await(2,TimeUnit.SECONDS))
            q.submit{block(b)};assertTrue(b.await(2,TimeUnit.SECONDS))
            repeat(20){q.submit{obsolete.countDown()}}
            q.submit{latest.countDown()}
            release.countDown()
            assertTrue(latest.await(2,TimeUnit.SECONDS))
            assertEquals(1L,obsolete.count)
        }finally{release.countDown();q.close()}
    }
}

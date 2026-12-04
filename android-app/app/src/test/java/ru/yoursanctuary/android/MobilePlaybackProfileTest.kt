package ru.yoursanctuary.android

import org.junit.Assert.*
import org.junit.Test
import ys.prototype.MobilePlaybackProfile

class MobilePlaybackProfileTest {
    @Test fun cellularUsesLargerBuffer(){
        val cell=MobilePlaybackProfile.choose(false,true)
        val wifi=MobilePlaybackProfile.choose(false,false)
        assertTrue(cell.minBufferMs>wifi.minBufferMs)
        assertTrue(cell.maxBufferMs>wifi.maxBufferMs)
        assertTrue(cell.startupDeadlineMs>wifi.startupDeadlineMs)
        assertTrue(cell.stallDeadlineMs>wifi.stallDeadlineMs)
    }
    @Test fun meteredVpnUsesMobilePolicy(){assertEquals(MobilePlaybackProfile.choose(false,true),MobilePlaybackProfile.choose(true,false))}
    @Test fun routeDoesNotRequireValidation(){assertTrue(MobilePlaybackProfile.routeAvailable(true,true))}
    @Test fun disconnectedNetworkDoesNotStart(){assertFalse(MobilePlaybackProfile.routeAvailable(false,false))}
    @Test fun localNetworkWithoutInternetDoesNotStart(){assertFalse(MobilePlaybackProfile.routeAvailable(true,false))}
    @Test fun bufferConfigurationValid(){
        for(p in listOf(MobilePlaybackProfile.choose(false,false),MobilePlaybackProfile.choose(true,true))){
            assertTrue(p.minBufferMs>=p.startBufferMs && p.minBufferMs>=p.rebufferMs && p.maxBufferMs>=p.minBufferMs)
            assertTrue(p.targetBufferBytes<=12*1024*1024)
        }
    }
}

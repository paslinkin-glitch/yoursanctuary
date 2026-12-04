package ru.yoursanctuary.android

import org.junit.Assert.*
import org.junit.Test
import ys.prototype.PortraitFrameFit

class PortraitFrameFitTest {
    @Test fun tallPhonePreservesFullFrame(){assertEquals(PortraitFrameFit.Size(1080,1920),PortraitFrameFit.fit(1080,2400,1080,1920))}
    @Test fun smallPreviewIsNeverEnlarged(){assertEquals(PortraitFrameFit.Size(360,640),PortraitFrameFit.fit(1080,2400,360,640))}
    @Test fun highResolutionCanOnlyFitDown(){assertEquals(PortraitFrameFit.Size(1080,1920),PortraitFrameFit.fit(1080,2400,2160,3840))}
    @Test fun heightLimitedViewportFitsDown(){assertEquals(PortraitFrameFit.Size(450,800),PortraitFrameFit.fit(1080,800,1080,1920))}
    @Test fun unknownDimensionsUsePortraitPlaceholder(){assertEquals(PortraitFrameFit.Size(1080,1920),PortraitFrameFit.fit(1080,2400,0,0))}
    @Test fun nonSquarePixelsPreserveDisplayAspect(){assertEquals(PortraitFrameFit.Size(540,1280),PortraitFrameFit.fit(1080,2400,720,1280,0.75f))}
    @Test fun emptyViewportIsSafe(){assertEquals(PortraitFrameFit.Size(0,0),PortraitFrameFit.fit(0,2000,1080,1920))}
    @Test fun invalidPixelRatioFallsBackToSquare(){assertEquals(PortraitFrameFit.Size(720,1280),PortraitFrameFit.fit(1080,2400,720,1280,Float.NaN))}
}

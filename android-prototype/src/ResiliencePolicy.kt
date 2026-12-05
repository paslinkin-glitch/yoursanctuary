package ys.prototype

// Pure state machine. A Media3 adapter must execute commands on the main looper.
// Only independently approved URLs can be supplied; never synthesize fallback URLs.
class ResiliencePolicy(private val clips: List<Clip>, private val skipLimit: Int = 3) {
    data class Clip(val id: String, val verifiedUrls: List<String>, val mimeType: String? = null)
    enum class Failure { TRANSIENT, UNAVAILABLE, UNSUPPORTED, ACCESS_DENIED }
    enum class Phase { IDLE, LOADING, PLAYING, OFFLINE, STOPPED }
    sealed interface Command {
        data class Load(val token: Long, val index: Int, val url: String, val delayMs: Long, val deadlineMs: Long = 12000) : Command
        data class WaitNetwork(val token: Long, val index: Int) : Command
        data class Stop(val token: Long, val reason: String) : Command
        object Ignore : Command
    }
    var phase = Phase.IDLE; private set
    var token = 0L; private set
    var index = -1; private set
    private var quality = 0
    private var retries = 0
    private var consecutive = 0
    init { require(skipLimit > 0); require(clips.all { it.verifiedUrls.isNotEmpty() && it.verifiedUrls.all { u -> u.startsWith("https://") } }) }
    fun select(i: Int, online: Boolean): Command {
        consecutive = 0; retries = 0; quality = 0
        if (i !in clips.indices) return stop("end_of_catalog")
        index = i
        return if (online) load() else waitNetwork()
    }
    private fun load(delay: Long = 0): Command {
        phase = Phase.LOADING
        return Command.Load(++token, index, clips[index].verifiedUrls[quality], delay)
    }
    private fun waitNetwork(): Command { phase = Phase.OFFLINE; return Command.WaitNetwork(++token, index) }
    private fun stop(reason: String): Command { phase = Phase.STOPPED; return Command.Stop(++token, reason) }
    fun isCurrent(t: Long): Boolean = t == token && phase != Phase.STOPPED
    fun firstFrame(t: Long): Command {
        if (t != token || phase != Phase.LOADING) return Command.Ignore
        phase = Phase.PLAYING
        return Command.Ignore
    }
    fun stablePlayback(t: Long) { if (t == token && phase == Phase.PLAYING) consecutive = 0 }
    fun networkAvailable(t: Long): Command = if (t == token && phase == Phase.OFFLINE) load() else Command.Ignore
    fun error(t: Long, failure: Failure, online: Boolean): Command {
        if (t != token || (phase != Phase.LOADING && phase != Phase.PLAYING)) return Command.Ignore
        // Do not route around 403/429 or other access restrictions.
        if (failure == Failure.ACCESS_DENIED) return stop("source_access_restricted")
        if (!online) return waitNetwork()
        if (failure == Failure.TRANSIENT && retries < 1) { retries++; return load(750) }
        if ((failure == Failure.TRANSIENT || failure == Failure.UNSUPPORTED) && quality + 1 < clips[index].verifiedUrls.size) {
            quality++; retries = 0; return load()
        }
        consecutive++
        if (consecutive >= skipLimit) return stop("consecutive_failures")
        if (index + 1 !in clips.indices) return stop("end_of_catalog")
        index++; quality = 0; retries = 0
        return load()
    }
    fun timeout(t: Long, online: Boolean): Command = if (phase == Phase.LOADING) error(t, Failure.TRANSIENT, online) else Command.Ignore
    fun close(): Command = stop("closed")
}


/** Network profile is deliberately independent of Android so it can be unit tested.
 * Validation is a signal, not a hard prerequisite: some cellular/VPN routes can
 * reach a media origin even when Android's Internet validation probes fail. */
data class MobilePlaybackProfile(
    val minBufferMs:Int,val maxBufferMs:Int,val startBufferMs:Int,val rebufferMs:Int,
    val targetBufferBytes:Int,val startupDeadlineMs:Long,val stallDeadlineMs:Long
) {
    companion object {
        fun routeAvailable(hasNetwork:Boolean,hasInternetCapability:Boolean):Boolean =
            hasNetwork && hasInternetCapability
        fun choose(metered:Boolean,cellular:Boolean):MobilePlaybackProfile =
            if(metered || cellular) MobilePlaybackProfile(3500,9000,350,2000,12*1024*1024,20000,12000)
            else MobilePlaybackProfile(1500,3500,250,750,8*1024*1024,12000,8000)
    }
}


/** Display the whole portrait frame, preserving its display aspect ratio.
 * Reduce only to fit the available viewport; never magnify low-res previews.
 * Unknown dimensions use a provisional 9:16 viewport until the decoder reports its format. */
object PortraitFrameFit {
    data class Size(val width:Int,val height:Int)
    fun fit(viewWidth:Int,viewHeight:Int,videoWidth:Int,videoHeight:Int,pixelRatio:Float=1f):Size {
        if(viewWidth<=0 || viewHeight<=0)return Size(0,0)
        val known=videoWidth>0 && videoHeight>0
        val ratio=if(pixelRatio.isFinite() && pixelRatio>0f)pixelRatio.toDouble() else 1.0
        val w=if(known)videoWidth.toDouble()*ratio else 9.0
        val h=if(known)videoHeight.toDouble() else 16.0
        val factor=minOf(viewWidth/w,viewHeight/h,if(known)1.0 else Double.POSITIVE_INFINITY)
        return Size(kotlin.math.floor(w*factor).toInt().coerceIn(1,viewWidth),
            kotlin.math.floor(h*factor).toInt().coerceIn(1,viewHeight))
    }
}


/** One current page request; at most one abandoned blocking worker plus
 * one active worker and one pending latest request. Cancelled queued tasks are
 * removed immediately. A network read need not respond to Thread.interrupt(). */
class LatestPageRequests {
    private val pool=java.util.concurrent.ThreadPoolExecutor(
        2,2,0L,java.util.concurrent.TimeUnit.MILLISECONDS,
        java.util.concurrent.ArrayBlockingQueue<Runnable>(1))
    private var current:java.util.concurrent.Future<*>?=null
    @Synchronized fun cancel(){
        current?.cancel(true)
        current=null
        pool.purge()
    }
    @Synchronized fun submit(task:()->Unit){
        cancel()
        current=pool.submit(Runnable{task()})
    }
    @Synchronized fun close(){
        cancel()
        pool.shutdownNow()
    }
}

/** One speculative metadata request, never downloads video. A selected page
 * joins the same in-flight task instead of opening a second connection.
 * One worker and one latest pending request bound background work. */
class NextPageWarmup {
    private val worker=java.util.concurrent.ThreadPoolExecutor(
        1,1,0L,java.util.concurrent.TimeUnit.MILLISECONDS,
        java.util.concurrent.ArrayBlockingQueue<Runnable>(1))
    private var url:String?=null
    private var pending:java.util.concurrent.FutureTask<Result<String>>?=null
    private var requestedAtNs=0L
    @Synchronized fun warm(page:String,resolve:(String)->String):Boolean {
        if(url==page && pending!=null)return false
        cancel()
        val task=java.util.concurrent.FutureTask<Result<String>> { runCatching{resolve(page)} }
        url=page;pending=task;requestedAtNs=System.nanoTime()
        worker.execute(task)
        return true
    }
    @Synchronized fun matching(page:String):java.util.concurrent.Future<Result<String>>? =
        if(url==page && System.nanoTime()-requestedAtNs<60_000_000_000L)pending else null
    @Synchronized fun cancelExcept(page:String?) {
        if(url!=page)cancel()
    }
    @Synchronized fun cancel(){
        pending?.cancel(true)
        pending=null;url=null
        worker.purge()
    }
    @Synchronized fun close(){cancel();worker.shutdownNow()}
}

/** Page mode combines metadata + media preparation into one hard budget.
 * A slow page cannot trigger another full period of loading automatically. */
class PageStartupBudget {
    companion object {
        const val PAGE_LOOKUP_MS=8000L
        fun limit(metered:Boolean,cellular:Boolean)=if(metered||cellular)15000L else 12000L
    }
    private var index=-1
    private var started=0L
    private var limitMs=0L
    fun begin(sceneIndex:Int,now:Long,limit:Long){
        if(index!=sceneIndex){index=sceneIndex;started=now;limitMs=limit}
    }
    fun reset(){index=-1;started=0L;limitMs=0L}
    fun remaining(now:Long)=(limitMs-(now-started).coerceAtLeast(0L)).coerceAtLeast(0L)
}

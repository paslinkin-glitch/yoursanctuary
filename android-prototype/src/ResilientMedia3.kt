package ys.prototype

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import androidx.media3.common.VideoSize
import androidx.media3.common.Tracks
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import ys.prototype.ResiliencePolicy.Command
import ys.prototype.ResiliencePolicy.Failure
import ys.prototype.ResiliencePolicy.Phase

/**
 * Internal test adapter. Main-thread only; no disk cache.
 * A fresh player per attempt isolates late decoder callbacks.
 * Page mode warms one next metadata request; no speculative media download.
 */
@UnstableApi
class ResilientMedia3(
    context: Context,
    private val view: View,
    private val clips: List<ResiliencePolicy.Clip>,
    private val loop: Boolean = false,
    private val resolvePage: ((String) -> String)? = null,
    private val allowPortraitPreview: Boolean = false,
    private val log: (String) -> Unit
) {
    private val app = context.applicationContext
    private val connectivity = app.getSystemService(ConnectivityManager::class.java)
    private val handler = Handler(Looper.getMainLooper())
    private val policy = ResiliencePolicy(clips)
    private var player: ExoPlayer? = null
    private val pageRequests = if(resolvePage!=null) LatestPageRequests() else null
    private val pageWarmup = if(resolvePage!=null) NextPageWarmup() else null
    private var pageStartedAt=0L
    private val pageBudget=PageStartupBudget()
    private val resolvedPages = object:LinkedHashMap<String,Pair<Long,String>>(8,0.75f,true){
        override fun removeEldestEntry(eldest:MutableMap.MutableEntry<String,Pair<Long,String>>?)=size>8
    }
    private var closed = false
    private var firstAt = 0L
    private var baseline = 0L
    private var stableToken = -1L
    private var stallAt = 0L
    private var offlineSamples = 0
    private var onlineSamples = 0
    private var attemptCount = 0
    private var resumeIndex = -1
    private var resumeMs = 0L
    private var loadedIndex = -1
    private var attemptStartMs = 0L
    private var playbackProfile = MobilePlaybackProfile.choose(false,false)
    private val tick = object : Runnable {
        override fun run() {
            if (closed) return
            observe()
            handler.removeCallbacks(this)
            if (!closed) handler.postDelayed(this, 250)
        }
    }
    val phase get() = policy.phase
    val index get() = policy.index
    val token get() = policy.token
    val stable get() = stableToken == token && phase == Phase.PLAYING
    val attempts get() = attemptCount
    val positionMs get() = player?.currentPosition ?: resumeMs
    val seekable get() = player?.isCurrentMediaItemSeekable == true
    val frameSize get() = player?.videoSize

    init { handler.post(tick) }
    fun online(): Boolean {
        val n = connectivity.activeNetwork ?: return false
        val c = connectivity.getNetworkCapabilities(n)
        return MobilePlaybackProfile.routeAvailable(true,c?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)==true)
    }
    private fun currentProfile():MobilePlaybackProfile {
        val network=connectivity.activeNetwork
        val capabilities=network?.let{connectivity.getNetworkCapabilities(it)}
        val mobile=capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)==true
        val metered=connectivity.isActiveNetworkMetered
        val validated=capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)==true
        log("NETWORK_PROFILE cellular="+mobile+" metered="+metered+" validated="+validated)
        return MobilePlaybackProfile.choose(metered,mobile)
    }
    fun select(index: Int) {
        check(Looper.myLooper() == Looper.getMainLooper())
        if (!closed) {
            resumeIndex = -1
            resumeMs = 0L
            pageBudget.reset()
            loadedIndex = -1 // explicit selections always begin at the start
            apply(policy.select(index, online()))
        }
    }
    private fun releasePlayer() {
        val old = player
        player = null
        old?.release()
    }
    private fun apply(command: Command) {
        if (closed || command == Command.Ignore) return
        // Cancel every pending load, deadline and poll belonging to the old attempt.
        handler.removeCallbacksAndMessages(null)
        pageRequests?.cancel()
        val nextIndex = when (command) {
            is Command.Load -> command.index
            is Command.WaitNetwork -> command.index
            else -> -1
        }
        val nextUrl=(command as? Command.Load)?.url
        pageWarmup?.cancelExcept(nextUrl)
        val old = player
        if (nextIndex != loadedIndex && nextIndex != resumeIndex) {
            resumeIndex = -1; resumeMs = 0L
        }
        if (nextIndex >= 0 && nextIndex == loadedIndex && old != null && old.isCurrentMediaItemSeekable && firstAt > 0) {
            resumeIndex = nextIndex
            resumeMs = old.currentPosition.coerceAtLeast(0L)
            log("CHECKPOINT index="+resumeIndex+" position_ms="+resumeMs)
        }
        if(firstAt>0 || command is Command.WaitNetwork)pageBudget.reset()
        releasePlayer()
        loadedIndex = -1
        firstAt = 0
        stableToken = -1
        stallAt = 0
        offlineSamples = 0
        onlineSamples = 0
        when (command) {
            is Command.Load -> {
                pageStartedAt=SystemClock.elapsedRealtime()
                if(resolvePage!=null){
                    val cap=connectivity.activeNetwork?.let{connectivity.getNetworkCapabilities(it)}
                    pageBudget.begin(command.index,pageStartedAt,PageStartupBudget.limit(connectivity.isActiveNetworkMetered,cap?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)==true))
                }
                log("LOAD token="+command.token+" index="+command.index+" delay_ms="+command.delayMs)
                handler.postDelayed({
                    if (!closed && policy.isCurrent(command.token)) {
                        if (!online()) apply(policy.error(command.token, Failure.TRANSIENT, false))
                        else try{start(command)}catch(e:Exception){log("PLAYER_INIT_ERROR "+e.javaClass.simpleName);apply(policy.error(command.token,Failure.UNSUPPORTED,online()))}
                    }
                }, command.delayMs)
            }
            is Command.WaitNetwork -> log("WAIT_NETWORK token="+command.token+" index="+command.index)
            is Command.Stop -> log("STOP reason="+command.reason)
            Command.Ignore -> Unit
        }
        handler.removeCallbacks(tick)
        handler.postDelayed(tick,250)
    }
    private fun start(c: Command.Load) {
        val resolver=resolvePage
        if(resolver==null){startResolved(c,c.url);return}
        if(pageBudget.remaining(SystemClock.elapsedRealtime())==0L){
            log("PAGE_STARTUP_BUDGET_EXHAUSTED token="+c.token)
            apply(policy.error(c.token,Failure.UNAVAILABLE,online()))
            return
        }
        val cached=resolvedPages[c.url]
        if(cached!=null && SystemClock.elapsedRealtime()-cached.first<60000){
            log("PAGE_CACHE_HIT token="+c.token+" index="+c.index)
            startResolved(c,cached.second);return
        }
        resolvedPages.remove(c.url)
        log("PAGE_RESOLVE token="+c.token+" index="+c.index)
        val queuedAt=SystemClock.elapsedRealtime()
        val warm=pageWarmup?.matching(c.url)
        if(warm!=null)log("PAGE_WARMUP_JOIN token="+c.token+" index="+c.index+" ready="+warm.isDone)
        pageRequests!!.submit {
            val startedAt=SystemClock.elapsedRealtime()
            handler.post{if(!closed && policy.isCurrent(c.token))log("PAGE_REQUEST_START token="+c.token+" queue_ms="+(startedAt-queuedAt))}
            val result=if(warm!=null)runCatching{warm.get().getOrThrow()} else runCatching{resolver(c.url)}
            handler.post {
                if(closed || !policy.isCurrent(c.token) || phase!=Phase.LOADING)return@post
                // A consumed warmup is not a stale future to reuse on retry.
                pageWarmup?.cancel()
                if(result.isSuccess){
                    resolvedPages[c.url]=SystemClock.elapsedRealtime() to result.getOrThrow()
                    log("PAGE_RESOLVE_PASS token="+c.token+" index="+c.index+" elapsed_ms="+(SystemClock.elapsedRealtime()-queuedAt))
                    try{startResolved(c,result.getOrThrow())}catch(e:Exception){log("PLAYER_INIT_ERROR "+e.javaClass.simpleName);apply(policy.error(c.token,Failure.UNSUPPORTED,online()))}
                } else {
                    val error=result.exceptionOrNull()
                    log("PAGE_RESOLVE_FAIL token="+c.token+" kind="+error?.javaClass?.simpleName+" elapsed_ms="+(SystemClock.elapsedRealtime()-queuedAt))
                    val failure=when(error){
                        is SecurityException -> Failure.ACCESS_DENIED
                        is NoSuchElementException, is IllegalArgumentException -> Failure.UNAVAILABLE
                        is java.net.SocketTimeoutException -> Failure.UNAVAILABLE
                        else -> Failure.TRANSIENT
                    }
                    apply(policy.error(c.token,failure,online()))
                }
            }
        }
        handler.postDelayed({
            if(!closed && policy.isCurrent(c.token) && phase==Phase.LOADING && player==null){
                log("PAGE_RESOLVE_TIMEOUT token="+c.token+" elapsed_ms="+(SystemClock.elapsedRealtime()-queuedAt))
                pageWarmup?.cancel()
                apply(policy.error(c.token,Failure.UNAVAILABLE,online()))
            }
        },minOf(c.deadlineMs,PageStartupBudget.PAGE_LOOKUP_MS,pageBudget.remaining(SystemClock.elapsedRealtime())))
    }
    private fun startResolved(c: Command.Load,playbackUrl:String) {
        playbackProfile=currentProfile()
        val profile=playbackProfile
        val startupDeadline=if(resolvePage==null)profile.startupDeadlineMs else
            pageBudget.remaining(SystemClock.elapsedRealtime())
        if(startupDeadline==0L && resolvePage!=null){
            log("PAGE_STARTUP_BUDGET_EXHAUSTED token="+c.token)
            apply(policy.error(c.token,Failure.UNAVAILABLE,online()))
            return
        }
        val load = DefaultLoadControl.Builder()
            .setBufferDurationsMs(profile.minBufferMs,profile.maxBufferMs,profile.startBufferMs,profile.rebufferMs)
            .setTargetBufferBytes(profile.targetBufferBytes)
            .setPrioritizeTimeOverSizeThresholds(false).build()
        val httpFactory = DefaultHttpDataSource.Factory().setConnectTimeoutMs(5000).setReadTimeoutMs(6000).setUserAgent("YOURSANCTUARY-Android/0.1 (https://yoursanctuary.ru/)")
            .setContentTypePredicate { raw ->
                val type = raw.substringBefore(';').trim().lowercase()
                type == "video/mp4" || type == "video/webm" || type == "application/octet-stream"
            }
        val renderers=DefaultRenderersFactory(app).setEnableDecoderFallback(true)
        val sourceFactory=DefaultMediaSourceFactory(httpFactory)
            .setLoadErrorHandlingPolicy(DefaultLoadErrorHandlingPolicy(0))
        val p = ExoPlayer.Builder(app,renderers).setLoadControl(load).setMediaSourceFactory(sourceFactory).build()
        if (loop) p.repeatMode = Player.REPEAT_MODE_ONE
        player = p
        loadedIndex = c.index
        attemptCount++
        p.videoScalingMode = androidx.media3.common.C.VIDEO_SCALING_MODE_SCALE_TO_FIT
        when(view){
            is TextureView -> p.setVideoTextureView(view)
            is SurfaceView -> p.setVideoSurfaceView(view)
            else -> error("unsupported_video_view")
        }
        p.volume = 0f
        p.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(state:Int){
                if(!current(c.token,p))return
                log("PLAYER_STATE token="+c.token+" state="+when(state){
                    Player.STATE_IDLE->"IDLE"
                    Player.STATE_BUFFERING->"BUFFERING"
                    Player.STATE_READY->"READY"
                    Player.STATE_ENDED->"ENDED"
                    else->state.toString()
                }+" buffered_ms="+p.bufferedPosition)
            }
            override fun onTracksChanged(tracks:Tracks){
                if(!current(c.token,p))return
                val video=tracks.groups.filter{it.type==androidx.media3.common.C.TRACK_TYPE_VIDEO}
                log("VIDEO_TRACKS token="+c.token+" count="+video.size+" selected="+video.any{it.isSelected})
                if(tracks.groups.isNotEmpty() && video.isEmpty()){
                    handler.post{if(current(c.token,p))apply(policy.error(c.token,Failure.UNSUPPORTED,online()))}
                }
            }
            override fun onVideoSizeChanged(size:VideoSize){
                if(!current(c.token,p))return
                log("VIDEO_SIZE token="+c.token+" "+size.width+"x"+size.height)
                // Reject landscape early, before waiting for the first rendered frame.
                if(size.width>0 && size.height>0 && size.width>=size.height && phase==Phase.LOADING){
                    handler.post{
                        if(current(c.token,p) && phase==Phase.LOADING){
                            log("DIMENSIONS_UNEXPECTED "+size.width+"x"+size.height)
                            apply(policy.error(c.token,Failure.UNSUPPORTED,online()))
                        }
                    }
                }
            }
            override fun onPlayerError(error: PlaybackException) {
                if (!current(c.token,p)) return
                val http = generateSequence<Throwable>(error) { it.cause }.filterIsInstance<HttpDataSource.InvalidResponseCodeException>().firstOrNull()?.responseCode
                val cause = generateSequence<Throwable>(error) { it.cause }.take(6).joinToString(">") { it.javaClass.simpleName }
                val failure = when {
                    http == 401 || http == 403 || http == 429 -> Failure.ACCESS_DENIED
                    http == 404 || http == 410 -> Failure.UNAVAILABLE
                    error.errorCode == PlaybackException.ERROR_CODE_IO_INVALID_HTTP_CONTENT_TYPE -> Failure.UNSUPPORTED
                    error.errorCode in 3000..4999 -> Failure.UNSUPPORTED
                    else -> Failure.TRANSIENT
                }
                resolvedPages.remove(c.url)
                log("PLAYER_ERROR token="+c.token+" code="+error.errorCodeName+" http="+http+" cause="+cause)
                apply(policy.error(c.token,failure,online()))
            }
            override fun onRenderedFirstFrame() {
                if (!current(c.token,p) || phase != Phase.LOADING) return
                val variant = clips[c.index].verifiedUrls.indexOf(c.url)
                val fullHd = p.videoSize.width == 1080 && p.videoSize.height == 1920
                val fallbackHd = variant > 0 && p.videoSize.width == 720 && p.videoSize.height == 1280
                val portraitPreview = allowPortraitPreview && p.videoSize.width>0 && p.videoSize.height>0 && p.videoSize.width<p.videoSize.height
                if (!fullHd && !fallbackHd && !portraitPreview) {
                    log("DIMENSIONS_UNEXPECTED "+p.videoSize.width+"x"+p.videoSize.height)
                    apply(policy.error(c.token,Failure.UNSUPPORTED,online()))
                    return
                }
                if(portraitPreview && !fullHd)log("PREVIEW_ONLY "+p.videoSize.width+"x"+p.videoSize.height)
                policy.firstFrame(c.token)
                firstAt = SystemClock.elapsedRealtime()
                baseline = p.currentPosition
                log("FRAME token="+c.token+" index="+c.index+" width="+p.videoSize.width+" height="+p.videoSize.height+" start_ms="+attemptStartMs+" position_ms="+p.currentPosition+" load_ms="+(SystemClock.elapsedRealtime()-pageStartedAt))
            }
        })
        attemptStartMs = if (resumeIndex == c.index) resumeMs else 0L
        val mime = clips[c.index].mimeType ?: if (android.net.Uri.parse(playbackUrl).path?.endsWith(".webm",ignoreCase=true)==true) "video/webm" else "video/mp4"
        val item = MediaItem.Builder().setMediaId(c.token.toString()).setUri(playbackUrl).setMimeType(mime).build()
        log("PREPARE token="+c.token+" index="+c.index+" host="+android.net.Uri.parse(playbackUrl).host+" mime="+mime)
        p.setMediaItem(item, attemptStartMs)
        p.prepare()
        p.play()
        handler.postDelayed({
            if (current(c.token,p) && phase==Phase.LOADING) {
                log("FIRST_FRAME_TIMEOUT token="+c.token)
                if(resolvePage!=null)apply(policy.error(c.token,Failure.UNAVAILABLE,online()))
                else apply(policy.timeout(c.token,online()))
            }
        },startupDeadline)
    }
    private fun current(t:Long,p:ExoPlayer) = !closed && policy.isCurrent(t) && player===p
    private fun observe() {
        val connected=online()
        if (connected) { onlineSamples++; offlineSamples=0 } else { offlineSamples++; onlineSamples=0 }
        // Require two observations so transient network handovers do not immediately restart.
        if (phase==Phase.OFFLINE && onlineSamples>=2) {
            apply(policy.networkAvailable(token)); return
        }
        if ((phase==Phase.LOADING || phase==Phase.PLAYING) && offlineSamples>=2) {
            apply(policy.error(token,Failure.TRANSIENT,false)); return
        }
        val p=player ?: return
        if (phase!=Phase.PLAYING) return
        if (p.playbackState==Player.STATE_BUFFERING) {
            if (stallAt==0L) stallAt=SystemClock.elapsedRealtime()
            if (SystemClock.elapsedRealtime()-stallAt>=playbackProfile.stallDeadlineMs) {
                log("REBUFFER_TIMEOUT token="+token)
                apply(policy.error(token,Failure.TRANSIENT,connected));return
            }
        } else stallAt=0
        if (stableToken!=token && p.isPlaying && firstAt>0 && p.currentPosition-baseline>=500) {
            stableToken=token
            policy.stablePlayback(token)
            log("STABLE token="+token+" index="+index+" position_ms="+p.currentPosition)
            // Resolve at most one following public metadata page while playback is stable.
            // No prefetch during buffering, offline, or control/direct catalog playback.
            val resolver=resolvePage
            val next=clips.getOrNull(index+1)?.verifiedUrls?.firstOrNull()
            if(resolver!=null && next!=null && connected){
                val cached=resolvedPages[next]
                if(cached==null || SystemClock.elapsedRealtime()-cached.first>=60000){
                    if(pageWarmup?.warm(next,resolver)==true)log("PAGE_WARMUP_START index="+(index+1))
                }
            }
        }
    }
    fun close() {
        if (closed) return
        closed=true
        policy.close()
        pageRequests?.cancel()
        pageRequests?.close()
        pageWarmup?.close()
        resolvedPages.clear()
        handler.removeCallbacksAndMessages(null)
        releasePlayer()
    }
}

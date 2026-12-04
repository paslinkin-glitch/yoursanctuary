package ys.prototype

import ys.prototype.ResiliencePolicy.*
import ys.prototype.ResiliencePolicy.Command.*

fun main() {
    val clips = (0..4).map { Clip("clip-$it", listOf("https://example.invalid/$it/1080", "https://example.invalid/$it/720")) }
    fun policy() = ResiliencePolicy(clips)
    fun load(c: Command) = c as Load
    var passes = 0
    fun test(name: String, body: () -> Unit) { body(); passes++; println("PASS $name") }
    test("cold start") { val p=policy(); val a=load(p.select(0,true)); check(a.index==0 && a.delayMs==0L && a.deadlineMs==12000L) }
    test("transient one retry") { val p=policy(); val a=load(p.select(0,true)); val b=load(p.error(a.token,Failure.TRANSIENT,true)); check(b.url==a.url && b.delayMs==750L && b.token!=a.token) }
    test("retry then verified fallback") { val p=policy(); val a=load(p.select(0,true)); val b=load(p.error(a.token,Failure.TRANSIENT,true)); val c=load(p.error(b.token,Failure.TRANSIENT,true)); check(c.url==clips[0].verifiedUrls[1] && c.index==0) }
    test("fallback retry then skip") { val p=policy(); var a=load(p.select(0,true)); repeat(4){a=load(p.error(a.token,Failure.TRANSIENT,true))}; check(a.index==1 && a.url==clips[1].verifiedUrls[0]) }
    test("no fabricated fallback") { val p=ResiliencePolicy(listOf(Clip("a",listOf("https://example.invalid/a")),clips[1])); val a=load(p.select(0,true)); val b=load(p.error(a.token,Failure.TRANSIENT,true)); check(load(p.error(b.token,Failure.TRANSIENT,true)).index==1) }
    test("unsupported goes to lower verified version") { val p=policy(); val a=load(p.select(0,true)); check(load(p.error(a.token,Failure.UNSUPPORTED,true)).url==clips[0].verifiedUrls[1]) }
    test("404 skips directly") { val p=policy(); val a=load(p.select(0,true)); check(load(p.error(a.token,Failure.UNAVAILABLE,true)).index==1) }
    test("access denial does not retry or bypass") { val p=policy(); val a=load(p.select(0,true)); check((p.error(a.token,Failure.ACCESS_DENIED,true) as Stop).reason=="source_access_restricted") }
    test("offline waits without consuming retry") { val p=policy(); val a=load(p.select(0,true)); val w=p.error(a.token,Failure.TRANSIENT,false) as WaitNetwork; check(p.error(a.token,Failure.TRANSIENT,false)==Ignore); val b=load(p.networkAvailable(w.token)); check(b.url==a.url && load(p.error(b.token,Failure.TRANSIENT,true)).delayMs==750L) }
    test("offline initial selection") { val p=policy(); val w=p.select(2,false) as WaitNetwork; check(load(p.networkAvailable(w.token)).index==2) }
    test("rapid swipe invalidates callbacks and delayed retries") { val p=policy(); val a=load(p.select(0,true)); val b=load(p.error(a.token,Failure.TRANSIENT,true)); val c=load(p.select(3,true)); check(!p.isCurrent(b.token)); check(p.error(b.token,Failure.TRANSIENT,true)==Ignore); p.firstFrame(a.token); check(p.phase==Phase.LOADING && p.isCurrent(c.token)) }
    test("timeout after first frame ignored") { val p=policy(); val a=load(p.select(0,true)); p.firstFrame(a.token); check(p.timeout(a.token,true)==Ignore && p.phase==Phase.PLAYING) }
    test("timeout during load triggers bounded retry") { val p=policy(); val a=load(p.select(0,true)); check(load(p.timeout(a.token,true)).delayMs==750L) }
    test("three broken clips stop circuit") { val p=policy(); var a=load(p.select(0,true)); repeat(2){a=load(p.error(a.token,Failure.UNAVAILABLE,true))}; check((p.error(a.token,Failure.UNAVAILABLE,true) as Stop).reason=="consecutive_failures") }
    test("no endless wrap at end") { val p=policy(); val a=load(p.select(4,true)); check((p.error(a.token,Failure.UNAVAILABLE,true) as Stop).reason=="end_of_catalog") }
    test("close invalidates pending work") { val p=policy(); val a=load(p.select(0,true)); p.close(); check(!p.isCurrent(a.token) && p.error(a.token,Failure.TRANSIENT,true)==Ignore) }
    test("stable playback resets circuit") { val p=policy(); var a=load(p.select(0,true)); repeat(2){a=load(p.error(a.token,Failure.UNAVAILABLE,true))}; p.firstFrame(a.token); p.stablePlayback(a.token); check(load(p.error(a.token,Failure.UNAVAILABLE,true)).index==3) }
    println("YS_RESILIENCE_PASS $passes/17")
}

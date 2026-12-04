package ru.yoursanctuary.android

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.TextureView
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Constraints
import androidx.media3.common.VideoSize
import ys.prototype.PortraitFrameFit
import androidx.media3.common.util.UnstableApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import ys.prototype.ResiliencePolicy
import ys.prototype.ResilientMedia3

private val Night = Color(0xFF101B1C)
private val Moss = Color(0xFFABC2AC)
private val Ivory = Color(0xFFF1F0E7)
private val Muted = Color(0xFFA8B6B2)
private val Dark = Brush.verticalGradient(listOf(Color(0xFF172A2A),Night,Color(0xFF0B1214)))

@UnstableApi
class MainActivity : ComponentActivity() {
    private var foreground by mutableStateOf(false)
    private var imported by mutableStateOf<List<Scene>?>(null)
    private var importStatus by mutableStateOf("")
    private val importer = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (BuildConfig.DEBUG && uri != null) {
            val result = runCatching {
                val json = contentResolver.openInputStream(uri)!!.use { input ->
                    val bytes = input.readBounded(1024*1024+1)
                    require(bytes.size <= 1024*1024)
                    String(bytes, Charsets.UTF_8)
                }
                val scenes = Catalog.parse(json, true)
                require(scenes.isNotEmpty() && scenes.size <= 200)
                val atomic = android.util.AtomicFile(java.io.File(filesDir,"internal-catalog.json"))
                val out = atomic.startWrite()
                try { out.write(json.toByteArray(Charsets.UTF_8)); atomic.finishWrite(out) }
                catch (e: Exception) { atomic.failWrite(out); throw e }
                scenes
            }
            result.onSuccess { imported=it; importStatus="Импортировано: "+it.size+" видео" }
                .onFailure { importStatus="Нет пригодных записей. Проверьте прямые URL и метаданные." }
        }
    }
    private fun java.io.InputStream.readBounded(limit:Int):ByteArray {
        val out=java.io.ByteArrayOutputStream()
        val buffer=ByteArray(8192)
        while(out.size()<limit){val n=read(buffer,0,minOf(buffer.size,limit-out.size()));if(n<=0)break;out.write(buffer,0,n)}
        return out.toByteArray()
    }
    override fun onStart(){super.onStart();foreground=true}
    override fun onStop(){foreground=false;super.onStop()}
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val loaded = runCatching { Catalog.load(this) }
        val bundled = loaded.getOrElse { emptyList() }
        val sourceCandidates=runCatching{SourceCatalog.load(this)}.getOrElse{emptyList()}
        if (BuildConfig.DEBUG) runCatching {
            val file=java.io.File(filesDir,"internal-catalog.json")
            if(file.exists() && file.length()<=1024*1024) Catalog.parse(file.readText(),true).takeIf{it.isNotEmpty()}?.let{imported=it}
        }
        setContent {
            MaterialTheme(colorScheme=darkColorScheme(primary=Moss,background=Night,surface=Night,onSurface=Ivory,onBackground=Ivory)) {
                var inJourney by rememberSaveable { mutableStateOf(false) }
                var seed by rememberSaveable { mutableLongStateOf(0L) }
                var credits by rememberSaveable { mutableStateOf(false) }
                var sourceDialog by remember { mutableStateOf(false) }
                var selection by rememberSaveable { mutableStateOf(FeedCatalog.DEFAULT.name) }
                val pageScenes=remember(sourceCandidates){sourceCandidates.map { c ->
                    Scene(c.id,c.title,c.stage,"Автор на странице источника",c.page,"Внутренний тест · права не подтверждены",
                        if(c.source=="Coverr")"https://coverr.co/license/" else "https://mixkit.co/terms/",c.page,0.0,"video/mp4")
                }}
                val mode=FeedCatalog.valueOf(selection)
                val pageMode=mode==FeedCatalog.PAGES && BuildConfig.DEBUG
                val defaultCatalog=imported ?: bundled
                val catalog=mode.scenes(bundled,imported,pageScenes)
                var fullTest by rememberSaveable { mutableStateOf(false) }
                val journey = remember(seed,catalog,fullTest) { if (BuildConfig.DEBUG && fullTest) catalog.sortedBy{it.stage.ordinal} else Journey.create(catalog,seed) }
                fun exitJourney(){inJourney=false;selection=FeedCatalog.DEFAULT.name}
                fun startJourney(next:FeedCatalog,all:Boolean){
                    selection=next.name;fullTest=all;seed=System.nanoTime();inJourney=true
                }
                BackHandler(inJourney && !credits){exitJourney()}
                Box(Modifier.fillMaxSize().background(Dark)) {
                    if (inJourney && journey.isNotEmpty()) {
                        Feed(journey,foreground && !credits,{exitJourney()},{credits=true},pageMode)
                    } else Home(defaultCatalog.isNotEmpty() || (BuildConfig.DEBUG && pageScenes.isNotEmpty()),loaded.isFailure && imported==null,
                        {if(BuildConfig.DEBUG && imported==null && pageScenes.isNotEmpty())sourceDialog=true else startJourney(FeedCatalog.DEFAULT,false)},
                        {credits=true},if(BuildConfig.DEBUG && imported==null && pageScenes.isNotEmpty())pageScenes.size else defaultCatalog.size,
                        {importer.launch(arrayOf("application/json","text/plain","application/octet-stream"))},
                        {if(BuildConfig.DEBUG && imported==null && pageScenes.isNotEmpty())sourceDialog=true else startJourney(FeedCatalog.DEFAULT,true)},
                        {sourceDialog=true},
                        {startJourney(FeedCatalog.CONTROL,true)},bundled.isNotEmpty(),pageScenes.size)
                    if(credits) Credits(if(inJourney)catalog else defaultCatalog){credits=false}
                    if(BuildConfig.DEBUG && sourceDialog) PageDialog(sourceCandidates.size,{sourceDialog=false}){
                        sourceDialog=false;startJourney(FeedCatalog.PAGES,true)
                    }
                }
            }
        }
    }

    @Composable
    private fun Home(ready:Boolean,failed:Boolean,start:()->Unit,credits:()->Unit,count:Int,onImport:()->Unit,testAll:()->Unit,openSources:()->Unit,controlTest:()->Unit,controlReady:Boolean,sourceCount:Int){
        Column(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal=24.dp,vertical=12.dp),
            horizontalAlignment=Alignment.CenterHorizontally){
            Text("YOURSANCTUARY",Modifier.padding(top=12.dp,bottom=8.dp),color=Muted,fontSize=11.sp,letterSpacing=3.sp)
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),
                horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center){
                Compass()
                Spacer(Modifier.height(20.dp))
                Text("Свой ритм",color=Ivory,fontFamily=FontFamily.Serif,fontSize=36.sp,letterSpacing=(-1).sp)
                Spacer(Modifier.height(8.dp))
                Text("Пространство, в котором можно побыть.",color=Muted,fontSize=14.sp,textAlign=TextAlign.Center)
                Spacer(Modifier.height(20.dp))
                Button(start,enabled=ready,shape=RoundedCornerShape(14.dp),colors=ButtonDefaults.buttonColors(containerColor=Moss,contentColor=Night)){
                    Text("Начать путь",Modifier.padding(horizontal=16.dp),fontSize=15.sp)
                }
                if(!ready)Text(if(failed)"Не удалось прочитать каталог" else "Каталог пока недоступен",color=Muted,modifier=Modifier.padding(top=8.dp))
            }
            if(BuildConfig.DEBUG){
                Text("Тестовый каталог · "+count+" записей",color=Muted,fontSize=11.sp)
                if(importStatus.isNotBlank())Text(importStatus,color=Muted,fontSize=11.sp,textAlign=TextAlign.Center,maxLines=2)
                TextButton(onClick=openSources,enabled=sourceCount>0){Text("Подборка: "+sourceCount+" страниц",color=Moss,fontSize=12.sp)}
                TextButton(onClick=controlTest,enabled=controlReady){Text("Контрольный тест плеера",color=Muted,fontSize=11.sp)}
                Row(horizontalArrangement=Arrangement.Center){
                    TextButton(onClick=onImport){Text("Импорт каталога",color=Moss,fontSize=12.sp)}
                    TextButton(onClick=testAll,enabled=ready){Text("Проверить все видео",color=Moss,fontSize=12.sp)}
                }
            }
            TextButton(onClick=credits){Text("Авторы и лицензии",color=Muted,fontSize=12.sp)}
        }
    }

    @Composable
    private fun PageDialog(count:Int,close:()->Unit,start:()->Unit){
        var permitted by remember{mutableStateOf(false)}
        AlertDialog(onDismissRequest=close,title={Text("Подборка · "+count+" страниц")},text={
            Column(Modifier.verticalScroll(rememberScrollState())){
                Text("Внутренний тест по исходным ссылкам без API. Плеер использует только явно опубликованный URL видео; предпросмотр, неподходящее разрешение или блокировка источника могут сделать сцену недоступной.")
                Row(verticalAlignment=Alignment.CenterVertically){
                    Checkbox(checked=permitted,onCheckedChange={permitted=it})
                    Text("Подтверждаю разрешение на внутренний потоковый тест выбранных источников.")
                }
            }
        },confirmButton={TextButton(onClick=start,enabled=permitted&&count>0){Text("Начать проверку")}},
            dismissButton={TextButton(onClick=close){Text("Отмена")}})
    }

    @Composable
    private fun Compass(){
        val angle by produceState(0f){while(true){delay(50);value=(value+0.15f)%360}}
        Canvas(Modifier.size(104.dp).semantics{contentDescription="Компас"}){
            val c=center
            val r=size.minDimension*0.45f
            drawCircle(Moss.copy(alpha=.22f),r,c,style=Stroke(1.dp.toPx()))
            drawCircle(Moss.copy(alpha=.08f),r*.83f,c,style=Stroke(1.dp.toPx()))
            for(i in 0 until 48)rotate(i*7.5f,c){
                val inset=if(i%12==0) 0.12f else 0.045f
                drawLine(Moss.copy(alpha=if(i%12==0) .75f else .22f),Offset(c.x,c.y-r),Offset(c.x,c.y-r*(1-inset)),strokeWidth=1.dp.toPx())
            }
            rotate(angle-25f,c){
                val needle=Path().apply{moveTo(c.x,c.y-r*.60f);lineTo(c.x+r*.10f,c.y+r*.14f);lineTo(c.x,c.y+r*.05f);lineTo(c.x-r*.10f,c.y+r*.14f);close()}
                drawPath(needle,Moss)
            }
            drawCircle(Ivory,2.dp.toPx(),c)
        }
    }

    @Composable
    private fun Feed(scenes:List<Scene>,active:Boolean,onExit:()->Unit,onCredits:()->Unit,pageMode:Boolean=false){
        val pager=rememberPagerState{scenes.size+1}
        val scope=rememberCoroutineScope()
        val context=androidx.compose.ui.platform.LocalContext.current
        val surface=remember{TextureView(context)}
        var surfaceReady by remember{mutableStateOf(false)}
        var surfaceTimeout by remember{mutableStateOf(false)}
        var surfaceEpoch by remember{mutableIntStateOf(0)}
        var surfaceInstance by remember{mutableStateOf(surface)}
        var engine by remember{mutableStateOf<ResilientMedia3?>(null)}
        var phase by remember{mutableStateOf(ResiliencePolicy.Phase.IDLE)}
        var displayed by remember{mutableIntStateOf(-1)}
        var frameSize by remember{mutableStateOf(VideoSize.UNKNOWN)}
        var requested by remember{mutableIntStateOf(-1)}
        var stopReason by remember{mutableStateOf("")}
        val play=active && pager.settledPage<scenes.size
        // Media3 owns TextureView's SurfaceTextureListener. Do not replace it.
        LaunchedEffect(surfaceInstance,play){
            surfaceReady=false
            surfaceTimeout=false
            var waited=0
            while(play){
                val available=surfaceInstance.isAvailable
                if(available!=surfaceReady){
                    surfaceReady=available
                    Log.i("YS_APP",if(available)"TEXTURE_READY" else "TEXTURE_LOST")
                }
                if(available){waited=0;surfaceTimeout=false}
                else if(!surfaceTimeout){
                    waited+=100
                    if(waited>=5000){surfaceTimeout=true;Log.w("YS_APP","TEXTURE_TIMEOUT")}
                }
                delay(100)
            }
        }
        var lastEvent by remember{mutableStateOf("")}
        var diagnostics by remember{mutableStateOf(listOf<String>())}
        var startupTimedOut by remember{mutableStateOf(false)}
        var lastSelectedToken by remember{mutableLongStateOf(0L)}
        DisposableEffect(surfaceInstance,surfaceTimeout,play,scenes){
            if(play && !surfaceTimeout){
                val e=ResilientMedia3(context,surfaceInstance,scenes.map{ResiliencePolicy.Clip(it.id,listOf(it.url),it.mime)},loop=true,resolvePage=if(pageMode)PageVideoResolver::resolve else null,allowPortraitPreview=BuildConfig.DEBUG && pageMode){line->
                    Log.i("YS_APP",line)
                    if(BuildConfig.DEBUG)diagnostics=(diagnostics+line).takeLast(30)
                    if(line.startsWith("STOP "))stopReason=line
                    if(line.startsWith("PAGE_REQUEST_START") || line.startsWith("PAGE_CACHE_HIT") || line.startsWith("PREPARE") || line.startsWith("PLAYER_STATE") || line.startsWith("VIDEO_TRACKS") || line.startsWith("VIDEO_SIZE") || line.startsWith("FIRST_FRAME_TIMEOUT") || line.startsWith("NETWORK_PROFILE") || line.startsWith("PREVIEW_ONLY") || line.startsWith("PLAYER_INIT_ERROR") || line.startsWith("PAGE_RESOLVE") || line.startsWith("PLAYER_ERROR") || line.startsWith("DIMENSIONS_") || line.startsWith("WAIT_NETWORK") || line.startsWith("LOAD ") || line.startsWith("FRAME ") || line.startsWith("STABLE ") || line.startsWith("STOP "))lastEvent=line
                }
                engine=e
                startupTimedOut=false
                stopReason=""
                lastEvent=""
                displayed=-1
                frameSize=VideoSize.UNKNOWN
                requested=pager.settledPage
                e.select(requested)
                lastSelectedToken=e.token
                phase=e.phase
                onDispose{e.close();if(engine===e)engine=null}
            }else onDispose{}
        }
        LaunchedEffect(engine,pager.settledPage){
            val e=engine?:return@LaunchedEffect
            val p=pager.settledPage
            if(p<scenes.size&&p!=requested){
                startupTimedOut=false
                stopReason=""
                requested=p
                displayed=-1
                frameSize=VideoSize.UNKNOWN
                e.select(p)
                lastSelectedToken=e.token
                phase=e.phase
            }
        }
        LaunchedEffect(engine){
            val e=engine?:return@LaunchedEffect
            while(true){
                phase=e.phase
                if(lastSelectedToken!=e.token){
                    lastSelectedToken=e.token
                    startupTimedOut=false
                }
                frameSize=e.frameSize ?: VideoSize.UNKNOWN
                displayed=if(e.phase==ResiliencePolicy.Phase.PLAYING)e.index else -1
                // Follow policy skips without reissuing the already active load.
                if(e.index in scenes.indices && e.index!=requested &&
                    !pager.isScrollInProgress && pager.settledPage==requested){
                    requested=e.index
                    pager.scrollToPage(e.index)
                }
                delay(100)
            }
        }
        LaunchedEffect(engine,lastSelectedToken,play,phase){
            val e=engine ?: return@LaunchedEffect
            if(play && (phase==ResiliencePolicy.Phase.LOADING || phase==ResiliencePolicy.Phase.IDLE)){
                delay(45000)
                if(e.phase==ResiliencePolicy.Phase.LOADING || e.phase==ResiliencePolicy.Phase.IDLE){startupTimedOut=true;Log.w("YS_APP","UI_STARTUP_TIMEOUT")}
            }
        }
        Box(Modifier.fillMaxSize().background(Night)){
            key(surfaceEpoch){
                AndroidView(factory={surfaceInstance},modifier=Modifier.fillMaxSize().layout { measurable,constraints ->
                    val viewportW=constraints.maxWidth
                    val viewportH=constraints.maxHeight
                    val fit=PortraitFrameFit.fit(viewportW,viewportH,frameSize.width,frameSize.height,frameSize.pixelWidthHeightRatio)
                    val child=measurable.measure(Constraints.fixed(fit.width,fit.height))
                    layout(viewportW,viewportH){
                        child.placeRelative((viewportW-fit.width)/2,(viewportH-fit.height)/2)
                    }
                })
            }
            VerticalPager(state=pager,modifier=Modifier.fillMaxSize()){page->
                if(page==scenes.size){
                    Box(Modifier.fillMaxSize().background(Dark).safeDrawingPadding()){
                        Column(Modifier.align(Alignment.Center).padding(24.dp),horizontalAlignment=Alignment.CenterHorizontally){
                            Text("Путь завершён",color=Ivory,fontSize=34.sp,fontFamily=FontFamily.Serif)
                            Spacer(Modifier.height(24.dp))
                            TextButton(onClick=onExit){Text("Вернуться",color=Moss)}
                        }
                    }
                }else Box(Modifier.fillMaxSize()){
                    if(displayed!=page || phase!=ResiliencePolicy.Phase.PLAYING || pager.settledPage!=page){
                        Box(Modifier.fillMaxSize().background(Dark),contentAlignment=Alignment.Center){
                            if(page==pager.settledPage){
                                when{
                                    surfaceTimeout -> Column(horizontalAlignment=Alignment.CenterHorizontally){
                                        Text("Не удалось открыть видеоповерхность",color=Muted)
                                        TextButton(onClick={surfaceReady=false;surfaceTimeout=false;surfaceInstance=TextureView(context);surfaceEpoch++}){Text("Повторить",color=Moss)}
                                    }
                                    startupTimedOut && phase!=ResiliencePolicy.Phase.PLAYING && phase!=ResiliencePolicy.Phase.STOPPED && phase!=ResiliencePolicy.Phase.OFFLINE -> Column(horizontalAlignment=Alignment.CenterHorizontally){
                                        Text("Видео не загрузилось вовремя",color=Muted)
                                        TextButton(onClick={startupTimedOut=false;stopReason="";engine?.let{it.select(page);lastSelectedToken=it.token}}){Text("Повторить",color=Moss)}
                                    }
                                    phase==ResiliencePolicy.Phase.OFFLINE -> Text("Нет соединения",color=Muted)
                                    phase==ResiliencePolicy.Phase.STOPPED -> Column(horizontalAlignment=Alignment.CenterHorizontally){
                                        Text(if(stopReason.contains("access_restricted"))"Источник недоступен" else "Не удалось загрузить видео",color=Muted)
                                        if(!stopReason.contains("access_restricted")) TextButton(onClick={startupTimedOut=false;stopReason="";engine?.let{it.select(page);lastSelectedToken=it.token}}){Text("Повторить",color=Moss)}
                                    }
                                    else -> CircularProgressIndicator(Modifier.size(22.dp),color=Moss,strokeWidth=1.5.dp)
                                }
                                if(BuildConfig.DEBUG){
                                    Box(Modifier.align(Alignment.BottomCenter).safeDrawingPadding().padding(bottom=48.dp,start=16.dp,end=16.dp)){
                                        Column(horizontalAlignment=Alignment.CenterHorizontally){
                                            Text("Сцена "+(page+1)+"/"+scenes.size+" · "+scenes[page].id+" · "+(if(pageMode)Uri.parse(scenes[page].sourcePage).host else "прямая ссылка")+"\n"+(if(!surfaceReady)"Ожидание видеоповерхности" else lastEvent.ifBlank{"Запуск плеера"}),color=Muted,fontSize=10.sp,textAlign=TextAlign.Center,maxLines=3)
                                            TextButton(onClick={
                                                val clipboard=context.getSystemService(android.content.ClipboardManager::class.java)
                                                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("YS diagnostic", "version="+BuildConfig.VERSION_NAME+" scene="+scenes[page].id+" texture="+surfaceReady+"\n"+diagnostics.joinToString("\n")))
                                                android.widget.Toast.makeText(context,"Диагностика скопирована",android.widget.Toast.LENGTH_SHORT).show()
                                            }){Text("Копировать диагностику",color=Moss,fontSize=11.sp)}
                                        }
                                    }
                                }

                            }
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth().align(Alignment.TopCenter).safeDrawingPadding().padding(horizontal=12.dp,vertical=6.dp),horizontalArrangement=Arrangement.SpaceBetween){
                TextButton(onClick=onExit,modifier=Modifier.semantics{contentDescription="На главный экран"}){Text("‹",fontSize=28.sp,color=Ivory)}
                TextButton(onClick=onCredits,modifier=Modifier.semantics{contentDescription="Авторы и лицензии"}){Text("ⓘ",fontSize=21.sp,color=Ivory)}
            }
            if(pager.settledPage<scenes.size)TextButton(onClick={scope.launch{pager.animateScrollToPage((pager.settledPage+1).coerceAtMost(scenes.size))}},
                modifier=Modifier.align(Alignment.BottomCenter).safeDrawingPadding().semantics{contentDescription="Следующая сцена"}){
                Text("⌄",fontSize=22.sp,color=Ivory)
            }
        }
    }

    @Composable
    private fun Credits(scenes:List<Scene>,close:()->Unit){
        val context=androidx.compose.ui.platform.LocalContext.current
        AlertDialog(onDismissRequest=close,title={Text("Авторы и лицензии")},text={
            Column(Modifier.heightIn(max=420.dp).verticalScroll(rememberScrollState())){
                if(BuildConfig.DEBUG)Text("Внутренние кандидаты. Аудио отключено; публичный релиз не утверждён.",color=Muted)
                for(s in scenes){
                    Spacer(Modifier.height(16.dp))
                    Text(s.title,fontWeight=FontWeight.Medium)
                    Text(s.author+" · "+s.license,color=Muted,fontSize=13.sp)
                    Text("Изменение воспроизведения: звук отключён.",color=Muted,fontSize=12.sp)
                    Row{
                        TextButton(onClick={runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(s.sourcePage)))}}){Text("Источник")}
                        TextButton(onClick={runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(s.licenseUrl)))}}){Text("Лицензия")}
                    }
                }
            }
        },confirmButton={TextButton(onClick=close){Text("Закрыть")}})
    }
}

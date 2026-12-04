package ru.yoursanctuary.android

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.SurfaceHolder
import android.view.SurfaceView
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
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
    private var resolvedCoverr by mutableStateOf<List<Scene>?>(null)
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
                val catalog=resolvedCoverr ?: imported ?: bundled
                var fullTest by rememberSaveable { mutableStateOf(false) }
                val journey = remember(seed,catalog,fullTest) { if (BuildConfig.DEBUG && fullTest) catalog.sortedBy{it.stage.ordinal} else Journey.create(catalog,seed) }
                BackHandler(inJourney){inJourney=false}
                Box(Modifier.fillMaxSize().background(Dark)) {
                    if (inJourney && journey.isNotEmpty()) {
                        Feed(journey,foreground && !credits,{inJourney=false},{credits=true})
                    } else Home(catalog.isNotEmpty(),loaded.isFailure && imported==null,
                        {fullTest=false;seed=System.nanoTime();inJourney=true},{credits=true},catalog.size,
                        {importer.launch(arrayOf("application/json","text/plain","application/octet-stream"))},
                        {fullTest=true;seed=System.nanoTime();inJourney=true},
                        {sourceDialog=true})
                    if(credits) Credits(catalog){credits=false}
                    if(BuildConfig.DEBUG && sourceDialog) CoverrDialog(sourceCandidates,{sourceDialog=false}){r->
                        if(r.scenes.isNotEmpty()) resolvedCoverr=r.scenes
                        importStatus="Coverr: "+r.scenes.size+" / "+r.requested+" кандидатов"+(r.stop?.let{" · "+it}?:"")
                    }
                }
            }
        }
    }

    @Composable
    private fun Home(ready:Boolean,failed:Boolean,start:()->Unit,credits:()->Unit,count:Int,onImport:()->Unit,testAll:()->Unit,openSources:()->Unit){
        Box(Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp)){
            Text("YOURSANCTUARY",Modifier.align(Alignment.TopCenter).padding(top=20.dp),color=Muted,fontSize=11.sp,letterSpacing=3.sp)
            Column(Modifier.align(Alignment.Center),horizontalAlignment=Alignment.CenterHorizontally){
                Compass()
                Spacer(Modifier.height(38.dp))
                Text("Свой ритм",color=Ivory,fontFamily=FontFamily.Serif,fontSize=42.sp,letterSpacing=(-1).sp)
                Spacer(Modifier.height(12.dp))
                Text("Пространство, в котором можно побыть.",color=Muted,fontSize=14.sp,textAlign=TextAlign.Center)
                Spacer(Modifier.height(40.dp))
                Button(start,enabled=ready,shape=RoundedCornerShape(14.dp),colors=ButtonDefaults.buttonColors(containerColor=Moss,contentColor=Night)){
                    Text("Начать путь",Modifier.padding(horizontal=22.dp,vertical=6.dp),fontSize=15.sp)
                }
                if(!ready) Text(if(failed) "Не удалось прочитать каталог" else "Каталог пока недоступен",color=Muted,modifier=Modifier.padding(top=12.dp))
            }
            Column(Modifier.align(Alignment.BottomCenter),horizontalAlignment=Alignment.CenterHorizontally){
                if(BuildConfig.DEBUG) {
                    Text("Тестовый каталог · "+count+" видео",color=Muted,fontSize=11.sp)
                    if(importStatus.isNotBlank()) Text(importStatus,color=Muted,fontSize=11.sp,textAlign=TextAlign.Center)
                    TextButton(onClick=openSources){Text("Подборка: подключить Coverr",color=Moss,fontSize=12.sp)}
                    TextButton(onClick=onImport){Text("Импорт каталога",color=Moss,fontSize=12.sp)}
                    TextButton(onClick=testAll,enabled=ready){Text("Проверить все видео",color=Moss,fontSize=12.sp)}
                }
                TextButton(onClick=credits){Text("Авторы и лицензии",color=Muted,fontSize=12.sp)}
            }
        }
    }

    @Composable
    private fun CoverrDialog(candidates:List<SourceCandidate>,close:()->Unit,onResult:(CoverrResult)->Unit){
        var key by remember{mutableStateOf("")}
        var permitted by remember{mutableStateOf(false)}
        var busy by remember{mutableStateOf(false)}
        val scope=rememberCoroutineScope()
        AlertDialog(onDismissRequest={if(!busy)close()},title={Text("Подключить подборку")},text={
            Column(Modifier.verticalScroll(rememberScrollState())){
                Text("Coverr: "+candidates.count{it.source=="Coverr"}+" · Mixkit: "+candidates.count{it.source=="Mixkit"})
                Text("Получение только разрешённых API-ссылок Coverr. Mixkit — через импорт подтверждённых прямых URL. Ключ и ссылки API не сохраняются на диске.")
                OutlinedTextField(value=key,onValueChange={key=it},label={Text("API-ключ Coverr")},singleLine=true,
                    enabled=!busy,visualTransformation=PasswordVisualTransformation())
                Row(verticalAlignment=Alignment.CenterVertically){
                    Checkbox(checked=permitted,onCheckedChange={permitted=it},enabled=!busy)
                    Text("У меня есть разрешение на этот внутренний тест.")
                }
                if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        },confirmButton={
            TextButton(enabled=!busy&&permitted&&key.isNotBlank(),onClick={
                busy=true
                val apiKey=key.trim();key=""
                scope.launch{
                    val result=runCatching{SourceCatalog.resolve(apiKey,candidates)}
                        .getOrElse{CoverrResult(emptyList(),candidates.count{it.source=="Coverr"},candidates.count{it.source=="Coverr"},"Ошибка API")}
                    onResult(result);busy=false;close()
                }
            }){Text("Подключить")}
        },dismissButton={TextButton(enabled=!busy,onClick=close){Text("Отмена")}})
    }

    @Composable
    private fun Compass(){
        val angle by produceState(0f){while(true){delay(50);value=(value+0.15f)%360}}
        Canvas(Modifier.size(136.dp).semantics{contentDescription="Компас"}){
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
    private fun Feed(scenes:List<Scene>,active:Boolean,onExit:()->Unit,onCredits:()->Unit){
        val pager=rememberPagerState{scenes.size+1}
        val scope=rememberCoroutineScope()
        val context=androidx.compose.ui.platform.LocalContext.current
        val surface=remember{SurfaceView(context)}
        var surfaceReady by remember{mutableStateOf(false)}
        var engine by remember{mutableStateOf<ResilientMedia3?>(null)}
        var phase by remember{mutableStateOf(ResiliencePolicy.Phase.IDLE)}
        var displayed by remember{mutableIntStateOf(-1)}
        var requested by remember{mutableIntStateOf(-1)}
        var stopReason by remember{mutableStateOf("")}
        val play=active && pager.settledPage<scenes.size
        DisposableEffect(surface){
            val cb=object:SurfaceHolder.Callback{
                override fun surfaceCreated(h:SurfaceHolder){surfaceReady=true}
                override fun surfaceChanged(h:SurfaceHolder,f:Int,w:Int,height:Int){}
                override fun surfaceDestroyed(h:SurfaceHolder){surfaceReady=false}
            }
            surface.holder.addCallback(cb)
            if(surface.holder.surface.isValid)surfaceReady=true
            onDispose{surface.holder.removeCallback(cb);surfaceReady=false}
        }
        DisposableEffect(surfaceReady,play,scenes){
            if(surfaceReady&&play){
                val e=ResilientMedia3(context,surface,scenes.map{ResiliencePolicy.Clip(it.id,listOf(it.url),it.mime)},loop=true){line->
                    Log.i("YS_APP",line)
                    if(line.startsWith("STOP "))stopReason=line
                }
                engine=e
                requested=pager.settledPage
                e.select(requested)
                phase=e.phase
                onDispose{e.close();if(engine===e)engine=null}
            }else onDispose{}
        }
        LaunchedEffect(engine,pager.settledPage){
            val e=engine?:return@LaunchedEffect
            val p=pager.settledPage
            if(p<scenes.size&&p!=requested){
                stopReason=""
                requested=p
                displayed=-1
                e.select(p)
                phase=e.phase
            }
        }
        LaunchedEffect(engine){
            val e=engine?:return@LaunchedEffect
            while(true){
                phase=e.phase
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
        Box(Modifier.fillMaxSize().background(Night)){
            AndroidView(factory={surface},modifier=Modifier.fillMaxSize())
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
                                when(phase){
                                    ResiliencePolicy.Phase.OFFLINE->Text("Нет соединения",color=Muted)
                                    ResiliencePolicy.Phase.STOPPED->Column(horizontalAlignment=Alignment.CenterHorizontally){
                                        Text(if(stopReason.contains("access_restricted"))"Источник недоступен" else "Не удалось загрузить видео",color=Muted)
                                        if(!stopReason.contains("access_restricted")) TextButton(onClick={engine?.select(page)}){Text("Повторить",color=Moss)}
                                    }
                                    else->CircularProgressIndicator(Modifier.size(22.dp),color=Moss,strokeWidth=1.5.dp)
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

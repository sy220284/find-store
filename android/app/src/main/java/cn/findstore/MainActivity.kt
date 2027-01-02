package cn.findstore

import android.app.*
import android.content.*
import android.content.pm.*
import android.net.Uri
import android.os.*
import android.provider.Settings
import android.view.*
import android.webkit.*
import android.widget.*
import java.io.File
import androidx.work.*

import java.util.concurrent.atomic.AtomicBoolean


class MainActivity : Activity() {
    private lateinit var browser: WebView
    private var chooser: ValueCallback<Array<Uri>>? = null
    private val working = AtomicBoolean()
    private val origin = "https://appassets.androidplatform.net/"
    private fun message(s: String) = runOnUiThread {
        Toast.makeText(this, s, Toast.LENGTH_LONG).show()
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true)
        browser = WebView(this)
        // Resize the actual WebView viewport. WebView padding does not constrain
        // fixed-position HTML or the visual viewport on edge-to-edge Android.
        val frame = FrameLayout(this)
        frame.setBackgroundColor(0xfff7f8fc.toInt())
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.setSystemBarsAppearance(
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS)
            frame.setOnApplyWindowInsetsListener { view, insets ->
                val safe = insets.getInsets(WindowInsets.Type.systemBars() or
                    WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                WindowInsets.CONSUMED
            }
        }
        frame.addView(browser, FrameLayout.LayoutParams(-1, -1))
        setContentView(frame)
        frame.requestApplyInsets()
        browser.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString += " FindAndroid/2 " + Build.SUPPORTED_ABIS.first()
        }
        browser.webChromeClient = object : WebChromeClient() {
            override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String?, result: JsPromptResult): Boolean {
                if (message == "FindStore:theme" && owned(url) && owned(view.url)) {
                    val dark = defaultValue == "dark"
                    val color = if (dark) 0xff111622.toInt() else 0xfff7f8fc.toInt()
                    frame.setBackgroundColor(color)
                    view.setBackgroundColor(color)
                    if (Build.VERSION.SDK_INT >= 30) {
                        val mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                            WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                        window.insetsController?.setSystemBarsAppearance(if (dark) 0 else mask, mask)
                    } else {
                        window.statusBarColor = color
                        window.navigationBarColor = color
                        val mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                        val flags = window.decorView.systemUiVisibility
                        window.decorView.systemUiVisibility = if (dark) flags and mask.inv() else flags or mask
                    }
                    result.confirm("ok")
                    return true
                }
                if (message == "FindStore:update" && owned(url) && owned(view.url)) {
                    val accepted = runCatching {
                        queueUpdate(org.json.JSONObject(defaultValue ?: "{}"))
                    }.isSuccess
                    result.confirm(if (accepted) "ok" else "rejected")
                    return true
                }
                if (message == "FindStore:tasks" && owned(url) && owned(view.url)) {
                    val rows = org.json.JSONObject()
                    tasks(this@MainActivity).all.forEach { (key,value) ->
                        if (key.matches(Regex("[a-f0-9]{64}"))) rows.put(key,value)
                    }
                    result.confirm(rows.toString())
                    return true
                }
                if (message=="FindStore:request" && owned(url) && owned(view.url)) {
                    val input=runCatching{org.json.JSONObject(defaultValue ?: "{}")}.getOrNull()
                    val id=input?.optString("id").orEmpty()
                    if(input==null || !id.matches(Regex("[a-f0-9-]{36}"))){result.cancel();return true}
                    result.confirm("ok")
                    Thread {
                        val data=runCatching { publicApi(applicationContext,input) }.getOrElse { org.json.JSONObject() }
                        val packet=org.json.JSONObject.quote(data.put("id",id).toString())
                        view.post {
                            if(!isDestroyed && owned(view.url))
                                view.evaluateJavascript("dispatchEvent(new CustomEvent('nativeApi',{detail:JSON.parse($packet)}))",null)
                        }
                    }.start()
                    return true
                }
                if (message != "FindStore:github") return false
                runCatching {
                    require(owned(url) && owned(view.url))
                    val request = org.json.JSONObject(defaultValue ?: "{}")
                    val value = if (request.has("value")) request.getString("value") else null
                    val saved=Vault(this@MainActivity).access(value)
                    result.confirm(if(saved.isEmpty()) "" else "@device")
                }.onFailure { result.cancel() }
                return true
            }
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                chooser?.onReceiveValue(null)
                chooser = callback
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE), 12)
                return true
            }
        }
        browser.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (!owned(request.url.toString())) return null
                val path = request.url.path.orEmpty().removePrefix("/").ifBlank { "index.html" }
                val missing = { WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null) }
                if (path.split('/').any { it == "." || it == ".." || it.isEmpty() } ||
                    !path.matches(Regex("[a-zA-Z0-9._/-]+"))) return missing()
                val mime = when (path.substringAfterLast('.')) {
                    "js" -> "application/javascript"
                    "html" -> "text/html"
                    "css" -> "text/css"
                    "json", "webmanifest" -> "application/json"
                    "svg" -> "image/svg+xml"
                    "traineddata", "bin" -> "application/octet-stream"
                    else -> return missing()
                }
                return try {
                    WebResourceResponse(mime, null, 200, "OK",
                        mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"),
                        assets.open(path))
                } catch (_: java.io.IOException) { missing() }
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (!request.isForMainFrame) return true
                if (url.scheme == "findstore" && request.hasGesture() && owned(view.url)) {
                    if (url.host == "task") command(url.getQueryParameter("key").orEmpty(),url.getQueryParameter("action").orEmpty())
                    if (url.host == "download") confirm(url.getQueryParameter("url").orEmpty(),url.getQueryParameter("digest").orEmpty())
                    return true
                }
                if (owned(url.toString())) return false
                if (url.scheme == "https") runCatching { startActivity(Intent(Intent.ACTION_VIEW, url)) }
                return true
            }
            override fun onReceivedError(view: WebView, req: WebResourceRequest, e: WebResourceError) {
                if (req.isForMainFrame) message("无法打开内置界面，请更新系统 WebView 或重新安装")
            }
        }
        browser.loadUrl(origin)
    }

    private fun owned(s: String?) = s?.startsWith(origin) == true

    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        super.onActivityResult(code,result,data)
        if(code==13){
            val key=pendingInstall
            pendingInstall=null
            if(key!=null&&packageManager.canRequestPackageInstalls())command(key,"install")
        }
        if(code == 12) {
            val uri = data?.data
            chooser?.onReceiveValue(if (result == RESULT_OK && uri?.scheme == "content") arrayOf(uri) else null)
            chooser = null
        }
    }

    private fun queueUpdate(data: org.json.JSONObject) {
        val url = data.getString("url")
        val version = updateApk.matchEntire(url)?.groupValues?.get(1) ?: error("更新地址不匹配")
        val current = packageManager.getPackageInfo(packageName, 0)
        val installed = requireNotNull(current.versionName).split(".").map { it.toInt() }
        val next = version.split(".").map { it.toInt() }
        require(next[0] > installed[0] || next[0] == installed[0] && next[1] > installed[1])
        val digest = data.getString("digest")
        require(digest.matches(Regex("sha256:[a-f0-9]{64}")))
        val size = data.getLong("size")
        require(size in 1L..1_500_000_000L)
        val key = digest.substringAfter(":")
        val store = tasks(this)
        if (store.contains(key)) {
            require(store.getString("$key.url", null) == url)
            return
        }
        store.edit().putString("$key.url", url).putLong("$key.size", size).apply()
        command(key, "resume")
    }

    private fun confirm(url: String, digest: String) {
        val pattern = Regex("""https://github\.com/[\w.-]+/[\w.-]+/releases/download/[\w%+.-]+/[\w%+.-]+\.apk""", RegexOption.IGNORE_CASE)
        if (!pattern.matches(url) || !digest.matches(Regex("sha256:[a-f0-9]{64}"))) {
            message("无法核对发布地址或校验值，请使用官方入口"); return
        }
        AlertDialog.Builder(this).setTitle("从 GitHub 下载并校验？")
            .setMessage(Uri.decode(url) + "\n\n请确认项目和发布者。校验通过后仍需系统确认安装。")
            .setNegativeButton("取消",null).setPositiveButton("继续") { _,_ ->
                val key=digest.substringAfter(":")
                val store=tasks(this)
                val status=store.getString(key,"").orEmpty()
                if(status.startsWith("下载中") || status in setOf("排队中","等待重试","正在校验","待安装")) {
                    message("任务已存在，请在下载记录中查看")
                    return@setPositiveButton
                }
                store.edit().putString("$key.url",url).apply()
                command(key,"resume")
                if(owned(browser.url)) browser.evaluateJavascript("dispatchEvent(new CustomEvent('downloadAccepted',{detail:'$key'}))",null)
                message("已加入下载中心，校验后可在下载记录中安装")
            }.show()
    }

    private fun command(key:String, action:String) {
        if(!key.matches(Regex("[a-f0-9]{64}")))return
        val store=tasks(this)
        val url=store.getString("$key.url",null)?:return
        val work=WorkManager.getInstance(this)
        when(action){
            "pause","cancel" -> {
                store.edit().remove("$key.work").putString(key,if(action=="pause")"已暂停" else "已取消").apply()
                work.cancelUniqueWork(key)
                if(action=="cancel")local(this,key).delete()
            }
            "resume" -> {
                val job=OneTimeWorkRequest.Builder(Transfer::class.java)
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .setInputData(Data.Builder().putString("url",url).putString("key",key).build()).build()
                store.edit().putString("$key.work",job.id.toString()).putString(key,"排队中").apply()
                work.enqueueUniqueWork(key,ExistingWorkPolicy.REPLACE,job)
            }
            "install" -> {
                if(store.getString(key,null) !in setOf("待安装","安装已取消","安装失败"))return
                if(!packageManager.canRequestPackageInstalls()){
                    pendingInstall=key
                    startActivityForResult(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:$packageName")),13)
                    return
                }
                if(working.compareAndSet(false,true)) Thread {
                    val f=local(this,key)
                    try {
                        if (!f.isFile || checksum(f)!=key) {
                            store.edit().putString(key,"校验失败 · 请重新下载").apply()
                            runCatching { f.delete() }
                            message("文件校验失败，请重新下载")
                        } else {
                            store.edit().putString(key,"正在安装").apply()
                            install(f,key)
                        }
                    }catch(e:Exception){
                        store.edit().putString(key,"安装验证失败："+(e.message ?: "请核对安装包")).apply()
                        message("未安装："+e.message)
                    }
                    finally{working.set(false)}
                }.start()
            }
        }
    }
    private var pendingInstall:String?=null
    private fun install(f: File,key:String) {
        val info=packageManager.getPackageArchiveInfo(f.path,PackageManager.GET_SIGNING_CERTIFICATES) ?: error("不是有效 APK")
        val source=tasks(this).getString("$key.url",null) ?: error("缺少来源")
        if(source.startsWith("https://github.com/sy220284/find-store/releases/download/",true)) {
            require(info.packageName==packageName && validUpdate(this,f,source)) { "更新包与当前应用不匹配" }
        }
        val current=try { packageManager.getPackageInfo(info.packageName,PackageManager.GET_SIGNING_CERTIFICATES) }
            catch (_: PackageManager.NameNotFoundException) { null }
        if(current!=null) {
            require(info.longVersionCode>=current.longVersionCode) { "不允许降级" }
            val signers=current.signingInfo?.apkContentsSigners?.toSet()
            require(!signers.isNullOrEmpty() && signers==info.signingInfo?.apkContentsSigners?.toSet()) { "签名变更，请核实发布者" }
        }
        val installer=packageManager.packageInstaller
        val id=installer.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(info.packageName)
            if(Build.VERSION.SDK_INT>=31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
        })
        try {
            installer.openSession(id).use { session ->
                session.openWrite("base.apk",0,f.length()).use { output ->
                    f.inputStream().use { it.copyTo(output) }
                    session.fsync(output)
                }
                val flags=PendingIntent.FLAG_UPDATE_CURRENT or (if(Build.VERSION.SDK_INT>=31) PendingIntent.FLAG_MUTABLE else 0)
                session.commit(PendingIntent.getBroadcast(this,id,Intent(this,InstallResult::class.java).putExtra("key",key),flags).intentSender)
            }
        } catch(e: Exception) { installer.abandonSession(id); throw e }
    }
    override fun onBackPressed() { if(browser.canGoBack()) browser.goBack() else super.onBackPressed() }
    override fun onDestroy() { browser.destroy(); super.onDestroy() }
}

class InstallResult : BroadcastReceiver() {
    override fun onReceive(context: Context,intent: Intent) {
        when(intent.getIntExtra(PackageInstaller.EXTRA_STATUS,-1)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)?.let {
                context.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            PackageInstaller.STATUS_SUCCESS -> {
                val key=intent.getStringExtra("key")?:return
                if(key.matches(Regex("[a-f0-9]{64}"))){
                    local(context,key).delete()
                    tasks(context).edit().putString(key,"安装完成").apply()
                }
                Toast.makeText(context,"安装完成",Toast.LENGTH_LONG).show()
            }
            else -> {
                val key=intent.getStringExtra("key")?:return
                val cancelled=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,-1)==PackageInstaller.STATUS_FAILURE_ABORTED
                val label=if(cancelled)"安装已取消" else "安装失败"
                if(key.matches(Regex("[a-f0-9]{64}")))tasks(context).edit().putString(key,label).apply()
                Toast.makeText(context,label+"，可在下载记录中重试",Toast.LENGTH_LONG).show()
            }
        }
    }
}

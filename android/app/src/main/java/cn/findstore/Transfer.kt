package cn.findstore

import android.content.Context
import android.content.pm.PackageManager
import androidx.work.*
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

internal val updateApk = Regex("""https://github\.com/sy220284/find-store/releases/download/v([1-9]\d{0,5}\.\d)/FindStore-\1-Android\.apk""")

internal fun validUpdate(ctx: Context, file: File, url: String): Boolean {
    val version = updateApk.matchEntire(url)?.groupValues?.get(1) ?: return false
    val pm = ctx.packageManager
    val flags = PackageManager.GET_SIGNING_CERTIFICATES
    val current = pm.getPackageInfo(ctx.packageName, flags)
    val next = pm.getPackageArchiveInfo(file.path, flags) ?: return false
    val signers = current.signingInfo?.apkContentsSigners?.toSet()
    return next.packageName == ctx.packageName && next.versionName == version &&
        next.longVersionCode > current.longVersionCode && !signers.isNullOrEmpty() &&
        next.signingInfo?.apkContentsSigners?.toSet() == signers
}

internal fun tasks(ctx: Context) = ctx.getSharedPreferences("transfers",Context.MODE_PRIVATE)
internal fun local(ctx: Context,key:String) = File(ctx.noBackupFilesDir,"$key.apk")
internal fun checksum(file:File):String {
    val hash=MessageDigest.getInstance("SHA-256")
    file.inputStream().use { stream ->
        val buf=ByteArray(65536)
        while(true) {
            val n=stream.read(buf)
            if(n<0) break
            hash.update(buf,0,n)
        }
    }
    return hash.digest().joinToString(""){"%02x".format(it)}
}

class Transfer(ctx:Context, p:WorkerParameters):Worker(ctx,p) {
    private val key=inputData.getString("key")!!
    private val store=tasks(applicationContext)
    private val target=local(applicationContext,key)
    private val expected = store.getLong("$key.size", 0L)
    private fun status(label:String) {
        if(!isStopped && store.getString("$key.work",null)==id.toString())
            store.edit().putString(key,label).apply()
    }
    override fun doWork():Result {
        if(!key.matches(Regex("[a-f0-9]{64}")))return Result.failure()
        return try {
            status("下载中")
            transfer(inputData.getString("url")!!)
            if(isStopped)return Result.failure()
            status("正在校验")
            val url = inputData.getString("url")!!
            if ((expected > 0 && target.length() != expected) || checksum(target) != key ||
                (updateApk.matches(url) && !validUpdate(applicationContext, target, url))) {
                target.delete()
                status("校验失败")
                return Result.failure()
            }
            status("待安装")
            Result.success()
        } catch (e:Exception) {
            if(isStopped)return Result.failure()
            if(runAttemptCount<2 && e is java.io.IOException){
                status("等待重试")
                Result.retry()
            }else{
                status("下载失败")
                Result.failure()
            }
        }
    }
    private fun transfer(url:String) {
        var source=URL(url)
        repeat(5){
            require(source.protocol=="https" && source.host in setOf("github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"))
            val c=source.openConnection() as HttpsURLConnection
            try{
                c.instanceFollowRedirects=false
                c.connectTimeout=20000
                c.readTimeout=45000
                val offset=target.length()
                if(offset>0)c.setRequestProperty("Range","bytes=$offset-")
                val code=c.responseCode
                if(code in 300..399){source=URL(source,c.getHeaderField("Location"));return@repeat}
                if(code==416&&offset>0){if(checksum(target)==key)return;target.delete();return@repeat}
                val append=code==206 && c.getHeaderField("Content-Range")?.startsWith("bytes $offset-")==true
                require(code==200||append)
                var size=if(append)offset else 0L
                val total=if(c.contentLengthLong>0) size+c.contentLengthLong else 0L
                require(expected == 0L || total == 0L || total == expected)
                var last=System.nanoTime()
                var mark=size
                if(isStopped)return
                c.inputStream.use { input ->
                    FileOutputStream(target,append).use { out ->
                        val buf=ByteArray(65536)
                        while(!isStopped){
                            val n=input.read(buf)
                            if(n<0 || isStopped)break
                            size+=n
                            require(size<=1_500_000_000 && (expected == 0L || size <= expected))
                            out.write(buf,0,n)
                            val now=System.nanoTime()
                            if(now-last>=800000000L){
                                val progress=if(total>0) "${size*100/total}%" else "${size/1048576} MB"
                                val speed=(size-mark)*1000000000/(now-last)
                                val eta=if(total>size && speed>0) " · 约 ${(total-size)/speed+1} 秒" else ""
                                val amount=if(total>0) " · ${size/1048576}/${total/1048576} MB" else ""
                                status("下载中 $progress$amount · ${speed/1024} KB/s$eta")
                                mark=size
                                last=now
                            }
                        }
                    }
                }
                if(!isStopped && total>0 && size!=total)throw java.io.IOException("下载大小不符")
                return
            }finally{c.disconnect()}
        }
        error("下载重定向过多")
    }
}

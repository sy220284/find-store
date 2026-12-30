package cn.findstore

import android.content.Context
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

// The renderer supplies a relative, read-only API path. Never send a stored
// credential to an asset, external origin or HTTP redirect.
internal fun publicApi(context: Context, input: JSONObject): JSONObject {
    val path=input.getString("path")
    val route=Regex("""/(?:user|rate_limit|repos/[\w.-]+/[\w.-]+(?:/(?:readme|releases/latest|issues))?|search/repositories|users/[\w-]+/starred)(?:\?[^#\s\\]*)?""")
    require(path.length<=4096 && route.matches(path) && path.substringBefore('?').split('/').none { it=="." || it==".." })
    val c=URL("https://api.github.com$path").openConnection() as HttpsURLConnection
    try {
        c.instanceFollowRedirects=false
        c.useCaches=false
        c.readTimeout=15000
        c.connectTimeout=10000
        val key=Vault(context).access(null)
        require(key.isNotEmpty())
        c.setRequestProperty("Authorization","Bearer $key")
        c.setRequestProperty("Accept","application/vnd.github+json")
        c.setRequestProperty("User-Agent","FindStore-Android")
        for(name in listOf("If-None-Match","If-Modified-Since")) {
            val v=input.getJSONObject("headers").optString(name)
            if(v.isNotEmpty() && v.length<512 && v.all{it.code in 32..126}) c.setRequestProperty(name,v)
        }
        val code=c.responseCode
        val headers=JSONObject()
        for(name in listOf("ETag","Last-Modified","Retry-After","X-RateLimit-Reset","X-RateLimit-Limit","X-RateLimit-Remaining"))
            c.getHeaderField(name)?.let { headers.put(name,it) }
        val body=if(code==200) c.inputStream.bufferedReader().use { stream ->
            val chars=CharArray(8192)
            val out=StringBuilder()
            while(true){
                val n=stream.read(chars)
                if(n<0)break
                require(out.length+n<=5000000)
                out.append(chars,0,n)
            }
            out.toString()
        } else ""
        return JSONObject().put("status",code).put("headers",headers).put("body",body)
    } finally { c.disconnect() }
}

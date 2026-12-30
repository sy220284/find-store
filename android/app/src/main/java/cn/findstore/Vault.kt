package cn.findstore

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class Vault(context: Context) {
    private val prefs = context.getSharedPreferences("github", Context.MODE_PRIVATE)
    private val alias = "FindStore.PAT"
    fun access(value: String?): String {
        if (value == "") {
            check(prefs.edit().clear().commit())
            return ""
        }
        val saved = prefs.getString("cipher", null)
        if (value == null && saved == null) return ""
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val key = store.getKey(alias, null) as? SecretKey ?:
            KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
                init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
                generateKey()
            }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        if (value == null) {
            val blob = Base64.decode(saved!!, Base64.NO_WRAP)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, blob, 0, 12))
            return String(cipher.doFinal(blob,12,blob.size-12), Charsets.UTF_8)
        }
        require(value.length <= 256)
        cipher.init(Cipher.ENCRYPT_MODE, key)
        val blob = cipher.iv + cipher.doFinal(value.toByteArray())
        check(prefs.edit().putString("cipher", Base64.encodeToString(blob, Base64.NO_WRAP)).commit())
        return ""
    }
}

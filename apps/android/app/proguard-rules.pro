# 스마트인터컴 — 릴리스 R8/ProGuard
-keep class io.socket.** { *; }
-keep class org.webrtc.** { *; }
-keep class com.anyplan.intercom.model.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.json.**
# EncryptedSharedPreferences / Tink (compile-only 어노테이션)
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
-keep class com.google.crypto.tink.** { *; }
-dontwarn com.google.api.client.http.**
-dontwarn com.google.api.client.http.javanet.**
-dontwarn org.joda.time.Instant

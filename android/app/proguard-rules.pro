# Keep serialization & OkHttp DTOs intact when R8 minifies release builds
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** { *** Companion; }
-keepclasseswithmembers class kotlinx.serialization.json.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class com.hishab.expense.data.remote.**$$serializer { *; }
-keepclassmembers class com.hishab.expense.data.remote.** { *** Companion; }
-keepclasseswithmembers class com.hishab.expense.data.remote.** { kotlinx.serialization.KSerializer serializer(...); }

# Optional compile-time ErrorProne annotations referenced by Tink inside security-crypto
-dontwarn com.google.errorprone.annotations.**


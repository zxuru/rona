# El nucleo nativo (Rust) resuelve por nombre la actividad y el gestor de
# plugins con JNI. Sin estas reglas, R8 los renombra en release y la app cae
# al arrancar con NoSuchMethodError en MainActivity.getPluginManager().
-keep class io.github.zxuru.rona.MainActivity { *; }
-keep class io.github.zxuru.rona.TauriActivity { *; }
-keep class io.github.zxuru.rona.WryActivity { *; }
-keep class app.tauri.** { *; }

# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
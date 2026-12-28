# Keep JavascriptInterface methods
-keepclassmembers class org.patternstudio.app.MainActivity$AndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}

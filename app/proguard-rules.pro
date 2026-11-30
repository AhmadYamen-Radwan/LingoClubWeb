# Preserve WebView JavaScript bridge / Activity classes
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

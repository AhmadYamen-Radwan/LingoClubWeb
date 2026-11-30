import org.gradle.api.tasks.Sync

plugins {
    id("com.android.application")
}

val generatedWebAssetsDir = layout.buildDirectory.dir("generated/webAssets")

val syncWebDistAssets = tasks.register<Sync>("syncWebDistAssets") {
    val distDir = rootProject.file("dist")
    if (distDir.exists()) {
        from(distDir)
    }
    into(generatedWebAssetsDir.map { it.dir("www") })
}

android {
    namespace = "com.aistudio.lingoclub.qrvxmk"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.aistudio.lingoclub.qrvxmk"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        create("debugConfig") {
            storeFile = file("${rootDir}/debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debugConfig")
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    sourceSets {
        getByName("main") {
            assets.directories.add("build/generated/webAssets")
        }
    }
}

tasks.named("preBuild").configure {
    dependsOn(syncWebDistAssets)
}

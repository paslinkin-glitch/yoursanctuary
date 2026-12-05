import groovy.json.JsonSlurper
import java.net.URI
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
val ysVersionCode = providers.gradleProperty("ys.versionCode").orNull?.toIntOrNull() ?: 8
val ysVersionName = providers.gradleProperty("ys.versionName").orNull?.takeIf { it.isNotBlank() } ?: "0.1.7"
require(ysVersionCode > 0) { "ys.versionCode must be positive" }
android {
    namespace = "ru.yoursanctuary.android"
    compileSdk = 35
    defaultConfig {
        applicationId = "ru.yoursanctuary.android"
        minSdk = 26
        targetSdk = 35
        versionCode = ysVersionCode
        versionName = ysVersionName
    }
    signingConfigs {
        val keystorePath = System.getenv("YS_KEYSTORE_FILE")
        if (!keystorePath.isNullOrBlank()) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("YS_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("YS_KEY_ALIAS")
                keyPassword = System.getenv("YS_KEY_PASSWORD")
                storeType = System.getenv("YS_KEYSTORE_TYPE") ?: "PKCS12"
            }
        }
    }
    buildTypes {
        debug { applicationIdSuffix = ".dev"; versionNameSuffix = "-internal" }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].java.srcDir("../../android-prototype/src")
}
dependencies {
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation(platform("androidx.compose:compose-bom:2025.02.00"))
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.media3:media3-exoplayer:1.8.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
val verifyReleaseCatalog by tasks.registering {
    doLast {
        val data = JsonSlurper().parse(file("src/main/assets/catalog.json")) as Map<*, *>
        val entries = data["clips"] as List<*>
        val approved = entries.filterIsInstance<Map<*, *>>().filter { it["releaseApproved"] == true }
        check(approved.size >= 90 && (approved.map { it["id"] }.toSet().size == approved.size && approved.map { it["playbackUrl"] }.toSet().size == approved.size)) {
            "Release blocked: require 90 unique, fully approved clips."
        }
        for (entry in approved) {
            check(listOf("licenseVerified","technicalVerified","artVerified","thirdPartyRightsVerified","distributionVerified").all { entry[it] == true }) {
                "Release blocked: unverified catalog entry."
            }
            check(listOf("id","title","author","sourcePage","license","licenseUrl","verifiedAt","playbackUrl","approvalReference").all { (entry[it] as? String)?.isNotBlank() == true })
            check(listOf("sourcePage","licenseUrl","playbackUrl").all { key ->
                val uri = URI(entry[key] as String)
                uri.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null && uri.fragment == null
            })
            check(entry["playbackUrl"] != entry["sourcePage"]) { "Release blocked: page is not a media URL." }
            check(entry["width"] == 1080 && entry["height"] == 1920 &&
                (entry["durationSeconds"] as? Number)?.toDouble()?.let { it in 8.0..30.0 } == true &&
                entry["mime"] in setOf("video/mp4","video/webm") &&
                entry["stage"] in setOf("SHADOW","ELEMENT","STILLNESS","HORIZON"))
        }
        check(approved.groupingBy { it["stage"] }.eachCount().let {
            (it["SHADOW"] ?: 0) >= 25 && (it["ELEMENT"] ?: 0) >= 25 &&
            (it["STILLNESS"] ?: 0) >= 20 && (it["HORIZON"] ?: 0) >= 20
        }) { "Release blocked: incomplete thematic catalog." }
    }
}
tasks.matching { it.name == "preReleaseBuild" }.configureEach { dependsOn(verifyReleaseCatalog) }

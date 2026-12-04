import groovy.json.JsonSlurper
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
android {
    namespace = "ru.yoursanctuary.android"
    compileSdk = 35
    defaultConfig {
        applicationId = "ru.yoursanctuary.android"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }
    buildTypes { debug { applicationIdSuffix = ".dev"; versionNameSuffix = "-internal" } }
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
}
val verifyReleaseCatalog by tasks.registering {
    doLast {
        val data = JsonSlurper().parse(file("src/main/assets/catalog.json")) as Map<*, *>
        val entries = data["clips"] as List<*>
        val approved = entries.filterIsInstance<Map<*, *>>().filter { it["releaseApproved"] == true }
        check(approved.size >= 90 && (approved.map { it["id"] }.toSet().size == approved.size)) {
            "Release blocked: require 90 unique, fully approved clips."
        }
        for (entry in approved) {
            check(listOf("licenseVerified","technicalVerified","artVerified","thirdPartyRightsVerified","distributionVerified").all { entry[it] == true }) {
                "Release blocked: unverified catalog entry."
            }
            check(listOf("author","sourcePage","licenseUrl","verifiedAt","playbackUrl","approvalReference").all { (entry[it] as? String)?.isNotBlank() == true })
        }
        check(approved.groupingBy { it["stage"] }.eachCount().let {
            (it["SHADOW"] ?: 0) >= 25 && (it["ELEMENT"] ?: 0) >= 25 &&
            (it["STILLNESS"] ?: 0) >= 20 && (it["HORIZON"] ?: 0) >= 20
        }) { "Release blocked: incomplete thematic catalog." }
    }
}
tasks.matching { it.name == "preReleaseBuild" }.configureEach { dependsOn(verifyReleaseCatalog) }

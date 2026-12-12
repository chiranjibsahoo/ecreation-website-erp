$ErrorActionPreference = "Stop"

$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$buildTools = "$sdk\build-tools\34.0.0"
$androidJar = "$sdk\platforms\android-34\android.jar"
$jdkBin = "C:\Java\jdk-21.0.13+9\bin"
$env:PATH = "$jdkBin;$env:PATH"
$env:JAVA_HOME = "C:\Java\jdk-21.0.13+9"

$appDir = "android-messenger-app"
$buildDir = "$appDir\build"
$outDir = "public\downloads"

if (Test-Path $buildDir) { Remove-Item -Recurse -Force $buildDir }
New-Item -ItemType Directory -Force -Path "$buildDir\res_compiled", "$buildDir\gen", "$buildDir\classes", "$buildDir\dex", $outDir | Out-Null

Write-Host "[1/6] Compiling Messenger Android resources..."
& "$buildTools\aapt2.exe" compile --dir "$appDir\res" -o "$buildDir\res_compiled\resources.zip"

Write-Host "[2/6] Linking resources and manifest..."
& "$buildTools\aapt2.exe" link `
  -o "$buildDir\app-unaligned.apk" `
  -I $androidJar `
  --manifest "$appDir\AndroidManifest.xml" `
  --java "$buildDir\gen" `
  "$buildDir\res_compiled\resources.zip"

Write-Host "[3/6] Compiling Java sources..."
$javaFiles = @(
  "$appDir\src\in\ecreation\messenger\MainActivity.java",
  "$appDir\src\in\ecreation\messenger\UsageTracker.java",
  "$appDir\src\in\ecreation\messenger\BackgroundSyncService.java",
  "$appDir\src\in\ecreation\messenger\BootReceiver.java",
  "$appDir\src\in\ecreation\messenger\SyncAlarmReceiver.java",
  "$buildDir\gen\in\ecreation\messenger\R.java"
)
& "$jdkBin\javac.exe" --release 8 -classpath $androidJar -d "$buildDir\classes" @javaFiles

Write-Host "[4/6] Converting bytecode to DEX..."
$classFiles = Get-ChildItem -Path "$buildDir\classes" -Recurse -Filter "*.class" | ForEach-Object { $_.FullName }
& "$buildTools\d8.bat" --min-api 24 --lib $androidJar --output "$buildDir\dex" @classFiles

Write-Host "[5/6] Packaging & zipaligning APK..."
Copy-Item "$buildDir\dex\classes.dex" "$buildDir\classes.dex" -Force
Push-Location $buildDir
& "$jdkBin\jar.exe" -uf "app-unaligned.apk" "classes.dex"
Pop-Location
& "$buildTools\zipalign.exe" -f -p 4 "$buildDir\app-unaligned.apk" "$buildDir\app-aligned.apk"

Write-Host "[6/6] Signing Messenger APK..."
$keystore = "$appDir\ecreation-messenger.keystore"
if (-not (Test-Path $keystore)) {
  & "$jdkBin\keytool.exe" -genkeypair -v `
    -keystore $keystore `
    -alias ecreation_messenger `
    -keyalg RSA `
    -keysize 2048 `
    -validity 10000 `
    -storepass "SecureComm2026!" `
    -keypass "SecureComm2026!" `
    -dname "CN=Ecreation SecureComm, OU=Security, O=Ecreation IT Solution, L=Noida, ST=UP, C=IN"
}

$finalApk = "$outDir\ecreation-messenger.apk"
& "$buildTools\apksigner.bat" sign `
  --ks $keystore `
  --ks-key-alias ecreation_messenger `
  --ks-pass "pass:SecureComm2026!" `
  --key-pass "pass:SecureComm2026!" `
  --out $finalApk `
  "$buildDir\app-aligned.apk"

& "$buildTools\apksigner.bat" verify --verbose $finalApk
$info = Get-Item $finalApk
Write-Host "SUCCESS! Signed Messenger APK built at $($info.FullName) ($([math]::Round($info.Length / 1KB, 1)) KB)"

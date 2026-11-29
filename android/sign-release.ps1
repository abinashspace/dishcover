# Signs the release bundle. Creates the upload key the first time.
# Build first (bundleRelease). The password is typed by you and is never saved.
$ErrorActionPreference = 'Stop'
$key = "$HOME\keys\dishcover-upload.jks"
$in = "$PSScriptRoot\app\build\outputs\bundle\release\app-release.aab"
$ver = [regex]::Match((Get-Content "$PSScriptRoot\app\build.gradle" -Raw), 'versionName "([^"]+)"').Groups[1].Value
$outDir = "$HOME\Downloads\Dishcover-PlayStore"
$out = "$outDir\dishcover-$ver.aab"
if (-not (Test-Path $in)) { throw "No bundle found. Build it first." }
New-Item -ItemType Directory -Force "$HOME\keys", $outDir | Out-Null

function Read-Plain($prompt) {
    $s = Read-Host $prompt -AsSecureString
    (New-Object System.Net.NetworkCredential('', $s)).Password
}

$new = -not (Test-Path $key)
$pass = Read-Plain $(if ($new) { 'Set a new key password (6+ characters)' } else { 'Key password' })
if ($new) {
    if ($pass.Length -lt 6) { throw 'Password must be at least 6 characters.' }
    if ($pass -cne (Read-Plain 'Type it again')) { throw 'Passwords do not match.' }
}

try {
    $env:DC_PASS = $pass
    if ($new) {
        & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $key -alias dishcover -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Dishcover' -storepass:env DC_PASS
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the key.' }
    }
    & "$env:JAVA_HOME\bin\jarsigner.exe" -keystore $key -storepass:env DC_PASS -signedjar $out $in dishcover
    if ($LASTEXITCODE -ne 0) { throw 'Signing failed. Check the password.' }
} finally {
    Remove-Item Env:DC_PASS -ErrorAction SilentlyContinue
    $pass = $null
}

Write-Host "`nDONE. Upload this file: $out"
Write-Host "Back up this key and remember its password: $key"

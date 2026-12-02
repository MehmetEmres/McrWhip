@echo off
setlocal EnableExtensions
chcp 65001 >nul
title McrWhip - Otomatik Kurulum
color 0C

cd /d "%~dp0"
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

echo.
echo  ========================================================
echo     McrWhip - Otomatik Kurulum Sihirbazi
echo     Kirbacla, kisayolla: Devam et!
echo  ========================================================
echo.

:: ── 1. Node.js Kontrolu (yoksa winget ile otomatik kur) ─────────────────────
where node >nul 2>&1
if errorlevel 1 (
    echo  [1/4] Node.js bulunamadi. Otomatik indiriliyor ve kuruluyor...
    where winget >nul 2>&1
    if errorlevel 1 (
        echo  [HATA] Node.js ve winget bulunamadi!
        echo  Lutfen once https://nodejs.org adresinden Node.js LTS kurun ve tekrar deneyin.
        pause
        exit /b 1
    )
    winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    set "PATH=%PATH%;%ProgramFiles%\nodejs;%APPDATA%\npm"
    where node >nul 2>&1
    if errorlevel 1 (
        echo.
        echo  [BILGI] Node.js kuruldu ancak pencerenin yeniden acilmasi gerekiyor.
        echo  Lutfen bu pencereyi kapatip Kurulum.bat dosyasina tekrar cift tiklayin.
        pause
        exit /b 0
    )
)

for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo  [1/4] Node.js hazir (%NODE_VER%).

:: ── 2. Paketlerin Indirilmesi (npm install) ─────────────────────────────────
echo  [2/4] Gerekli paketler indiriliyor (biraz surebilir, lutfen bekleyin)...
call npm install --no-fund --no-audit
if errorlevel 1 (
    echo  [UYARI] npm install tekrar deneniyor...
    call npm install --no-fund --no-audit
)

:: ── 3. Electron Binary Dogrulamasi ve Onarimi (Node 24 uyumlulugu dahil) ────
set "ELECTRON_EXE=%APP_DIR%\node_modules\electron\dist\electron.exe"
if not exist "%ELECTRON_EXE%" (
    echo  [3/4] Electron motoru hazirlaniyor...
    node "%APP_DIR%\node_modules\electron\install.js" >nul 2>&1
)

if not exist "%ELECTRON_EXE%" (
    echo  [3/4] Electron arsivi cikartiliyor...
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$ErrorActionPreference = 'Stop';" ^
      "$appDir = $env:APP_DIR;" ^
      "$distDir = Join-Path $appDir 'node_modules\electron\dist';" ^
      "if (Test-Path $distDir) { Remove-Item -Recurse -Force $distDir };" ^
      "New-Item -ItemType Directory -Force -Path $distDir | Out-Null;" ^
      "$cacheRoot = Join-Path $env:LOCALAPPDATA 'electron\Cache';" ^
      "$zip = $null;" ^
      "if (Test-Path $cacheRoot) {" ^
      "  $zip = Get-ChildItem -Path $cacheRoot -Recurse -Filter 'electron-v*-win32-*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1;" ^
      "}" ^
      "if (-not $zip) {" ^
      "  $pkg = Get-Content (Join-Path $appDir 'node_modules\electron\package.json') -Raw | ConvertFrom-Json;" ^
      "  $ver = $pkg.version;" ^
      "  $arch = if ([Environment]::Is64BitOperatingSystem) { 'x64' } else { 'ia32' };" ^
      "  $url = \"https://github.com/electron/electron/releases/download/v$ver/electron-v$ver-win32-$arch.zip\";" ^
      "  $tmpZip = Join-Path $env:TEMP \"electron-v$ver.zip\";" ^
      "  Write-Host \"        Indiriliyor: $url\";" ^
      "  Invoke-WebRequest -Uri $url -OutFile $tmpZip -UseBasicParsing;" ^
      "  & tar.exe -xf $tmpZip -C $distDir;" ^
      "  Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue;" ^
      "} else {" ^
      "  & tar.exe -xf $zip.FullName -C $distDir;" ^
      "}" ^
      "[IO.File]::WriteAllText((Join-Path $appDir 'node_modules\electron\path.txt'), 'electron.exe');"
)

if not exist "%ELECTRON_EXE%" (
    echo.
    echo  [HATA] Electron kurulamadi! Internet baglantinizi kontrol edip tekrar deneyin.
    pause
    exit /b 1
)
echo  [3/4] Electron motoru hazir.

:: ── 4. Masaustu ve Baslat Menusu Kisayolu Olusturma ─────────────────────────
echo  [4/4] Masaustune McrWhip uygulamasi ekleniyor...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$appDir = $env:APP_DIR;" ^
  "$exe = Join-Path $appDir 'node_modules\electron\dist\electron.exe';" ^
  "$ico = Join-Path $appDir 'icon\icon.ico';" ^
  "$wsh = New-Object -ComObject WScript.Shell;" ^
  "$targets = @(" ^
  "  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'McrWhip.lnk')," ^
  "  (Join-Path ([Environment]::GetFolderPath('Programs')) 'McrWhip.lnk')" ^
  ");" ^
  "foreach ($lnkPath in $targets) {" ^
  "  $sc = $wsh.CreateShortcut($lnkPath);" ^
  "  $sc.TargetPath = $exe;" ^
  "  $sc.Arguments = '\"' + $appDir + '\"';" ^
  "  $sc.WorkingDirectory = $appDir;" ^
  "  $sc.IconLocation = $ico + ',0';" ^
  "  $sc.Description = 'McrWhip - Kirbacla, kisayolla: Devam et!';" ^
  "  $sc.WindowStyle = 1;" ^
  "  $sc.Save();" ^
  "}"

if errorlevel 1 (
    echo  [UYARI] Kisayol olusturulurken bir sorun olustu.
) else (
    echo  [OK] Masaustu ve Baslat Menusu kisayolu olusturuldu!
)

:: ── Uygulamayi Baslat ───────────────────────────────────────────────────────
echo.
echo  ========================================================
echo     KURULUM TAMAMLANDI!
echo     - Masaustune "McrWhip" eklendi.
echo     - McrWhip simdi baslatiliyor...
echo  ========================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$exe = $env:ELECTRON_EXE;" ^
  "$appDir = $env:APP_DIR;" ^
  "Start-Process -FilePath $exe -ArgumentList ('\"' + $appDir + '\"'), '--settings' -WorkingDirectory $appDir"

ping -n 3 127.0.0.1 >nul
exit /b 0

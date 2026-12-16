# Builds LibRaw's two command line tools for Windows (one file each, no extra DLL); the result goes into studio-bin/libraw.
$ErrorActionPreference = 'Stop'
$out = "$PWD\out"; $work = "$PWD\work"; New-Item -ItemType Directory -Force $out, $work | Out-Null
Invoke-WebRequest https://github.com/LibRaw/LibRaw/archive/refs/tags/0.22.3.zip -OutFile "$work\src.zip"
if ((Get-FileHash "$work\src.zip").Hash -ne 'EA2F0DF6FF1CE7FD4D9A21780385A8BA4B195C95173FCEBE7E543D5AD7C0DB5E') { throw 'LibRaw source differs' }
Expand-Archive "$work\src.zip" $work
python "$PSScriptRoot\libraw-canon.py" "$work\LibRaw-0.22.3"; if ($LASTEXITCODE) { throw 'patch failed' }
Set-Location "$work\LibRaw-0.22.3"; New-Item -ItemType Directory obj | Out-Null
$src = Get-ChildItem src -Recurse -Filter *.cpp | Where-Object Name -notlike '*_ph.cpp'
$vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -property installationPath
$flags = '/nologo /O2 /MT /MP /EHsc /std:c++17 /w /DWIN32 /DLIBRAW_NODLL /D_CRT_SECURE_NO_WARNINGS /I.'
"$flags /c /Foobj\ $(($src | ForEach-Object { '"' + $_.FullName + '"' }) -join ' ')" | Set-Content all.rsp -Encoding ascii
$tools = 'dcraw_emu', 'simple_dcraw' | ForEach-Object { "cl $flags samples\$_.cpp obj\*.obj /Fosamples\ /Fe$out\$_.exe ws2_32.lib || exit /b 1" }
@('@echo off', "call ""$vs\VC\Auxiliary\Build\vcvars64.bat"" || exit /b 1", 'cl @all.rsp || exit /b 1') + $tools | Set-Content build.cmd -Encoding ascii
cmd /c build.cmd; if ($LASTEXITCODE) { throw 'build failed' }
Get-ChildItem $out

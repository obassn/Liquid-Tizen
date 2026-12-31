param(
    [Parameter(Mandatory=$true)][string]$Profile,
    [string]$Tizen="tizen"
)
$ErrorActionPreference="Stop"
Push-Location $PSScriptRoot
try {
    $base="bin"
    dotnet build CleanNative.csproj -c Release
    if ($LASTEXITCODE) {throw "NUI compilation failed"}
    $output=(New-Item -Type Directory -Force -Path "$base/signed").FullName
    $file="ClnNui0001-0.1.1.tpk"
    $source=(Resolve-Path "$base/Release/tizen50/$file").Path
    & $Tizen package -t tpk -s $Profile -o $output -- $source
    if ($LASTEXITCODE) {throw "Check the Tizen security profile and certificate validity"}
    $result=Join-Path $output $file
    if ((Get-FileHash $result).Hash -eq (Get-FileHash $source).Hash) {throw "Unsigned profile change"}
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip=[IO.Compression.ZipFile]::OpenRead($result)
    try {
        foreach ($entry in @("author-signature.xml","signature1.xml","bin/CleanNative.dll","bin/Newtonsoft.Json.dll","bin/BouncyCastle.Cryptography.dll","res/default.jpg","res/news-sources.json","shared/res/bench.png","tizen-manifest.xml","CleanNative.deps.json")) {
            if (!$zip.GetEntry($entry)) { throw "Missing $entry" }
        }
    } finally { $zip.Dispose() }
    Write-Output $result
} finally { Pop-Location }

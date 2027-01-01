param(
    [Parameter(Mandatory=$true)][string]$Profile,
    [string]$Tizen="tizen",
    [string]$SetupTV="",
    [string]$SetupProfiles=(Join-Path ([Environment]::GetFolderPath("ApplicationData")) "CleanHomeSetup/tvs.json")
)
$ErrorActionPreference="Stop"
Push-Location $PSScriptRoot
try {
    $base="bin"
    $options=@()
    if($SetupTV){
        $tv=@((Get-Content -LiteralPath $SetupProfiles -Raw | ConvertFrom-Json) | Where-Object { $_.id -eq $SetupTV -or $_.name -eq $SetupTV })
        if($tv.Count -ne 1 -or $tv[0].photoInbox.key -notmatch '^[a-f0-9]{64}$'){throw "Specify a unique enrolled Setup TV name or ID."}
        $base="bin/private"
        $data=(New-Item -ItemType Directory -Force $base).FullName
        $inbox=Join-Path $data "inbox.json"
        @{address=($tv[0].photoInbox.address -replace ':48627$',':48629');key=$tv[0].photoInbox.key} | ConvertTo-Json -Compress | Set-Content -Encoding ascii $inbox
        $options=@("-p:PrivateInbox=$inbox","-p:BaseOutputPath=bin/private/")
    }
    dotnet build CleanNative.csproj -c Release @options
    if ($LASTEXITCODE) {throw "NUI compilation failed"}
    $output=(New-Item -Type Directory -Force -Path "$base/signed").FullName
    $file="ClnNui0001-0.6.0.tpk"
    $source=(Resolve-Path "$base/Release/tizen50/$file").Path
    & $Tizen package -t tpk -s $Profile -o $output -- $source
    if ($LASTEXITCODE) {throw "Check the Tizen security profile and certificate validity"}
    $result=Join-Path $output $file
    if ((Get-FileHash $result).Hash -eq (Get-FileHash $source).Hash) {throw "Unsigned profile change"}
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip=[IO.Compression.ZipFile]::OpenRead($result)
    try {
        foreach ($entry in @("author-signature.xml","signature1.xml","bin/CleanNative.dll","bin/Newtonsoft.Json.dll","bin/BouncyCastle.Cryptography.dll","res/default.jpg","res/news-sources.json","res/wallpapers.json","res/index.html","bin/QRCoder.dll","res/shell.svg","res/center.svg","res/center-focus.svg","res/settings-sheet.svg","shared/res/bench.png","tizen-manifest.xml","CleanNative.deps.json")) {
            if (!$zip.GetEntry($entry)) { throw "Missing $entry" }
        }
    } finally { $zip.Dispose() }
    Write-Output $result
} finally { if($inbox -and (Test-Path -LiteralPath $inbox)){Remove-Item -LiteralPath $inbox}; Pop-Location }

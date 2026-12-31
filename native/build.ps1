param(
    [Parameter(Mandatory=$true)][string]$Profile,
    [string]$Tizen="tizen",
    [string]$Callback=""
)
$ErrorActionPreference="Stop"
Push-Location $PSScriptRoot
try {
    $options=@()
    $base="bin"
    if($Callback){
        $uri=[uri]$Callback
        if($uri.Scheme -ne "http" -or $uri.Host -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)' -or
            $uri.HostNameType -ne "IPv4" -or $uri.UserInfo -or $uri.PathAndQuery -ne "/bench" -or $uri.Fragment){throw "Use http://LAN-IP:PORT/bench"}
        $base="bin/private"
        $dir=(New-Item -ItemType Directory -Force $base).FullName
        $endpoint=Join-Path $dir benchmark.txt
        Set-Content -Encoding ascii -Path $endpoint -Value $Callback
        $options=@("-p:BenchConfig=$endpoint","-p:BaseOutputPath=bin/private/")
    }
    dotnet build CleanBench.csproj -c Release @options
    if ($LASTEXITCODE) {throw "NUI compilation failed"}
    $output=(New-Item -Type Directory -Force -Path "$base/signed").FullName
    $file="ClnBench01-0.1.1.tpk"
    $source=(Resolve-Path "$base/Release/tizen50/$file").Path
    & $Tizen package -t tpk -s $Profile -o $output -- $source
    if ($LASTEXITCODE) {throw "Check the Tizen security profile and certificate validity"}
    $result=Join-Path $output $file
    if ((Get-FileHash $result).Hash -eq (Get-FileHash $source).Hash) {throw "Unsigned profile change"}
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip=[IO.Compression.ZipFile]::OpenRead($result)
    try {
        foreach ($entry in @("author-signature.xml","signature1.xml","bin/CleanBench.dll","res/default.jpg","shared/res/bench.png","tizen-manifest.xml","CleanBench.deps.json")) {
            if (!$zip.GetEntry($entry)) { throw "Missing $entry" }
        }
    } finally { $zip.Dispose() }
    Write-Output $result
} finally { Pop-Location }

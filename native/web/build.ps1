param(
    [Parameter(Mandatory=$true)][string]$Profile,
    [string]$Tizen="tizen",
    [string]$Callback=""
)
$ErrorActionPreference="Stop"
Push-Location $PSScriptRoot
try {
    $base="../bin"
    if($Callback){
        $uri=[uri]$Callback
        if($uri.Scheme -ne "http" -or $uri.Host -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)' -or
            $uri.HostNameType -ne "IPv4" -or $uri.UserInfo -or $uri.PathAndQuery -ne "/bench" -or $uri.Fragment){throw "Use http://LAN-IP:PORT/bench"}
        $base="../bin/private"
    }
    $stage=(New-Item -ItemType Directory -Force "$base/web").FullName
    $output=(New-Item -ItemType Directory -Force "$base/signed").FullName
    Copy-Item -LiteralPath index.html,bench.js,config.xml,config.js,../../app/static/icon.png,../../app/static/wallpapers/default.jpg -Destination $stage
    Copy-Item -Path ../../app/static/icons/apps/*.png -Destination $stage
    if($Callback){
        $url=$uri.GetLeftPart([UriPartial]::Authority)
        (Get-Content config.xml -Raw).Replace('</widget>', ('    <access origin="'+$url+'"/></widget>')) | Set-Content -Encoding utf8 "$stage/config.xml"
        ('window.benchCallback="'+$url+'/bench";') | Set-Content -Encoding ascii "$stage/config.js"
    }
    & $Tizen package -t wgt -s $Profile -o $output -- $stage
    if($LASTEXITCODE){throw "Web package failed"}
} finally {Pop-Location}

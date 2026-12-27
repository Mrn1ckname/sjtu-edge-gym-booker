param([switch]$Package, [string]$NodeLicense)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root 'outputs\edge-gym-booker'
$fw = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$exe = Join-Path $root 'VenueAssistant.exe'
$refs = @('WindowsBase','PresentationCore','PresentationFramework') | ForEach-Object {
    '/reference:' + (Join-Path $fw "WPF\$_.dll")
}
$xaml = Join-Path $PSScriptRoot 'Plan.xaml'
& "$fw\csc.exe" /nologo /codepage:65001 /target:winexe /optimize+ /platform:x64 "/out:$exe" "/resource:$xaml,Plan.xaml" /reference:System.Xaml.dll /reference:System.Web.Extensions.dll /reference:Microsoft.CSharp.dll @refs (Join-Path $PSScriptRoot 'Assistant.cs')
if ($LASTEXITCODE -ne 0) { throw 'Desktop build failed' }
Write-Output $exe
if (-not $Package) { return }

$node = (Get-Command node.exe -ErrorAction Stop).Source
$version = & $node -p "process.version"
if ((& $node -p "process.arch === 'x64' && parseInt(process.versions.node) >= 22") -ne 'true') {
    throw 'Use x64 Node.js 22+'
}
$playwright = Join-Path $src 'node_modules\playwright-core'
if ((Get-Content -Raw (Join-Path $playwright 'package.json') | ConvertFrom-Json).version -ne
    (Get-Content -Raw (Join-Path $src 'package.json') | ConvertFrom-Json).dependencies.'playwright-core') {
    throw 'Run npm ci first'
}
$stage = Join-Path $root ('work\bundle-' + [guid]::NewGuid().ToString('N'))
$dest = Join-Path $stage 'VenueAssistant'
$app = Join-Path $dest 'outputs\edge-gym-booker'
$modules = Join-Path $app 'node_modules'
New-Item -Path $modules -ItemType Directory -Force | Out-Null
Copy-Item -LiteralPath $exe,(Join-Path $root 'LICENSE') -Destination $dest
Copy-Item -LiteralPath $node -Destination $app
$notice = Join-Path $dest "LICENSE-node-$version.txt"
if ($NodeLicense) { Copy-Item -LiteralPath $NodeLicense -Destination $notice }
else { Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/nodejs/node/$version/LICENSE" -OutFile $notice }
if ((Get-Content -LiteralPath $notice -TotalCount 1) -notmatch 'Node.js is licensed') { throw 'Invalid Node.js license' }
if (Get-ChildItem -LiteralPath $playwright -Recurse -Attributes ReparsePoint) { throw 'Unexpected link inside dependency' }
Copy-Item -LiteralPath $playwright -Recurse -Destination $modules
foreach ($name in @('booker.mjs','weekly.mjs','desktop.mjs','diagnostics.mjs','grid-sync.mjs','log-retention.mjs',
                  'order-recovery.mjs','statistics.mjs','config.example.json','install-schedule.ps1','package.json')) {
    Copy-Item -LiteralPath (Join-Path $src $name) -Destination $app
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Quickstart.txt') -Destination $dest
if (Get-ChildItem -LiteralPath $dest -Recurse -Force | Where-Object {
    $_.Name -in @('config.json','.auth-state.json','.edge-profile','logs','statistics','config.json.bak')
}) { throw 'Private file detected' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = Join-Path $root 'outputs\VenueAssistant-win-x64.zip'
$tmp = Join-Path $stage 'bundle.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($dest, $tmp, [IO.Compression.CompressionLevel]::Optimal, $true)
Copy-Item -LiteralPath $tmp -Destination $zip -Force
Write-Output $zip
Write-Output $dest

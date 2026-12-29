# Offline smoke test against a NEW extraction of the portable ZIP only.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$extract = Join-Path $root ('work\test copy ' + [guid]::NewGuid().ToString('N'))
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $root 'outputs\VenueAssistant-win-x64.zip'),$extract)
$dir = Join-Path $extract 'VenueAssistant'
Write-Output $dir
$exe = Join-Path $dir 'VenueAssistant.exe'
$app = Join-Path $dir 'outputs\edge-gym-booker'
$config = Join-Path $app 'config.json'
foreach ($file in @('config.json','.auth-state.json','.edge-profile','logs','statistics')) {
    if (Test-Path -LiteralPath (Join-Path $app $file)) { throw 'Expected a fresh test copy' }
}
if (-not (Test-Path -LiteralPath (Join-Path $app 'node.exe'))) { throw 'Expected bundled node.exe' }
$oldPath = $env:PATH
$env:PATH = "$env:SystemRoot\system32;$env:SystemRoot"
try {
$program = Start-Process -FilePath $exe -ArgumentList '--preview "first.png"' -WorkingDirectory $dir -Wait -PassThru -WindowStyle Hidden
if ($program.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $dir 'first.png'))) { throw 'Portable UI failed' }
if (Test-Path -LiteralPath $config) { throw 'Opening wrote config' }
# Exercise UTF-8 stdin and real CLI readback against the isolated copy.
Push-Location -LiteralPath $app
try {
    & .\node.exe booker.mjs --self-test
    if ($LASTEXITCODE -ne 0) { throw 'Self test failed' }
    & .\node.exe -e 'const cp=require(''node:child_process''); const run=(op,input)=>cp.execFileSync(process.execPath,[''desktop.mjs'',op],{input,encoding:''utf8''});const p=JSON.parse(run(''load'')); if(!p.fresh||!p.dryRun)throw Error(); p.rows.forEach(r=>r.enabled=r.day===3);p.rows[2].preset=3;p.rows[2].slot=''13:00-14:00'';p.rows[2].preferred=''10,9''; const saved=JSON.parse(run(''save'', JSON.stringify(p)));if(saved.fresh||!saved.dryRun||saved.rows[2].preferred!==''10\uFF0C9'')throw Error();'
    if ($LASTEXITCODE -ne 0) { throw 'Save failed' }
    $preview = & .\install-schedule.ps1 -Preview | ConvertFrom-Json
    if ($preview.Days -ne 'Wednesday' -or $preview.Node -ne (Join-Path $app 'node.exe')) { throw 'Scheduler preview mismatch' }
    & .\node.exe booker.mjs --check-config | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Readback failed' }
} finally { Pop-Location }
Write-Output 'Portable checks passed.'
} finally { $env:PATH = $oldPath }

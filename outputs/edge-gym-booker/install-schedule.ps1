param([switch]$Preview)
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$configPath = Join-Path $root "config.json"
$bookerPath = Join-Path $root "booker.mjs"

if (-not (Test-Path -LiteralPath $configPath)) {
    throw "config.json was not found."
}

$config = Get-Content -Raw -Encoding UTF8 -LiteralPath $configPath | ConvertFrom-Json
if ($config.targetDate -ne "auto" -or $config.releaseAt -ne "auto") {
    throw 'A recurring task requires targetDate and releaseAt to both be "auto".'
}

$nodePath = Join-Path $root 'node.exe'
if (-not (Test-Path -LiteralPath $nodePath -PathType Leaf)) {
    $nodePath = (Get-Command node.exe -ErrorAction Stop).Source
}
$days = @(0,1,2,4,5,6)
if ($config.PSObject.Properties.Name -contains 'enabledDays') {
    $days = @($config.enabledDays)
}
if ($days.Count -eq 0 -or @($days | Where-Object { "$_" -notmatch '^[0-6]$' }).Count -gt 0) {
    throw 'Invalid weekday selection.'
}
$weekdays = [System.DayOfWeek[]]@($days | ForEach-Object { [int]$_ })
$taskName = "SJTU-Gym-Booker-Recurring"
$arguments = '"' + $bookerPath + '" --scheduled'
if ($Preview) {
    [pscustomobject]@{ Node = $nodePath; Days = ($weekdays -join ','); Arguments = $arguments; Time = '11:59:45' } | ConvertTo-Json
    return
}
$action = New-ScheduledTaskAction -Execute $nodePath -Argument $arguments -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Weekly -WeeksInterval 1 -DaysOfWeek $weekdays -At "11:59:45"
$settings = New-ScheduledTaskSettingsSet -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Principal $principal `
    -Description "SJTU booking 11:59:45; seven days ahead. See weekly plan in the desktop app." `
    -Force | Out-Null

$cleanupAction = New-ScheduledTaskAction -Execute $nodePath -Argument ('"' + (Join-Path $root "log-retention.mjs") + '"') -WorkingDirectory $root
$cleanupTrigger = New-ScheduledTaskTrigger -Daily -At "03:00"
$cleanupSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName "SJTU-Gym-Booker-LogCleanup" -Action $cleanupAction -Trigger $cleanupTrigger -Settings $cleanupSettings -Principal $principal -Description "Delete booking logs and snapshots older than 72 hours; authentication files are excluded" -Force | Out-Null

Write-Host "Scheduled task created: $taskName"
Write-Host "Starts: 11:59:45 on $weekdays; booking starts at 12:00"
Write-Host "Keep Windows signed in and online, and allow wake timers."

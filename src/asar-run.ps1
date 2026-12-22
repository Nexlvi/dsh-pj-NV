param(
  [Parameter(Mandatory=$true)][string]$ScriptFile
)
$ErrorActionPreference = 'Stop'
$exe = $env:DSH_NODE_EXECUTABLE
if (-not $exe) { $exe = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\DeepSeek Harness.exe' }
$runner = Join-Path $PSScriptRoot 'run-file.cjs'
$old = $env:ELECTRON_RUN_AS_NODE
$oldScript = $env:PJ_SCRIPT
$env:ELECTRON_RUN_AS_NODE = '1'
$env:PJ_SCRIPT = $ScriptFile
$outFile = [IO.Path]::GetTempFileName()
$errFile = [IO.Path]::GetTempFileName()
try {
  $p = Start-Process -FilePath $exe -ArgumentList @('"' + $runner + '"') -Wait -PassThru -NoNewWindow -RedirectStandardOutput $outFile -RedirectStandardError $errFile
  $outText = [IO.File]::ReadAllText($outFile, [Text.Encoding]::UTF8)
  $errText = [IO.File]::ReadAllText($errFile, [Text.Encoding]::UTF8)
  [Console]::Out.Write($outText)
  if ($errText) { [Console]::Error.Write($errText) }
  exit $p.ExitCode
} finally {
  $env:ELECTRON_RUN_AS_NODE = $old
  $env:PJ_SCRIPT = $oldScript
  Remove-Item $outFile, $errFile -Force -ErrorAction SilentlyContinue
}

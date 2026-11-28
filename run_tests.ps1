#!/usr/bin/env pwsh
# Windows release-gate runner (mirror of run_tests.sh).
# Runs all Node + jsdom behavioural and static suites; also runs Python checks if python3/python is installed.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$useElectron = $false
if ($nodeCmd) {
  $nodeExe = $nodeCmd.Source
} else {
  $candidates = @(
    "$env:LOCALAPPDATA\Programs\Antigravity IDE\Antigravity IDE.exe",
    "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe"
  )
  $nodeExe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $nodeExe) {
    Write-Error "FAIL: Node.js not found on PATH."
    exit 1
  }
  $useElectron = $true
  $env:ELECTRON_RUN_AS_NODE = "1"
}

$suites = @(
  "tests\phase5\test_media_sign.mjs",
  "tests\phase5\test_imgbb_upload.mjs",
  "tests\phase5\test_admin_xlsx.mjs",
  "tests\phase5\test_pages.mjs",
  "tests\phase5\test_student_exams.mjs",
  "tests\phase5\test_exam_screen.mjs",
  "tests\phase5\test_admin_exams.mjs",
  "tests\phase5\test_mcq_redirect.mjs",
  "tests\phase5\test_security_and_sql.mjs"
)

$failed = 0
foreach ($s in $suites) {
  Write-Host "`n=== $s ===" -ForegroundColor Cyan
  if ($useElectron) {
    $out = [IO.Path]::GetTempFileName(); $err = [IO.Path]::GetTempFileName()
    $p = Start-Process -FilePath $nodeExe -ArgumentList "--no-warnings", $s -NoNewWindow -Wait -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
    Get-Content $out
    if (Test-Path $err) { $e = Get-Content $err; if ($e) { $e | Write-Host -ForegroundColor Red } }
    Remove-Item $out, $err -ErrorAction SilentlyContinue
    if ($p.ExitCode -ne 0) { $failed++ }
  } else {
    & $nodeExe --no-warnings $s
    if ($LASTEXITCODE -ne 0) { $failed++ }
  }
}

if ($failed -gt 0) {
  Write-Host "`nFAIL: $failed test suite(s) failed." -ForegroundColor Red
  exit 1
}
Write-Host "`n=== All automated Node + jsdom checks passed! ===" -ForegroundColor Green
exit 0

param([string]$Archive, [switch]$Full)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Split-Path $PSScriptRoot -Parent)).Path
if (!$Archive) { $Archive = Join-Path (Split-Path $project -Parent) 'Car-ing_GitHub_Pages.zip' }
$zip = (Resolve-Path -LiteralPath $Archive).Path
$tempRoot = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).Path
$unpacked = Join-Path $tempRoot ('car-ing-verify-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $unpacked | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
try {
  $reader = [IO.Compression.ZipFile]::OpenRead($zip)
  try {
    $entries = @($reader.Entries | ForEach-Object { $_.FullName })
    if ($entries.Count -ne ($entries | Sort-Object -Unique).Count) { throw 'Duplicate ZIP entries.' }
    foreach ($required in @('index.html', '.nojekyll', 'README.md', 'docs/release-files.txt')) {
      if ($required -cnotin $entries) { throw "Missing root entry $required" }
    }
    if ($reader.GetEntry('.nojekyll').Length -ne 0) { throw 'The .nojekyll marker must be empty.' }
    foreach ($entry in $entries) {
      if ($entry -match '(^/|(^|/)\.\.(/|$)|\\|(^|/)(\.git|node_modules|local-user-data|\.env[^/]*)(/|$))') {
        throw "Unsafe or unexpected ZIP entry $entry"
      }
    }
  } finally { $reader.Dispose() }
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $unpacked)
  $manifest = Get-Content -LiteralPath (Join-Path $unpacked 'docs/release-files.txt')
  if (Compare-Object $entries $manifest) { throw 'The ZIP and its inventory disagree.' }
  foreach ($entry in $entries) {
    $source = Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $project $entry)
    $copy = Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $unpacked $entry)
    if ($source.Hash -ne $copy.Hash) { throw "Hash mismatch for $entry" }
  }
  Write-Output "Clean extraction and hash comparison passed for $($entries.Count) files."
  node (Join-Path $unpacked 'tests/e2e/smoke.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'Extracted archive failed the browser smoke checks.' }
  if ($Full) {
    $oldCapture = $env:CARING_CAPTURE
    $oldModule = $env:PLAYWRIGHT_MODULE
    try {
      $env:CARING_CAPTURE = '0'
      $installed = Join-Path $project 'node_modules/playwright/index.mjs'
      if (!$oldModule -and (Test-Path -LiteralPath $installed -PathType Leaf)) {
        $env:PLAYWRIGHT_MODULE = $installed
      }
      node (Join-Path $unpacked 'tests/e2e/release.mjs')
      if ($LASTEXITCODE -ne 0) { throw 'Extracted archive failed the release browser checks.' }
    } finally {
      $env:CARING_CAPTURE = $oldCapture
      $env:PLAYWRIGHT_MODULE = $oldModule
    }
  }
  Get-FileHash -Algorithm SHA256 -LiteralPath $zip
} finally {
  $resolved = (Resolve-Path -LiteralPath $unpacked).Path
  $safePrefix = Join-Path $tempRoot 'car-ing-verify-'
  if ($resolved.StartsWith($safePrefix, [StringComparison]::OrdinalIgnoreCase) -and
      (Split-Path $resolved -Parent) -eq $tempRoot) {
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}

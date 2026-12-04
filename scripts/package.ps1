param([switch]$Unverified)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Split-Path $PSScriptRoot -Parent)).Path
$parent = Split-Path $project -Parent
$filename = if ($Unverified) { 'Car-ing_GitHub_Pages_UNVERIFIED.zip' } else { 'Car-ing_GitHub_Pages.zip' }
$output = Join-Path $parent $filename
$stage = Join-Path $parent ('.car-ing-' + [Guid]::NewGuid().ToString('N') + '.pending')
$manifest = Join-Path $project 'docs/release-files.txt'
if (!(Test-Path -LiteralPath $manifest)) { [IO.File]::WriteAllText($manifest, '') }
$rootFiles = @('.nojekyll', '.gitignore', 'AGENTS.md', 'PROMPT_CODEX.md', 'START_HERE.md', 'README.md',
  'CHANGELOG.md', 'index.html', 'package-lock.json', 'package.json', 'server.mjs')
$directories = @('.codex', 'assets', 'css', 'docs', 'js', 'material', 'references', 'scripts', 'specs', 'tests')
$files = @(
  foreach ($name in $rootFiles) { Get-Item -Force -LiteralPath (Join-Path $project $name) }
  foreach ($name in $directories) { Get-ChildItem -Force -File -Recurse -LiteralPath (Join-Path $project $name) }
)
$relativePaths = $files | ForEach-Object {
  if ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Unexpected reparse point $($_.Name)" }
  [IO.Path]::GetRelativePath($project, $_.FullName).Replace('\', '/')
} | Sort-Object
foreach ($path in $relativePaths) {
  if ($path -match '(^|/)(\.git|node_modules|local-user-data|playwright-report|test-results|\.env[^/]*)(/|$)|\.(zip|pending)$') {
    throw "Blocked archive entry $path"
  }
}
[IO.File]::WriteAllLines($manifest, [string[]]$relativePaths, [Text.UTF8Encoding]::new($false))
Add-Type -AssemblyName System.IO.Compression.FileSystem
try {
  $archive = [IO.Compression.ZipFile]::Open($stage, 'Create')
  try {
    foreach ($path in $relativePaths) {
      [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $archive, (Join-Path $project $path), $path, 'Optimal') | Out-Null
    }
  } finally { $archive.Dispose() }
  Move-Item -LiteralPath $stage -Destination $output -Force
} finally {
  if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Force }
}
Write-Output "Packed $($relativePaths.Count) files"
Get-FileHash -Algorithm SHA256 -LiteralPath $output

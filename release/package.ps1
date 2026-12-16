param([switch]$SkipBuild)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$stage = Join-Path ([IO.Path]::GetTempPath()) ("prompter-ai-" + [Guid]::NewGuid().ToString('N'))
Push-Location $root
try {
    $package = Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json
    $manifest = Get-Content -Raw -LiteralPath 'extension/manifest.json' | ConvertFrom-Json
    $version = $package.version
    if ($version -notmatch '^\d+\.\d+\.\d+$' -or $version -ne $manifest.version) {
        throw 'package.json and extension/manifest.json must use the same x.y.z version.'
    }
    foreach ($source in @('README.md', 'CHANGELOG.md', 'docs/index.html')) {
        if ((Get-Content -Raw -LiteralPath $source) -notmatch [regex]::Escape($version)) {
            throw "$source does not mention version $version."
        }
    }
    if ($env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -ne "v$version") {
        throw "The workflow tag must be v$version."
    }

    if (-not $SkipBuild) {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Extension build failed.' }
    }

    $targets = @(
        'manifest.json', 'background.js', 'content.js', 'local-engine.js',
        'popup.html', 'popup-mode.js', 'icons', 'assets'
    )
    New-Item -ItemType Directory -Path $stage | Out-Null
    Copy-Item -LiteralPath 'LICENSE' -Destination $stage
    foreach ($target in $targets) {
        Copy-Item -LiteralPath "extension/$target" -Destination $stage -Recurse
    }
    foreach ($required in @('assets/index.js', 'assets/index.css', 'icons/icon128.png')) {
        if (-not (Test-Path -LiteralPath (Join-Path $stage $required) -PathType Leaf)) {
            throw "Required runtime asset missing: $required"
        }
    }
    $unwanted = Get-ChildItem -LiteralPath $stage -Recurse -Force -File | Where-Object {
        $_.Name -match '\.map$|^\.(env|git)' -or $_.Length -eq 0
    }
    if ($unwanted) { throw 'Found source maps, dotfiles or empty files in the extension package.' }

    $zipPath = Join-Path $PSScriptRoot "Prompter-AI-v$version.zip"
    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zipPath -Force
    $item = Get-Item -LiteralPath $zipPath
    $hash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $checksumPath = "$zipPath.sha256"
    [IO.File]::WriteAllText($checksumPath, "$hash  $($item.Name)" + [Environment]::NewLine)
    Write-Output ("{0} ({1} bytes)" -f $item.FullName, $item.Length)
    Write-Output ("SHA-256: " + $hash)
}
finally {
    $stagingRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
    $resolvedStage = [IO.Path]::GetFullPath($stage)
    if ((Split-Path -Parent $resolvedStage) -eq $stagingRoot -and (Test-Path -LiteralPath $resolvedStage)) {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
    }
    Pop-Location
}

# Script de build versionado com branch numerada automatica
# Uso:
#   .\build.ps1                 -> incrementa patch (ex: 0.1.0 -> 0.1.1), cria branch release/v0.1.1 e gera instaladores
#   .\build.ps1 -Bump minor     -> incrementa minor (ex: 0.1.1 -> 0.2.0)
#   .\build.ps1 -Publish        -> tambem faz push da branch e publica Release no GitHub

param(
    [ValidateSet("patch", "minor", "major", "none")]
    [string]$Bump = "patch",
    [switch]$Publish
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

Write-Host "=== 1. Configurando ambiente do Disco D: ===" -ForegroundColor Cyan
$env:RUSTUP_HOME = "D:\Programs\dev\rustup"
$env:CARGO_HOME = "D:\Programs\dev\cargo"
$env:CARGO_TARGET_DIR = "D:\Programs\dev\cargo-target"
$env:npm_config_cache = "D:\Programs\dev\npm-cache"
if ($env:Path -notlike "*D:\Programs\dev\cargo\bin*") {
    $env:Path = "D:\Programs\dev\cargo\bin;$env:Path"
}

Write-Host "=== 2. Calculando nova versao ===" -ForegroundColor Cyan
$pkgPath   = Join-Path $projectRoot "package.json"
$tauriPath = Join-Path $projectRoot "src-tauri\tauri.conf.json"
$cargoPath = Join-Path $projectRoot "src-tauri\Cargo.toml"

$pkgJson = Get-Content $pkgPath -Raw | ConvertFrom-Json
$currentVersion = $pkgJson.version
$parts = $currentVersion.Split('.') | ForEach-Object { [int]$_ }

switch ($Bump) {
    "major" { $parts[0]++; $parts[1] = 0; $parts[2] = 0 }
    "minor" { $parts[1]++; $parts[2] = 0 }
    "patch" { $parts[2]++ }
    "none"  { }
}
$newVersion = "$($parts[0]).$($parts[1]).$($parts[2])"
$branchName = "release/v$newVersion"

Write-Host "  Versao: $currentVersion -> $newVersion | Branch: $branchName" -ForegroundColor Yellow

# Atualiza package.json, tauri.conf.json e Cargo.toml
(Get-Content $pkgPath -Raw)   -replace '"version"\s*:\s*"[0-9]+\.[0-9]+\.[0-9]+"', "`"version`": `"$newVersion`"" | Set-Content $pkgPath -NoNewline
(Get-Content $tauriPath -Raw) -replace '"version"\s*:\s*"[0-9]+\.[0-9]+\.[0-9]+"', "`"version`": `"$newVersion`"" | Set-Content $tauriPath -NoNewline
(Get-Content $cargoPath -Raw) -replace '(?m)^version\s*=\s*"[0-9]+\.[0-9]+\.[0-9]+"', "version = `"$newVersion`"" | Set-Content $cargoPath -NoNewline

Write-Host "=== 3. Criando branch numerada $branchName ===" -ForegroundColor Cyan
$branchExists = git branch --list $branchName
if ($branchExists) {
    git checkout $branchName
} else {
    git checkout -b $branchName
}

Write-Host "=== 4. Rodando testes do Frontend (Vitest) ===" -ForegroundColor Cyan
npm test
if ($LASTEXITCODE -ne 0) { throw "Falha nos testes do Frontend!" }

Write-Host "=== 5. Rodando testes do Backend (Cargo) ===" -ForegroundColor Cyan
Set-Location (Join-Path $projectRoot "src-tauri")
cargo test
if ($LASTEXITCODE -ne 0) { throw "Falha nos testes do Backend Rust!" }

Write-Host "=== 6. Compilando release Tauri v$newVersion (.exe e .msi) ===" -ForegroundColor Cyan
Set-Location $projectRoot
npm run tauri build
if ($LASTEXITCODE -ne 0) { throw "Falha no build do Tauri!" }

Write-Host "=== 7. Copiando instaladores v$newVersion para .\installers\ ===" -ForegroundColor Cyan
$outDir = Join-Path $projectRoot "installers"
New-Item -ItemType Directory -Path $outDir -Force | Out-Null

$nsisExe = Get-ChildItem "D:\Programs\dev\cargo-target\release\bundle\nsis\*_${newVersion}_*.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
$wixMsi  = Get-ChildItem "D:\Programs\dev\cargo-target\release\bundle\msi\*_${newVersion}_*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1

if ($nsisExe) { Copy-Item $nsisExe.FullName $outDir -Force }
if ($wixMsi)  { Copy-Item $wixMsi.FullName  $outDir -Force }

Write-Host "=== 8. Commitando versao v$newVersion na branch $branchName ===" -ForegroundColor Cyan
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock build.ps1
git commit -m "chore(release): bump version to v$newVersion"

if ($Publish) {
    Write-Host "=== 9. Publicando branch e Release v$newVersion no GitHub ===" -ForegroundColor Cyan
    git push -u origin $branchName
    $ghCmd = "C:\Users\HOME\.gemini\config\plugins\github\skills\github\scripts\gh.cmd"
    $assets = @()
    if ($nsisExe) { $assets += (Join-Path $outDir $nsisExe.Name) }
    if ($wixMsi)  { $assets += (Join-Path $outDir $wixMsi.Name) }
    & $ghCmd release create "v$newVersion" @assets --target $branchName --title "GCal Widget v$newVersion (Windows)" --notes "Release **v$newVersion** gerada automaticamente na branch \`$branchName\`."
}

Write-Host "`nBuild v$newVersion concluido com sucesso! Instaladores em: $outDir" -ForegroundColor Green
Get-ChildItem $outDir | Select-Object Name, @{N='Tamanho_MB';E={[math]::Round($_.Length/1MB,2)}} | Format-Table -AutoSize

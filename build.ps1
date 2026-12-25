# Script facil de build completo do GCal Widget
# Uso: .\build.ps1 (ou clique duas vezes no build.bat)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "=== 1. Configurando ambiente do Disco D: ===" -ForegroundColor Cyan
$env:RUSTUP_HOME = "D:\Programs\dev\rustup"
$env:CARGO_HOME = "D:\Programs\dev\cargo"
$env:CARGO_TARGET_DIR = "D:\Programs\dev\cargo-target"
$env:npm_config_cache = "D:\Programs\dev\npm-cache"
if ($env:Path -notlike "*D:\Programs\dev\cargo\bin*") {
    $env:Path = "D:\Programs\dev\cargo\bin;$env:Path"
}

Write-Host "=== 2. Rodando testes do Frontend (Vitest) ===" -ForegroundColor Cyan
Set-Location $projectRoot
npm test
if ($LASTEXITCODE -ne 0) { throw "Falha nos testes do Frontend!" }

Write-Host "=== 3. Rodando testes do Backend (Cargo) ===" -ForegroundColor Cyan
Set-Location (Join-Path $projectRoot "src-tauri")
cargo test
if ($LASTEXITCODE -ne 0) { throw "Falha nos testes do Backend Rust!" }

Write-Host "=== 4. Compilando release Tauri (.exe e .msi) ===" -ForegroundColor Cyan
Set-Location $projectRoot
npm run tauri build
if ($LASTEXITCODE -ne 0) { throw "Falha no build do Tauri!" }

Write-Host "=== 5. Copiando instaladores para .\installers\ ===" -ForegroundColor Cyan
$outDir = Join-Path $projectRoot "installers"
New-Item -ItemType Directory -Path $outDir -Force | Out-Null

$nsisExe = Get-ChildItem "D:\Programs\dev\cargo-target\release\bundle\nsis\*.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
$wixMsi  = Get-ChildItem "D:\Programs\dev\cargo-target\release\bundle\msi\*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1

if ($nsisExe) { Copy-Item $nsisExe.FullName $outDir -Force }
if ($wixMsi)  { Copy-Item $wixMsi.FullName  $outDir -Force }

Write-Host "`nBuild concluido com sucesso! Instaladores em: $outDir" -ForegroundColor Green
Get-ChildItem $outDir | Select-Object Name, @{N='Tamanho_MB';E={[math]::Round($_.Length/1MB,2)}} | Format-Table -AutoSize

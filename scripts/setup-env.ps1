# Script de configuracao automatica do ambiente de desenvolvimento em D:\Programs\dev
# Projeto: Google Calendar Widget (D:\Aincrad\Development\gcal-widget-macos)

$ErrorActionPreference = "Stop"
$baseDir = "D:\Programs\dev"

Write-Host "=== 1. Criando diretorios em $baseDir ===" -ForegroundColor Cyan
$dirs = @(
    "$baseDir\rustup",
    "$baseDir\cargo",
    "$baseDir\cargo-target",
    "$baseDir\npm-cache",
    "$baseDir\BuildTools",
    "$baseDir\tmp"
)
foreach ($d in $dirs) {
    if (-not (Test-Path $d)) {
        New-Item -ItemType Directory -Path $d -Force | Out-Null
    }
}

Write-Host "=== 2. Configurando variaveis de ambiente do usuario para $baseDir ===" -ForegroundColor Cyan
$envVars = @{
    "RUSTUP_HOME"      = "$baseDir\rustup"
    "CARGO_HOME"       = "$baseDir\cargo"
    "CARGO_TARGET_DIR" = "$baseDir\cargo-target"
    "npm_config_cache" = "$baseDir\npm-cache"
}
foreach ($kv in $envVars.GetEnumerator()) {
    [Environment]::SetEnvironmentVariable($kv.Key, $kv.Value, "User")
    Set-Item -Path "Env:$($kv.Key)" -Value $kv.Value
    Write-Host "  $($kv.Key) = $($kv.Value)"
}

# Atualiza PATH do usuario para apontar para $baseDir\cargo\bin (removendo eventual D:\dev\cargo\bin)
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$parts = @()
if (-not [string]::IsNullOrWhiteSpace($userPath)) {
    $parts = $userPath -split ';' | Where-Object { $_ -and $_ -ne "D:\dev\cargo\bin" -and $_ -ne "$baseDir\cargo\bin" }
}
$parts += "$baseDir\cargo\bin"
$newPath = $parts -join ';'
[Environment]::SetEnvironmentVariable("Path", $newPath, "User")
$env:Path = "$env:Path;$baseDir\cargo\bin"
Write-Host "  PATH atualizado com $baseDir\cargo\bin"

Write-Host "=== 3. Instalando Rust (rustup + cargo + rustc) em $baseDir ===" -ForegroundColor Cyan
if (-not (Test-Path "$baseDir\cargo\bin\cargo.exe")) {
    $rustupExe = "$baseDir\tmp\rustup-init.exe"
    Invoke-WebRequest -Uri "https://win.rustup.rs/x86_64" -OutFile $rustupExe
    & $rustupExe -y --default-toolchain stable --no-modify-path
    Remove-Item $rustupExe -Force -ErrorAction SilentlyContinue
} else {
    Write-Host "  Rust ja esta instalado em $baseDir\cargo\bin" -ForegroundColor Green
}

Write-Host "=== 4. Instalando Visual Studio 2022 C++ Build Tools em $baseDir\BuildTools ===" -ForegroundColor Cyan
Write-Host "  (Pode solicitar permissao de Administrador/UAC e levar alguns minutos...)" -ForegroundColor Yellow
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$hasVC = $false
if (Test-Path $vswhere) {
    $found = & $vswhere -all -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($found) { $hasVC = $true }
}

if (-not $hasVC) {
    winget install Microsoft.VisualStudio.2022.BuildTools `
        --accept-package-agreements --accept-source-agreements `
        --override "--quiet --wait --norestart --installPath `"$baseDir\BuildTools`" --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
} else {
    Write-Host "  Visual Studio C++ Build Tools ja esta instalado." -ForegroundColor Green
}

Write-Host "=== 5. Limpando arquivos temporarios ===" -ForegroundColor Cyan
Remove-Item "$baseDir\tmp" -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "Concluido! Abra um novo terminal ou reinicie o editor para carregar o novo PATH." -ForegroundColor Green

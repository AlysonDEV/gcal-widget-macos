use serde::{Deserialize, Serialize};
use std::path::Path;

const GITHUB_LATEST_RELEASE_URL: &str =
    "https://api.github.com/repos/AlysonDEV/gcal-widget-macos/releases/latest";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub update_available: bool,
    pub current_version: String,
    pub latest_version: String,
    pub release_notes: String,
    pub download_url: Option<String>,
    pub file_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GithubReleaseAsset {
    pub name: String,
    pub browser_download_url: String,
}

#[derive(Debug, Deserialize)]
struct GithubReleasePayload {
    tag_name: String,
    body: Option<String>,
    assets: Vec<GithubReleaseAsset>,
}

fn parse_semver_tuple(v: &str) -> (u32, u32, u32) {
    let clean = v.trim().trim_start_matches('v');
    let mut parts = clean.split('.').map(|p| {
        p.chars()
            .take_while(|c| c.is_ascii_digit())
            .collect::<String>()
            .parse::<u32>()
            .unwrap_or(0)
    });
    (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    )
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    parse_semver_tuple(latest) > parse_semver_tuple(current)
}

pub fn select_windows_exe_asset(assets: &[GithubReleaseAsset]) -> Option<&GithubReleaseAsset> {
    assets
        .iter()
        .find(|a| a.name.to_lowercase().ends_with("-setup.exe"))
        .or_else(|| assets.iter().find(|a| a.name.to_lowercase().ends_with(".exe")))
}

pub fn validate_github_download_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if trimmed.starts_with("https://github.com/")
        || trimmed.starts_with("https://objects.githubusercontent.com/")
        || trimmed.starts_with("https://release-assets.githubusercontent.com/")
    {
        return Ok(());
    }
    Err("URL de download nao pertence ao GitHub oficial.".to_string())
}

pub async fn check_latest_github_release(current_version: &str) -> Result<UpdateCheckResult, String> {
    let client = reqwest::Client::new();
    let resp = client
        .get(GITHUB_LATEST_RELEASE_URL)
        .header("User-Agent", "gcal-widget-macos-updater")
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Erro ao verificar atualizacoes: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub API retornou HTTP {}", resp.status()));
    }

    let release: GithubReleasePayload = resp
        .json()
        .await
        .map_err(|e| format!("Resposta invalida do GitHub: {e}"))?;

    let latest_clean = release.tag_name.trim().trim_start_matches('v').to_string();
    let update_available = is_newer_version(current_version, &latest_clean);
    let exe_asset = select_windows_exe_asset(&release.assets);

    Ok(UpdateCheckResult {
        update_available,
        current_version: current_version.to_string(),
        latest_version: latest_clean,
        release_notes: release.body.unwrap_or_default(),
        download_url: exe_asset.map(|a| a.browser_download_url.clone()),
        file_name: exe_asset.map(|a| a.name.clone()),
    })
}

pub async fn download_installer_to_dir(
    download_url: &str,
    file_name: &str,
    downloads_dir: &Path,
) -> Result<String, String> {
    validate_github_download_url(download_url)?;

    let safe_name = Path::new(file_name)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Nome de arquivo invalido.".to_string())?;
    if !safe_name.to_lowercase().ends_with(".exe") {
        return Err("Apenas instaladores .exe sao suportados.".to_string());
    }

    std::fs::create_dir_all(downloads_dir).map_err(|e| e.to_string())?;
    let dest_path = downloads_dir.join(safe_name);

    let client = reqwest::Client::new();
    let resp = client
        .get(download_url.trim())
        .header("User-Agent", "gcal-widget-macos-updater")
        .send()
        .await
        .map_err(|e| format!("Erro ao baixar instalador: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Falha no download: HTTP {}", resp.status()));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Erro ao ler bytes do instalador: {e}"))?;

    std::fs::write(&dest_path, &bytes)
        .map_err(|e| format!("Erro ao salvar em Downloads: {e}"))?;

    Ok(dest_path.to_string_lossy().to_string())
}

pub fn launch_installer_process(installer_path: &Path, downloads_dir: &Path) -> Result<(), String> {
    if !installer_path.exists() {
        return Err("Arquivo do instalador nao encontrado em Downloads.".to_string());
    }
    let canon_file = std::fs::canonicalize(installer_path).map_err(|e| e.to_string())?;
    let canon_dir = std::fs::canonicalize(downloads_dir).map_err(|e| e.to_string())?;
    if !canon_file.starts_with(&canon_dir) {
        return Err("Instalador fora da pasta Downloads nao permitido.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &canon_file.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("Falha ao executar instalador: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    Err("Execucao de instalador suportada apenas no Windows.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tc_updater_semver_comparison() {
        assert!(is_newer_version("0.1.0", "v0.1.1"));
        assert!(is_newer_version("0.1.0", "0.2.0"));
        assert!(is_newer_version("0.1.9", "v0.1.10"));
        assert!(!is_newer_version("0.1.0", "v0.1.0"));
        assert!(!is_newer_version("0.2.0", "v0.1.9"));
    }

    #[test]
    fn tc_updater_selects_exe_asset_and_validates_url() {
        let assets = vec![
            GithubReleaseAsset {
                name: "GCal.msi".to_string(),
                browser_download_url: "https://github.com/AlysonDEV/gcal-widget-macos/releases/download/v0.1.1/GCal.msi".to_string(),
            },
            GithubReleaseAsset {
                name: "GCal-setup.exe".to_string(),
                browser_download_url: "https://github.com/AlysonDEV/gcal-widget-macos/releases/download/v0.1.1/GCal-setup.exe".to_string(),
            },
        ];
        let picked = select_windows_exe_asset(&assets).expect("deve escolher setup.exe");
        assert_eq!(picked.name, "GCal-setup.exe");

        assert!(validate_github_download_url(&picked.browser_download_url).is_ok());
        assert!(validate_github_download_url("https://evil.example.com/setup.exe").is_err());
    }
}

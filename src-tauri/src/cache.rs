use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedSnapshot {
    pub payload_json: String,
    pub updated_at_unix: i64,
}

fn now_unix_i64() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn init_cache_db(db_path: &Path) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = Connection::open(db_path).map_err(|e| format!("Erro ao abrir SQLite: {e}"))?;
    configure_connection(&conn)?;
    Ok(conn)
}

fn configure_connection(conn: &Connection) -> Result<(), String> {
    conn.pragma_update(None, "journal_mode", "WAL")
        .map_err(|e| e.to_string())?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS cached_events_snapshots (
            date_key TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );",
    )
    .map_err(|e| format!("Erro ao criar tabela cache SQLite: {e}"))?;
    Ok(())
}

pub fn save_snapshot(conn: &Connection, date_key: &str, payload_json: &str) -> Result<(), String> {
    let now = now_unix_i64();
    conn.execute(
        "INSERT INTO cached_events_snapshots (date_key, payload_json, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(date_key) DO UPDATE SET
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at",
        params![date_key, payload_json, now],
    )
    .map_err(|e| format!("Erro ao salvar cache SQLite: {e}"))?;

    // Limpeza automatica de snapshots com mais de 30 dias
    let cutoff = now - 30 * 86_400;
    let _ = conn.execute(
        "DELETE FROM cached_events_snapshots WHERE updated_at < ?1",
        params![cutoff],
    );
    Ok(())
}

pub fn load_snapshot(conn: &Connection, date_key: &str) -> Result<Option<CachedSnapshot>, String> {
    conn.query_row(
        "SELECT payload_json, updated_at FROM cached_events_snapshots WHERE date_key = ?1",
        params![date_key],
        |row| {
            Ok(CachedSnapshot {
                payload_json: row.get(0)?,
                updated_at_unix: row.get(1)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("Erro ao ler cache SQLite: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tc_03_sqlite_cache_roundtrip_and_prune() {
        let conn = Connection::open_in_memory().expect("SQLite in-memory");
        configure_connection(&conn).expect("schema");

        save_snapshot(&conn, "2026-12-25", r#"[{"id":"1","title":"Natal"}]"#)
            .expect("save snapshot");

        let loaded = load_snapshot(&conn, "2026-12-25")
            .expect("load snapshot")
            .expect("should exist");
        assert!(loaded.payload_json.contains("Natal"));
        assert!(loaded.updated_at_unix > 0);

        // Insere registro antigo (> 30 dias) e valida limpeza automatica no proximo save
        conn.execute(
            "INSERT INTO cached_events_snapshots (date_key, payload_json, updated_at) VALUES ('2020-01-01', '[]', 100)",
            [],
        )
        .expect("insert old");
        save_snapshot(&conn, "2026-12-26", "[]").expect("save triggers prune");
        assert!(load_snapshot(&conn, "2020-01-01").unwrap().is_none());
    }
}

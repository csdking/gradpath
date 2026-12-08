use serde::Deserialize;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::Connection;
use std::time::Duration;
use tauri::Manager;

#[derive(Deserialize)]
#[serde(untagged)]
pub enum SqlValue {
    Text(String),
    Integer(i64),
    Float(f64),
    Null,
}

async fn insert_rows(
    connection: &mut SqliteConnection,
    sql: &str,
    rows: Vec<Vec<SqlValue>>,
) -> Result<(), sqlx::Error> {
    for row in rows {
        let mut query = sqlx::query(sql);
        for value in row {
            query = match value {
                SqlValue::Text(text) => query.bind(text),
                SqlValue::Integer(number) => query.bind(number),
                SqlValue::Float(number) => query.bind(number),
                SqlValue::Null => query.bind(None::<String>),
            };
        }
        query.execute(&mut *connection).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn replace_university_data(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    universities: Vec<Vec<SqlValue>>,
    majors: Vec<Vec<SqlValue>>,
    stats: Vec<Vec<SqlValue>>,
    updated_at: String,
    seed_if_uninitialized: bool,
) -> Result<(), String> {
    crate::desktop_widgets::require_main(window.label())?;
    // Match tauri-plugin-sql's path for sqlite:gradpath.db.
    let path = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    let options = SqliteConnectOptions::new()
        .filename(path.join("gradpath.db"))
        .busy_timeout(Duration::from_secs(5));
    let mut connection = SqliteConnection::connect_with(&options)
        .await
        .map_err(|error| error.to_string())?;
    let replacement = replace_rows(
        &mut connection,
        universities,
        majors,
        stats,
        updated_at,
        seed_if_uninitialized,
    )
    .await;
    let close = connection.close().await.map_err(|error| error.to_string());
    replacement.and(close)
}

async fn replace_rows(
    connection: &mut SqliteConnection,
    universities: Vec<Vec<SqlValue>>,
    majors: Vec<Vec<SqlValue>>,
    stats: Vec<Vec<SqlValue>>,
    updated_at: String,
    seed_if_uninitialized: bool,
) -> Result<(), String> {
    let mut transaction = connection
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|error| error.to_string())?;
    let writes = async {
        if seed_if_uninitialized
            && sqlx::query("SELECT 1 FROM app_state WHERE key = 'universities_initialized'")
                .fetch_optional(&mut *transaction)
                .await?
                .is_some()
        {
            return Ok::<(), sqlx::Error>(());
        }
        for table in ["admission_stats", "majors", "universities"] {
            sqlx::query(&format!("DELETE FROM {table}"))
                .execute(&mut *transaction)
                .await?;
        }
        insert_rows(
            &mut transaction,
            "INSERT INTO universities (
                id, name, short_name, province, city, region_zone, tags_json, target_level,
                badge_color, logo_url, official_url, admission_guide_url, policy_json, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            universities,
        )
        .await?;
        insert_rows(
            &mut transaction,
            "INSERT INTO majors (
                id, university_id, college, code, name, degree_type, study_mode, duration,
                tuition, exam_politics, exam_english, exam_math, exam_major, retest_subjects,
                reference_books, notes
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            majors,
        )
        .await?;
        insert_rows(
            &mut transaction,
            "INSERT INTO admission_stats (
                id, major_id, year, applicants, admitted, exempt_admitted, apply_admit_ratio,
                retest_enter_count, retest_score, min_admit_score, avg_admit_score,
                single_subject_line, notes
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            stats,
        )
        .await?;
        sqlx::query(
            "INSERT OR REPLACE INTO app_state (key, value_json, updated_at)
             VALUES ('universities_initialized', 'true', ?)",
        )
        .bind(updated_at)
        .execute(&mut *transaction)
        .await?;
        Ok(())
    }
    .await;

    match writes {
        Ok(()) => transaction
            .commit()
            .await
            .map_err(|error| error.to_string()),
        Err(error) => match transaction.rollback().await {
            Ok(()) => Err(error.to_string()),
            Err(rollback) => Err(format!("{error} (rollback failed: {rollback})")),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    async fn test_database() -> (tempfile::TempDir, SqliteConnectOptions, SqliteConnection) {
        let directory = tempfile::tempdir().unwrap();
        let options = SqliteConnectOptions::new()
            .filename(directory.path().join("gradpath.db"))
            .create_if_missing(true);
        let mut connection = SqliteConnection::connect_with(&options).await.unwrap();
        sqlx::raw_sql(
            "CREATE TABLE universities (
                id TEXT PRIMARY KEY, name TEXT, short_name TEXT, province TEXT, city TEXT,
                region_zone TEXT, tags_json TEXT, target_level TEXT, badge_color TEXT, logo_url TEXT,
                official_url TEXT, admission_guide_url TEXT, policy_json TEXT, updated_at TEXT
            );
            CREATE TABLE majors (
                id TEXT PRIMARY KEY, university_id TEXT, college TEXT, code TEXT, name TEXT,
                degree_type TEXT, study_mode TEXT, duration TEXT, tuition TEXT, exam_politics TEXT,
                exam_english TEXT, exam_math TEXT, exam_major TEXT, retest_subjects TEXT,
                reference_books TEXT, notes TEXT
            );
            CREATE TABLE admission_stats (
                id TEXT PRIMARY KEY, major_id TEXT, year INTEGER, applicants INTEGER,
                admitted INTEGER, exempt_admitted INTEGER, apply_admit_ratio TEXT,
                retest_enter_count INTEGER, retest_score INTEGER, min_admit_score INTEGER,
                avg_admit_score INTEGER, single_subject_line TEXT, notes TEXT
            );
            CREATE TABLE app_state (key TEXT PRIMARY KEY, value_json TEXT, updated_at TEXT);",
        )
        .execute(&mut connection)
        .await
        .unwrap();
        (directory, options, connection)
    }

    async fn replace_fixture(
        connection: &mut SqliteConnection,
        prefix: &str,
        updated_at: &str,
        seed_if_uninitialized: bool,
    ) -> Result<(), String> {
        let university_id = format!("{prefix}-university");
        let major_id = format!("{prefix}-major");
        let universities = serde_json::from_value(json!([[
            university_id,
            "测试大学",
            "测试",
            "浙江",
            "杭州",
            "east",
            "[]",
            "target",
            "",
            "",
            "",
            "",
            "{}",
            updated_at
        ]]))
        .unwrap();
        let majors = serde_json::from_value(json!([[
            major_id,
            university_id,
            "计算机学院",
            "085404",
            "计算机技术",
            "专硕",
            "全日制",
            "3 年",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            ""
        ]]))
        .unwrap();
        let stats: Vec<Vec<SqlValue>> = serde_json::from_value(json!([[
            format!("{prefix}-stats"),
            major_id,
            2025,
            128,
            32,
            null,
            "4:1",
            40,
            359.75,
            367.125,
            381.0625,
            "",
            ""
        ]]))
        .unwrap();
        assert!(matches!(stats[0][2], SqlValue::Integer(2025)));
        assert!(matches!(stats[0][10], SqlValue::Float(score) if score == 381.0625));

        replace_rows(
            connection,
            universities,
            majors,
            stats,
            updated_at.to_owned(),
            seed_if_uninitialized,
        )
        .await
    }

    async fn assert_catalog(options: &SqliteConnectOptions, prefix: &str, updated_at: &str) {
        let mut reader = SqliteConnection::connect_with(&options.clone().read_only(true))
            .await
            .unwrap();
        let universities =
            sqlx::query_as::<_, (String, String)>("SELECT id, updated_at FROM universities")
                .fetch_all(&mut reader)
                .await
                .unwrap();
        assert_eq!(
            universities,
            [(format!("{prefix}-university"), updated_at.to_owned())]
        );
        let majors = sqlx::query_as::<_, (String, String)>("SELECT id, university_id FROM majors")
            .fetch_all(&mut reader)
            .await
            .unwrap();
        assert_eq!(
            majors,
            [(format!("{prefix}-major"), format!("{prefix}-university"))]
        );
        let stats = sqlx::query_as::<_, (String, String, i64, Option<i64>, f64, f64, f64)>(
            "SELECT id, major_id, year, exempt_admitted, retest_score, min_admit_score, avg_admit_score
             FROM admission_stats",
        )
        .fetch_all(&mut reader)
        .await
        .unwrap();
        assert_eq!(
            stats,
            [(
                format!("{prefix}-stats"),
                format!("{prefix}-major"),
                2025,
                None,
                359.75,
                367.125,
                381.0625,
            )]
        );
        let flag = sqlx::query_as::<_, (String, String)>(
            "SELECT value_json, updated_at FROM app_state WHERE key = 'universities_initialized'",
        )
        .fetch_one(&mut reader)
        .await
        .unwrap();
        assert_eq!(flag, ("true".to_owned(), updated_at.to_owned()));
        reader.close().await.unwrap();
    }

    #[test]
    fn commits_float_scores_and_all_catalog_tables() {
        tauri::async_runtime::block_on(async {
            let (_directory, options, mut connection) = test_database().await;
            replace_fixture(&mut connection, "original", "first", true)
                .await
                .unwrap();
            replace_fixture(&mut connection, "replacement", "second", false)
                .await
                .unwrap();
            assert_catalog(&options, "replacement", "second").await;
            connection.close().await.unwrap();
        });
    }

    #[test]
    fn rolls_back_all_tables_and_preserves_seed_flag_after_failure() {
        tauri::async_runtime::block_on(async {
            let (_directory, options, mut connection) = test_database().await;
            replace_fixture(&mut connection, "original", "first", true)
                .await
                .unwrap();
            sqlx::raw_sql(
                "CREATE TRIGGER reject_flag BEFORE INSERT ON app_state
                 WHEN NEW.key = 'universities_initialized' AND NEW.updated_at = 'rejected'
                 BEGIN SELECT RAISE(ABORT, 'forced seed flag failure'); END;",
            )
            .execute(&mut connection)
            .await
            .unwrap();

            let error = replace_fixture(&mut connection, "replacement", "rejected", false)
                .await
                .unwrap_err();
            assert!(error.contains("forced seed flag failure"), "{error}");
            assert_catalog(&options, "original", "first").await;
            connection.close().await.unwrap();
        });
    }

    #[test]
    fn skips_reseeding_an_initialized_catalog() {
        tauri::async_runtime::block_on(async {
            let (_directory, options, mut connection) = test_database().await;
            replace_fixture(&mut connection, "original", "first", true)
                .await
                .unwrap();
            replace_fixture(&mut connection, "ignored", "second", true)
                .await
                .unwrap();
            assert_catalog(&options, "original", "first").await;
            connection.close().await.unwrap();
        });
    }
}

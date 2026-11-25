use std::collections::BTreeMap;

use rusqlite::{params, OptionalExtension};

use crate::{now_ms, validate_setting, Store, StoreError};

impl Store {
    pub fn load_settings(&self) -> Result<BTreeMap<String, String>, StoreError> {
        let mut statement = self
            .connection
            .prepare("SELECT key, value FROM settings ORDER BY key")?;
        let rows = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
        let mut settings = BTreeMap::new();
        for row in rows {
            let (key, value): (String, String) = row?;
            settings.insert(key, value);
        }
        Ok(settings)
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, StoreError> {
        validate_setting(key, "")?;
        self.connection
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .optional()
            .map_err(StoreError::from)
    }

    pub fn save_setting(&mut self, key: &str, value: &str) -> Result<(), StoreError> {
        validate_setting(key, value)?;
        self.connection.execute(
            "INSERT INTO settings (key, value, updated_at_ms) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value,
                                            updated_at_ms = excluded.updated_at_ms",
            params![key, value, now_ms()],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_round_trip_and_upsert() {
        let mut store = Store::open_in_memory().expect("store");
        store
            .save_setting("appearance", "{\"mode\":\"dark\"}")
            .expect("save");
        store
            .save_setting("appearance", "{\"mode\":\"light\"}")
            .expect("update");
        store
            .save_setting("other.key", "value")
            .expect("save other");

        let all = store.load_settings().expect("load");
        assert_eq!(
            all.get("appearance").map(String::as_str),
            Some("{\"mode\":\"light\"}")
        );
        assert_eq!(all.get("other.key").map(String::as_str), Some("value"));
        assert_eq!(
            store.get_setting("appearance").expect("get").as_deref(),
            Some("{\"mode\":\"light\"}")
        );
    }

    #[test]
    fn rejects_invalid_setting_keys_and_values() {
        let mut store = Store::open_in_memory().expect("store");
        assert!(store.save_setting("", "value").is_err());
        assert!(store.save_setting("bad key", "value").is_err());
        assert!(store
            .save_setting("key", &"x".repeat(crate::MAX_SETTING_VALUE_BYTES + 1))
            .is_err());
    }
}

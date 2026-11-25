//! Offline spell checking backed by system Hunspell dictionaries.
//!
//! No dictionary content or note text leaves the machine. Dictionaries are not
//! bundled: LiNote discovers the ones installed by the distribution and reports
//! installation guidance when none are available.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use spellbook::Dictionary;

const DICTIONARY_DIRECTORIES: [&str; 5] = [
    "/usr/share/hunspell",
    "/usr/share/myspell/dicts",
    "/usr/share/myspell",
    "/usr/local/share/hunspell",
    "/usr/local/share/myspell",
];
const MAX_DICTIONARY_BYTES: u64 = 32 * 1024 * 1024;
const MAX_WORDS_PER_CHECK: usize = 10_000;
const MAX_WORD_BYTES: usize = 200;
const MAX_SUGGESTIONS: usize = 8;

#[derive(Debug, Default)]
pub struct SpellState {
    dictionary: Option<Dictionary>,
    language: Option<String>,
    error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpellLanguages {
    pub available: bool,
    pub languages: Vec<String>,
    pub selected: Option<String>,
    pub guidance: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpellStatus {
    pub available: bool,
    pub language: Option<String>,
    pub guidance: Option<String>,
}

pub struct SpellService {
    state: Mutex<SpellState>,
}

fn guidance() -> String {
    "Spell checking needs a local Hunspell dictionary. Install one, for example \
     'sudo dnf install hunspell-en' on Fedora or 'sudo apt install hunspell-en-us' on Debian, \
     then reopen LiNote."
        .to_string()
}

fn dictionary_paths(language: &str) -> Vec<PathBuf> {
    DICTIONARY_DIRECTORIES
        .iter()
        .map(|directory| Path::new(directory).join(format!("{language}.dic")))
        .collect()
}

fn aff_path_for(dic: &Path) -> Option<PathBuf> {
    dic.with_extension("aff")
        .exists()
        .then(|| dic.with_extension("aff"))
}

/// Only plain language identifiers are accepted; paths are never supplied by the UI.
fn validate_language(language: &str) -> Result<(), String> {
    if language.is_empty()
        || language.len() > 64
        || !language
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
    {
        return Err("The selected dictionary language is not valid.".to_string());
    }
    Ok(())
}

fn installed_languages() -> Vec<String> {
    let mut languages = BTreeSet::new();
    for directory in DICTIONARY_DIRECTORIES {
        let Ok(entries) = fs::read_dir(directory) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|value| value.to_str()) != Some("dic") {
                continue;
            }
            let Some(stem) = path.file_stem().and_then(|value| value.to_str()) else {
                continue;
            };
            if validate_language(stem).is_ok() && aff_path_for(&path).is_some() {
                languages.insert(stem.to_string());
            }
        }
    }
    languages.into_iter().collect()
}

fn load_dictionary(language: &str) -> Result<Dictionary, String> {
    validate_language(language)?;
    for dic in dictionary_paths(language) {
        let Some(aff) = aff_path_for(&dic) else {
            continue;
        };
        for path in [&aff, &dic] {
            let size = fs::metadata(path)
                .map(|metadata| metadata.len())
                .unwrap_or(0);
            if size > MAX_DICTIONARY_BYTES {
                return Err(format!(
                    "The dictionary {language} is larger than the supported limit."
                ));
            }
        }
        let aff_text = fs::read_to_string(&aff)
            .map_err(|_| format!("The dictionary {language} could not be read."))?;
        let dic_text = fs::read_to_string(&dic)
            .map_err(|_| format!("The dictionary {language} could not be read."))?;
        return Dictionary::new(&aff_text, &dic_text)
            .map_err(|_| format!("The dictionary {language} is not a valid Hunspell dictionary."));
    }
    Err(format!(
        "The dictionary {language} is not installed. Install the matching hunspell package."
    ))
}

impl SpellService {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(SpellState::default()),
        }
    }

    pub fn languages(&self) -> Result<SpellLanguages, String> {
        let languages = installed_languages();
        let available = !languages.is_empty();
        let state = self
            .state
            .lock()
            .map_err(|_| "The spell checker is unavailable.".to_string())?;
        let selected = state
            .language
            .clone()
            .filter(|value| languages.iter().any(|language| language == value))
            .or_else(|| {
                languages
                    .iter()
                    .find(|value| value.as_str() == "en_US")
                    .cloned()
            })
            .or_else(|| languages.first().cloned());
        Ok(SpellLanguages {
            available,
            languages,
            selected,
            guidance: if available { None } else { Some(guidance()) },
        })
    }

    pub fn set_language(&self, language: &str) -> Result<SpellStatus, String> {
        validate_language(language)?;
        let mut state = self
            .state
            .lock()
            .map_err(|_| "The spell checker is unavailable.".to_string())?;
        match load_dictionary(language) {
            Ok(dictionary) => {
                state.dictionary = Some(dictionary);
                state.language = Some(language.to_string());
                state.error = None;
                Ok(SpellStatus {
                    available: true,
                    language: state.language.clone(),
                    guidance: None,
                })
            }
            Err(error) => {
                state.dictionary = None;
                state.language = Some(language.to_string());
                state.error = Some(error.clone());
                Ok(SpellStatus {
                    available: false,
                    language: state.language.clone(),
                    guidance: Some(error),
                })
            }
        }
    }

    /// Returns the subset of words not recognized by the loaded dictionary.
    /// Callers must only send words, never document text or metadata.
    pub fn check(&self, words: &[String]) -> Result<Vec<String>, String> {
        if words.len() > MAX_WORDS_PER_CHECK {
            return Err("Too many words were sent for spell checking.".to_string());
        }
        let state = self
            .state
            .lock()
            .map_err(|_| "The spell checker is unavailable.".to_string())?;
        let dictionary = state
            .dictionary
            .as_ref()
            .ok_or_else(|| state.error.clone().unwrap_or_else(guidance))?;
        let mut unknown = Vec::new();
        for word in words {
            if word.len() > MAX_WORD_BYTES {
                continue;
            }
            if !dictionary.check(word) && !dictionary.check(&word.to_lowercase()) {
                unknown.push(word.clone());
            }
        }
        Ok(unknown)
    }

    pub fn suggest(&self, word: &str) -> Result<Vec<String>, String> {
        if word.is_empty() || word.len() > MAX_WORD_BYTES {
            return Ok(Vec::new());
        }
        let state = self
            .state
            .lock()
            .map_err(|_| "The spell checker is unavailable.".to_string())?;
        let dictionary = state
            .dictionary
            .as_ref()
            .ok_or_else(|| state.error.clone().unwrap_or_else(guidance))?;
        let mut suggestions = Vec::new();
        dictionary.suggest(word, &mut suggestions);
        suggestions.truncate(MAX_SUGGESTIONS);
        Ok(suggestions)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_path_like_language_identifiers() {
        assert!(validate_language("en_US").is_ok());
        assert!(validate_language("pt-BR").is_ok());
        assert!(validate_language("../etc/passwd").is_err());
        assert!(validate_language("en/US").is_err());
        assert!(validate_language("").is_err());
    }

    #[test]
    fn checks_and_suggests_with_an_embedded_dictionary() {
        let service = SpellService::new();
        let dictionary = Dictionary::new(
            "SET UTF-8\nTRY esianrtolcdugmphbyfvkwzESIANRTOLCDUGMPHBYFVKWZ'\n",
            "2\nhello\nworld\n",
        )
        .expect("embedded dictionary");
        {
            let mut state = service.state.lock().expect("state");
            state.dictionary = Some(dictionary);
            state.language = Some("en_TEST".to_string());
        }

        let unknown = service
            .check(&["hello".to_string(), "world".to_string(), "wrld".to_string()])
            .expect("check");
        assert_eq!(unknown, vec!["wrld".to_string()]);
        assert!(!service.suggest("wrld").expect("suggest").is_empty());
    }

    #[test]
    fn loads_the_installed_en_us_dictionary_when_present() {
        if !Path::new("/usr/share/hunspell/en_US.dic").exists()
            && !Path::new("/usr/share/myspell/dicts/en_US.dic").exists()
        {
            return;
        }
        let service = SpellService::new();
        let status = service.set_language("en_US").expect("load en_US");
        assert!(status.available);
        let unknown = service
            .check(&["hello".to_string(), "wrld".to_string()])
            .expect("check");
        assert_eq!(unknown, vec!["wrld".to_string()]);
        assert!(!service.suggest("wrld").expect("suggest").is_empty());
    }

    #[test]
    fn reports_guidance_without_a_loaded_dictionary() {
        let service = SpellService::new();
        assert!(service.check(&["hello".to_string()]).is_err());
        assert!(service.suggest("hello").is_err());
    }
}

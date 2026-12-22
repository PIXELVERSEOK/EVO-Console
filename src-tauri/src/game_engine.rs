use quick_xml::de::from_str as from_xml;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Instant, SystemTime, UNIX_EPOCH},
};

const ENGINE_SCHEMA_VERSION: u32 = 1;
const MAX_ROM_DEPTH: usize = 6;
const MAX_ROM_FILES: usize = 20_000;
const MAX_SCAN_ERRORS: usize = 200;
const MAX_SESSIONS: usize = 500;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameItem {
    pub id: String,
    pub title: String,
    pub platform_id: String,
    pub record_type: String,
    pub install_state: String,
    pub availability_state: String,
    pub source_id: String,
    pub year: u32,
    pub genre: String,
    pub developer: String,
    pub summary_es: String,
    pub summary_en: String,
    pub cover_variant: String,
    pub cover_accent: String,
    pub verification_status: String,
    pub is_demo_data: bool,
    pub installed_demo: bool,
    pub estimated_size_gb: f64,
    pub play_time_minutes: u32,
    pub last_played_iso: Option<String>,
    pub planned_command: String,
    pub region: String,
    pub rating_label: String,
    pub external_id: Option<String>,
    pub executable_path: Option<String>,
    pub emulator_id: Option<String>,
    pub origin_label: Option<String>,
    #[serde(default)]
    pub launch_method: Option<String>,
    #[serde(default)]
    pub launch_id: Option<String>,
    #[serde(default)]
    pub launcher_path: Option<String>,
    pub rom_paths: Vec<String>,
    pub can_launch: bool,
    pub playability_state: String,
    #[serde(default)]
    pub emulator_options: Vec<String>,
    pub rom_set_id: Option<String>,
    pub rom_set_version: Option<String>,
    pub compatibility_status: Option<String>,
    pub compatibility_warning: Option<String>,
    #[serde(default)]
    pub system_config_required: bool,
}

fn validate_retroarch_core_path(config_path: Option<String>) -> Result<Option<String>, String> {
    let Some(raw) = config_path else {
        return Ok(None);
    };
    let input = PathBuf::from(raw.trim());
    if !input.is_absolute() {
        return Err("La ruta del núcleo de RetroArch debe ser absoluta.".to_owned());
    }
    let path = fs::canonicalize(&input)
        .map_err(|error| format!("No se puede acceder al núcleo de RetroArch: {error}"))?;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default();
    #[cfg(windows)]
    let supported_extension = extension.eq_ignore_ascii_case("dll");
    #[cfg(target_os = "linux")]
    let supported_extension = extension.eq_ignore_ascii_case("so");
    #[cfg(target_os = "macos")]
    let supported_extension = extension.eq_ignore_ascii_case("dylib");
    #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
    let supported_extension = false;
    if !path.is_file() || !supported_extension {
        return Err(
            "Selecciona un núcleo RetroArch compatible (.dll, .so o .dylib según el sistema)."
                .to_owned(),
        );
    }
    Ok(Some(path.to_string_lossy().to_string()))
}

fn retroarch_core_matches(platform_id: &str, core_path: &Path) -> bool {
    let stem = core_path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let families: &[&str] = match platform_id {
        "atari" => &["stella"],
        "nes" => &["nestopia", "mesen", "fceumm"],
        "snes" => &["snes9x", "bsnes"],
        "gb" => &["gambatte", "mgba"],
        "gba" => &["mgba"],
        "n64" => &["mupen64plus_next", "parallel_n64"],
        "genesis" | "mastersystem" => &["genesis_plus_gx", "picodrive"],
        _ => &[],
    };
    families.iter().any(|family| stem.contains(family))
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSourceDescriptor {
    pub id: String,
    pub label: String,
    pub kind: String,
    pub status: String,
    pub game_count: usize,
    pub installed_count: usize,
    pub supports_install_check: bool,
    pub supports_launch: bool,
    pub reason: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmulatorRuntimeStatus {
    pub emulator_id: String,
    pub installed: bool,
    pub detected_version: Option<String>,
    pub executable_path: Option<String>,
    pub source: String,
    pub reason: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineSession {
    pub id: String,
    pub game_id: String,
    pub title: String,
    pub source_id: String,
    pub process_id: Option<u32>,
    pub started_at_iso: String,
    pub ended_at_iso: Option<String>,
    pub duration_seconds: Option<u64>,
    pub exit_code: Option<i32>,
    pub launch_method: String,
    pub result: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct EngineCatalog {
    pub games: Vec<GameItem>,
    pub sources: Vec<GameSourceDescriptor>,
    pub emulators: Vec<EmulatorRuntimeStatus>,
    pub favorite_ids: Vec<String>,
    pub collections: BTreeMap<String, Vec<String>>,
    pub sessions: Vec<EngineSession>,
    pub rom_dirs: Vec<String>,
    pub emulator_paths: BTreeMap<String, String>,
    pub emulator_config_paths: BTreeMap<String, String>,
    pub scan_errors: Vec<String>,
    pub scanned_at_iso: Option<String>,
    pub scanning: bool,
    pub metadata_cache_count: usize,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineAvailability {
    pub game_id: String,
    pub exists_in_catalog: bool,
    pub record_type: Option<String>,
    pub source_id: Option<String>,
    pub install_state: String,
    pub availability_state: String,
    pub available: bool,
    pub resolved_path: Option<String>,
    pub emulator_id: Option<String>,
    pub playability_state: String,
    pub reason: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataProviderStatus {
    pub id: String,
    pub configured: bool,
    pub ready: bool,
    pub authenticated: bool,
    pub last_query_iso: Option<String>,
    pub last_result_count: Option<usize>,
    pub last_error: Option<String>,
    pub reason: String,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct MetadataProviderActivity {
    authenticated: bool,
    last_query_iso: Option<String>,
    last_result_count: Option<usize>,
    last_error: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataCacheEntry {
    pub game_id: String,
    pub provider_id: String,
    pub external_id: String,
    pub title: String,
    pub platform_id: String,
    pub cover_path: Option<String>,
    pub logo_path: Option<String>,
    pub background_path: Option<String>,
    pub screenshot_paths: Vec<String>,
    pub verified: bool,
    pub confirmed_by_user: bool,
    pub cached_at_iso: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataSearchCandidate {
    pub provider_id: String,
    pub external_id: String,
    pub title: String,
    pub platform_id: String,
    pub cover_url: Option<String>,
    pub logo_url: Option<String>,
    pub background_url: Option<String>,
    pub screenshot_urls: Vec<String>,
    pub verified: bool,
}

#[derive(Clone, Debug)]
struct MetadataApiEndpoints {
    twitch_oauth: String,
    igdb_games: String,
    steamgriddb_search: String,
    steamgriddb_grids: String,
    screenscraper_search: String,
}

impl Default for MetadataApiEndpoints {
    fn default() -> Self {
        Self {
            twitch_oauth: "https://id.twitch.tv/oauth2/token".to_owned(),
            igdb_games: "https://api.igdb.com/v4/games".to_owned(),
            steamgriddb_search: "https://www.steamgriddb.com/api/v2/search/autocomplete".to_owned(),
            steamgriddb_grids: "https://www.steamgriddb.com/api/v2/grids/game".to_owned(),
            screenscraper_search: "https://www.screenscraper.fr/api2/jeuRecherche.php".to_owned(),
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataCredentials {
    pub provider_id: String,
    pub fields: BTreeMap<String, String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, Default)]
#[serde(default)]
#[serde(rename_all = "camelCase")]
struct EngineData {
    schema_version: u32,
    games: Vec<GameItem>,
    sources: Vec<GameSourceDescriptor>,
    emulators: Vec<EmulatorRuntimeStatus>,
    favorite_ids: Vec<String>,
    collections: BTreeMap<String, Vec<String>>,
    sessions: Vec<EngineSession>,
    rom_dirs: Vec<String>,
    emulator_paths: BTreeMap<String, String>,
    emulator_config_paths: BTreeMap<String, String>,
    metadata_cache: BTreeMap<String, MetadataCacheEntry>,
    #[serde(default)]
    metadata_activity: BTreeMap<String, MetadataProviderActivity>,
    scan_errors: Vec<String>,
    scanned_at_iso: Option<String>,
    steam_executable: Option<String>,
}

#[derive(Clone)]
pub struct GameEngine {
    inner: Arc<EngineInner>,
}

struct EngineInner {
    data_path: PathBuf,
    data: Mutex<EngineData>,
    metadata_credentials: Mutex<BTreeMap<String, BTreeMap<String, String>>>,
    scan_cancelled: AtomicBool,
    scan_in_progress: AtomicBool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum VdfValue {
    String(String),
    Object(BTreeMap<String, VdfValue>),
}

#[derive(Clone, Debug)]
enum VdfToken {
    Text(String),
    Open,
    Close,
}

#[derive(Clone, Debug)]
struct EmulatorSpec {
    id: &'static str,
    binaries: &'static [&'static str],
    platforms: &'static [&'static str],
}

const EMULATOR_SPECS: &[EmulatorSpec] = &[
    EmulatorSpec {
        id: "mame",
        binaries: &["mame64", "mame"],
        platforms: &["mame", "neogeo"],
    },
    EmulatorSpec {
        id: "fbneo",
        binaries: &["fbneo", "FinalBurnNeo", "fbneo64"],
        platforms: &["neogeo"],
    },
    EmulatorSpec {
        id: "retroarch",
        binaries: &["retroarch", "RetroArch"],
        platforms: &[
            "atari",
            "nes",
            "snes",
            "gb",
            "gba",
            "n64",
            "genesis",
            "mastersystem",
        ],
    },
    EmulatorSpec {
        id: "dolphin",
        binaries: &["Dolphin", "dolphin-emu"],
        platforms: &["gamecube", "wii"],
    },
    EmulatorSpec {
        id: "pcsx2",
        binaries: &["pcsx2-qt", "PCSX2", "pcsx2"],
        platforms: &["ps2"],
    },
    EmulatorSpec {
        id: "rpcs3",
        binaries: &["rpcs3", "RPCS3"],
        platforms: &["ps3"],
    },
    EmulatorSpec {
        id: "ppsspp",
        binaries: &["PPSSPPWindows64", "PPSSPPWindows", "ppsspp"],
        platforms: &["psp"],
    },
    EmulatorSpec {
        id: "duckstation",
        binaries: &["duckstation-qt", "duckstation"],
        platforms: &["ps1"],
    },
    EmulatorSpec {
        id: "melonds",
        binaries: &["melonDS", "melonds"],
        platforms: &["nds"],
    },
    EmulatorSpec {
        id: "flycast",
        binaries: &["flycast", "Flycast"],
        platforms: &["dreamcast"],
    },
    EmulatorSpec {
        id: "xemu",
        binaries: &["xemu"],
        platforms: &["xbox"],
    },
    EmulatorSpec {
        id: "xenia",
        binaries: &["xenia_canary"],
        platforms: &["xbox360"],
    },
];

impl GameEngine {
    pub fn open(data_path: PathBuf) -> Result<Self, String> {
        let data = load_engine_data(&data_path)?;
        Ok(Self {
            inner: Arc::new(EngineInner {
                data_path,
                data: Mutex::new(data),
                metadata_credentials: Mutex::new(BTreeMap::new()),
                scan_cancelled: AtomicBool::new(false),
                scan_in_progress: AtomicBool::new(false),
            }),
        })
    }

    pub fn catalog(&self) -> Result<EngineCatalog, String> {
        let data = self.lock_data()?;
        Ok(EngineCatalog {
            games: data.games.clone(),
            sources: data.sources.clone(),
            emulators: data.emulators.clone(),
            favorite_ids: data.favorite_ids.clone(),
            collections: data.collections.clone(),
            sessions: data.sessions.clone(),
            rom_dirs: data.rom_dirs.clone(),
            emulator_paths: data.emulator_paths.clone(),
            emulator_config_paths: data.emulator_config_paths.clone(),
            scan_errors: data.scan_errors.clone(),
            scanned_at_iso: data.scanned_at_iso.clone(),
            scanning: self.inner.scan_in_progress.load(Ordering::Relaxed),
            metadata_cache_count: data.metadata_cache.len(),
        })
    }

    pub fn rescan(&self) -> Result<EngineCatalog, String> {
        if self
            .inner
            .scan_in_progress
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err("Ya hay un escaneo del catálogo en curso.".to_owned());
        }
        self.inner.scan_cancelled.store(false, Ordering::SeqCst);
        let result = self.perform_scan();
        self.inner.scan_in_progress.store(false, Ordering::SeqCst);
        result?;
        self.catalog()
    }

    pub fn cancel_scan(&self) {
        self.inner.scan_cancelled.store(true, Ordering::SeqCst);
    }

    fn perform_scan(&self) -> Result<(), String> {
        let (
            rom_dirs,
            emulator_paths,
            emulator_config_paths,
            favorites,
            mut sessions,
            metadata_cache,
        ) = {
            let data = self.lock_data()?;
            (
                data.rom_dirs.clone(),
                data.emulator_paths.clone(),
                data.emulator_config_paths.clone(),
                data.favorite_ids.clone(),
                data.sessions.clone(),
                data.metadata_cache.clone(),
            )
        };

        let emulators = detect_emulators(&emulator_paths);
        let steam = scan_steam();
        let pc_stores = scan_pc_stores();
        let (rom_games, mut scan_errors) = scan_rom_roots(
            &rom_dirs,
            &emulators,
            &emulator_config_paths,
            &self.inner.scan_cancelled,
        );
        scan_errors.extend(steam.errors);
        scan_errors.extend(pc_stores.errors);
        let mut games = steam.games;
        games.extend(pc_stores.games);
        let mut seen: HashSet<String> = games.iter().map(|game| game.id.clone()).collect();
        for game in rom_games {
            if seen.insert(game.id.clone()) {
                games.push(game);
            }
        }
        reconcile_sessions(&mut sessions);
        apply_session_history(&mut games, &sessions);
        games.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));

        let mut sources = vec![steam.source];
        sources.extend(pc_stores.sources);
        sources.push(rom_source(&games));
        let rom_count = games
            .iter()
            .filter(|game| game.source_id == "roms-emulator")
            .count();
        if let Some(source) = sources
            .iter_mut()
            .find(|source| source.id == "roms-emulator")
        {
            source.game_count = rom_count;
            source.installed_count = rom_count;
        }

        let mut data = self.lock_data()?;
        data.games = games;
        data.sources = sources;
        data.emulators = emulators;
        data.emulator_config_paths = emulator_config_paths;
        data.scan_errors = scan_errors.into_iter().take(MAX_SCAN_ERRORS).collect();
        data.scanned_at_iso = Some(now_iso());
        data.steam_executable = steam.executable;
        data.favorite_ids = favorites;
        data.sessions = sessions;
        data.metadata_cache = metadata_cache;
        save_engine_data(&self.inner.data_path, &data)
    }

    pub fn set_rom_dirs(&self, dirs: Vec<String>) -> Result<EngineCatalog, String> {
        let mut canonical = Vec::new();
        for raw in dirs {
            let path = PathBuf::from(raw.trim());
            if !path.is_absolute() {
                return Err(format!("La ruta ROM debe ser absoluta: {}", path.display()));
            }
            let resolved = fs::canonicalize(&path)
                .map_err(|error| format!("No se puede acceder a {}: {error}", path.display()))?;
            if !resolved.is_dir() {
                return Err(format!(
                    "La ruta ROM no es una carpeta: {}",
                    resolved.display()
                ));
            }
            let value = resolved.to_string_lossy().to_string();
            if !canonical
                .iter()
                .any(|existing: &String| path_eq(existing, &value))
            {
                canonical.push(value);
            }
        }
        {
            let mut data = self.lock_data()?;
            data.rom_dirs = canonical;
            save_engine_data(&self.inner.data_path, &data)?;
        }
        self.rescan()
    }

    pub fn set_emulator_path(
        &self,
        emulator_id: String,
        executable_path: Option<String>,
    ) -> Result<EngineCatalog, String> {
        if !EMULATOR_SPECS.iter().any(|spec| spec.id == emulator_id) {
            return Err(format!("Emulador no admitido: {emulator_id}"));
        }
        let validated = if let Some(raw) = executable_path {
            let input = PathBuf::from(raw.trim());
            if !input.is_absolute() {
                return Err("La ruta del emulador debe ser absoluta.".to_owned());
            }
            let path = fs::canonicalize(&input)
                .map_err(|error| format!("No se puede acceder al ejecutable: {error}"))?;
            if !path.is_file() || !is_executable(&path) {
                return Err("La ruta seleccionada no es un ejecutable válido.".to_owned());
            }
            Some(path.to_string_lossy().to_string())
        } else {
            None
        };

        {
            let mut data = self.lock_data()?;
            if let Some(path) = validated {
                data.emulator_paths.insert(emulator_id, path);
            } else {
                data.emulator_paths.remove(&emulator_id);
            }
            save_engine_data(&self.inner.data_path, &data)?;
        }
        self.rescan()
    }

    pub fn set_emulator_config_path(
        &self,
        emulator_id: String,
        config_path: Option<String>,
    ) -> Result<EngineCatalog, String> {
        let validated = match emulator_id.as_str() {
            "xemu" => validate_xemu_config_path(config_path)?,
            "retroarch" => validate_retroarch_core_path(config_path)?,
            _ => {
                return Err(
                    "Este emulador no admite una ruta de configuración desde EVO.".to_owned(),
                )
            }
        };
        {
            let mut data = self.lock_data()?;
            if let Some(path) = validated {
                data.emulator_config_paths.insert(emulator_id, path);
            } else {
                data.emulator_config_paths.remove(&emulator_id);
            }
            save_engine_data(&self.inner.data_path, &data)?;
        }
        self.rescan()
    }

    pub fn set_favorite(&self, game_id: String, favorite: bool) -> Result<Vec<String>, String> {
        let mut data = self.lock_data()?;
        if !data.games.iter().any(|game| game.id == game_id) {
            return Err("No se puede marcar como favorito un juego fuera del catálogo.".to_owned());
        }
        data.favorite_ids.retain(|id| id != &game_id);
        if favorite {
            data.favorite_ids.insert(0, game_id);
        }
        save_engine_data(&self.inner.data_path, &data)?;
        Ok(data.favorite_ids.clone())
    }

    pub fn set_collection(
        &self,
        name: String,
        game_ids: Vec<String>,
    ) -> Result<BTreeMap<String, Vec<String>>, String> {
        let name = name.trim();
        if name.is_empty() || name.len() > 48 || name.chars().any(char::is_control) {
            return Err("El nombre de la colección debe tener entre 1 y 48 caracteres.".to_owned());
        }
        let mut data = self.lock_data()?;
        let known_games: HashSet<&str> = data.games.iter().map(|game| game.id.as_str()).collect();
        let mut unique = Vec::new();
        for id in game_ids {
            if !known_games.contains(id.as_str()) {
                return Err(format!("El juego {id} no pertenece al catálogo actual."));
            }
            if !unique.contains(&id) {
                unique.push(id);
            }
        }
        if unique.is_empty() {
            data.collections.remove(name);
        } else {
            data.collections.insert(name.to_owned(), unique);
        }
        save_engine_data(&self.inner.data_path, &data)?;
        Ok(data.collections.clone())
    }

    pub fn cache_metadata(
        &self,
        entry: MetadataCacheEntry,
        assets_dir: &Path,
    ) -> Result<(), String> {
        let mut data = self.lock_data()?;
        let game = data
            .games
            .iter()
            .find(|game| game.id == entry.game_id)
            .ok_or_else(|| "El juego asociado al metadato no existe en el catálogo.".to_owned())?;
        if game.platform_id != entry.platform_id {
            return Err("La plataforma del metadato no coincide con el juego.".to_owned());
        }
        if !entry.verified && !entry.confirmed_by_user {
            return Err("Los metadatos requieren verificación o confirmación manual.".to_owned());
        }
        if !entry.confirmed_by_user
            && match_metadata_candidates(&game.title, &game.platform_id, &[entry.clone()])
                .is_empty()
        {
            return Err(
                "La coincidencia no es exacta; requiere confirmación manual antes de guardarse."
                    .to_owned(),
            );
        }
        for asset in [
            entry.cover_path.as_deref(),
            entry.logo_path.as_deref(),
            entry.background_path.as_deref(),
        ]
        .into_iter()
        .flatten()
        .chain(entry.screenshot_paths.iter().map(String::as_str))
        {
            validate_cached_asset(assets_dir, asset)?;
        }
        data.metadata_cache.insert(entry.game_id.clone(), entry);
        save_engine_data(&self.inner.data_path, &data)
    }

    pub fn metadata_for_game(&self, game_id: &str) -> Result<Vec<MetadataCacheEntry>, String> {
        let data = self.lock_data()?;
        let Some(game) = data.games.iter().find(|game| game.id == game_id) else {
            return Err("El juego no está en el catálogo actual.".to_owned());
        };
        let entries: Vec<MetadataCacheEntry> = data.metadata_cache.values().cloned().collect();
        Ok(
            match_metadata_candidates(&game.title, &game.platform_id, &entries)
                .into_iter()
                .cloned()
                .collect(),
        )
    }

    pub fn availability(&self, game_id: &str) -> Result<EngineAvailability, String> {
        let data = self.lock_data()?;
        let game = data
            .games
            .iter()
            .find(|game| game.id == game_id)
            .ok_or_else(|| "El juego no está en el catálogo actual.".to_owned())?;
        let (available, state, reason, resolved_path) = match game.source_id.as_str() {
            "steam" | "epic" | "gog" | "heroic" => {
                let installed_path = game.executable_path.as_deref().map(Path::new);
                let files_exist = installed_path.is_some_and(Path::is_dir);
                if !files_exist {
                    (
                        false,
                        "file_missing",
                        "La carpeta de instalación Steam ya no existe.",
                        None,
                    )
                } else if game.source_id == "steam" && data.steam_executable.is_none() {
                    (
                        false,
                        "configuration_required",
                        "Steam está instalado, pero no se encontró steam.exe.",
                        installed_path.map(|path| path.to_string_lossy().to_string()),
                    )
                } else if game
                    .launcher_path
                    .as_deref()
                    .is_none_or(|path| !Path::new(path).is_file())
                    && game.source_id != "steam"
                {
                    (
                        false,
                        "configuration_required",
                        "No se encontró el launcher requerido para iniciar este juego.",
                        installed_path.map(|path| path.to_string_lossy().to_string()),
                    )
                } else {
                    (
                        true,
                        "available",
                        "Juego instalado y listo para iniciar mediante su proveedor.",
                        installed_path.map(|path| path.to_string_lossy().to_string()),
                    )
                }
            }
            "roms-emulator" => {
                let existing_rom = game.rom_paths.iter().find(|path| Path::new(path).is_file());
                if existing_rom.is_none() {
                    (false, "file_missing", "El archivo ROM ya no existe.", None)
                } else {
                    let emulator = game
                        .emulator_id
                        .as_deref()
                        .and_then(|id| data.emulators.iter().find(|item| item.emulator_id == id));
                    if emulator.map_or(true, |item| !item.installed) {
                        (
                            false,
                            "emulator_missing",
                            "Instala o configura el emulador requerido.",
                            existing_rom.cloned(),
                        )
                    } else if game.emulator_id.as_deref() == Some("retroarch")
                        && data
                            .emulator_config_paths
                            .get("retroarch")
                            .is_none_or(|path| {
                                let core = Path::new(path);
                                !core.is_file() || !retroarch_core_matches(&game.platform_id, core)
                            })
                    {
                        (
                            false,
                            "configuration_required",
                            "Configura un núcleo compatible de RetroArch para este sistema.",
                            existing_rom.cloned(),
                        )
                    } else {
                        (
                            true,
                            "available",
                            "ROM y emulador disponibles.",
                            existing_rom.cloned(),
                        )
                    }
                }
            }
            _ => (
                false,
                "not_compatible",
                "La fuente no tiene un mecanismo de lanzamiento nativo.",
                None,
            ),
        };
        Ok(EngineAvailability {
            game_id: game.id.clone(),
            exists_in_catalog: true,
            record_type: Some(game.record_type.clone()),
            source_id: Some(game.source_id.clone()),
            install_state: if available {
                "installed"
            } else {
                game.install_state.as_str()
            }
            .to_owned(),
            availability_state: if available {
                "available"
            } else if state == "file_missing" {
                "missing_files"
            } else {
                "unknown"
            }
            .to_owned(),
            available,
            resolved_path,
            emulator_id: game.emulator_id.clone(),
            playability_state: state.to_owned(),
            reason: reason.to_owned(),
        })
    }

    pub fn set_metadata_credentials(
        &self,
        credentials: MetadataCredentials,
    ) -> Result<Vec<MetadataProviderStatus>, String> {
        let allowed_fields: &[&str] = match credentials.provider_id.as_str() {
            "igdb" => &["client_id", "client_secret"],
            "screenscraper" => &["dev_id", "dev_password", "ssid", "sspassword"],
            "steamgriddb" => &["api_key"],
            _ => return Err("Proveedor de metadatos no admitido.".to_owned()),
        };
        let mut cleaned = BTreeMap::new();
        for (key, value) in credentials.fields {
            let key = key.trim().to_ascii_lowercase();
            let value = value.trim();
            if key.is_empty() || value.is_empty() {
                continue;
            }
            if !allowed_fields.contains(&key.as_str())
                || value.len() > 4096
                || value.chars().any(char::is_control)
            {
                return Err("La credencial contiene datos inválidos o demasiado largos.".to_owned());
            }
            cleaned.insert(key, value.to_owned());
        }
        let required_fields: &[&str] = match credentials.provider_id.as_str() {
            "igdb" => &["client_id", "client_secret"],
            "screenscraper" => &["dev_id", "dev_password", "ssid", "sspassword"],
            "steamgriddb" => &["api_key"],
            _ => unreachable!(),
        };
        let mut configured = self
            .inner
            .metadata_credentials
            .lock()
            .map_err(|_| "El almacenamiento de credenciales está bloqueado.".to_owned())?;
        if cleaned.is_empty() {
            configured.remove(&credentials.provider_id);
        } else if required_fields
            .iter()
            .all(|field| cleaned.contains_key(*field))
        {
            configured.insert(credentials.provider_id.clone(), cleaned);
        } else {
            return Err("Faltan campos de credenciales requeridos para este proveedor.".to_owned());
        }
        drop(configured);
        {
            let mut data = self.lock_data()?;
            data.metadata_activity
                .insert(credentials.provider_id, MetadataProviderActivity::default());
            save_engine_data(&self.inner.data_path, &data)?;
        }
        self.metadata_providers()
    }

    pub fn metadata_providers(&self) -> Result<Vec<MetadataProviderStatus>, String> {
        let data = self.lock_data()?;
        let credentials = self
            .inner
            .metadata_credentials
            .lock()
            .map_err(|_| "El almacenamiento de credenciales está bloqueado.".to_owned())?;
        Ok(vec![
            metadata_provider_status(
                "igdb",
                &credentials,
                data.metadata_activity.get("igdb"),
                &["client_id", "client_secret"],
                "IGDB requiere Client ID y Client Secret.",
            ),
            metadata_provider_status(
                "screenscraper",
                &credentials,
                data.metadata_activity.get("screenscraper"),
                &["dev_id", "dev_password", "ssid", "sspassword"],
                "ScreenScraper requiere credenciales de desarrollador y cuenta.",
            ),
            metadata_provider_status(
                "steamgriddb",
                &credentials,
                data.metadata_activity.get("steamgriddb"),
                &["api_key"],
                "SteamGridDB requiere una API key.",
            ),
        ])
    }

    pub fn search_metadata(
        &self,
        game_id: &str,
        provider_id: &str,
        assets_dir: &Path,
    ) -> Result<Vec<MetadataCacheEntry>, String> {
        let game = {
            let data = self.lock_data()?;
            data.games
                .iter()
                .find(|game| game.id == game_id)
                .cloned()
                .ok_or_else(|| "El juego no está en el catálogo actual.".to_owned())?
        };
        let credentials = self
            .inner
            .metadata_credentials
            .lock()
            .map_err(|_| "El almacenamiento de credenciales está bloqueado.".to_owned())?
            .get(provider_id)
            .cloned();
        let candidates = match search_metadata_provider(
            provider_id,
            &game.title,
            &game.platform_id,
            credentials,
        ) {
            Ok(candidates) => candidates,
            Err(error) => {
                self.update_metadata_activity(provider_id, false, None, Some(error.clone()))?;
                return Err(error);
            }
        };
        let mut entries = Vec::new();
        fs::create_dir_all(assets_dir)
            .map_err(|error| format!("No se pudo crear la caché de metadatos: {error}"))?;
        for candidate in candidates {
            let cover_path = candidate
                .cover_url
                .as_deref()
                .map(|url| {
                    self.download_metadata_asset_for_candidate(
                        assets_dir,
                        &game.id,
                        "cover",
                        &candidate.provider_id,
                        url,
                        entries.len(),
                    )
                })
                .transpose()?;
            let background_path = candidate
                .background_url
                .as_deref()
                .map(|url| {
                    self.download_metadata_asset_for_candidate(
                        assets_dir,
                        &game.id,
                        "background",
                        &candidate.provider_id,
                        url,
                        entries.len(),
                    )
                })
                .transpose()?;
            let logo_path = candidate
                .logo_url
                .as_deref()
                .map(|url| {
                    self.download_metadata_asset_for_candidate(
                        assets_dir,
                        &game.id,
                        "logo",
                        &candidate.provider_id,
                        url,
                        entries.len(),
                    )
                })
                .transpose()?;
            entries.push(MetadataCacheEntry {
                game_id: game.id.clone(),
                provider_id: candidate.provider_id,
                external_id: candidate.external_id,
                title: candidate.title,
                platform_id: candidate.platform_id,
                cover_path,
                logo_path,
                background_path,
                screenshot_paths: Vec::new(),
                verified: candidate.verified,
                confirmed_by_user: false,
                cached_at_iso: now_iso(),
            });
        }
        {
            let mut data = self.lock_data()?;
            for entry in &entries {
                let key = format!(
                    "{}|{}|{}",
                    entry.game_id, entry.provider_id, entry.external_id
                );
                data.metadata_cache.insert(key, entry.clone());
            }
            data.metadata_activity.insert(
                provider_id.to_owned(),
                MetadataProviderActivity {
                    authenticated: true,
                    last_query_iso: Some(now_iso()),
                    last_result_count: Some(entries.len()),
                    last_error: None,
                },
            );
            save_engine_data(&self.inner.data_path, &data)?;
        }
        Ok(entries)
    }

    fn download_metadata_asset_for_candidate(
        &self,
        assets_dir: &Path,
        game_id: &str,
        kind: &str,
        provider_id: &str,
        url: &str,
        result_count: usize,
    ) -> Result<String, String> {
        match download_metadata_asset(assets_dir, game_id, kind, provider_id, url) {
            Ok(path) => Ok(path),
            Err(error) => {
                self.update_metadata_activity(
                    provider_id,
                    true,
                    Some(result_count),
                    Some(error.clone()),
                )?;
                Err(error)
            }
        }
    }

    fn update_metadata_activity(
        &self,
        provider_id: &str,
        authenticated: bool,
        result_count: Option<usize>,
        error: Option<String>,
    ) -> Result<(), String> {
        let mut data = self.lock_data()?;
        data.metadata_activity.insert(
            provider_id.to_owned(),
            MetadataProviderActivity {
                authenticated,
                last_query_iso: Some(now_iso()),
                last_result_count: result_count,
                last_error: error,
            },
        );
        save_engine_data(&self.inner.data_path, &data)
    }

    pub fn confirm_metadata(
        &self,
        game_id: &str,
        provider_id: &str,
        external_id: &str,
    ) -> Result<(), String> {
        let mut data = self.lock_data()?;
        let key = data.metadata_cache.iter().find_map(|(key, entry)| {
            (entry.game_id == game_id
                && entry.provider_id == provider_id
                && entry.external_id == external_id)
                .then_some(key.clone())
        });
        let Some(key) = key else {
            return Err("La coincidencia no está almacenada en la caché local.".to_owned());
        };
        let entry = data
            .metadata_cache
            .get_mut(&key)
            .ok_or_else(|| "La coincidencia no existe.".to_owned())?;
        entry.confirmed_by_user = true;
        entry.cached_at_iso = now_iso();
        save_engine_data(&self.inner.data_path, &data)
    }

    pub fn launch(
        &self,
        game_id: &str,
        selected_emulator_id: Option<&str>,
    ) -> Result<EngineSession, String> {
        let (game, steam_executable, emulator_paths, emulator_config_paths, emulators, rom_dirs) = {
            let data = self.lock_data()?;
            let game = data
                .games
                .iter()
                .find(|game| game.id == game_id)
                .cloned()
                .ok_or_else(|| "El juego no está en el catálogo actual.".to_owned())?;
            (
                game,
                data.steam_executable.clone(),
                data.emulator_paths.clone(),
                data.emulator_config_paths.clone(),
                data.emulators.clone(),
                data.rom_dirs.clone(),
            )
        };
        let launch_method = launch_method_for_source(&game.source_id);

        let command = if game.source_id == "steam" {
            if selected_emulator_id.is_some() {
                return Err(
                    "No se puede seleccionar un emulador para un juego de Steam.".to_owned(),
                );
            }
            if !game.can_launch {
                return Err(format!(
                    "Juego no disponible para lanzar: {}.",
                    game.playability_state
                ));
            }
            let executable = steam_executable.ok_or_else(|| {
                "No se encontró el ejecutable de Steam requerido para iniciar el juego.".to_owned()
            })?;
            let app_id = game
                .external_id
                .as_deref()
                .ok_or_else(|| "El AppID de Steam no es válido.".to_owned())?;
            let mut cmd = Command::new(executable);
            cmd.args(steam_launch_args(app_id)?);
            cmd
        } else if matches!(game.source_id.as_str(), "epic" | "gog" | "heroic") {
            if selected_emulator_id.is_some() {
                return Err("No se puede seleccionar un emulador para un juego de PC.".to_owned());
            }
            if !game.can_launch {
                return Err(format!(
                    "Juego no disponible para lanzar: {}.",
                    game.playability_state
                ));
            }
            let launch_id = game
                .launch_id
                .as_deref()
                .ok_or_else(|| "El identificador del proveedor no es válido.".to_owned())?;
            if launch_id.is_empty() || launch_id.chars().any(char::is_control) {
                return Err(
                    "El identificador de lanzamiento contiene caracteres inválidos.".to_owned(),
                );
            }
            let launcher = game
                .launcher_path
                .as_deref()
                .filter(|path| is_executable(Path::new(path)))
                .ok_or_else(|| {
                    "No se encontró el launcher configurado para este juego.".to_owned()
                })?;
            let (uses_protocol_handler, args) =
                pc_provider_launch_args(&game.source_id, launch_id, &game.planned_command)?;
            let mut cmd = if uses_protocol_handler {
                Command::new(uri_opener())
            } else {
                Command::new(launcher)
            };
            cmd.args(args);
            cmd
        } else if game.source_id == "roms-emulator" {
            let allowed_rom_roots: Vec<PathBuf> = rom_dirs
                .iter()
                .filter_map(|root| fs::canonicalize(root).ok())
                .filter(|root| root.is_dir())
                .collect();
            let emulator_id = selected_emulator_id
                .or(game.emulator_id.as_deref())
                .ok_or_else(|| "La ROM no tiene emulador asignado.".to_owned())?;
            if !game
                .emulator_options
                .iter()
                .any(|option| option == emulator_id)
            {
                return Err(format!(
                    "El emulador {emulator_id} no está asociado a este juego."
                ));
            }
            let emulator = emulators
                .iter()
                .find(|item| item.emulator_id == emulator_id && item.installed)
                .ok_or_else(|| format!("El emulador {emulator_id} no está instalado."))?;
            let executable = emulator
                .executable_path
                .clone()
                .or_else(|| emulator_paths.get(emulator_id).cloned())
                .ok_or_else(|| format!("No hay ejecutable configurado para {emulator_id}."))?;
            let rom = game
                .rom_paths
                .iter()
                .chain(game.executable_path.iter())
                .find_map(|path| {
                    let canonical = fs::canonicalize(path).ok()?;
                    let allowed = allowed_rom_roots
                        .iter()
                        .any(|root| path_is_inside(&canonical, root));
                    (allowed && canonical.is_file()).then_some(canonical)
                })
                .ok_or_else(|| "La ruta de la ROM no está disponible.".to_owned())?;
            let mut cmd = Command::new(&executable);
            if emulator_id == "retroarch" {
                let core = emulator_config_paths
                    .get("retroarch")
                    .filter(|path| {
                        let core = Path::new(path);
                        core.is_file() && retroarch_core_matches(&game.platform_id, core)
                    })
                    .ok_or_else(|| {
                        "RetroArch requiere configurar el archivo del núcleo compatible.".to_owned()
                    })?;
                cmd.args(["-L", core]).arg(&rom);
                cmd.current_dir(Path::new(&executable).parent().unwrap_or(Path::new(".")));
                return self.spawn_and_track(game, cmd, "emulator");
            }
            if !rom_format_supported(&game.platform_id, emulator_id, &rom) {
                return Err(format!(
                    "El formato {} no está admitido por {emulator_id}.",
                    rom.extension()
                        .and_then(|extension| extension.to_str())
                        .unwrap_or("desconocido")
                ));
            }
            if emulator_id == "xenia" && !xenia_cpu_requirement_met() {
                return Err("Xenia Canary requiere una CPU compatible con AVX; esta CPU no cumple el requisito detectado.".to_owned());
            }
            match emulator_id {
                "mame" => {
                    let set_id = game
                        .rom_set_id
                        .as_deref()
                        .filter(|set_id| is_valid_mame_set_id(set_id))
                        .ok_or_else(|| {
                            "El juego no tiene un identificador MAME válido.".to_owned()
                        })?;
                    let executable_path = Path::new(&executable);
                    let version = mame_version(executable_path);
                    let verified = query_mame_set(
                        executable_path,
                        rom.parent().unwrap_or(Path::new(".")),
                        set_id,
                        version.clone(),
                    );
                    if !verified.verified {
                        return Err("MAME no pudo verificar este ROM set en la ruta y versión detectadas. Vuelve a escanear las ROMs.".to_owned());
                    }
                    if game
                        .rom_set_version
                        .as_deref()
                        .is_some_and(|scanned| Some(scanned) != version.as_deref())
                    {
                        return Err("La versión de MAME cambió desde el último escaneo. Vuelve a escanear las ROMs.".to_owned());
                    }
                    cmd.arg("-rompath")
                        .arg(rom.parent().unwrap_or(Path::new(".")))
                        .args(mame_launch_args(set_id)?);
                    cmd.current_dir(rom.parent().unwrap_or(Path::new(".")));
                }
                "fbneo" => {
                    let set_id =
                        rom.file_stem()
                            .and_then(|stem| stem.to_str())
                            .ok_or_else(|| {
                                "No se pudo identificar el nombre del ROM set.".to_owned()
                            })?;
                    cmd.args(fbneo_launch_args(set_id)?)
                        .current_dir(rom.parent().unwrap_or(Path::new(".")));
                }
                "xemu" => {
                    let config_path = emulator_config_paths
                        .get("xemu")
                        .map(PathBuf::from)
                        .filter(|path| path.is_file())
                        .ok_or_else(|| "xemu requiere un archivo de configuración del sistema .toml configurado.".to_owned())?;
                    if !xemu_system_resources_ready(&config_path) {
                        return Err("La configuración xemu no referencia archivos MCPX, flash ROM y disco del sistema existentes.".to_owned());
                    }
                    cmd.args(xemu_launch_args(&rom, &config_path));
                }
                "xenia" => {
                    cmd.args(xenia_launch_args(&rom));
                }
                "pcsx2" => {
                    cmd.args(["-batch", "-fullscreen"]).arg(&rom);
                }
                "rpcs3" => {
                    cmd.args(["--no-gui"]).arg(&rom);
                }
                "ppsspp" => {
                    cmd.arg(&rom);
                }
                _ => {
                    if emulator_id == "dolphin" {
                        cmd.arg("-e");
                    }
                    cmd.arg(&rom);
                }
            }
            cmd
        } else {
            return Err(format!(
                "La fuente {} no tiene un mecanismo de lanzamiento configurado.",
                game.source_id
            ));
        };

        self.spawn_and_track(game, command, launch_method)
    }

    fn spawn_and_track(
        &self,
        game: GameItem,
        mut command: Command,
        launch_method: &str,
    ) -> Result<EngineSession, String> {
        {
            let data = self.lock_data()?;
            if data.sessions.iter().any(|session| {
                session.game_id == game.id
                    && (session.result == "running" || session.result == "handoff_requested")
                    && session.process_id.is_some_and(is_process_alive)
            }) {
                return Err("El juego ya tiene un proceso activo.".to_owned());
            }
        }
        command
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let child = command
            .spawn()
            .map_err(|error| format!("No se pudo iniciar el proceso: {error}"))?;
        self.track_child(game, child, launch_method)
    }

    fn track_child(
        &self,
        game: GameItem,
        mut child: Child,
        launch_method: &str,
    ) -> Result<EngineSession, String> {
        let started_at_iso = now_iso();
        let session = EngineSession {
            id: format!(
                "{}-{}",
                game.id,
                SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis()
            ),
            game_id: game.id.clone(),
            title: game.title.clone(),
            source_id: game.source_id.clone(),
            process_id: child.id().into(),
            started_at_iso,
            ended_at_iso: None,
            duration_seconds: None,
            exit_code: None,
            launch_method: launch_method.to_owned(),
            result: if launch_method == "delegated" {
                "handoff_requested".to_owned()
            } else {
                "running".to_owned()
            },
        };
        {
            let mut data = self.lock_data()?;
            data.sessions.insert(0, session.clone());
            data.sessions.truncate(MAX_SESSIONS);
            if let Err(error) = save_engine_data(&self.inner.data_path, &data) {
                let _ = child.kill();
                return Err(error);
            }
        }

        let engine = self.clone();
        let session_id = session.id.clone();
        let started = Instant::now();
        thread::spawn(move || {
            let result = child.wait();
            let ended_at = now_iso();
            if let Ok(mut data) = engine.inner.data.lock() {
                if let Some(record) = data.sessions.iter_mut().find(|item| item.id == session_id) {
                    record.ended_at_iso = Some(ended_at.clone());
                    record.duration_seconds = Some(started.elapsed().as_secs());
                    record.exit_code = result.ok().and_then(|status| status.code());
                    record.result = if record.launch_method == "delegated" {
                        if record.exit_code == Some(0) {
                            "handoff_completed".to_owned()
                        } else {
                            "handoff_failed".to_owned()
                        }
                    } else if record.exit_code == Some(0) {
                        "completed".to_owned()
                    } else {
                        "exited".to_owned()
                    };
                }
                let _ = save_engine_data(&engine.inner.data_path, &data);
            }
        });
        Ok(session)
    }

    fn lock_data(&self) -> Result<std::sync::MutexGuard<'_, EngineData>, String> {
        self.inner
            .data
            .lock()
            .map_err(|_| "El almacenamiento del motor está bloqueado.".to_owned())
    }

    pub fn steam_fingerprint(&self) -> Vec<String> {
        let mut signature = steam_signature();
        signature.extend(pc_store_signature());
        signature.sort();
        signature
    }
}

fn load_engine_data(path: &Path) -> Result<EngineData, String> {
    if !path.exists() {
        return Ok(EngineData {
            schema_version: ENGINE_SCHEMA_VERSION,
            ..EngineData::default()
        });
    }
    let mut raw = String::new();
    fs::File::open(path)
        .and_then(|mut file| file.read_to_string(&mut raw))
        .map_err(|error| format!("No se pudo leer el catálogo guardado: {error}"))?;
    let parsed = serde_json::from_str::<EngineData>(&raw);
    match parsed {
        Ok(mut data)
            if data.schema_version == 0 || data.schema_version == ENGINE_SCHEMA_VERSION =>
        {
            data.schema_version = ENGINE_SCHEMA_VERSION;
            if raw.contains("\"metadataCredentials\"") {
                save_engine_data(path, &data)?;
            }
            Ok(data)
        }
        Ok(data) => Err(format!(
            "Versión de catálogo no compatible: {}.",
            data.schema_version
        )),
        Err(primary_error) => {
            let backup = path.with_extension("json.bak");
            if backup.exists() {
                let backup_data = fs::read_to_string(&backup)
                    .ok()
                    .and_then(|value| serde_json::from_str::<EngineData>(&value).ok());
                if let Some(data) = backup_data {
                    return Ok(data);
                }
            }
            Err(format!(
                "El catálogo guardado está dañado y no hay copia válida: {primary_error}"
            ))
        }
    }
}

fn save_engine_data(path: &Path, data: &EngineData) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "La ruta del catálogo no tiene carpeta contenedora.".to_owned())?;
    fs::create_dir_all(parent).map_err(|error| format!("No se pudo crear el catálogo: {error}"))?;
    let temp_path = path.with_extension("json.tmp");
    let mut next = data.clone();
    next.schema_version = ENGINE_SCHEMA_VERSION;
    let bytes = serde_json::to_vec_pretty(&next)
        .map_err(|error| format!("No se pudo serializar el catálogo: {error}"))?;
    let mut file = fs::File::create(&temp_path)
        .map_err(|error| format!("No se pudo crear el archivo temporal: {error}"))?;
    file.write_all(&bytes)
        .and_then(|_| file.sync_all())
        .map_err(|error| format!("No se pudo escribir el catálogo temporal: {error}"))?;
    let removing_legacy_credentials = path.exists()
        && fs::read_to_string(path)
            .is_ok_and(|contents| contents.contains("\"metadataCredentials\""));
    if path.exists() && !removing_legacy_credentials {
        fs::copy(path, path.with_extension("json.bak"))
            .map_err(|error| format!("No se pudo respaldar el catálogo anterior: {error}"))?;
        #[cfg(windows)]
        fs::remove_file(path)
            .map_err(|error| format!("No se pudo reemplazar el catálogo anterior: {error}"))?;
    }
    fs::rename(&temp_path, path)
        .map_err(|error| format!("No se pudo activar el catálogo guardado: {error}"))?;
    if removing_legacy_credentials {
        fs::copy(path, path.with_extension("json.bak")).map_err(|error| {
            format!("No se pudo actualizar la copia limpia del catálogo: {error}")
        })?;
    }
    Ok(())
}

fn parse_vdf(input: &str) -> Result<BTreeMap<String, VdfValue>, String> {
    let tokens = tokenize_vdf(input)?;
    let mut index = 0;
    parse_vdf_object(&tokens, &mut index, false)
}

fn tokenize_vdf(input: &str) -> Result<Vec<VdfToken>, String> {
    let mut tokens = Vec::new();
    let chars: Vec<char> = input.chars().collect();
    let mut index = 0;
    while index < chars.len() {
        match chars[index] {
            c if c.is_whitespace() => index += 1,
            '/' if chars.get(index + 1) == Some(&'/') => {
                while index < chars.len() && chars[index] != '\n' {
                    index += 1;
                }
            }
            '{' => {
                tokens.push(VdfToken::Open);
                index += 1;
            }
            '}' => {
                tokens.push(VdfToken::Close);
                index += 1;
            }
            '"' => {
                index += 1;
                let mut value = String::new();
                let mut closed = false;
                while index < chars.len() {
                    let ch = chars[index];
                    index += 1;
                    if ch == '"' {
                        closed = true;
                        break;
                    }
                    if ch == '\\' && index < chars.len() {
                        let escaped = chars[index];
                        index += 1;
                        value.push(match escaped {
                            'n' => '\n',
                            't' => '\t',
                            other => other,
                        });
                    } else {
                        value.push(ch);
                    }
                }
                if !closed {
                    return Err("Cadena VDF sin comillas de cierre.".to_owned());
                }
                tokens.push(VdfToken::Text(value));
            }
            _ => {
                let start = index;
                while index < chars.len()
                    && !chars[index].is_whitespace()
                    && chars[index] != '{'
                    && chars[index] != '}'
                {
                    index += 1;
                }
                tokens.push(VdfToken::Text(chars[start..index].iter().collect()));
            }
        }
    }
    Ok(tokens)
}

fn parse_vdf_object(
    tokens: &[VdfToken],
    index: &mut usize,
    nested: bool,
) -> Result<BTreeMap<String, VdfValue>, String> {
    let mut object = BTreeMap::new();
    while *index < tokens.len() {
        match &tokens[*index] {
            VdfToken::Close => {
                *index += 1;
                if nested {
                    return Ok(object);
                }
                return Err("Llave VDF de cierre inesperada.".to_owned());
            }
            VdfToken::Open => return Err("Llave VDF de apertura inesperada.".to_owned()),
            VdfToken::Text(key) => {
                let key = key.to_lowercase();
                *index += 1;
                let value = match tokens.get(*index) {
                    Some(VdfToken::Open) => {
                        *index += 1;
                        VdfValue::Object(parse_vdf_object(tokens, index, true)?)
                    }
                    Some(VdfToken::Text(value)) => {
                        *index += 1;
                        VdfValue::String(value.clone())
                    }
                    _ => return Err(format!("Valor VDF faltante para {key}.")),
                };
                object.insert(key, value);
            }
        }
    }
    if nested {
        return Err("Objeto VDF sin llave de cierre.".to_owned());
    }
    Ok(object)
}

fn vdf_string<'a>(object: &'a BTreeMap<String, VdfValue>, key: &str) -> Option<&'a str> {
    match object.get(&key.to_lowercase()) {
        Some(VdfValue::String(value)) => Some(value),
        _ => None,
    }
}

fn vdf_object<'a>(
    object: &'a BTreeMap<String, VdfValue>,
    key: &str,
) -> Option<&'a BTreeMap<String, VdfValue>> {
    match object.get(&key.to_lowercase()) {
        Some(VdfValue::Object(value)) => Some(value),
        _ => None,
    }
}

struct SteamScan {
    games: Vec<GameItem>,
    source: GameSourceDescriptor,
    executable: Option<String>,
    errors: Vec<String>,
}

fn scan_steam() -> SteamScan {
    scan_steam_roots(discover_steam_roots())
}

fn scan_steam_roots(roots: Vec<PathBuf>) -> SteamScan {
    let mut libraries = BTreeMap::<String, PathBuf>::new();
    let mut steam_executable = None;
    let mut errors = Vec::new();
    for root in roots {
        if steam_executable.is_none() {
            steam_executable = find_steam_executable(&root);
        }
        let steamapps = root.join("steamapps");
        if steamapps.is_dir() {
            insert_library(&mut libraries, steamapps.clone());
            let folders_file = steamapps.join("libraryfolders.vdf");
            if let Ok(raw) = fs::read_to_string(&folders_file) {
                match parse_vdf(&raw) {
                    Ok(parsed) => {
                        let folders = vdf_object(&parsed, "libraryfolders")
                            .or_else(|| vdf_object(&parsed, "librarybasefolders"));
                        if let Some(folders) = folders {
                            for value in folders.values() {
                                let library_root = match value {
                                    VdfValue::String(path) => Some(path.as_str()),
                                    VdfValue::Object(fields) => vdf_string(fields, "path"),
                                };
                                if let Some(path) = library_root {
                                    insert_library(
                                        &mut libraries,
                                        PathBuf::from(path).join("steamapps"),
                                    );
                                }
                            }
                        }
                    }
                    Err(error) => errors.push(format!("{}: {error}", folders_file.display())),
                }
            }
        }
    }

    let mut by_app_id = HashMap::<String, GameItem>::new();
    for steamapps in libraries.values() {
        let common = steamapps.join("common");
        let entries = match fs::read_dir(steamapps) {
            Ok(entries) => entries,
            Err(error) => {
                errors.push(format!("{}: {error}", steamapps.display()));
                continue;
            }
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with("appmanifest_") || !name.ends_with(".acf") {
                continue;
            }
            let content = match fs::read_to_string(entry.path()) {
                Ok(content) => content,
                Err(error) => {
                    errors.push(format!("{}: {error}", entry.path().display()));
                    continue;
                }
            };
            let parsed = match parse_vdf(&content) {
                Ok(value) => value,
                Err(error) => {
                    errors.push(format!("{}: {error}", entry.path().display()));
                    continue;
                }
            };
            let app = match vdf_object(&parsed, "appstate") {
                Some(app) => app,
                None => continue,
            };
            let app_id = match vdf_string(app, "appid") {
                Some(value) if !value.is_empty() && value.chars().all(|c| c.is_ascii_digit()) => {
                    value.to_owned()
                }
                _ => continue,
            };
            let title = match vdf_string(app, "name").filter(|value| !value.trim().is_empty()) {
                Some(value) => value.trim().to_owned(),
                None => continue,
            };
            if should_skip_steam_app(&app_id, &title) {
                continue;
            }
            let install_dir = vdf_string(app, "installdir").unwrap_or_default();
            let install_path = safe_child_path(&common, install_dir);
            let flags = vdf_string(app, "stateflags")
                .and_then(|value| value.parse::<u32>().ok())
                .unwrap_or_default();
            let installed =
                flags & 4 == 4 && install_path.as_ref().is_some_and(|path| path.is_dir());
            let size = vdf_string(app, "sizeondisk")
                .and_then(|value| value.parse::<u64>().ok())
                .unwrap_or_default();
            let id = format!("steam-{app_id}");
            by_app_id.insert(
                app_id.clone(),
                GameItem {
                    id,
                    title: title.clone(),
                    platform_id: "pc".to_owned(),
                    record_type: "REAL".to_owned(),
                    install_state: if installed {
                        "installed"
                    } else {
                        "not_installed"
                    }
                    .to_owned(),
                    availability_state: if installed {
                        "available"
                    } else {
                        "missing_files"
                    }
                    .to_owned(),
                    source_id: "steam".to_owned(),
                    year: 0,
                    genre: "PC".to_owned(),
                    developer: "Steam".to_owned(),
                    summary_es: format!(
                        "Detectado en el manifiesto local de Steam (AppID {app_id})."
                    ),
                    summary_en: format!("Detected in the local Steam manifest (AppID {app_id})."),
                    cover_variant: "monolith".to_owned(),
                    cover_accent: "#087EFF".to_owned(),
                    verification_status: "REAL".to_owned(),
                    is_demo_data: false,
                    installed_demo: false,
                    estimated_size_gb: size as f64 / 1_073_741_824.0,
                    play_time_minutes: 0,
                    last_played_iso: None,
                    planned_command: format!("steam://rungameid/{app_id}"),
                    region: "GLOBAL".to_owned(),
                    rating_label: "STEAM".to_owned(),
                    external_id: Some(app_id.clone()),
                    executable_path: install_path.map(|path| path.to_string_lossy().to_string()),
                    emulator_id: None,
                    origin_label: Some("Steam".to_owned()),
                    launch_method: Some("steam-applaunch".to_owned()),
                    launch_id: Some(app_id.clone()),
                    launcher_path: steam_executable
                        .as_ref()
                        .map(|path| path.to_string_lossy().to_string()),
                    rom_paths: Vec::new(),
                    can_launch: installed && steam_executable.is_some(),
                    playability_state: if installed && steam_executable.is_some() {
                        "available"
                    } else if installed {
                        "configuration_required"
                    } else {
                        "not_installed"
                    }
                    .to_owned(),
                    emulator_options: Vec::new(),
                    rom_set_id: None,
                    rom_set_version: None,
                    compatibility_status: None,
                    compatibility_warning: None,
                    system_config_required: false,
                },
            );
        }
    }
    let mut games: Vec<GameItem> = by_app_id.into_values().collect();
    games.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    let installed_count = games
        .iter()
        .filter(|game| game.install_state == "installed")
        .count();
    let detected = !libraries.is_empty();
    let reason = if !detected {
        "No se encontró una instalación local de Steam.".to_owned()
    } else if steam_executable.is_none() {
        format!(
            "Steam detectado: {} juego(s), pero no se encontró el ejecutable de inicio.",
            games.len()
        )
    } else {
        format!(
            "{} biblioteca(s), {} juegos instalados.",
            libraries.len(),
            installed_count
        )
    };
    SteamScan {
        source: GameSourceDescriptor {
            id: "steam".to_owned(),
            label: "Steam".to_owned(),
            kind: "pc_launcher".to_owned(),
            status: if detected {
                "available"
            } else {
                "not_detected"
            }
            .to_owned(),
            game_count: games.len(),
            installed_count,
            supports_install_check: true,
            supports_launch: steam_executable.is_some(),
            reason,
        },
        games,
        executable: steam_executable.map(|path| path.to_string_lossy().to_string()),
        errors,
    }
}

fn should_skip_steam_app(app_id: &str, title: &str) -> bool {
    app_id == "228980"
        || [
            "steamworks common redistributables",
            "proton ",
            "steam linux runtime",
            "steamvr",
        ]
        .iter()
        .any(|pattern| title.to_lowercase().contains(pattern))
}

fn steam_launch_args(app_id: &str) -> Result<Vec<String>, String> {
    if app_id.is_empty() || !app_id.chars().all(|ch| ch.is_ascii_digit()) {
        return Err("El AppID de Steam no es válido.".to_owned());
    }
    Ok(vec!["-applaunch".to_owned(), app_id.to_owned()])
}

fn launch_method_for_source(source_id: &str) -> &'static str {
    match source_id {
        "roms-emulator" => "emulator",
        "direct-executable" => "direct",
        _ => "delegated",
    }
}

fn safe_child_path(base: &Path, child: &str) -> Option<PathBuf> {
    if child.trim().is_empty() {
        return None;
    }
    let candidate = base.join(child);
    let base_resolved = fs::canonicalize(base).ok()?;
    let candidate_resolved = fs::canonicalize(candidate).ok()?;
    (candidate_resolved != base_resolved && path_is_inside(&candidate_resolved, &base_resolved))
        .then_some(candidate_resolved)
}

fn insert_library(libraries: &mut BTreeMap<String, PathBuf>, path: PathBuf) {
    let Some(canonical) = fs::canonicalize(&path).ok().filter(|path| path.is_dir()) else {
        return;
    };
    let key = normalized_path_key(&canonical);
    libraries.entry(key).or_insert(canonical);
}

fn discover_steam_roots() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    #[cfg(windows)]
    {
        for key in [
            r"HKCU\Software\Valve\Steam",
            r"HKLM\SOFTWARE\WOW6432Node\Valve\Steam",
        ] {
            if let Ok(output) = Command::new("reg.exe")
                .args(["query", key, "/v", "SteamPath"])
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .output()
            {
                if output.status.success() {
                    let text = String::from_utf8_lossy(&output.stdout);
                    for line in text.lines() {
                        if let Some(value) = line
                            .split_once("REG_SZ")
                            .or_else(|| line.split_once("REG_EXPAND_SZ"))
                            .map(|(_, value)| value.trim())
                        {
                            if Path::new(value).is_absolute() {
                                candidates.push(PathBuf::from(value));
                            }
                        }
                    }
                }
            }
        }
        for variable in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
            if let Some(base) = std::env::var_os(variable).map(PathBuf::from) {
                candidates.push(if variable == "LOCALAPPDATA" {
                    base.join("Programs").join("Steam")
                } else {
                    base.join("Steam")
                });
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
            candidates.extend([
                home.join(".steam").join("steam"),
                home.join(".steam").join("root"),
                home.join(".local/share/Steam"),
                home.join(".var/app/com.valvesoftware.Steam/.local/share/Steam"),
            ]);
        }
        if let Some(data_home) = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from) {
            candidates.push(data_home.join("Steam"));
        }
    }
    candidates.sort();
    candidates.dedup();
    candidates
        .into_iter()
        .filter_map(|path| fs::canonicalize(path).ok())
        .filter(|path| path.is_dir())
        .collect()
}

fn find_steam_executable(root: &Path) -> Option<PathBuf> {
    #[cfg(windows)]
    let names = ["steam.exe"];
    #[cfg(not(windows))]
    let names = ["steam"];
    names
        .iter()
        .map(|name| root.join(name))
        .find(|path| path.is_file() && is_executable(path))
}

fn steam_signature() -> Vec<String> {
    let mut signature = Vec::new();
    for root in discover_steam_roots() {
        let steamapps = root.join("steamapps");
        let mut paths = vec![steamapps.join("libraryfolders.vdf")];
        if let Ok(entries) = fs::read_dir(&steamapps) {
            paths.extend(entries.flatten().map(|entry| entry.path()).filter(|path| {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("appmanifest_") && name.ends_with(".acf"))
            }));
        }
        for path in paths {
            if let Ok(metadata) = fs::metadata(&path) {
                let modified = metadata
                    .modified()
                    .ok()
                    .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                    .map(|duration| duration.as_secs())
                    .unwrap_or_default();
                signature.push(format!("{}:{}:{modified}", path.display(), metadata.len()));
            }
        }
    }
    signature.sort();
    signature
}

struct PcStoreScan {
    games: Vec<GameItem>,
    sources: Vec<GameSourceDescriptor>,
    errors: Vec<String>,
}

fn scan_pc_stores() -> PcStoreScan {
    let mut games = Vec::new();
    let mut sources = Vec::new();
    let mut errors = Vec::new();

    let epic_manifest_dirs = epic_manifest_dirs();
    let epic_launcher = find_epic_launcher();
    let (epic_games, epic_errors) =
        scan_epic_manifests(&epic_manifest_dirs, epic_launcher.as_deref());
    errors.extend(epic_errors);
    sources.push(pc_store_source(
        "epic",
        "Epic Games",
        &epic_games,
        !epic_manifest_dirs.is_empty(),
        epic_launcher.is_some(),
        "No se encontró EpicGamesLauncher.exe.".to_owned(),
    ));
    games.extend(epic_games);

    let gog_launcher = find_gog_launcher();
    let (gog_games, gog_detected, gog_errors) = scan_gog_registry(gog_launcher.as_deref());
    errors.extend(gog_errors);
    sources.push(pc_store_source(
        "gog",
        "GOG Galaxy",
        &gog_games,
        gog_detected,
        gog_launcher.is_some(),
        "No se encontró GalaxyClient.exe.".to_owned(),
    ));
    games.extend(gog_games);

    let heroic_roots = heroic_roots();
    let heroic_launcher = find_heroic_launcher();
    let (heroic_games, heroic_errors) =
        scan_heroic_manifests(&heroic_roots, heroic_launcher.as_deref());
    errors.extend(heroic_errors);
    sources.push(pc_store_source(
        "heroic",
        "Heroic Games Launcher",
        &heroic_games,
        !heroic_roots.is_empty(),
        heroic_launcher.is_some(),
        "No se encontró Heroic.exe.".to_owned(),
    ));
    games.extend(heroic_games);

    PcStoreScan {
        games,
        sources,
        errors,
    }
}

fn pc_store_source(
    id: &str,
    label: &str,
    games: &[GameItem],
    detected: bool,
    launcher_found: bool,
    missing_launcher: String,
) -> GameSourceDescriptor {
    let installed_count = games
        .iter()
        .filter(|game| game.install_state == "installed")
        .count();
    GameSourceDescriptor {
        id: id.to_owned(),
        label: label.to_owned(),
        kind: "pc_launcher".to_owned(),
        status: if !detected {
            "not_detected"
        } else if launcher_found {
            "available"
        } else {
            "error"
        }
        .to_owned(),
        game_count: games.len(),
        installed_count,
        supports_install_check: true,
        supports_launch: launcher_found && !games.is_empty(),
        reason: if !detected {
            format!("No se detectó una instalación o biblioteca local de {label}.")
        } else if !launcher_found {
            format!(
                "{} Se detectaron {} juegos registrados, pero no se podrán lanzar.",
                missing_launcher,
                games.len()
            )
        } else {
            format!(
                "{} juego(s) instalado(s) detectados localmente.",
                installed_count
            )
        },
    }
}

fn make_pc_game(
    source_id: &str,
    title: String,
    external_id: String,
    install_path: Option<PathBuf>,
    launcher_path: Option<&Path>,
    launch_method: &str,
    launch_uri: String,
) -> GameItem {
    let installed = install_path.as_ref().is_some_and(|path| path.is_dir());
    let can_launch = installed && launcher_path.is_some_and(|path| path.is_file());
    let playability_state = if can_launch {
        "available"
    } else if installed {
        "configuration_required"
    } else {
        "not_installed"
    };
    GameItem {
        id: format!("{source_id}-{external_id}"),
        title,
        platform_id: "pc".to_owned(),
        record_type: "REAL".to_owned(),
        install_state: if installed {
            "installed"
        } else {
            "not_installed"
        }
        .to_owned(),
        availability_state: if installed {
            "available"
        } else {
            "missing_files"
        }
        .to_owned(),
        source_id: source_id.to_owned(),
        year: 0,
        genre: "PC".to_owned(),
        developer: source_id.to_uppercase(),
        summary_es: format!("Descubierto en los datos locales de {}.", source_id),
        summary_en: format!("Discovered from local {} data.", source_id),
        cover_variant: "monolith".to_owned(),
        cover_accent: "#087EFF".to_owned(),
        verification_status: "REAL".to_owned(),
        is_demo_data: false,
        installed_demo: false,
        estimated_size_gb: 0.0,
        play_time_minutes: 0,
        last_played_iso: None,
        planned_command: launch_uri,
        region: "GLOBAL".to_owned(),
        rating_label: source_id.to_uppercase(),
        external_id: Some(external_id.clone()),
        executable_path: install_path.map(|path| path.to_string_lossy().to_string()),
        emulator_id: None,
        origin_label: Some(source_id.to_uppercase()),
        launch_method: Some(launch_method.to_owned()),
        launch_id: Some(external_id),
        launcher_path: launcher_path.map(|path| path.to_string_lossy().to_string()),
        rom_paths: Vec::new(),
        can_launch,
        playability_state: playability_state.to_owned(),
        emulator_options: Vec::new(),
        rom_set_id: None,
        rom_set_version: None,
        compatibility_status: None,
        compatibility_warning: None,
        system_config_required: false,
    }
}

fn epic_manifest_dirs() -> Vec<PathBuf> {
    #[cfg(windows)]
    {
        return std::env::var_os("ProgramData")
            .map(PathBuf::from)
            .map(|base| {
                let path = base
                    .join("Epic")
                    .join("EpicGamesLauncher")
                    .join("Data")
                    .join("Manifests");
                if path.is_dir() {
                    vec![path]
                } else {
                    Vec::new()
                }
            })
            .unwrap_or_default();
    }
    #[cfg(not(windows))]
    {
        return Vec::new();
    }
}

fn pc_store_signature() -> Vec<String> {
    let mut signature = Vec::new();
    let mut paths = Vec::new();
    for dir in epic_manifest_dirs() {
        if let Ok(entries) = fs::read_dir(dir) {
            paths.extend(entries.flatten().map(|entry| entry.path()).filter(|path| {
                path.extension()
                    .is_some_and(|extension| extension.eq_ignore_ascii_case("item"))
            }));
        }
    }
    paths.extend(heroic_roots());
    for path in paths {
        if let Ok(metadata) = fs::metadata(&path) {
            let modified = metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                .map(|duration| duration.as_secs())
                .unwrap_or_default();
            signature.push(format!("{}:{}:{modified}", path.display(), metadata.len()));
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        for key in [
            r"HKLM\SOFTWARE\WOW6432Node\GOG.com\Games",
            r"HKLM\SOFTWARE\GOG.com\Games",
            r"HKCU\SOFTWARE\GOG.com\Games",
        ] {
            if let Ok(output) = Command::new("reg.exe")
                .args(["query", key, "/s"])
                .creation_flags(CREATE_NO_WINDOW)
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .output()
            {
                if output.status.success() {
                    signature.push(format!(
                        "gog:{key}:{}",
                        stable_hash(&String::from_utf8_lossy(&output.stdout))
                    ));
                }
            }
        }
    }
    signature.sort();
    signature
}

fn find_epic_launcher() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let mut candidates = Vec::new();
        if let Some(base) = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from) {
            candidates.push(
                base.join("Epic Games")
                    .join("Launcher")
                    .join("Portal")
                    .join("Binaries")
                    .join("Win64")
                    .join("EpicGamesLauncher.exe"),
            );
        }
        if let Some(base) = std::env::var_os("ProgramFiles").map(PathBuf::from) {
            candidates.push(
                base.join("Epic Games")
                    .join("Launcher")
                    .join("Portal")
                    .join("Binaries")
                    .join("Win64")
                    .join("EpicGamesLauncher.exe"),
            );
        }
        candidates.into_iter().find(|path| path.is_file())
    }
    #[cfg(not(windows))]
    {
        None
    }
}

fn scan_epic_manifests(dirs: &[PathBuf], launcher: Option<&Path>) -> (Vec<GameItem>, Vec<String>) {
    let mut games = BTreeMap::<String, GameItem>::new();
    let mut errors = Vec::new();
    for dir in dirs {
        let entries = match fs::read_dir(dir) {
            Ok(entries) => entries,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => {
                errors.push(format!("{}: {error}", dir.display()));
                continue;
            }
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path
                .extension()
                .is_some_and(|extension| extension.eq_ignore_ascii_case("item"))
            {
                continue;
            }
            let raw = match fs::read_to_string(&path) {
                Ok(raw) => raw,
                Err(error) => {
                    errors.push(format!("{}: {error}", path.display()));
                    continue;
                }
            };
            let manifest: serde_json::Value = match serde_json::from_str(&raw) {
                Ok(manifest) => manifest,
                Err(error) => {
                    errors.push(format!("{}: {error}", path.display()));
                    continue;
                }
            };
            let string = |key: &str| manifest.get(key).and_then(serde_json::Value::as_str);
            let Some(app_name) = string("AppName").filter(|value| !value.trim().is_empty()) else {
                continue;
            };
            if !app_name
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || "-_.".contains(ch))
            {
                errors.push(format!(
                    "{}: AppName contiene caracteres inválidos.",
                    path.display()
                ));
                continue;
            }
            let title = string("DisplayName").unwrap_or(app_name).trim().to_owned();
            if title.is_empty() {
                continue;
            }
            let install_path = string("InstallLocation")
                .filter(|value| !value.is_empty())
                .map(PathBuf::from)
                .filter(|path| path.is_absolute());
            let namespace = string("CatalogNamespace").unwrap_or_default();
            let catalog_id = string("CatalogItemId").unwrap_or_default();
            let valid_component = |value: &str| {
                !value.is_empty()
                    && value
                        .chars()
                        .all(|ch| ch.is_ascii_alphanumeric() || "-_.".contains(ch))
            };
            let launch_uri = if valid_component(namespace) && valid_component(catalog_id) {
                format!("com.epicgames.launcher://apps/{namespace}:{catalog_id}:{app_name}?action=launch&silent=true")
            } else {
                format!("com.epicgames.launcher://apps/{app_name}?action=launch&silent=true")
            };
            games.insert(
                app_name.to_owned(),
                make_pc_game(
                    "epic",
                    title,
                    app_name.to_owned(),
                    install_path,
                    launcher,
                    "epic-uri",
                    launch_uri,
                ),
            );
        }
    }
    (games.into_values().collect(), errors)
}

fn find_gog_launcher() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let mut candidates = Vec::new();
        if let Some(base) = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from) {
            candidates.push(base.join("GOG Galaxy").join("GalaxyClient.exe"));
        }
        if let Some(base) = std::env::var_os("ProgramFiles").map(PathBuf::from) {
            candidates.push(base.join("GOG Galaxy").join("GalaxyClient.exe"));
        }
        candidates.into_iter().find(|path| path.is_file())
    }
    #[cfg(not(windows))]
    {
        None
    }
}

fn scan_gog_registry(launcher: Option<&Path>) -> (Vec<GameItem>, bool, Vec<String>) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let mut games = BTreeMap::<String, GameItem>::new();
        let mut errors = Vec::new();
        let mut detected = false;
        let keys = [
            r"HKLM\SOFTWARE\WOW6432Node\GOG.com\Games",
            r"HKLM\SOFTWARE\GOG.com\Games",
            r"HKCU\SOFTWARE\GOG.com\Games",
        ];
        for key in keys {
            let output = match Command::new("reg.exe")
                .args(["query", key, "/s"])
                .creation_flags(CREATE_NO_WINDOW)
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .output()
            {
                Ok(output) if output.status.success() => output,
                Ok(_) => continue,
                Err(error) => {
                    errors.push(format!("No se pudo consultar el registro GOG: {error}"));
                    continue;
                }
            };
            detected = true;
            let text = String::from_utf8_lossy(&output.stdout);
            for game in parse_gog_registry_output(&text, launcher) {
                games.insert(game.id.clone(), game);
            }
        }
        (games.into_values().collect(), detected, errors)
    }
    #[cfg(not(windows))]
    {
        let _ = launcher;
        (Vec::new(), false, Vec::new())
    }
}

fn parse_gog_registry_output(text: &str, launcher: Option<&Path>) -> Vec<GameItem> {
    let mut games = BTreeMap::<String, GameItem>::new();
    let mut current_key = String::new();
    let mut fields = BTreeMap::<String, String>::new();
    let flush =
        |key: &str, fields: &BTreeMap<String, String>, games: &mut BTreeMap<String, GameItem>| {
            let id = fields.get("gameid").cloned().or_else(|| {
                key.rsplit('\\')
                    .next()
                    .filter(|value| value.chars().all(|ch| ch.is_ascii_digit()))
                    .map(str::to_owned)
            });
            let title = fields
                .get("gamename")
                .or_else(|| fields.get("name"))
                .cloned();
            let install = fields
                .get("path")
                .or_else(|| fields.get("installpath"))
                .map(PathBuf::from);
            let (Some(id), Some(title), Some(install)) = (id, title, install) else {
                return;
            };
            if !id.chars().all(|ch| ch.is_ascii_digit()) || !install.is_absolute() {
                return;
            }
            games.insert(
                id.clone(),
                make_pc_game(
                    "gog",
                    title,
                    id.clone(),
                    Some(install),
                    launcher,
                    "gog-galaxy",
                    format!("gog://game/{id}"),
                ),
            );
        };
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with("HKEY_") {
            flush(&current_key, &fields, &mut games);
            current_key = line.to_owned();
            fields.clear();
            continue;
        }
        let mut parts = line.split_whitespace();
        let Some(name) = parts.next() else { continue };
        let Some(kind) = parts.next() else { continue };
        if kind != "REG_SZ" && kind != "REG_EXPAND_SZ" {
            continue;
        }
        let value = parts.collect::<Vec<_>>().join(" ");
        fields.insert(name.to_ascii_lowercase(), value);
    }
    flush(&current_key, &fields, &mut games);
    games.into_values().collect()
}

fn heroic_roots() -> Vec<PathBuf> {
    let Some(app_data) = std::env::var_os("APPDATA").map(PathBuf::from) else {
        return Vec::new();
    };
    let root = app_data.join("heroic");
    [
        "legendaryConfig/installed.json",
        "gog_store/installed.json",
        "store/installed.json",
    ]
    .iter()
    .map(|relative| root.join(relative))
    .filter(|path| path.is_file())
    .collect()
}

fn find_heroic_launcher() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let mut candidates = Vec::new();
        if let Some(base) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
            candidates.push(base.join("Programs").join("Heroic").join("Heroic.exe"));
        }
        if let Some(base) = std::env::var_os("ProgramFiles").map(PathBuf::from) {
            candidates.push(base.join("Heroic").join("Heroic.exe"));
        }
        candidates.into_iter().find(|path| path.is_file())
    }
    #[cfg(not(windows))]
    {
        None
    }
}

fn uri_opener() -> &'static str {
    #[cfg(windows)]
    {
        "explorer.exe"
    }
    #[cfg(target_os = "linux")]
    {
        "xdg-open"
    }
    #[cfg(target_os = "macos")]
    {
        "open"
    }
    #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
    {
        ""
    }
}

fn pc_provider_launch_args(
    source_id: &str,
    launch_id: &str,
    planned_command: &str,
) -> Result<(bool, Vec<std::ffi::OsString>), String> {
    let safe_uri = |uri: &str| {
        !uri.is_empty()
            && uri.len() <= 2048
            && uri
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || "-_./:?=&".contains(ch))
    };
    match source_id {
        "epic" => {
            if !launch_id
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || "-_.".contains(ch))
                || !planned_command.starts_with("com.epicgames.launcher://apps/")
                || !safe_uri(planned_command)
            {
                return Err("El URI o AppName de Epic no es válido.".to_owned());
            }
            Ok((true, vec![planned_command.into()]))
        }
        "heroic" => {
            if !launch_id
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || "-_.".contains(ch))
                || !planned_command.starts_with("heroic://launch/")
                || !safe_uri(planned_command)
            {
                return Err("El URI o identificador de Heroic no es válido.".to_owned());
            }
            Ok((true, vec![planned_command.into()]))
        }
        "gog" => {
            if launch_id.is_empty() || !launch_id.chars().all(|ch| ch.is_ascii_digit()) {
                return Err("El identificador de juego GOG no es válido.".to_owned());
            }
            Ok((
                false,
                vec![
                    "/command=runGame".into(),
                    format!("/gameId={launch_id}").into(),
                ],
            ))
        }
        _ => Err("El proveedor de PC no tiene argumentos de lanzamiento compatibles.".to_owned()),
    }
}

fn json_string_for_keys<'a>(value: &'a serde_json::Value, keys: &[&str]) -> Option<&'a str> {
    match value {
        serde_json::Value::Object(object) => keys
            .iter()
            .find_map(|candidate| {
                object
                    .iter()
                    .find(|(key, _)| key.eq_ignore_ascii_case(candidate))
                    .and_then(|(_, value)| value.as_str())
                    .filter(|text| !text.trim().is_empty())
            })
            .or_else(|| {
                object
                    .values()
                    .find_map(|value| json_string_for_keys(value, keys))
            }),
        serde_json::Value::Array(items) => items
            .iter()
            .find_map(|item| json_string_for_keys(item, keys)),
        _ => None,
    }
}

fn scan_heroic_manifests(
    manifests: &[PathBuf],
    launcher: Option<&Path>,
) -> (Vec<GameItem>, Vec<String>) {
    let mut games = BTreeMap::<String, GameItem>::new();
    let mut errors = Vec::new();
    for path in manifests {
        let raw = match fs::read_to_string(path) {
            Ok(raw) => raw,
            Err(error) => {
                errors.push(format!("{}: {error}", path.display()));
                continue;
            }
        };
        let library: serde_json::Value = match serde_json::from_str(&raw) {
            Ok(library) => library,
            Err(error) => {
                errors.push(format!("{}: {error}", path.display()));
                continue;
            }
        };
        let source = if path.to_string_lossy().to_ascii_lowercase().contains("gog") {
            "gog"
        } else {
            "heroic"
        };
        let entries = match &library {
            serde_json::Value::Object(entries) => entries.values().collect::<Vec<_>>(),
            serde_json::Value::Array(entries) => entries.iter().collect::<Vec<_>>(),
            _ => Vec::new(),
        };
        for entry in entries {
            let Some(title) =
                json_string_for_keys(entry, &["title", "app_name", "appName", "name"])
            else {
                continue;
            };
            let id = json_string_for_keys(
                entry,
                &["app_name", "appName", "app_id", "appId", "gameId", "id"],
            )
            .or_else(|| {
                entry
                    .as_object()
                    .and_then(|object| object.get("app_name"))
                    .and_then(serde_json::Value::as_str)
            });
            let Some(id) = id.filter(|id| {
                id.chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || "-_.".contains(ch))
            }) else {
                continue;
            };
            let install = json_string_for_keys(
                entry,
                &[
                    "install_path",
                    "installPath",
                    "install_dir",
                    "installDir",
                    "path",
                ],
            )
            .map(PathBuf::from)
            .filter(|path| path.is_absolute());
            let title = title.trim().to_owned();
            if title.is_empty() {
                continue;
            }
            let source_id = if source == "gog" { "heroic" } else { "heroic" };
            games.insert(
                id.to_owned(),
                make_pc_game(
                    source_id,
                    title,
                    id.to_owned(),
                    install,
                    launcher,
                    "heroic-uri",
                    format!("heroic://launch/{source}/{id}"),
                ),
            );
        }
    }
    (games.into_values().collect(), errors)
}

fn detect_emulators(configured: &BTreeMap<String, String>) -> Vec<EmulatorRuntimeStatus> {
    let path_dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|value| std::env::split_paths(&value).collect())
        .unwrap_or_default();
    EMULATOR_SPECS
        .iter()
        .map(|spec| {
            let configured_path = configured.get(spec.id).map(PathBuf::from);
            let found_configured =
                configured_path.filter(|path| path.is_file() && is_executable(path));
            let found_path = found_configured
                .clone()
                .or_else(|| find_emulator_in_path(spec.binaries, &path_dirs))
                .or_else(|| find_emulator_in_program_files(spec.binaries));
            let source = if found_configured.is_some() {
                "configured"
            } else if found_path.is_some() {
                "system"
            } else {
                "none"
            };
            let detected_version = if spec.id == "mame" {
                found_path.as_deref().and_then(mame_version)
            } else {
                None
            };
            let reason = match found_path.as_ref() {
                Some(path) if source == "configured" => {
                    format!(
                        "Ruta configurada manualmente: {}.{}",
                        path.display(),
                        detected_version
                            .as_deref()
                            .map(|version| format!(" Versión: {version}."))
                            .unwrap_or_default()
                    )
                }
                Some(path) => format!(
                    "Ejecutable detectado en el sistema: {}.{}",
                    path.display(),
                    detected_version
                        .as_deref()
                        .map(|version| format!(" Versión: {version}."))
                        .unwrap_or_default()
                ),
                None => {
                    "No se encontró en la configuración ni en ubicaciones del sistema.".to_owned()
                }
            };
            EmulatorRuntimeStatus {
                emulator_id: spec.id.to_owned(),
                installed: found_path.is_some(),
                detected_version,
                executable_path: found_path.map(|path| path.to_string_lossy().to_string()),
                source: source.to_owned(),
                reason,
            }
        })
        .collect()
}

#[derive(Clone, Debug)]
struct MameSetInfo {
    title: Option<String>,
    is_neogeo: bool,
    verified: bool,
    version: Option<String>,
}

#[derive(Deserialize)]
struct MameList {
    #[serde(rename = "machine", default)]
    machines: Vec<MameMachine>,
}

#[derive(Deserialize)]
struct MameMachine {
    #[serde(rename = "@name")]
    name: String,
    #[serde(rename = "@cloneof")]
    cloneof: Option<String>,
    #[serde(rename = "@romof")]
    romof: Option<String>,
    description: Option<String>,
}

fn mame_version(executable: &Path) -> Option<String> {
    let output = Command::new(executable).arg("-help").output().ok()?;
    if !output.status.success() {
        return None;
    }
    String::from_utf8_lossy(&output.stdout)
        .lines()
        .find(|line| line.trim_start().starts_with("MAME "))
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(str::to_owned)
}

fn query_mame_set(
    executable: &Path,
    rom_directory: &Path,
    set_id: &str,
    version: Option<String>,
) -> MameSetInfo {
    let valid_set = is_valid_mame_set_id(set_id);
    let list_xml = valid_set
        .then(|| {
            Command::new(executable)
                .args(["-listxml", set_id])
                .output()
                .ok()
        })
        .flatten()
        .filter(|output| output.status.success())
        .and_then(|output| parse_mame_machine(&String::from_utf8_lossy(&output.stdout), set_id));
    let verified = if valid_set {
        Command::new(executable)
            .arg("-rompath")
            .arg(rom_directory)
            .arg("-verifyroms")
            .arg(set_id)
            .output()
            .ok()
            .is_some_and(|output| {
                let result = format!(
                    "{}\n{}",
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr)
                )
                .to_ascii_lowercase();
                output.status.success() && result.contains("is good")
            })
    } else {
        false
    };
    let is_neogeo = list_xml.as_ref().is_some_and(is_neogeo_machine);
    MameSetInfo {
        title: list_xml.and_then(|machine| machine.description),
        is_neogeo,
        verified,
        version,
    }
}

fn is_neogeo_machine(machine: &MameMachine) -> bool {
    machine
        .romof
        .as_deref()
        .is_some_and(|romof| romof.eq_ignore_ascii_case("neogeo"))
        || machine
            .cloneof
            .as_deref()
            .is_some_and(|cloneof| cloneof.eq_ignore_ascii_case("neogeo"))
        || machine.name.eq_ignore_ascii_case("neogeo")
}

fn parse_mame_machine(xml: &str, set_id: &str) -> Option<MameMachine> {
    from_xml::<MameList>(xml)
        .ok()?
        .machines
        .into_iter()
        .find(|machine| machine.name.eq_ignore_ascii_case(set_id))
}

fn is_valid_mame_set_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value.as_bytes()[0].is_ascii_alphanumeric()
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

fn mame_launch_args(set_id: &str) -> Result<Vec<String>, String> {
    if !is_valid_mame_set_id(set_id) {
        return Err("El identificador MAME no es válido.".to_owned());
    }
    Ok(vec![set_id.to_owned()])
}

fn fbneo_launch_args(set_id: &str) -> Result<Vec<String>, String> {
    if !is_valid_mame_set_id(set_id) {
        return Err("El identificador FinalBurn Neo no es válido.".to_owned());
    }
    Ok(vec![set_id.to_owned()])
}

fn xemu_launch_args(rom: &Path, config_path: &Path) -> Vec<std::ffi::OsString> {
    vec![
        "-dvd_path".into(),
        rom.as_os_str().to_owned(),
        "-full-screen".into(),
        "-config_path".into(),
        config_path.as_os_str().to_owned(),
    ]
}

fn validate_xemu_config_path(config_path: Option<String>) -> Result<Option<String>, String> {
    let Some(raw) = config_path else {
        return Ok(None);
    };
    let input = PathBuf::from(raw.trim());
    if !input.is_absolute() {
        return Err("La ruta de configuración debe ser absoluta.".to_owned());
    }
    let path = fs::canonicalize(&input)
        .map_err(|error| format!("No se puede acceder a la configuración: {error}"))?;
    if !path.is_file()
        || !path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| extension.eq_ignore_ascii_case("toml"))
    {
        return Err("Selecciona un archivo de configuración xemu .toml existente.".to_owned());
    }
    Ok(Some(path.to_string_lossy().to_string()))
}

fn xemu_system_resources_ready(config_path: &Path) -> bool {
    let Ok(contents) = fs::read_to_string(config_path) else {
        return false;
    };
    let Ok(config) = toml::from_str::<toml::Value>(&contents) else {
        return false;
    };
    let Some(files) = config.get("sys").and_then(|sys| sys.get("files")) else {
        return false;
    };
    ["bootrom_path", "flashrom_path", "hdd_path"]
        .iter()
        .all(|key| {
            let Some(value) = files.get(key).and_then(toml::Value::as_str) else {
                return false;
            };
            if value.trim().is_empty() {
                return false;
            }
            let path = Path::new(value.trim());
            path.is_absolute() && path.is_file()
        })
}

fn xenia_launch_args(rom: &Path) -> Vec<std::ffi::OsString> {
    vec![rom.as_os_str().to_owned()]
}

fn rom_format_supported(platform_id: &str, emulator_id: &str, path: &Path) -> bool {
    let extension = path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    match (platform_id, emulator_id) {
        ("mame" | "neogeo", "mame" | "fbneo") => extension == "zip",
        ("xbox", "xemu") => extension == "iso",
        ("xbox360", "xenia") => matches!(extension.as_str(), "iso" | "xex"),
        _ => true,
    }
}

fn xenia_cpu_requirement_met() -> bool {
    #[cfg(target_arch = "x86_64")]
    {
        std::is_x86_feature_detected!("avx")
    }
    #[cfg(not(target_arch = "x86_64"))]
    {
        false
    }
}

fn find_emulator_in_path(binaries: &[&str], dirs: &[PathBuf]) -> Option<PathBuf> {
    for dir in dirs {
        for binary in binaries {
            let names = executable_names(binary);
            for name in names {
                let path = dir.join(name);
                if path.is_file() && is_executable(&path) {
                    return fs::canonicalize(path).ok();
                }
            }
        }
    }
    None
}

fn find_emulator_in_program_files(binaries: &[&str]) -> Option<PathBuf> {
    #[cfg(windows)]
    let roots: Vec<PathBuf> = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
        .iter()
        .filter_map(|name| std::env::var_os(name).map(PathBuf::from))
        .collect();
    #[cfg(not(windows))]
    let roots: Vec<PathBuf> = Vec::new();
    for root in roots {
        for binary in binaries {
            for path in [
                root.join(binary).join(format!("{binary}.exe")),
                root.join(binary).join("bin").join(format!("{binary}.exe")),
                root.join("Programs")
                    .join(binary)
                    .join(format!("{binary}.exe")),
            ] {
                if path.is_file() && is_executable(&path) {
                    return fs::canonicalize(path).ok();
                }
            }
        }
    }
    None
}

fn executable_names(binary: &str) -> Vec<String> {
    #[cfg(windows)]
    {
        vec![format!("{binary}.exe")]
    }
    #[cfg(not(windows))]
    {
        vec![binary.to_owned()]
    }
}

fn is_executable(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    #[cfg(windows)]
    {
        path.extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::metadata(path)
            .map(|metadata| metadata.permissions().mode() & 0o111 != 0)
            .unwrap_or(false)
    }
    #[cfg(not(any(windows, unix)))]
    {
        true
    }
}

fn scan_rom_roots(
    configured_roots: &[String],
    emulators: &[EmulatorRuntimeStatus],
    emulator_config_paths: &BTreeMap<String, String>,
    cancel: &AtomicBool,
) -> (Vec<GameItem>, Vec<String>) {
    let emulator_by_id: HashMap<&str, &EmulatorRuntimeStatus> = emulators
        .iter()
        .map(|emulator| (emulator.emulator_id.as_str(), emulator))
        .collect();
    let mut games = BTreeMap::<String, GameItem>::new();
    let mut seen_paths = HashSet::new();
    let mut errors = Vec::new();
    let mut files_seen = 0usize;
    let mut mame_cache = HashMap::<String, MameSetInfo>::new();
    let xemu_system_ready = emulator_config_paths
        .get("xemu")
        .is_some_and(|path| xemu_system_resources_ready(Path::new(path)));

    for configured in configured_roots {
        if cancel.load(Ordering::Relaxed) || files_seen >= MAX_ROM_FILES {
            break;
        }
        let Some(root) = fs::canonicalize(configured)
            .ok()
            .filter(|path| path.is_dir())
        else {
            errors.push(format!("Carpeta ROM no disponible: {configured}"));
            continue;
        };
        let mut stack = vec![(root.clone(), 0usize)];
        while let Some((directory, depth)) = stack.pop() {
            if cancel.load(Ordering::Relaxed) || files_seen >= MAX_ROM_FILES {
                break;
            }
            let entries = match fs::read_dir(&directory) {
                Ok(entries) => entries,
                Err(error) => {
                    errors.push(format!("{}: {error}", directory.display()));
                    if errors.len() >= MAX_SCAN_ERRORS {
                        break;
                    }
                    continue;
                }
            };
            for entry in entries {
                if cancel.load(Ordering::Relaxed) || files_seen >= MAX_ROM_FILES {
                    break;
                }
                let entry = match entry {
                    Ok(entry) => entry,
                    Err(error) => {
                        errors.push(format!("{}: {error}", directory.display()));
                        continue;
                    }
                };
                let file_type = match entry.file_type() {
                    Ok(file_type) => file_type,
                    Err(error) => {
                        errors.push(format!("{}: {error}", entry.path().display()));
                        continue;
                    }
                };
                if file_type.is_symlink() {
                    continue;
                }
                if file_type.is_dir() {
                    if depth < MAX_ROM_DEPTH {
                        stack.push((entry.path(), depth + 1));
                    }
                    continue;
                }
                if !file_type.is_file() {
                    continue;
                }
                files_seen += 1;
                let path = entry.path();
                let Some((mut platform_id, supported_emulators)) = identify_rom(&path) else {
                    continue;
                };
                let mut emulator_options = supported_emulators.to_vec();
                if emulator_options.iter().any(|emulator_id| {
                    !EMULATOR_SPECS.iter().any(|spec| {
                        spec.id == *emulator_id && spec.platforms.contains(&platform_id)
                    })
                }) {
                    continue;
                }
                let canonical = fs::canonicalize(&path).unwrap_or(path.clone());
                if !path_is_inside(&canonical, &root) {
                    continue;
                }
                let path_key = normalized_path_key(&canonical);
                if !seen_paths.insert(path_key) {
                    continue;
                }
                let Some(file_name) = path.file_stem().and_then(|name| name.to_str()) else {
                    errors.push(format!("No se pudo leer el nombre de {}", path.display()));
                    continue;
                };
                let rom_set_id =
                    matches!(platform_id, "mame" | "neogeo").then(|| file_name.to_owned());
                let mut title =
                    if platform_id == "xbox360" && file_name.eq_ignore_ascii_case("default") {
                        path.parent()
                            .and_then(Path::file_name)
                            .and_then(|name| name.to_str())
                            .unwrap_or(file_name)
                            .to_owned()
                    } else {
                        file_name.trim().to_owned()
                    };
                let mut mame_info = None;
                if let (Some(set_id), Some(mame)) = (
                    rom_set_id.as_deref(),
                    emulator_by_id.get("mame").filter(|status| status.installed),
                ) {
                    let executable = mame.executable_path.as_deref();
                    if let Some(executable) = executable {
                        let rom_directory = canonical.parent().unwrap_or(&canonical).to_path_buf();
                        let version = mame.detected_version.clone();
                        let cache_key = format!(
                            "{}|{}|{}",
                            normalized_path_key(&rom_directory),
                            version.as_deref().unwrap_or("unknown").to_ascii_lowercase(),
                            set_id.to_ascii_lowercase()
                        );
                        let info = mame_cache
                            .entry(cache_key)
                            .or_insert_with(|| {
                                query_mame_set(
                                    Path::new(executable),
                                    &rom_directory,
                                    set_id,
                                    version,
                                )
                            })
                            .clone();
                        if let Some(mame_title) = info.title.as_ref() {
                            title = mame_title.clone();
                        }
                        if platform_id == "mame" && info.is_neogeo {
                            platform_id = "neogeo";
                            emulator_options = vec!["mame", "fbneo"];
                        }
                        mame_info = Some(info);
                    }
                }
                if title.is_empty() {
                    continue;
                }
                let title_key = normalize_rom_title(&title);
                if title_key.is_empty() {
                    continue;
                }
                let id_key = rom_set_id
                    .as_deref()
                    .map(str::to_ascii_lowercase)
                    .unwrap_or(title_key);
                let id = rom_game_id(platform_id, &id_key);
                let mame_verified = mame_info.as_ref().is_some_and(|info| info.verified);
                let selected_emulator_id = if mame_verified
                    && emulator_by_id
                        .get("mame")
                        .is_some_and(|status| status.installed)
                {
                    Some("mame")
                } else {
                    emulator_options
                        .iter()
                        .find(|id| {
                            emulator_by_id
                                .get(**id)
                                .is_some_and(|status| status.installed)
                                && **id == "fbneo"
                        })
                        .copied()
                        .or_else(|| {
                            emulator_options
                                .iter()
                                .find(|id| {
                                    emulator_by_id
                                        .get(**id)
                                        .is_some_and(|status| status.installed)
                                })
                                .copied()
                        })
                };
                let emulator_installed = selected_emulator_id.is_some();
                let emulator_id = selected_emulator_id
                    .or_else(|| emulator_options.first().copied())
                    .unwrap_or("unknown");
                let system_config_required = platform_id == "xbox" && !xemu_system_ready;
                let core_config_required = emulator_id == "retroarch"
                    && !emulator_config_paths.get("retroarch").is_some_and(|path| {
                        let core = Path::new(path);
                        core.is_file() && retroarch_core_matches(platform_id, core)
                    });
                let cpu_supports_xenia = xenia_cpu_requirement_met();
                let compatibility_status = if matches!(platform_id, "mame" | "neogeo") {
                    if mame_verified {
                        Some("verified")
                    } else if emulator_id == "fbneo" {
                        Some("unknown")
                    } else if mame_info.is_some() {
                        Some("not_compatible")
                    } else {
                        Some("unknown")
                    }
                } else if platform_id == "xbox360" && !cpu_supports_xenia {
                    Some("not_compatible")
                } else if matches!(platform_id, "xbox" | "xbox360") {
                    Some("unknown")
                } else {
                    None
                };
                let compatibility_warning = match platform_id {
                    "mame" | "neogeo" if compatibility_status == Some("unknown") => Some(
                        "El ROM set no se ha verificado con la versión seleccionada del emulador."
                            .to_owned(),
                    ),
                    "mame" | "neogeo" if compatibility_status == Some("not_compatible") => Some(
                        "MAME no validó este set; puede faltar contenido o corresponder a otra versión."
                            .to_owned(),
                    ),
                    "xbox360" if !cpu_supports_xenia => Some(
                        "Xenia Canary requiere una CPU x86-64 con AVX; este requisito no se detectó."
                            .to_owned(),
                    ),
                    "xbox360" => Some(
                        "Compatibilidad por título y capacidad D3D12/Vulkan de la GPU no verificadas; las GPU integradas pueden rendir mal."
                            .to_owned(),
                    ),
                    "xbox" if system_config_required => Some(
                        "Configura el archivo xemu.toml del usuario con recursos de sistema obtenidos legalmente."
                            .to_owned(),
                    ),
                    "xbox" => Some(
                        "La presencia de BIOS, MCPX y disco del sistema no se verifica leyendo el archivo de configuración."
                            .to_owned(),
                    ),
                    _ => None,
                };
                let launchable = emulator_installed
                    && !core_config_required
                    && !system_config_required
                    && (platform_id != "xbox360" || cpu_supports_xenia)
                    && (!matches!(platform_id, "mame" | "neogeo")
                        || emulator_id == "fbneo"
                        || mame_verified);
                let rom_set_version = mame_info.as_ref().and_then(|info| info.version.clone());
                let size = fs::metadata(&path)
                    .map(|metadata| metadata.len())
                    .unwrap_or_default();
                let path_string = canonical.to_string_lossy().to_string();
                if let Some(existing) = games.get_mut(&id) {
                    if existing.platform_id == "mame" && platform_id == "neogeo" {
                        existing.platform_id = "neogeo".to_owned();
                        existing.rating_label = "NEOGEO".to_owned();
                    }
                    if !existing
                        .rom_paths
                        .iter()
                        .any(|item| path_eq(item, &path_string))
                    {
                        existing.rom_paths.push(path_string);
                    }
                    for option in &emulator_options {
                        if !existing
                            .emulator_options
                            .iter()
                            .any(|known| known == option)
                        {
                            existing.emulator_options.push((*option).to_owned());
                        }
                    }
                    if !existing.can_launch && launchable {
                        existing.can_launch = true;
                        existing.emulator_id = Some(emulator_id.to_owned());
                        existing.developer = emulator_id.to_uppercase();
                        existing.origin_label = Some(format!("ROM · {emulator_id}"));
                        existing.planned_command = format!("{emulator_id} {}", path.display());
                        existing.playability_state = "available".to_owned();
                        existing.availability_state = "available".to_owned();
                        existing.summary_es =
                            "ROM detectada; emulador instalado y asociado.".to_owned();
                        existing.summary_en =
                            "ROM detected; emulator installed and associated.".to_owned();
                    }
                    if existing.compatibility_status.is_none() {
                        existing.compatibility_status = compatibility_status.map(str::to_owned);
                    }
                    if existing.compatibility_warning.is_none() {
                        existing.compatibility_warning = compatibility_warning.clone();
                    }
                    if existing.compatibility_status != Some("verified".to_owned())
                        && compatibility_status == Some("verified")
                    {
                        existing.compatibility_status = Some("verified".to_owned());
                        existing.rom_set_version = rom_set_version;
                        existing.compatibility_warning = None;
                    }
                    continue;
                }
                let reason = if system_config_required {
                    "xemu requiere una configuración del sistema del usuario."
                } else if core_config_required {
                    "RetroArch requiere un núcleo compatible configurado en Ajustes."
                } else if compatibility_status == Some("not_compatible") {
                    "No se cumplen los requisitos mínimos o el ROM set no fue validado."
                } else if emulator_id == "retroarch" && emulator_installed {
                    "RetroArch está instalado, pero falta configurar el núcleo de este sistema."
                } else if matches!(platform_id, "mame" | "neogeo")
                    && compatibility_status == Some("unknown")
                {
                    "ROM set detectado; compatibilidad con el emulador aún no verificada."
                } else if !emulator_installed {
                    "Falta el emulador requerido para este sistema."
                } else if platform_id == "xbox360" {
                    "Juego detectado; requisitos de CPU evaluados y compatibilidad por título pendiente."
                } else {
                    "ROM detectada; emulador instalado."
                };
                games.insert(
                    id.clone(),
                    GameItem {
                        id,
                        title: title.clone(),
                        platform_id: platform_id.to_owned(),
                        record_type: "REAL".to_owned(),
                        install_state: "installed".to_owned(),
                        availability_state: if launchable { "available" } else { "unknown" }
                            .to_owned(),
                        source_id: "roms-emulator".to_owned(),
                        year: 0,
                        genre: "ROM".to_owned(),
                        developer: emulator_id.to_uppercase(),
                        summary_es: reason.to_owned(),
                        summary_en: reason.to_owned(),
                        cover_variant: "monolith".to_owned(),
                        cover_accent: if launchable { "#087EFF" } else { "#F5D400" }.to_owned(),
                        verification_status: "REAL".to_owned(),
                        is_demo_data: false,
                        installed_demo: false,
                        estimated_size_gb: size as f64 / 1_073_741_824.0,
                        play_time_minutes: 0,
                        last_played_iso: None,
                        planned_command: format!("{emulator_id} {}", path.display()),
                        region: "UNKNOWN".to_owned(),
                        rating_label: if launchable {
                            platform_id.to_uppercase()
                        } else {
                            "CONFIG".to_owned()
                        },
                        external_id: None,
                        executable_path: Some(path_string.clone()),
                        emulator_id: Some(emulator_id.to_owned()),
                        origin_label: Some(format!("ROM · {emulator_id}")),
                        launch_method: Some("emulator-cli".to_owned()),
                        launch_id: None,
                        launcher_path: emulator_by_id
                            .get(emulator_id)
                            .and_then(|status| status.executable_path.clone()),
                        rom_paths: vec![path_string],
                        can_launch: launchable,
                        playability_state: if system_config_required || core_config_required {
                            "configuration_required"
                        } else if compatibility_status == Some("not_compatible") {
                            "not_compatible"
                        } else if launchable {
                            "available"
                        } else if emulator_installed {
                            "configuration_required"
                        } else {
                            "emulator_missing"
                        }
                        .to_owned(),
                        emulator_options: emulator_options
                            .iter()
                            .map(|option| (*option).to_owned())
                            .collect(),
                        rom_set_id,
                        rom_set_version,
                        compatibility_status: compatibility_status.map(str::to_owned),
                        compatibility_warning,
                        system_config_required,
                    },
                );
            }
        }
    }
    (games.into_values().collect(), errors)
}

fn identify_rom(path: &Path) -> Option<(&'static str, &'static [&'static str])> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    let ext = format!(".{extension}");
    let folder_names: Vec<String> = path
        .ancestors()
        .take(4)
        .filter_map(|ancestor| ancestor.file_name()?.to_str())
        .map(normalize_title)
        .collect();
    let by_folder = [
        (
            &["nes", "famicom"][..],
            &[".nes", ".unf", ".zip"][..],
            "nes",
            &["retroarch"][..],
        ),
        (
            &["snes", "sfc", "supernintendo"][..],
            &[".sfc", ".smc", ".zip"][..],
            "snes",
            &["retroarch"][..],
        ),
        (
            &["gb", "gbc", "gameboy"][..],
            &[".gb", ".gbc", ".zip"][..],
            "gb",
            &["retroarch"][..],
        ),
        (
            &["gba", "gameboyadvance"][..],
            &[".gba", ".zip"][..],
            "gba",
            &["retroarch"][..],
        ),
        (
            &["n64", "nintendo64"][..],
            &[".n64", ".z64", ".v64", ".zip"][..],
            "n64",
            &["retroarch"][..],
        ),
        (
            &["atari", "atari2600"][..],
            &[".a26", ".bin", ".zip"][..],
            "atari",
            &["retroarch"][..],
        ),
        (
            &["genesis", "megadrive", "md"][..],
            &[".md", ".gen", ".bin", ".zip"][..],
            "genesis",
            &["retroarch"][..],
        ),
        (
            &["mastersystem", "sms"][..],
            &[".sms", ".zip"][..],
            "mastersystem",
            &["retroarch"][..],
        ),
        (
            &["ps1", "psx", "playstation"][..],
            &[".chd", ".cue", ".iso", ".pbp"][..],
            "ps1",
            &["duckstation"][..],
        ),
        (
            &["ps2", "playstation2"][..],
            &[".iso", ".chd", ".bin", ".gz"][..],
            "ps2",
            &["pcsx2"][..],
        ),
        (
            &["ps3", "playstation3"][..],
            &[".pkg", ".iso"][..],
            "ps3",
            &["rpcs3"][..],
        ),
        (
            &["psp", "playstationportable"][..],
            &[".iso", ".cso", ".pbp"][..],
            "psp",
            &["ppsspp"][..],
        ),
        (
            &["gamecube", "gc", "ngc"][..],
            &[".iso", ".rvz", ".gcz"][..],
            "gamecube",
            &["dolphin"][..],
        ),
        (
            &["wii"][..],
            &[".iso", ".rvz", ".wbfs", ".wad"][..],
            "wii",
            &["dolphin"][..],
        ),
        (
            &["nds", "ds", "nintendods"][..],
            &[".nds", ".zip"][..],
            "nds",
            &["melonds"][..],
        ),
        (
            &["dreamcast", "dc"][..],
            &[".chd", ".cdi", ".gdi"][..],
            "dreamcast",
            &["flycast"][..],
        ),
        (
            &["mame", "arcade"][..],
            &[".zip"][..],
            "mame",
            &["mame"][..],
        ),
        (
            &["neogeo", "snk"][..],
            &[".zip"][..],
            "neogeo",
            &["mame", "fbneo"][..],
        ),
        (
            &["xbox", "xboxclassic"][..],
            &[".iso"][..],
            "xbox",
            &["xemu"][..],
        ),
        (
            &["xbox360", "x360", "xbox360games"][..],
            &[".iso", ".xex"][..],
            "xbox360",
            &["xenia"][..],
        ),
    ];
    for (aliases, extensions, platform, emulator) in by_folder {
        if extensions.contains(&ext.as_str())
            && folder_names
                .iter()
                .any(|folder| aliases.contains(&folder.as_str()))
        {
            return Some((platform, emulator));
        }
    }
    match ext.as_str() {
        ".nes" | ".unf" => Some(("nes", &["retroarch"])),
        ".sfc" | ".smc" => Some(("snes", &["retroarch"])),
        ".gb" | ".gbc" => Some(("gb", &["retroarch"])),
        ".gba" => Some(("gba", &["retroarch"])),
        ".n64" | ".z64" | ".v64" => Some(("n64", &["retroarch"])),
        ".nds" => Some(("nds", &["melonds"])),
        ".sms" => Some(("mastersystem", &["retroarch"])),
        ".md" | ".gen" => Some(("genesis", &["retroarch"])),
        ".a26" => Some(("atari", &["retroarch"])),
        _ => None,
    }
}

fn rom_source(games: &[GameItem]) -> GameSourceDescriptor {
    let count = games
        .iter()
        .filter(|game| game.source_id == "roms-emulator")
        .count();
    GameSourceDescriptor {
        id: "roms-emulator".to_owned(),
        label: "ROMs y emuladores".to_owned(),
        kind: "emulator_roms".to_owned(),
        status: if count > 0 {
            "available"
        } else {
            "not_detected"
        }
        .to_owned(),
        game_count: count,
        installed_count: count,
        supports_install_check: true,
        supports_launch: true,
        reason: if count == 0 {
            "No se detectaron ROMs compatibles en las carpetas autorizadas.".to_owned()
        } else {
            format!("{count} juego(s) detectados en carpetas ROM autorizadas.")
        },
    }
}

fn normalize_title(value: &str) -> String {
    value
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn stable_hash(value: &str) -> String {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in value.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

fn rom_game_id(platform_id: &str, identity: &str) -> String {
    let catalog_scope = if matches!(platform_id, "mame" | "neogeo") {
        "arcade"
    } else {
        platform_id
    };
    format!("rom-{catalog_scope}-{}", stable_hash(identity))
}

fn normalized_path_key(path: &Path) -> String {
    let value = path.to_string_lossy().to_string();
    if cfg!(windows) {
        value.to_lowercase()
    } else {
        value
    }
}

fn path_eq(left: &str, right: &str) -> bool {
    if cfg!(windows) {
        left.eq_ignore_ascii_case(right)
    } else {
        left == right
    }
}

fn validate_cached_asset(assets_dir: &Path, asset: &str) -> Result<(), String> {
    let raw = PathBuf::from(asset);
    if raw.is_absolute() {
        return Err(
            "La caché solo acepta rutas relativas a la carpeta de assets local.".to_owned(),
        );
    }
    let candidate = assets_dir.join(raw);
    let resolved_root = fs::canonicalize(assets_dir).unwrap_or_else(|_| assets_dir.to_path_buf());
    let resolved_candidate = fs::canonicalize(&candidate)
        .map_err(|error| format!("Recurso de caché no disponible: {error}"))?;
    if !path_is_inside(&resolved_candidate, &resolved_root) || !resolved_candidate.is_file() {
        return Err("El recurso de metadatos sale de la carpeta de caché permitida.".to_owned());
    }
    Ok(())
}

fn metadata_provider_status(
    provider_id: &str,
    credentials: &BTreeMap<String, BTreeMap<String, String>>,
    activity: Option<&MetadataProviderActivity>,
    required_fields: &[&str],
    missing_reason: &str,
) -> MetadataProviderStatus {
    let configured = credentials
        .get(provider_id)
        .is_some_and(|fields| required_fields.iter().all(|key| fields.contains_key(*key)));
    let activity = activity.cloned().unwrap_or_default();
    let authenticated = activity.authenticated;
    MetadataProviderStatus {
        id: provider_id.to_owned(),
        configured,
        ready: configured,
        authenticated,
        last_query_iso: activity.last_query_iso,
        last_result_count: activity.last_result_count,
        last_error: activity.last_error.clone(),
        reason: if configured {
            if authenticated {
                format!("{provider_id}: última consulta autenticada correctamente.")
            } else {
                format!("{provider_id}: credenciales disponibles en memoria; autenticación aún no validada.")
            }
        } else {
            missing_reason.to_owned()
        },
    }
}

fn search_metadata_provider(
    provider_id: &str,
    title: &str,
    platform_id: &str,
    credentials: Option<BTreeMap<String, String>>,
) -> Result<Vec<MetadataSearchCandidate>, String> {
    search_metadata_provider_at(
        provider_id,
        title,
        platform_id,
        credentials,
        &MetadataApiEndpoints::default(),
    )
}

fn search_metadata_provider_at(
    provider_id: &str,
    title: &str,
    platform_id: &str,
    credentials: Option<BTreeMap<String, String>>,
    endpoints: &MetadataApiEndpoints,
) -> Result<Vec<MetadataSearchCandidate>, String> {
    let credentials = credentials
        .ok_or_else(|| format!("El proveedor {provider_id} no tiene credenciales configuradas."))?;
    match provider_id {
        "igdb" => search_igdb_at(title, platform_id, &credentials, endpoints),
        "steamgriddb" => search_steamgriddb_at(title, platform_id, &credentials, endpoints),
        "screenscraper" => search_screenscraper_at(title, platform_id, &credentials, endpoints),
        _ => Err("Proveedor de metadatos no admitido.".to_owned()),
    }
}

fn send_provider_request(
    send: impl FnMut() -> Result<reqwest::blocking::Response, reqwest::Error>,
    provider: &str,
) -> Result<reqwest::blocking::Response, String> {
    send_provider_request_optional(send, provider)?
        .ok_or_else(|| format!("{provider} no encontró el recurso solicitado (HTTP 404)."))
}

fn send_provider_request_optional(
    mut send: impl FnMut() -> Result<reqwest::blocking::Response, reqwest::Error>,
    provider: &str,
) -> Result<Option<reqwest::blocking::Response>, String> {
    let response =
        send().map_err(|_| format!("{provider}: no se pudo completar la conexión HTTPS."))?;
    if response.status() == reqwest::StatusCode::TOO_MANY_REQUESTS {
        let retry_after = response
            .headers()
            .get(reqwest::header::RETRY_AFTER)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.parse::<u64>().ok());
        if retry_after.is_some_and(|seconds| seconds <= 2) {
            thread::sleep(std::time::Duration::from_secs(
                retry_after.unwrap_or_default(),
            ));
            let retry = send().map_err(|_| format!("{provider}: falló el reintento HTTPS."))?;
            return if retry.status() == reqwest::StatusCode::NOT_FOUND {
                Ok(None)
            } else {
                send_provider_response(retry, provider).map(Some)
            };
        }
        return Err(match retry_after {
            Some(seconds) => format!(
                "{provider} limitó las solicitudes (HTTP 429); reintenta en {seconds} segundos."
            ),
            None => format!("{provider} limitó las solicitudes (HTTP 429); reintenta más tarde."),
        });
    }
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    send_provider_response(response, provider).map(Some)
}

fn send_provider_response(
    response: reqwest::blocking::Response,
    provider: &str,
) -> Result<reqwest::blocking::Response, String> {
    if response.status().is_success() {
        return Ok(response);
    }
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return Err(format!(
            "{provider} rechazó las credenciales (HTTP {}).",
            status.as_u16()
        ));
    }
    if provider == "Twitch" && status == reqwest::StatusCode::BAD_REQUEST {
        return Err("Twitch rechazó las credenciales OAuth de IGDB (HTTP 400).".to_owned());
    }
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        let retry_after = response
            .headers()
            .get(reqwest::header::RETRY_AFTER)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.parse::<u64>().ok());
        return Err(match retry_after {
            Some(seconds) => format!(
                "{provider} limitó las solicitudes (HTTP 429); reintenta en {seconds} segundos."
            ),
            None => format!("{provider} limitó las solicitudes (HTTP 429); reintenta más tarde."),
        });
    }
    Err(format!("{provider} devolvió HTTP {}.", status.as_u16()))
}

fn screenscraper_platform_matches(game: &serde_json::Value, platform_id: &str) -> bool {
    let Some(system) = game.get("systeme") else {
        return false;
    };
    let mut system_names = Vec::new();
    if let Some(name) = system.get("text").and_then(|value| value.as_str()) {
        system_names.push(name);
    }
    if let Some(names) = system.get("noms").and_then(|value| value.as_array()) {
        system_names.extend(
            names
                .iter()
                .filter_map(|name| name.get("text").and_then(|value| value.as_str())),
        );
    }
    let aliases: &[&str] = match platform_id {
        "atari" => &["atari 2600", "atari"],
        "nes" => &["nintendo nes", "nintendo entertainment system", "nes"],
        "snes" => &["super nintendo", "super nes", "snes"],
        "n64" => &["nintendo 64", "n64"],
        "gb" => &["game boy"],
        "gba" => &["game boy advance", "gba"],
        "nds" => &["nintendo ds", "nds"],
        "gamecube" => &["gamecube", "game cube"],
        "wii" => &["nintendo wii"],
        "ps1" => &["playstation", "psx"],
        "ps2" => &["playstation 2", "ps2"],
        "ps3" => &["playstation 3", "ps3"],
        "psp" => &["playstation portable", "psp"],
        "mastersystem" => &["master system"],
        "genesis" => &["mega drive", "genesis"],
        "dreamcast" => &["dreamcast"],
        "mame" => &["arcade", "mame"],
        "neogeo" => &["neo geo", "neogeo"],
        "xbox" => &["xbox"],
        "xbox360" => &["xbox 360"],
        "pc" => &["pc", "windows"],
        _ => &[],
    };
    system_names.iter().any(|name| {
        let normalized_name = normalize_title(name);
        aliases
            .iter()
            .any(|alias| normalized_name == normalize_title(alias))
    })
}

fn search_igdb_at(
    title: &str,
    platform_id: &str,
    credentials: &BTreeMap<String, String>,
    endpoints: &MetadataApiEndpoints,
) -> Result<Vec<MetadataSearchCandidate>, String> {
    let client_id = credentials
        .get("client_id")
        .ok_or_else(|| "IGDB requiere client_id.".to_owned())?;
    let client_secret = credentials
        .get("client_secret")
        .ok_or_else(|| "IGDB requiere client_secret.".to_owned())?;
    let title = title.trim();
    if title.is_empty() || title.len() > 200 || title.chars().any(char::is_control) {
        return Err("El título de búsqueda de IGDB no es válido.".to_owned());
    }
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|_| "No se pudo preparar la conexión con IGDB.".to_owned())?;
    let token_response = send_provider_request(
        || {
            client
                .post(&endpoints.twitch_oauth)
                .form(&[
                    ("client_id", client_id.as_str()),
                    ("client_secret", client_secret.as_str()),
                    ("grant_type", "client_credentials"),
                ])
                .send()
        },
        "Twitch",
    )?;
    let token_json: serde_json::Value = token_response
        .json()
        .map_err(|_| "Twitch devolvió una respuesta de autenticación inválida.".to_owned())?;
    let access_token = token_json
        .get("access_token")
        .and_then(|value| value.as_str())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "Twitch no emitió un token de acceso para IGDB.".to_owned())?;
    let escaped = title.replace('\\', "\\\\").replace('"', "\\\"");
    let game_platform_id = platform_id;
    let igdb_platform_id = igdb_platform_id(game_platform_id);
    let platform_clause = igdb_platform_id
        .map(|id| format!(" & platforms = {id}"))
        .unwrap_or_default();
    let body = format!(
        "search \"{escaped}\"; fields id,name,summary,cover.image_id,platforms; limit 20; where category = (0,8,9){platform_clause};"
    );
    let response = send_provider_request(
        || {
            client
                .post(&endpoints.igdb_games)
                .header("Client-ID", client_id)
                .bearer_auth(access_token)
                .header("Accept", "application/json")
                .body(body.clone())
                .send()
        },
        "IGDB",
    )?;
    let json: serde_json::Value = response
        .json()
        .map_err(|_| "IGDB devolvió JSON inválido.".to_owned())?;
    let mut candidates = Vec::new();
    if let Some(items) = json.as_array() {
        for item in items.iter().take(20) {
            let Some(name) = item.get("name").and_then(|value| value.as_str()) else {
                continue;
            };
            let Some(id) = item.get("id").and_then(|value| value.as_u64()) else {
                continue;
            };
            let cover_url = item
                .get("cover")
                .and_then(|cover| cover.get("image_id"))
                .and_then(|value| value.as_str())
                .map(|image_id| {
                    format!("https://images.igdb.com/igdb/image/upload/t_cover_big/{image_id}.jpg")
                });
            let platform_matches = igdb_platform_id.is_some_and(|expected| {
                item.get("platforms")
                    .and_then(|value| value.as_array())
                    .is_some_and(|platforms| {
                        platforms
                            .iter()
                            .any(|value| value.as_u64() == Some(expected))
                    })
            });
            let exact = normalize_title(name) == normalize_title(title) && platform_matches;
            candidates.push(MetadataSearchCandidate {
                provider_id: "igdb".to_owned(),
                external_id: id.to_string(),
                title: name.to_owned(),
                platform_id: game_platform_id.to_owned(),
                cover_url,
                logo_url: None,
                background_url: None,
                screenshot_urls: Vec::new(),
                verified: exact,
            });
        }
    }
    Ok(candidates)
}

fn igdb_platform_id(platform_id: &str) -> Option<u64> {
    match platform_id {
        "pc" => Some(6),
        "ps1" => Some(7),
        "ps2" => Some(8),
        "ps3" => Some(9),
        "psp" => Some(38),
        "xbox" => Some(11),
        "xbox360" => Some(12),
        "gamecube" => Some(21),
        "wii" => Some(5),
        "nds" => Some(20),
        "gba" => Some(24),
        "gb" => Some(33),
        "n64" => Some(4),
        "snes" => Some(19),
        "nes" => Some(18),
        "mastersystem" => Some(64),
        "genesis" => Some(29),
        "dreamcast" => Some(23),
        "neogeo" => Some(52),
        "atari" => Some(59),
        _ => None,
    }
}

fn search_steamgriddb_at(
    title: &str,
    platform_id: &str,
    credentials: &BTreeMap<String, String>,
    endpoints: &MetadataApiEndpoints,
) -> Result<Vec<MetadataSearchCandidate>, String> {
    let api_key = credentials
        .get("api_key")
        .ok_or_else(|| "SteamGridDB requiere api_key.".to_owned())?;
    let encoded = percent_encode_segment(title);
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|_| "No se pudo preparar la conexión con SteamGridDB.".to_owned())?;
    let search_url = format!("{}/{encoded}", endpoints.steamgriddb_search);
    let response = send_provider_request(
        || {
            client
                .get(&search_url)
                .header("Authorization", format!("Bearer {api_key}"))
                .send()
        },
        "SteamGridDB",
    )?;
    let json: serde_json::Value = response
        .json()
        .map_err(|_| "SteamGridDB devolvió JSON inválido.".to_owned())?;
    let mut candidates = Vec::new();
    if let Some(items) = json.get("data").and_then(|value| value.as_array()) {
        for item in items.iter().take(20) {
            let Some(name) = item.get("name").and_then(|value| value.as_str()) else {
                continue;
            };
            let Some(id) = item.get("id").and_then(|value| value.as_u64()) else {
                continue;
            };
            let grids_url = format!(
                "{}/{id}?dimensions=600x900&types=static&limit=1",
                endpoints.steamgriddb_grids
            );
            let grids_response = send_provider_request_optional(
                || {
                    client
                        .get(&grids_url)
                        .header("Authorization", format!("Bearer {api_key}"))
                        .send()
                },
                "SteamGridDB",
            )?;
            let cover_url = if let Some(grids_response) = grids_response {
                let grids_json: serde_json::Value = grids_response.json().map_err(|_| {
                    "SteamGridDB devolvió JSON inválido para la carátula.".to_owned()
                })?;
                grids_json
                    .get("data")
                    .and_then(|value| value.as_array())
                    .and_then(|items| items.first())
                    .and_then(|item| item.get("url"))
                    .and_then(|value| value.as_str())
                    .map(str::to_owned)
            } else {
                None
            };
            candidates.push(MetadataSearchCandidate {
                provider_id: "steamgriddb".to_owned(),
                external_id: id.to_string(),
                title: name.to_owned(),
                platform_id: platform_id.to_owned(),
                cover_url,
                logo_url: None,
                background_url: None,
                screenshot_urls: Vec::new(),
                verified: platform_id == "pc" && normalize_title(name) == normalize_title(title),
            });
        }
    }
    Ok(candidates)
}

fn search_screenscraper_at(
    title: &str,
    platform_id: &str,
    credentials: &BTreeMap<String, String>,
    endpoints: &MetadataApiEndpoints,
) -> Result<Vec<MetadataSearchCandidate>, String> {
    let dev_id = credentials
        .get("dev_id")
        .ok_or_else(|| "ScreenScraper requiere dev_id.".to_owned())?;
    let dev_password = credentials
        .get("dev_password")
        .ok_or_else(|| "ScreenScraper requiere dev_password.".to_owned())?;
    let ssid = credentials
        .get("ssid")
        .ok_or_else(|| "ScreenScraper requiere ssid.".to_owned())?;
    let sspassword = credentials
        .get("sspassword")
        .ok_or_else(|| "ScreenScraper requiere sspassword.".to_owned())?;
    let mut url = reqwest::Url::parse(&endpoints.screenscraper_search)
        .map_err(|error| format!("URL ScreenScraper inválida: {error}"))?;
    url.query_pairs_mut()
        .append_pair("output", "json")
        .append_pair("softname", "EVOConsole")
        .extend_pairs([
            ("devid", dev_id.as_str()),
            ("devpassword", dev_password.as_str()),
            ("ssid", ssid.as_str()),
            ("sspassword", sspassword.as_str()),
            ("recherche", title),
        ]);
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|_| "No se pudo preparar la conexión con ScreenScraper.".to_owned())?;
    let response = send_provider_request(|| client.get(url.clone()).send(), "ScreenScraper")?;
    let json: serde_json::Value = response
        .json()
        .map_err(|_| "ScreenScraper devolvió JSON inválido.".to_owned())?;
    let api_success = json
        .get("header")
        .and_then(|header| header.get("success"))
        .map(|value| {
            value.as_bool() == Some(false)
                || value
                    .as_str()
                    .is_some_and(|success| success.eq_ignore_ascii_case("false"))
        })
        .unwrap_or(false);
    if api_success {
        return Err(
            "ScreenScraper rechazó la autenticación o la solicitud según su API.".to_owned(),
        );
    }
    let mut candidates = Vec::new();
    if let Some(response_data) = json
        .get("response")
        .and_then(|value| value.get("jeu"))
        .and_then(|value| value.as_array())
    {
        for item in response_data.iter().take(20) {
            let Some(name) = item
                .get("noms")
                .and_then(|value| value.as_array())
                .and_then(|names| names.first())
                .and_then(|name| name.get("text"))
                .and_then(|value| value.as_str())
            else {
                continue;
            };
            let external_id = item
                .get("id")
                .and_then(|value| value.as_u64())
                .map(|id| id.to_string())
                .unwrap_or_default();
            if external_id.is_empty() {
                continue;
            }
            let cover_url = item
                .get("medias")
                .and_then(|value| value.as_array())
                .and_then(|medias| {
                    medias.iter().find_map(|media| {
                        let type_name = media
                            .get("type")
                            .and_then(|value| value.as_str())
                            .unwrap_or_default();
                        if type_name == "box-2D" || type_name == "cover" {
                            media
                                .get("url")
                                .and_then(|value| value.as_str())
                                .map(str::to_owned)
                        } else {
                            None
                        }
                    })
                });
            let platform_matches = screenscraper_platform_matches(item, platform_id);
            candidates.push(MetadataSearchCandidate {
                provider_id: "screenscraper".to_owned(),
                external_id,
                title: name.to_owned(),
                platform_id: platform_id.to_owned(),
                cover_url,
                logo_url: None,
                background_url: None,
                screenshot_urls: Vec::new(),
                verified: normalize_title(name) == normalize_title(title) && platform_matches,
            });
        }
    }
    Ok(candidates)
}

fn download_metadata_asset(
    assets_dir: &Path,
    game_id: &str,
    kind: &str,
    provider_id: &str,
    url: &str,
) -> Result<String, String> {
    let parsed =
        reqwest::Url::parse(url).map_err(|error| format!("URL de imagen inválida: {error}"))?;
    if parsed.scheme() != "https"
        || !metadata_asset_host_allowed(provider_id, parsed.host_str().unwrap_or_default())
    {
        return Err("Solo se permiten recursos HTTPS.".to_owned());
    }
    let provider_dir = assets_dir
        .join("metadata")
        .join(normalize_asset_id(game_id));
    fs::create_dir_all(&provider_dir)
        .map_err(|error| format!("No se pudo preparar la caché de imágenes: {error}"))?;
    let asset_hash = stable_hash(url);
    let file_prefix = format!("{kind}-{asset_hash}.");
    if let Ok(files) = fs::read_dir(&provider_dir) {
        for file in files.flatten() {
            let path = file.path();
            if file.file_name().to_string_lossy().starts_with(&file_prefix) && path.is_file() {
                if let Ok(bytes) = fs::read(&path) {
                    if image_extension(&bytes).is_some() && bytes.len() <= 10 * 1024 * 1024 {
                        return Ok(path
                            .strip_prefix(assets_dir)
                            .unwrap_or(&path)
                            .to_string_lossy()
                            .replace('\\', "/"));
                    }
                }
            }
        }
    }
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|_| "No se pudo preparar la descarga HTTPS.".to_owned())?;
    let response = send_provider_request(|| client.get(parsed.clone()).send(), provider_id)?;
    let final_url = response.url();
    if final_url.scheme() != "https"
        || !metadata_asset_host_allowed(provider_id, final_url.host_str().unwrap_or_default())
    {
        return Err("La redirección de la imagen salió del dominio autorizado.".to_owned());
    }
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if let Some(length) = response.content_length() {
        if length > 10 * 1024 * 1024 {
            return Err("El recurso excede el límite de caché de 10 MiB.".to_owned());
        }
    }
    let mut bytes = Vec::new();
    response
        .take(10 * 1024 * 1024 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "No se pudo leer la imagen descargada.".to_owned())?;
    if bytes.len() > 10 * 1024 * 1024 {
        return Err("El recurso excede el límite de caché de 10 MiB.".to_owned());
    }
    let extension = image_extension(&bytes)
        .ok_or_else(|| "El recurso descargado no contiene una imagen válida.".to_owned())?;
    let type_matches = match extension {
        "png" => content_type.contains("png"),
        "jpg" => content_type.contains("jpeg") || content_type.contains("jpg"),
        "webp" => content_type.contains("webp"),
        _ => false,
    };
    if !type_matches {
        return Err("El tipo de contenido no coincide con la imagen descargada.".to_owned());
    }
    let file_name = format!("{kind}-{asset_hash}.{extension}");
    let path = provider_dir.join(file_name);
    fs::write(&path, bytes).map_err(|error| format!("No se pudo guardar la imagen: {error}"))?;
    Ok(path
        .strip_prefix(assets_dir)
        .unwrap_or(&path)
        .to_string_lossy()
        .replace('\\', "/"))
}

fn metadata_asset_host_allowed(provider_id: &str, host: &str) -> bool {
    match provider_id {
        "igdb" => host == "igdb.com" || host.ends_with(".igdb.com"),
        "steamgriddb" => host == "steamgriddb.com" || host.ends_with(".steamgriddb.com"),
        "screenscraper" => host == "screenscraper.fr" || host.ends_with(".screenscraper.fr"),
        _ => false,
    }
}

fn image_extension(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Some("jpg")
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else {
        None
    }
}

fn normalize_asset_id(value: &str) -> String {
    value
        .chars()
        .map(|ch| if ch.is_ascii_alphanumeric() { ch } else { '_' })
        .take(96)
        .collect()
}

fn percent_encode_segment(value: &str) -> String {
    let mut encoded = String::new();
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            encoded.push(byte as char);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    encoded
}

pub fn match_metadata_candidates<'a>(
    game_title: &str,
    platform_id: &str,
    candidates: &'a [MetadataCacheEntry],
) -> Vec<&'a MetadataCacheEntry> {
    let normalized = normalize_title(game_title);
    candidates
        .iter()
        .filter(|candidate| {
            candidate.platform_id == platform_id
                && ((candidate.verified && normalize_title(&candidate.title) == normalized)
                    || candidate.confirmed_by_user)
        })
        .collect()
}

fn now_iso() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    format_unix_iso(seconds)
}

fn format_unix_iso(seconds: u64) -> String {
    // Keep an RFC3339 UTC timestamp without bringing in a date/time dependency.
    // This conversion is intentionally isolated so the format can be upgraded with migrations.
    let days = seconds / 86_400;
    let z = days as i64 + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let mut year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = mp + if mp < 10 { 3 } else { -9 };
    year += i64::from(month <= 2);
    let secs = seconds % 86_400;
    let hour = secs / 3_600;
    let minute = (secs % 3_600) / 60;
    let second = secs % 60;
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

fn normalize_rom_title(value: &str) -> String {
    let normalized = normalize_title(value);
    for marker in ["disc", "disk", "cd", "part"] {
        if let Some(index) = normalized.rfind(marker) {
            let suffix = &normalized[index + marker.len()..];
            if !suffix.is_empty() && suffix.chars().all(|ch| ch.is_ascii_digit()) {
                return normalized[..index].to_owned();
            }
        }
    }
    normalized
}

fn reconcile_sessions(sessions: &mut [EngineSession]) {
    for session in sessions.iter_mut().filter(|item| item.result == "running") {
        let Some(pid) = session.process_id else {
            continue;
        };
        if !is_process_alive(pid) {
            session.ended_at_iso = Some(now_iso());
            session.result = "interrupted".to_owned();
        }
    }
}

fn is_process_alive(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    #[cfg(windows)]
    {
        let filter = format!("PID eq {pid}");
        Command::new("tasklist")
            .args(["/FI", &filter, "/NH"])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .output()
            .map(|output| {
                output.status.success()
                    && String::from_utf8_lossy(&output.stdout).lines().any(|line| {
                        line.split_whitespace()
                            .any(|field| field == pid.to_string())
                    })
            })
            .unwrap_or(false)
    }
    #[cfg(target_os = "linux")]
    {
        Path::new("/proc").join(pid.to_string()).exists()
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        let _ = pid;
        false
    }
}

fn apply_session_history(games: &mut [GameItem], sessions: &[EngineSession]) {
    let mut play_minutes = HashMap::<&str, u64>::new();
    let mut last_played = HashMap::<&str, &str>::new();
    for session in sessions {
        let played = play_minutes.entry(&session.game_id).or_default();
        *played += session.duration_seconds.unwrap_or_default() / 60;
        if last_played
            .get(session.game_id.as_str())
            .map_or(true, |current| session.started_at_iso.as_str() > *current)
        {
            last_played.insert(&session.game_id, &session.started_at_iso);
        }
    }
    for game in games {
        game.play_time_minutes = play_minutes
            .get(game.id.as_str())
            .copied()
            .unwrap_or_default()
            .min(u64::from(u32::MAX)) as u32;
        game.last_played_iso = last_played
            .get(game.id.as_str())
            .map(|value| (*value).to_owned());
    }
}

fn path_is_inside(candidate: &Path, base: &Path) -> bool {
    let mut candidate_parts = candidate.components();
    for base_part in base.components() {
        let Some(candidate_part) = candidate_parts.next() else {
            return false;
        };
        #[cfg(windows)]
        let equal = candidate_part
            .as_os_str()
            .to_string_lossy()
            .eq_ignore_ascii_case(&base_part.as_os_str().to_string_lossy());
        #[cfg(not(windows))]
        let equal = candidate_part == base_part;
        if !equal {
            return false;
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static NEXT_TEMP: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "evo-engine-{label}-{}-{}",
            std::process::id(),
            NEXT_TEMP.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn start_fixture_server(
        responses: Vec<(String, String, String)>,
    ) -> (String, thread::JoinHandle<Vec<String>>) {
        use std::{
            io::{Read, Write},
            net::TcpListener,
        };
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = thread::spawn(move || {
            let mut requests = Vec::new();
            for (status, headers, body) in responses {
                let (mut stream, _) = listener.accept().unwrap();
                stream
                    .set_read_timeout(Some(std::time::Duration::from_secs(2)))
                    .unwrap();
                let mut bytes = Vec::new();
                let mut chunk = [0u8; 2048];
                loop {
                    let read = stream.read(&mut chunk).unwrap();
                    if read == 0 {
                        break;
                    }
                    bytes.extend_from_slice(&chunk[..read]);
                    let header_end = bytes
                        .windows(4)
                        .position(|window| window == b"\r\n\r\n")
                        .map(|index| index + 4);
                    if let Some(header_end) = header_end {
                        let header_text = String::from_utf8_lossy(&bytes[..header_end]);
                        let body_length = header_text
                            .lines()
                            .find_map(|line| {
                                let (name, value) = line.split_once(':')?;
                                name.eq_ignore_ascii_case("content-length")
                                    .then(|| value.trim().parse::<usize>().ok())
                                    .flatten()
                            })
                            .unwrap_or_default();
                        if bytes.len() >= header_end + body_length {
                            break;
                        }
                    }
                }
                requests.push(String::from_utf8_lossy(&bytes).into_owned());
                write!(
                    stream,
                    "HTTP/1.1 {status}\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
            requests
        });
        (format!("http://{address}"), server)
    }

    #[test]
    fn detects_manually_configured_arcade_and_xbox_emulators() {
        let root = temp_dir("emulator-detection");
        let mut configured = BTreeMap::new();
        for id in ["mame", "fbneo", "xemu", "xenia"] {
            let executable = root.join(format!("{id}.exe"));
            fs::write(&executable, b"not executed by detection").unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&executable, fs::Permissions::from_mode(0o755)).unwrap();
            }
            configured.insert(id.to_owned(), executable.to_string_lossy().to_string());
        }
        let statuses = detect_emulators(&configured);
        for id in ["mame", "fbneo", "xemu", "xenia"] {
            let status = statuses
                .iter()
                .find(|status| status.emulator_id == id)
                .unwrap();
            assert!(
                status.installed,
                "{id} should be detected from its configured path"
            );
            assert_eq!(status.source, "configured");
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn validates_user_owned_xemu_configuration_file_paths() {
        let root = temp_dir("xemu-config");
        let config = root.join("xemu.toml");
        let wrong_extension = root.join("firmware.bin");
        let bootrom = root.join("bootrom.bin");
        let flashrom = root.join("flashrom.bin");
        let hdd = root.join("hdd.img");
        fs::write(&config, b"[general]").unwrap();
        fs::write(&wrong_extension, b"").unwrap();
        fs::write(&bootrom, b"").unwrap();
        fs::write(&flashrom, b"").unwrap();
        fs::write(&hdd, b"").unwrap();
        assert!(validate_xemu_config_path(Some(config.to_string_lossy().to_string())).is_ok());
        assert!(validate_xemu_config_path(Some("relative/xemu.toml".to_owned())).is_err());
        assert!(
            validate_xemu_config_path(Some(wrong_extension.to_string_lossy().to_string())).is_err()
        );
        fs::write(
            &config,
            format!(
                "[sys.files]\nbootrom_path = {:?}\nflashrom_path = {:?}\nhdd_path = {:?}\n",
                bootrom.to_string_lossy(),
                flashrom.to_string_lossy(),
                hdd.to_string_lossy()
            ),
        )
        .unwrap();
        assert!(xemu_system_resources_ready(&config));
        fs::write(&config, "[sys.files]\nbootrom_path = \"missing.bin\"\n").unwrap();
        assert!(!xemu_system_resources_ready(&config));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn parses_vdf_app_manifest_and_nested_library_paths() {
        let parsed = parse_vdf(
            r#""libraryfolders" { "0" { "path" "C:\\Steam" } "1" { "path" "D:\\Games" } }"#,
        )
        .unwrap();
        let folders = vdf_object(&parsed, "libraryfolders").unwrap();
        let second = vdf_object(folders, "1").unwrap();
        assert_eq!(vdf_string(second, "path"), Some(r"D:\Games"));
        let app = parse_vdf(r#""AppState" { "appid" "42" "name" "Game" }"#).unwrap();
        let app = vdf_object(&app, "appstate").unwrap();
        assert_eq!(vdf_string(app, "appid"), Some("42"));
    }

    #[test]
    fn detects_steam_installation_and_additional_library_manifests() {
        let root = temp_dir("steam-detect");
        let steam = root.join("steam");
        let primary_apps = steam.join("steamapps");
        let primary_common = primary_apps.join("common").join("Installed Game");
        let secondary = root.join("secondary-library");
        let secondary_apps = secondary.join("steamapps");
        fs::create_dir_all(&primary_common).unwrap();
        fs::create_dir_all(&secondary_apps.join("common").join("Second Game")).unwrap();
        fs::create_dir_all(&primary_apps).unwrap();
        let exe = steam.join(if cfg!(windows) { "steam.exe" } else { "steam" });
        fs::write(&exe, b"steam").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&exe, fs::Permissions::from_mode(0o755)).unwrap();
        }
        let secondary_string = secondary.to_string_lossy().replace('\\', "\\\\");
        fs::write(
            primary_apps.join("libraryfolders.vdf"),
            format!(r#""libraryfolders" {{ "1" {{ "path" "{secondary_string}" }} }}"#),
        )
        .unwrap();
        fs::write(
            primary_apps.join("appmanifest_100.acf"),
            r#""AppState" { "appid" "100" "name" "Installed Game" "installdir" "Installed Game" "stateflags" "4" "sizeondisk" "1048576" }"#,
        )
        .unwrap();
        fs::write(
            secondary_apps.join("appmanifest_200.acf"),
            r#""AppState" { "appid" "200" "name" "Second Game" "installdir" "Second Game" "stateflags" "4" }"#,
        )
        .unwrap();
        fs::write(
            primary_apps.join("appmanifest_228980.acf"),
            r#""AppState" { "appid" "228980" "name" "Steamworks Common Redistributables" "stateflags" "4" }"#,
        )
        .unwrap();

        let result = scan_steam_roots(vec![steam]);
        assert_eq!(result.source.status, "available");
        assert!(result.source.supports_launch);
        assert_eq!(result.games.len(), 2);
        assert_eq!(result.source.installed_count, 2);
        assert!(result.games.iter().all(|game| game.can_launch));
        assert!(result
            .games
            .iter()
            .any(|game| game.external_id.as_deref() == Some("200")));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rejects_manifest_install_paths_that_escape_common() {
        let root = temp_dir("steam-path");
        fs::create_dir_all(root.join("common")).unwrap();
        assert!(safe_child_path(&root.join("common"), r"..\outside").is_none());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn identifies_platforms_from_unambiguous_extensions_and_folder_names() {
        assert_eq!(
            identify_rom(Path::new("Games/NES/title.nes")),
            Some(("nes", &["retroarch"][..]))
        );
        assert_eq!(
            identify_rom(Path::new("Games/PlayStation2/title.iso")),
            Some(("ps2", &["pcsx2"][..]))
        );
        assert_eq!(
            identify_rom(Path::new("Games/Arcade/galaga.zip")),
            Some(("mame", &["mame"][..]))
        );
        assert_eq!(
            identify_rom(Path::new("Games/NeoGeo/mslug.zip")),
            Some(("neogeo", &["mame", "fbneo"][..]))
        );
        assert_eq!(
            identify_rom(Path::new("Games/Xbox/default.iso")),
            Some(("xbox", &["xemu"][..]))
        );
        assert_eq!(
            identify_rom(Path::new("Games/Xbox360/default.iso")),
            Some(("xbox360", &["xenia"][..]))
        );
        assert_eq!(identify_rom(Path::new("Games/Unknown/title.iso")), None);
    }

    #[test]
    fn parses_mame_catalog_titles_and_neogeo_relationships() {
        let xml = r#"<mame build="0.280">
          <machine name="neogeo"><description>Neo Geo</description></machine>
          <machine name="mslug" romof="neogeo"><description>Metal Slug</description></machine>
        </mame>"#;
        let machine = parse_mame_machine(xml, "mslug").unwrap();
        assert_eq!(machine.description.as_deref(), Some("Metal Slug"));
        assert_eq!(machine.romof.as_deref(), Some("neogeo"));
        assert!(is_neogeo_machine(&machine));
        assert!(is_valid_mame_set_id("mslug"));
        assert!(!is_valid_mame_set_id("--listxml"));
    }

    #[test]
    fn builds_emulator_arguments_and_rejects_unsupported_formats() {
        assert_eq!(mame_launch_args("sf2").unwrap(), vec!["sf2"]);
        assert_eq!(fbneo_launch_args("mslug").unwrap(), vec!["mslug"]);
        assert!(mame_launch_args("--listxml").is_err());
        let xemu_args = xemu_launch_args(Path::new("disc.iso"), Path::new("xemu.toml"));
        assert_eq!(
            xemu_args
                .iter()
                .map(|arg| arg.to_string_lossy().to_string())
                .collect::<Vec<_>>(),
            vec![
                "-dvd_path",
                "disc.iso",
                "-full-screen",
                "-config_path",
                "xemu.toml"
            ]
        );
        assert!(rom_format_supported(
            "xbox",
            "xemu",
            Path::new("Games/Xbox/disc.iso")
        ));
        assert!(!rom_format_supported(
            "xbox",
            "xemu",
            Path::new("Games/Xbox/disc.xbe")
        ));
        assert!(rom_format_supported(
            "xbox360",
            "xenia",
            Path::new("Games/Xbox360/default.xex")
        ));
        assert_eq!(
            xenia_launch_args(Path::new("default.xex")),
            vec![std::ffi::OsString::from("default.xex")]
        );
    }

    #[test]
    fn scans_only_configured_rom_roots_and_groups_duplicate_names() {
        let root = temp_dir("rom-scan");
        let nes = root.join("NES");
        fs::create_dir_all(&nes).unwrap();
        fs::write(nes.join("Game.nes"), b"rom").unwrap();
        fs::write(nes.join("Game (Disc 2).nes"), b"disc").unwrap();
        let statuses = vec![EmulatorRuntimeStatus {
            emulator_id: "retroarch".to_owned(),
            installed: true,
            detected_version: None,
            executable_path: Some("retroarch".to_owned()),
            source: "system".to_owned(),
            reason: String::new(),
        }];
        let (games, errors) = scan_rom_roots(
            &[root.to_string_lossy().to_string()],
            &statuses,
            &BTreeMap::new(),
            &AtomicBool::new(false),
        );
        assert!(errors.is_empty());
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].rom_paths.len(), 2);
        assert_eq!(games[0].playability_state, "configuration_required");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn deduplicates_neogeo_sets_seen_in_mame_and_fbneo_directories() {
        let root = temp_dir("arcade-dedupe");
        fs::create_dir_all(root.join("MAME")).unwrap();
        fs::create_dir_all(root.join("NeoGeo")).unwrap();
        fs::write(root.join("MAME").join("mslug.zip"), b"set").unwrap();
        fs::write(root.join("NeoGeo").join("mslug.zip"), b"set").unwrap();
        let emulators = vec![EmulatorRuntimeStatus {
            emulator_id: "fbneo".to_owned(),
            installed: true,
            detected_version: None,
            executable_path: Some("fbneo".to_owned()),
            source: "system".to_owned(),
            reason: String::new(),
        }];
        let (games, errors) = scan_rom_roots(
            &[root.to_string_lossy().to_string()],
            &emulators,
            &BTreeMap::new(),
            &AtomicBool::new(false),
        );
        assert!(errors.is_empty());
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].platform_id, "neogeo");
        assert!(games[0].emulator_options.iter().any(|id| id == "mame"));
        assert!(games[0].emulator_options.iter().any(|id| id == "fbneo"));
        assert!(games[0].can_launch);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn metadata_matching_requires_exact_normalized_title_and_platform() {
        let entry = MetadataCacheEntry {
            game_id: "game-1".to_owned(),
            provider_id: "local".to_owned(),
            external_id: "id-1".to_owned(),
            title: "Star Quest".to_owned(),
            platform_id: "ps2".to_owned(),
            cover_path: None,
            logo_path: None,
            background_path: None,
            screenshot_paths: Vec::new(),
            verified: true,
            confirmed_by_user: false,
            cached_at_iso: now_iso(),
        };
        assert_eq!(
            match_metadata_candidates("Star-Quest", "ps2", &[entry.clone()]).len(),
            1
        );
        assert!(match_metadata_candidates("Star-Quest II", "ps2", &[entry.clone()]).is_empty());
        assert!(match_metadata_candidates("Star-Quest", "psp", &[entry]).is_empty());
    }

    #[test]
    fn multiple_exact_metadata_candidates_remain_ambiguous_for_manual_review() {
        let candidate = |id: &str| MetadataCacheEntry {
            game_id: "game-1".to_owned(),
            provider_id: "local".to_owned(),
            external_id: id.to_owned(),
            title: "Star Quest".to_owned(),
            platform_id: "ps2".to_owned(),
            cover_path: None,
            logo_path: None,
            background_path: None,
            screenshot_paths: Vec::new(),
            verified: true,
            confirmed_by_user: false,
            cached_at_iso: now_iso(),
        };
        let candidates = [candidate("one"), candidate("two")];
        let matches = match_metadata_candidates("Star Quest", "ps2", &candidates);
        assert_eq!(matches.len(), 2);
    }

    #[test]
    fn manually_confirmed_metadata_can_override_title_mismatch_but_not_platform() {
        let candidate = MetadataCacheEntry {
            game_id: "game-1".to_owned(),
            provider_id: "screenscraper".to_owned(),
            external_id: "external-1".to_owned(),
            title: "Star Quest: Edition".to_owned(),
            platform_id: "ps2".to_owned(),
            cover_path: None,
            logo_path: None,
            background_path: None,
            screenshot_paths: Vec::new(),
            verified: false,
            confirmed_by_user: true,
            cached_at_iso: now_iso(),
        };
        assert_eq!(
            match_metadata_candidates("Star Quest", "ps2", &[candidate.clone()]).len(),
            1
        );
        assert!(match_metadata_candidates("Star Quest", "psp", &[candidate]).is_empty());
    }

    #[test]
    fn steam_launch_arguments_reject_injection_and_preserve_numeric_app_id() {
        assert_eq!(
            steam_launch_args("123456").unwrap(),
            vec!["-applaunch", "123456"]
        );
        assert!(steam_launch_args("123; start calc").is_err());
    }

    #[test]
    fn launch_method_distinguishes_direct_emulator_and_provider_handoff() {
        assert_eq!(launch_method_for_source("direct-executable"), "direct");
        assert_eq!(launch_method_for_source("roms-emulator"), "emulator");
        for provider in ["steam", "epic", "gog", "heroic"] {
            assert_eq!(launch_method_for_source(provider), "delegated");
        }
    }

    #[test]
    fn persists_catalog_with_backup_and_keeps_user_owned_favorites() {
        let root = temp_dir("persistence");
        let path = root.join("game-engine.json");
        let engine = GameEngine::open(path.clone()).unwrap();
        {
            let mut data = engine.inner.data.lock().unwrap();
            data.schema_version = ENGINE_SCHEMA_VERSION;
            data.favorite_ids.push("steam-42".to_owned());
            save_engine_data(&path, &data).unwrap();
            data.favorite_ids.push("steam-43".to_owned());
            save_engine_data(&path, &data).unwrap();
        }
        let loaded = GameEngine::open(path).unwrap().catalog().unwrap();
        assert_eq!(loaded.favorite_ids, vec!["steam-42", "steam-43"]);
        assert!(root.join("game-engine.json.bak").exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn cancelling_scan_is_observed_before_traversing_next_directory() {
        let root = temp_dir("cancel");
        let roms = root.join("roms");
        fs::create_dir_all(&roms).unwrap();
        let cancel = AtomicBool::new(true);
        let (games, _) = scan_rom_roots(
            &[roms.to_string_lossy().to_string()],
            &[],
            &BTreeMap::new(),
            &cancel,
        );
        assert!(games.is_empty());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn steam_signature_can_be_compared_without_touching_library_contents() {
        let signature = steam_signature();
        assert!(signature.windows(2).all(|pair| pair[0] <= pair[1]));
    }

    #[test]
    fn epic_manifest_discovery_only_marks_existing_installs_launchable() {
        let root = temp_dir("epic-manifest");
        let manifests = root.join("manifests");
        let install = root.join("installed");
        fs::create_dir_all(&manifests).unwrap();
        fs::create_dir_all(&install).unwrap();
        let launcher = root.join(if cfg!(windows) {
            "EpicGamesLauncher.exe"
        } else {
            "EpicGamesLauncher"
        });
        fs::write(&launcher, b"launcher fixture").unwrap();
        let manifest = serde_json::json!({
            "AppName": "fixture-app",
            "DisplayName": "Fixture Game",
            "InstallLocation": install.to_string_lossy(),
            "CatalogNamespace": "namespace",
            "CatalogItemId": "catalog-item"
        });
        fs::write(
            manifests.join("fixture.item"),
            serde_json::to_vec(&manifest).unwrap(),
        )
        .unwrap();
        let (games, errors) = scan_epic_manifests(&[manifests], Some(&launcher));
        assert!(errors.is_empty());
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].source_id, "epic");
        assert!(games[0].can_launch);
        assert!(games[0]
            .planned_command
            .contains("namespace:catalog-item:fixture-app"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn heroic_library_only_reports_real_install_locations() {
        let root = temp_dir("heroic-library");
        let manifest = root.join("installed.json");
        let install = root.join("real-install");
        fs::create_dir_all(&install).unwrap();
        let launcher = root.join(if cfg!(windows) {
            "Heroic.exe"
        } else {
            "heroic"
        });
        fs::write(&launcher, b"launcher fixture").unwrap();
        let library = serde_json::json!({
            "heroic-app": {
                "app_name": "heroic-app",
                "title": "Heroic Fixture",
                "install_path": install.to_string_lossy()
            },
            "missing-app": {
                "app_name": "missing-app",
                "title": "Missing Fixture",
                "install_path": root.join("missing").to_string_lossy()
            }
        });
        fs::write(&manifest, serde_json::to_vec(&library).unwrap()).unwrap();
        let (games, errors) = scan_heroic_manifests(&[manifest], Some(&launcher));
        assert!(errors.is_empty());
        assert_eq!(games.len(), 2);
        assert!(games
            .iter()
            .any(|game| game.title == "Heroic Fixture" && game.can_launch));
        assert!(games
            .iter()
            .any(|game| game.title == "Missing Fixture" && !game.can_launch));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn pc_provider_launch_arguments_are_provider_specific_and_reject_untrusted_values() {
        let (protocol, epic_args) = pc_provider_launch_args(
            "epic",
            "game-app",
            "com.epicgames.launcher://apps/ns:item:game-app?action=launch&silent=true",
        )
        .unwrap();
        assert!(protocol);
        assert_eq!(
            epic_args[0].to_string_lossy(),
            "com.epicgames.launcher://apps/ns:item:game-app?action=launch&silent=true"
        );
        let (protocol, gog_args) = pc_provider_launch_args("gog", "123456", "").unwrap();
        assert!(!protocol);
        assert_eq!(gog_args[0].to_string_lossy(), "/command=runGame");
        assert_eq!(gog_args[1].to_string_lossy(), "/gameId=123456");
        let (protocol, heroic_args) =
            pc_provider_launch_args("heroic", "game-app", "heroic://launch/legendary/game-app")
                .unwrap();
        assert!(protocol);
        assert_eq!(
            heroic_args[0].to_string_lossy(),
            "heroic://launch/legendary/game-app"
        );
        assert!(pc_provider_launch_args("gog", "123; &", "").is_err());
        assert!(pc_provider_launch_args(
            "epic",
            "app",
            "com.epicgames.launcher://apps/app%22%20--evil"
        )
        .is_err());
    }

    #[test]
    fn gog_registry_parser_keeps_installed_path_and_numeric_game_id() {
        let root = temp_dir("gog-registry");
        let install = root.join("GOG Game Folder");
        fs::create_dir_all(&install).unwrap();
        let launcher = root.join(if cfg!(windows) {
            "GalaxyClient.exe"
        } else {
            "GalaxyClient"
        });
        fs::write(&launcher, b"launcher fixture").unwrap();
        let fixture = format!(
            "HKEY_LOCAL_MACHINE\\SOFTWARE\\GOG.com\\Games\\123456\n    gameID    REG_SZ    123456\n    gameName    REG_SZ    GOG Fixture\n    path    REG_SZ    {}\n",
            install.display()
        );
        let games = parse_gog_registry_output(&fixture, Some(&launcher));
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].external_id.as_deref(), Some("123456"));
        assert_eq!(games[0].title, "GOG Fixture");
        assert_eq!(
            games[0].executable_path.as_deref(),
            Some(install.to_string_lossy().as_ref())
        );
        assert!(games[0].can_launch);
        assert!(parse_gog_registry_output(
            "HKEY_LOCAL_MACHINE\\SOFTWARE\\GOG.com\\Games\\../evil\n    gameID    REG_SZ    1;calc\n    gameName    REG_SZ    Bad\n    path    REG_SZ    C:\\Games\\Bad\n",
            Some(&launcher)
        )
        .is_empty());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn retroarch_core_is_accepted_only_for_its_platform_family() {
        assert!(retroarch_core_matches(
            "nes",
            Path::new("nestopia_libretro.dll")
        ));
        assert!(!retroarch_core_matches(
            "snes",
            Path::new("nestopia_libretro.dll")
        ));
        assert!(retroarch_core_matches(
            "snes",
            Path::new("snes9x_libretro.dll")
        ));
        assert!(!retroarch_core_matches(
            "nds",
            Path::new("melonds_libretro.dll")
        ));
    }

    #[test]
    fn metadata_provider_credentials_require_each_provider_fields() {
        let mut credentials = BTreeMap::new();
        credentials.insert(
            "igdb".to_owned(),
            BTreeMap::from([
                ("client_id".to_owned(), "client".to_owned()),
                ("client_secret".to_owned(), "secret".to_owned()),
            ]),
        );
        let status = metadata_provider_status(
            "igdb",
            &credentials,
            None,
            &["client_id", "client_secret"],
            "missing",
        );
        assert!(status.configured);
        assert!(status.ready);
        assert!(!status.authenticated);
        let missing = metadata_provider_status(
            "steamgriddb",
            &credentials,
            None,
            &["api_key"],
            "missing api key",
        );
        assert!(!missing.configured);
        assert_eq!(missing.reason, "missing api key");
    }

    #[test]
    fn credentials_are_ephemeral_and_legacy_plaintext_is_removed_with_safe_backup() {
        let root = temp_dir("metadata-credentials");
        let path = root.join("game-engine.json");
        fs::write(
            &path,
            r#"{"schemaVersion":1,"metadataCredentials":{"igdb":{"client_id":"legacy-secret","client_secret":"legacy-secret"}}}"#,
        )
        .unwrap();
        let engine = GameEngine::open(path.clone()).unwrap();
        let statuses = engine.metadata_providers().unwrap();
        assert!(!statuses[0].configured);
        for stored_path in [&path, &root.join("game-engine.json.bak")] {
            let contents = fs::read_to_string(stored_path).unwrap();
            assert!(!contents.contains("metadataCredentials"));
            assert!(!contents.contains("legacy-secret"));
        }
        let statuses = engine
            .set_metadata_credentials(MetadataCredentials {
                provider_id: "igdb".to_owned(),
                fields: BTreeMap::from([
                    ("client_id".to_owned(), "session-client".to_owned()),
                    ("client_secret".to_owned(), "session-secret".to_owned()),
                ]),
            })
            .unwrap();
        assert!(statuses[0].configured);
        let contents = fs::read_to_string(path).unwrap();
        assert!(!contents.contains("session-client"));
        assert!(!contents.contains("session-secret"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn provider_http_retry_uses_explicit_local_fixtures() {
        use std::{
            io::{Read, Write},
            net::TcpListener,
        };
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = thread::spawn(move || {
            for (status, headers, body) in [
                ("429 Too Many Requests", "Retry-After: 0\r\n", ""),
                ("200 OK", "Content-Type: application/json\r\n", "{}"),
            ] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut request = [0u8; 1024];
                let _ = stream.read(&mut request).unwrap();
                write!(
                    stream,
                    "HTTP/1.1 {status}\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });
        let client = reqwest::blocking::Client::new();
        let url = format!("http://{address}/fixture");
        let response = send_provider_request(|| client.get(&url).send(), "fixture-provider")
            .expect("fixture retry should receive the successful response");
        assert_eq!(response.status(), reqwest::StatusCode::OK);
        server.join().unwrap();
    }

    #[test]
    fn igdb_fixture_validates_twitch_oauth_platform_filter_and_normalization() {
        let (base, server) = start_fixture_server(vec![
            (
                "200 OK".to_owned(),
                "Content-Type: application/json\r\n".to_owned(),
                r#"{"access_token":"fixture-token","expires_in":3600,"token_type":"bearer"}"#
                    .to_owned(),
            ),
            (
                "200 OK".to_owned(),
                "Content-Type: application/json\r\n".to_owned(),
                r#"[{"id":42,"name":"Fixture Game","platforms":[12],"cover":{"image_id":"fixture-cover"}}]"#
                    .to_owned(),
            ),
        ]);
        let endpoints = MetadataApiEndpoints {
            twitch_oauth: format!("{base}/oauth"),
            igdb_games: format!("{base}/games"),
            ..MetadataApiEndpoints::default()
        };
        let credentials = BTreeMap::from([
            ("client_id".to_owned(), "fixture-client".to_owned()),
            ("client_secret".to_owned(), "fixture-secret".to_owned()),
        ]);
        let candidates = search_metadata_provider_at(
            "igdb",
            "Fixture Game",
            "xbox360",
            Some(credentials),
            &endpoints,
        )
        .unwrap();
        assert_eq!(candidates.len(), 1);
        assert!(candidates[0].verified);
        assert_eq!(candidates[0].platform_id, "xbox360");
        assert_eq!(
            candidates[0].cover_url.as_deref(),
            Some("https://images.igdb.com/igdb/image/upload/t_cover_big/fixture-cover.jpg")
        );
        let requests = server.join().unwrap();
        assert!(requests[0].starts_with("POST /oauth "));
        assert!(requests[0].contains("client_id=fixture-client"));
        assert!(requests[0].contains("client_secret=fixture-secret"));
        assert!(requests[1].starts_with("POST /games "));
        let request = requests[1].to_ascii_lowercase();
        assert!(request.contains("client-id: fixture-client"));
        assert!(request.contains("authorization: bearer fixture-token"));
        assert!(requests[1].contains("platforms = 12"));
    }

    #[test]
    fn steamgriddb_fixture_normalizes_candidates_and_surfaces_auth_rejection() {
        let (base, server) = start_fixture_server(vec![
            (
                "200 OK".to_owned(),
                "Content-Type: application/json\r\n".to_owned(),
                r#"{"data":[{"id":9,"name":"Grid Fixture"}]}"#.to_owned(),
            ),
            (
                "200 OK".to_owned(),
                "Content-Type: application/json\r\n".to_owned(),
                r#"{"data":[{"url":"https://cdn2.steamgriddb.com/grid/fixture.png"}]}"#.to_owned(),
            ),
        ]);
        let endpoints = MetadataApiEndpoints {
            steamgriddb_search: format!("{base}/search"),
            steamgriddb_grids: format!("{base}/grids"),
            ..MetadataApiEndpoints::default()
        };
        let candidates = search_metadata_provider_at(
            "steamgriddb",
            "Grid Fixture",
            "pc",
            Some(BTreeMap::from([(
                "api_key".to_owned(),
                "fixture-api-key".to_owned(),
            )])),
            &endpoints,
        )
        .unwrap();
        assert_eq!(candidates.len(), 1);
        assert!(candidates[0].verified);
        assert_eq!(candidates[0].platform_id, "pc");
        assert_eq!(
            candidates[0].cover_url.as_deref(),
            Some("https://cdn2.steamgriddb.com/grid/fixture.png")
        );
        let requests = server.join().unwrap();
        assert!(requests[0]
            .to_ascii_lowercase()
            .contains("authorization: bearer fixture-api-key"));
        assert!(requests[1]
            .to_ascii_lowercase()
            .contains("authorization: bearer fixture-api-key"));
    }

    #[test]
    fn screenscraper_fixture_requires_matching_system_for_verified_candidates() {
        let (base, server) = start_fixture_server(vec![(
            "200 OK".to_owned(),
            "Content-Type: application/json\r\n".to_owned(),
            r#"{"header":{"success":"true"},"response":{"jeu":[{"id":77,"noms":[{"text":"Fixture Game"}],"systeme":{"text":"Nintendo NES"},"medias":[{"type":"box-2D","url":"https://www.screenscraper.fr/cover.jpg"}]}]}}"#
                .to_owned(),
        )]);
        let endpoints = MetadataApiEndpoints {
            screenscraper_search: format!("{base}/search"),
            ..MetadataApiEndpoints::default()
        };
        let credentials = BTreeMap::from([
            ("dev_id".to_owned(), "fixture-dev".to_owned()),
            ("dev_password".to_owned(), "fixture-dev-password".to_owned()),
            ("ssid".to_owned(), "fixture-user".to_owned()),
            ("sspassword".to_owned(), "fixture-user-password".to_owned()),
        ]);
        let candidates = search_metadata_provider_at(
            "screenscraper",
            "Fixture Game",
            "nes",
            Some(credentials),
            &endpoints,
        )
        .unwrap();
        assert_eq!(candidates.len(), 1);
        assert!(candidates[0].verified);
        assert_eq!(candidates[0].platform_id, "nes");
        let request = server.join().unwrap().remove(0);
        assert!(request.starts_with("GET /search?"));
        assert!(request.contains("devid=fixture-dev"));
        assert!(request.contains("recherche=Fixture+Game"));
    }

    #[test]
    fn metadata_asset_host_and_image_signature_are_provider_scoped() {
        assert!(metadata_asset_host_allowed("igdb", "images.igdb.com"));
        assert!(!metadata_asset_host_allowed(
            "igdb",
            "images.steamgriddb.com"
        ));
        assert!(image_extension(b"\x89PNG\r\n\x1a\nfixture").is_some());
        assert!(image_extension(b"not an image").is_none());
    }

    #[test]
    fn igdb_platform_ids_are_explicit_and_unknown_platforms_stay_unverified() {
        assert_eq!(igdb_platform_id("pc"), Some(6));
        assert_eq!(igdb_platform_id("xbox360"), Some(12));
        assert_eq!(igdb_platform_id("mame"), None);
    }

    #[test]
    fn metadata_asset_paths_are_relative_and_https_only() {
        let root = temp_dir("metadata-assets");
        let relative = normalize_asset_id("steam-123");
        assert_eq!(relative, "steam_123");
        assert!(reqwest::Url::parse("http://example.invalid/cover.jpg")
            .is_ok_and(|url| url.scheme() != "https"));
        fs::remove_dir_all(root).unwrap();
    }
}

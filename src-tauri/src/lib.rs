use serde::{Deserialize, Serialize};
use std::{path::PathBuf, process::Command};
#[cfg(windows)]
use std::{thread, time::Duration};
use tauri::{Manager, State};

mod game_engine;
use game_engine::{
    EngineAvailability, EngineCatalog, EngineSession, GameEngine, MetadataCacheEntry,
    MetadataCredentials, MetadataProviderStatus,
};

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowsSystemInfo {
    os_name: String,
    os_version: String,
    os_build: String,
    architecture: String,
    cpu_name: Option<String>,
    logical_processor_count: Option<u32>,
    total_memory_bytes: Option<u64>,
    gpu_names: Vec<String>,
}

#[tauri::command]
fn get_windows_system_info() -> Result<WindowsSystemInfo, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        const CREATE_NO_WINDOW: u32 = 0x08000000;
        const PROBE_SCRIPT: &str = r#"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$ErrorActionPreference = 'Stop'
$os = Get-CimInstance -ClassName Win32_OperatingSystem
$computer = Get-CimInstance -ClassName Win32_ComputerSystem
$processor = Get-CimInstance -ClassName Win32_Processor | Select-Object -First 1
$gpus = @(Get-CimInstance -ClassName Win32_VideoController | ForEach-Object { $_.Name } | Where-Object { $_ })
[PSCustomObject]@{
  osName = [string]$os.Caption
  osVersion = [string]$os.Version
  osBuild = [string]$os.BuildNumber
  architecture = [string]$env:PROCESSOR_ARCHITECTURE
  cpuName = if ($processor) { [string]$processor.Name.Trim() } else { $null }
  logicalProcessorCount = if ($processor) { [int]$processor.NumberOfLogicalProcessors } else { $null }
  totalMemoryBytes = if ($computer) { [UInt64]$computer.TotalPhysicalMemory } else { $null }
  gpuNames = @($gpus)
} | ConvertTo-Json -Compress -Depth 3
"#;

        let output = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", PROBE_SCRIPT])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|error| format!("No se pudo iniciar la consulta de Windows: {error}"))?;

        if !output.status.success() {
            let detail = String::from_utf8_lossy(&output.stderr).trim().to_owned();
            return Err(if detail.is_empty() {
                format!(
                    "La consulta de hardware Windows terminó con {}.",
                    output.status
                )
            } else {
                format!("La consulta de hardware Windows falló: {detail}")
            });
        }

        serde_json::from_slice::<WindowsSystemInfo>(&output.stdout)
            .map_err(|error| format!("Respuesta inválida de la consulta Windows: {error}"))
    }

    #[cfg(not(windows))]
    {
        Err("La detección nativa solo está disponible en Windows.".to_owned())
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowsControllerDevice {
    instance_id: String,
    name: String,
    manufacturer: Option<String>,
    vendor_id: Option<String>,
    product_id: Option<String>,
    pnp_class: Option<String>,
    protocol: String,
    status: String,
}

#[tauri::command]
fn get_windows_controllers() -> Result<Vec<WindowsControllerDevice>, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        const CREATE_NO_WINDOW: u32 = 0x08000000;
        const CONTROLLER_PROBE_SCRIPT: &str = r#"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$ErrorActionPreference = 'Stop'
$entities = @(Get-CimInstance -ClassName Win32_PnPEntity -ErrorAction SilentlyContinue | Where-Object {
  $_.Status -eq 'OK' -and (
    $_.PNPClass -eq 'Xbox360Peripherals' -or
    $_.PNPClass -eq 'GameController' -or
    ($_.PNPClass -eq 'HIDClass' -and (
      $_.DeviceID -match 'IG_' -or
      $_.Name -match '(?i)(controller|gamepad|xbox|dualshock|dualsense|playstation|switch pro|joystick|joy-con)'
    ))
  )
})
$results = foreach ($item in $entities) {
  $devId = [string]$item.DeviceID
  $vid = if ($devId -match 'VID_([0-9A-Fa-f]{4})') { $Matches[1].ToUpperInvariant() } else { $null }
  $pid = if ($devId -match 'PID_([0-9A-Fa-f]{4})') { $Matches[1].ToUpperInvariant() } else { $null }
  $protocol = if ($item.PNPClass -eq 'Xbox360Peripherals' -or $devId -match 'IG_') {
    'XInput'
  } elseif ($item.PNPClass -eq 'HIDClass') {
    'HID'
  } elseif ($item.PNPClass -eq 'GameController') {
    'DirectInput'
  } else {
    'Desconocido'
  }
  [PSCustomObject]@{
    instanceId = $devId
    name = [string]$item.Name
    manufacturer = if ($item.Manufacturer) { [string]$item.Manufacturer } else { $null }
    vendorId = $vid
    productId = $pid
    pnpClass = if ($item.PNPClass) { [string]$item.PNPClass } else { $null }
    protocol = $protocol
    status = [string]$item.Status
  }
}
@($results) | ConvertTo-Json -Compress -Depth 3
"#;

        let output = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                CONTROLLER_PROBE_SCRIPT,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|error| format!("No se pudo consultar dispositivos de mando: {error}"))?;

        if !output.status.success() {
            let detail = String::from_utf8_lossy(&output.stderr).trim().to_owned();
            return Err(if detail.is_empty() {
                format!(
                    "La consulta de mandos Windows terminó con {}.",
                    output.status
                )
            } else {
                format!("La consulta de mandos Windows falló: {detail}")
            });
        }

        let raw = String::from_utf8_lossy(&output.stdout).trim().to_owned();
        if raw.is_empty() || raw == "null" {
            return Ok(Vec::new());
        }
        if raw.starts_with('{') {
            let single: WindowsControllerDevice = serde_json::from_str(&raw)
                .map_err(|error| format!("Respuesta inválida de mandos Windows: {error}"))?;
            return Ok(vec![single]);
        }
        serde_json::from_str::<Vec<WindowsControllerDevice>>(&raw)
            .map_err(|error| format!("Respuesta inválida de mandos Windows: {error}"))
    }

    #[cfg(not(windows))]
    {
        Ok(Vec::new())
    }
}

#[tauri::command]
fn engine_get_catalog(engine: State<'_, GameEngine>) -> Result<EngineCatalog, String> {
    engine.catalog()
}

#[tauri::command]
async fn engine_rescan(engine: State<'_, GameEngine>) -> Result<EngineCatalog, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || engine.rescan())
        .await
        .map_err(|error| format!("Falló la tarea de escaneo: {error}"))?
}

#[tauri::command]
fn engine_cancel_scan(engine: State<'_, GameEngine>) {
    engine.cancel_scan();
}

#[tauri::command]
async fn engine_set_rom_dirs(
    rom_dirs: Vec<String>,
    engine: State<'_, GameEngine>,
) -> Result<EngineCatalog, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || engine.set_rom_dirs(rom_dirs))
        .await
        .map_err(|error| format!("Falló la configuración de carpetas ROM: {error}"))?
}

#[tauri::command]
async fn engine_set_emulator_path(
    emulator_id: String,
    executable_path: Option<String>,
    engine: State<'_, GameEngine>,
) -> Result<EngineCatalog, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        engine.set_emulator_path(emulator_id, executable_path)
    })
    .await
    .map_err(|error| format!("Falló la configuración del emulador: {error}"))?
}

#[tauri::command]
async fn engine_set_emulator_config_path(
    emulator_id: String,
    config_path: Option<String>,
    engine: State<'_, GameEngine>,
) -> Result<EngineCatalog, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        engine.set_emulator_config_path(emulator_id, config_path)
    })
    .await
    .map_err(|error| format!("Falló la configuración del sistema del emulador: {error}"))?
}

#[tauri::command]
fn engine_set_favorite(
    game_id: String,
    favorite: bool,
    engine: State<'_, GameEngine>,
) -> Result<Vec<String>, String> {
    engine.set_favorite(game_id, favorite)
}

#[tauri::command]
fn engine_set_collection(
    name: String,
    game_ids: Vec<String>,
    engine: State<'_, GameEngine>,
) -> Result<std::collections::BTreeMap<String, Vec<String>>, String> {
    engine.set_collection(name, game_ids)
}

#[tauri::command]
fn engine_get_metadata_providers(
    engine: State<'_, GameEngine>,
) -> Result<Vec<MetadataProviderStatus>, String> {
    engine.metadata_providers()
}

#[tauri::command]
fn engine_set_metadata_credentials(
    credentials: MetadataCredentials,
    engine: State<'_, GameEngine>,
) -> Result<Vec<MetadataProviderStatus>, String> {
    engine.set_metadata_credentials(credentials)
}

#[tauri::command]
async fn engine_search_metadata(
    game_id: String,
    provider_id: String,
    app: tauri::AppHandle,
    engine: State<'_, GameEngine>,
) -> Result<Vec<MetadataCacheEntry>, String> {
    let assets_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("No se pudo resolver el almacenamiento local: {error}"))?
        .join("assets");
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        engine.search_metadata(&game_id, &provider_id, &assets_dir)
    })
    .await
    .map_err(|error| format!("Falló la búsqueda de metadatos: {error}"))?
}

#[tauri::command]
fn engine_confirm_metadata(
    game_id: String,
    provider_id: String,
    external_id: String,
    engine: State<'_, GameEngine>,
) -> Result<(), String> {
    engine.confirm_metadata(&game_id, &provider_id, &external_id)
}

#[tauri::command]
fn engine_get_metadata_for_game(
    game_id: String,
    engine: State<'_, GameEngine>,
) -> Result<Vec<MetadataCacheEntry>, String> {
    engine.metadata_for_game(&game_id)
}

#[tauri::command]
fn engine_check_availability(
    game_id: String,
    engine: State<'_, GameEngine>,
) -> Result<EngineAvailability, String> {
    engine.availability(&game_id)
}

#[tauri::command]
fn engine_cache_metadata(
    entry: MetadataCacheEntry,
    app: tauri::AppHandle,
    engine: State<'_, GameEngine>,
) -> Result<(), String> {
    let assets_dir: PathBuf = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("No se pudo resolver el almacenamiento local: {error}"))?
        .join("assets");
    engine.cache_metadata(entry, &assets_dir)
}

#[tauri::command]
fn engine_launch(
    game_id: String,
    emulator_id: Option<String>,
    engine: State<'_, GameEngine>,
) -> Result<EngineSession, String> {
    engine.launch(&game_id, emulator_id.as_deref())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_path = app
                .path()
                .app_data_dir()
                .map_err(|error| std::io::Error::other(error.to_string()))?
                .join("game-engine.json");
            let engine =
                GameEngine::open(data_path).map_err(|error| std::io::Error::other(error))?;
            app.manage(engine.clone());

            #[cfg(windows)]
            thread::spawn(move || {
                let mut previous = engine.steam_fingerprint();
                loop {
                    thread::sleep(Duration::from_secs(30));
                    let current = engine.steam_fingerprint();
                    if current != previous {
                        previous = current;
                        let scan_engine = engine.clone();
                        let _ = tauri::async_runtime::spawn_blocking(move || scan_engine.rescan());
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_windows_system_info,
            get_windows_controllers,
            engine_get_catalog,
            engine_rescan,
            engine_cancel_scan,
            engine_set_rom_dirs,
            engine_set_emulator_path,
            engine_set_emulator_config_path,
            engine_set_favorite,
            engine_set_collection,
            engine_get_metadata_providers,
            engine_set_metadata_credentials,
            engine_search_metadata,
            engine_confirm_metadata,
            engine_get_metadata_for_game,
            engine_check_availability,
            engine_cache_metadata,
            engine_launch
        ])
        .run(tauri::generate_context!())
        .expect("error while running EVO Console OS");
}

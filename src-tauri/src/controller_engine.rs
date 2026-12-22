use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeBatteryInfo {
    pub available: bool,
    pub level_label: Option<String>,
    pub power_source: String,
    pub note: String,
}

impl NativeBatteryInfo {
    pub fn unavailable(note: impl Into<String>) -> Self {
        Self {
            available: false,
            level_label: None,
            power_source: "unknown".to_owned(),
            note: note.into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeControllerDevice {
    pub id: String,
    pub model_id: String,
    pub model_name: String,
    pub family: String,
    pub manufacturer: String,
    pub product: String,
    pub serial_number: Option<String>,
    pub firmware_version: Option<String>,
    pub vendor_id: Option<String>,
    pub product_id: Option<String>,
    pub instance_id: String,
    pub device_path: Option<String>,
    pub hid_interfaces: Vec<String>,
    pub protocol: String,
    pub driver_hint: Option<String>,
    pub status: String,
    pub readable: bool,
    pub read_error: Option<String>,
    pub xinput_slot: Option<u32>,
    pub supports_rumble: bool,
    pub supports_independent_motors: bool,
    pub battery: NativeBatteryInfo,
    pub button_count: usize,
    pub axis_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeConnectivityEvent {
    pub timestamp_ms: u64,
    pub kind: String,
    pub device_id: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NativeConnectivityStats {
    pub disconnect_count: u32,
    pub reconnect_count: u32,
    pub read_errors: u32,
    pub hid_errors: u32,
    pub xinput_errors: u32,
    pub protocol_changes: u32,
    pub events: Vec<NativeConnectivityEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeVibrationResult {
    pub sent: bool,
    pub command_latency_ms: f64,
    pub strong: f64,
    pub weak: f64,
    pub duration_ms: u64,
    pub error: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeButtonState {
    pub pressed: bool,
    pub value: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeTriggerState {
    pub left: f64,
    pub right: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeDpadState {
    pub up: bool,
    pub down: bool,
    pub left: bool,
    pub right: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeControllerState {
    pub id: String,
    pub connected: bool,
    pub timestamp_ms: u64,
    pub native_timestamp_us: u64,
    pub packet_number: Option<u32>,
    pub source_kind: String,
    pub buttons: Vec<NativeButtonState>,
    pub axes: Vec<f64>,
    pub triggers: NativeTriggerState,
    pub dpad: NativeDpadState,
    pub raw_button_count: usize,
    pub raw_axis_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeScanResult {
    pub devices: Vec<NativeControllerDevice>,
    pub scanned_at_ms: u64,
    pub connectivity: NativeConnectivityStats,
}

#[derive(Debug, Clone)]
pub struct ModelRegistryEntry {
    pub model_id: &'static str,
    pub model_name: &'static str,
    pub family: &'static str,
    pub manufacturer: &'static str,
}

pub fn lookup_model_by_vid_pid(
    vendor_id: Option<&str>,
    product_id: Option<&str>,
    name_hint: &str,
) -> ModelRegistryEntry {
    let vid = vendor_id.map(|v| v.to_ascii_uppercase());
    let pid = product_id.map(|p| p.to_ascii_uppercase());
    let lower = name_hint.to_ascii_lowercase();

    match (vid.as_deref(), pid.as_deref()) {
        (Some("054C"), Some("0268")) => ModelRegistryEntry {
            model_id: "ps3",
            model_name: "Sony PlayStation 3 DualShock 3",
            family: "playstation",
            manufacturer: "Sony Interactive Entertainment",
        },
        (Some("054C"), Some("05C4" | "09CC" | "0BA0")) => ModelRegistryEntry {
            model_id: "ps4",
            model_name: "Sony PlayStation 4 DualShock 4",
            family: "playstation",
            manufacturer: "Sony Interactive Entertainment",
        },
        (Some("054C"), Some("0CE6")) => ModelRegistryEntry {
            model_id: "ps5",
            model_name: "Sony PlayStation 5 DualSense",
            family: "playstation",
            manufacturer: "Sony Interactive Entertainment",
        },
        (Some("054C"), Some("0DF2")) => ModelRegistryEntry {
            model_id: "ps5",
            model_name: "Sony PlayStation 5 DualSense Edge",
            family: "playstation",
            manufacturer: "Sony Interactive Entertainment",
        },
        (Some("054C"), _) => ModelRegistryEntry {
            model_id: "generic-usb",
            model_name: "Sony PlayStation HID Device",
            family: "generic",
            manufacturer: "Sony Interactive Entertainment",
        },
        (Some("045E"), Some("028E" | "028F" | "0291" | "0719")) => ModelRegistryEntry {
            model_id: "xbox-360",
            model_name: "Microsoft Xbox 360 Controller",
            family: "xbox",
            manufacturer: "Microsoft",
        },
        (Some("045E"), Some("02D1" | "02DD" | "02E3" | "02EA" | "02FD" | "0B00" | "0B0A")) => {
            ModelRegistryEntry {
                model_id: "xbox-one",
                model_name: "Microsoft Xbox One Controller",
                family: "xbox",
                manufacturer: "Microsoft",
            }
        }
        (Some("045E"), Some("0B12" | "0B13" | "0B20" | "0B22")) => ModelRegistryEntry {
            model_id: "xbox-series",
            model_name: "Microsoft Xbox Series X|S Controller",
            family: "xbox",
            manufacturer: "Microsoft",
        },
        (Some("045E"), _) => ModelRegistryEntry {
            model_id: "xbox-one",
            model_name: "Microsoft Xbox Controller",
            family: "xbox",
            manufacturer: "Microsoft",
        },
        (Some("057E"), Some("2009")) => ModelRegistryEntry {
            model_id: "switch-pro",
            model_name: "Nintendo Switch Pro Controller",
            family: "nintendo",
            manufacturer: "Nintendo",
        },
        _ => {
            if lower.contains("playstation 3")
                || lower.contains("dualshock 3")
                || lower.contains("sixaxis")
            {
                ModelRegistryEntry {
                    model_id: "ps3",
                    model_name: "Sony PlayStation 3 DualShock 3",
                    family: "playstation",
                    manufacturer: "Sony Interactive Entertainment",
                }
            } else if lower.contains("dualsense") {
                ModelRegistryEntry {
                    model_id: "ps5",
                    model_name: "Sony PlayStation 5 DualSense",
                    family: "playstation",
                    manufacturer: "Sony Interactive Entertainment",
                }
            } else if lower.contains("dualshock 4") {
                ModelRegistryEntry {
                    model_id: "ps4",
                    model_name: "Sony PlayStation 4 DualShock 4",
                    family: "playstation",
                    manufacturer: "Sony Interactive Entertainment",
                }
            } else if lower.contains("switch pro") || lower.contains("pro controller") {
                ModelRegistryEntry {
                    model_id: "switch-pro",
                    model_name: "Nintendo Switch Pro Controller",
                    family: "nintendo",
                    manufacturer: "Nintendo",
                }
            } else if lower.contains("xbox 360") {
                ModelRegistryEntry {
                    model_id: "xbox-360",
                    model_name: "Microsoft Xbox 360 Controller",
                    family: "xbox",
                    manufacturer: "Microsoft",
                }
            } else {
                ModelRegistryEntry {
                    model_id: "generic-usb",
                    model_name: if name_hint.trim().is_empty() {
                        "Mando USB HID Genérico"
                    } else {
                        "Mando USB HID"
                    },
                    family: "generic",
                    manufacturer: "Genérico / HID",
                }
            }
        }
    }
}

pub fn extract_vid_pid(text: &str) -> (Option<String>, Option<String>) {
    let upper = text.to_ascii_uppercase();
    let vid = upper.find("VID_").and_then(|idx| {
        let slice = &upper[idx + 4..];
        if slice.len() >= 4 && slice[..4].chars().all(|c| c.is_ascii_hexdigit()) {
            Some(slice[..4].to_owned())
        } else {
            None
        }
    });
    let pid = upper.find("PID_").and_then(|idx| {
        let slice = &upper[idx + 4..];
        if slice.len() >= 4 && slice[..4].chars().all(|c| c.is_ascii_hexdigit()) {
            Some(slice[..4].to_owned())
        } else {
            None
        }
    });
    (vid, pid)
}

pub fn normalize_signed_16(raw: i16) -> f64 {
    if raw < 0 {
        (f64::from(raw) / 32768.0).clamp(-1.0, 1.0)
    } else {
        (f64::from(raw) / 32767.0).clamp(-1.0, 1.0)
    }
}

pub fn normalize_xinput_state(
    id: &str,
    buttons_mask: u16,
    left_trigger: u8,
    right_trigger: u8,
    thumb_lx: i16,
    thumb_ly: i16,
    thumb_rx: i16,
    thumb_ry: i16,
    timestamp_ms: u64,
    native_timestamp_us: u64,
    packet_number: Option<u32>,
) -> NativeControllerState {
    // XINPUT_GAMEPAD button bitmasks:
    // DPAD_UP=0x0001, DPAD_DOWN=0x0002, DPAD_LEFT=0x0004, DPAD_RIGHT=0x0008,
    // START=0x0010, BACK=0x0020, LEFT_THUMB=0x0040, RIGHT_THUMB=0x0080,
    // LEFT_SHOULDER=0x0100, RIGHT_SHOULDER=0x0200, GUIDE=0x0400 (undocumented),
    // A=0x1000, B=0x2000, X=0x4000, Y=0x8000
    let bit = |mask: u16| (buttons_mask & mask) != 0;
    let lt = f64::from(left_trigger) / 255.0;
    let rt = f64::from(right_trigger) / 255.0;

    let dpad = NativeDpadState {
        up: bit(0x0001),
        down: bit(0x0002),
        left: bit(0x0004),
        right: bit(0x0008),
    };

    let btn = |pressed: bool| NativeButtonState {
        pressed,
        value: if pressed { 1.0 } else { 0.0 },
    };

    // Standard Gamepad 17-button layout (0..16):
    // 0: A/Cross, 1: B/Circle, 2: X/Square, 3: Y/Triangle,
    // 4: LB/L1, 5: RB/R1, 6: LT/L2, 7: RT/R2,
    // 8: Back/Select, 9: Start, 10: L3, 11: R3,
    // 12: DPad Up, 13: DPad Down, 14: DPad Left, 15: DPad Right, 16: Guide/PS
    let buttons = vec![
        btn(bit(0x1000)),
        btn(bit(0x2000)),
        btn(bit(0x4000)),
        btn(bit(0x8000)),
        btn(bit(0x0100)),
        btn(bit(0x0200)),
        NativeButtonState {
            pressed: left_trigger > 30,
            value: lt,
        },
        NativeButtonState {
            pressed: right_trigger > 30,
            value: rt,
        },
        btn(bit(0x0020)),
        btn(bit(0x0010)),
        btn(bit(0x0040)),
        btn(bit(0x0080)),
        btn(dpad.up),
        btn(dpad.down),
        btn(dpad.left),
        btn(dpad.right),
        btn(bit(0x0400)),
    ];

    // Note: XInput Y axis is positive-up, while browser/UI coordinates are positive-down
    let lx = normalize_signed_16(thumb_lx);
    let ly = -normalize_signed_16(thumb_ly);
    let rx = normalize_signed_16(thumb_rx);
    let ry = -normalize_signed_16(thumb_ry);

    NativeControllerState {
        id: id.to_owned(),
        connected: true,
        timestamp_ms,
        native_timestamp_us,
        packet_number,
        source_kind: "xinput".to_owned(),
        buttons,
        axes: vec![lx, ly, rx, ry],
        triggers: NativeTriggerState {
            left: lt,
            right: rt,
        },
        dpad,
        raw_button_count: 17,
        raw_axis_count: 4,
    }
}

pub fn decode_hid_hat_switch(raw: u32, logical_min: i32, logical_max: i32) -> NativeDpadState {
    // Standard HID Hat Switch: 0..7 or 1..8 clockwise starting at North
    let offset = if logical_min == 1 && logical_max == 8 {
        raw.checked_sub(1)
    } else if logical_min == 0 && logical_max == 7 {
        Some(raw)
    } else {
        None
    };

    match offset {
        Some(0) => NativeDpadState {
            up: true,
            down: false,
            left: false,
            right: false,
        },
        Some(1) => NativeDpadState {
            up: true,
            down: false,
            left: false,
            right: true,
        },
        Some(2) => NativeDpadState {
            up: false,
            down: false,
            left: false,
            right: true,
        },
        Some(3) => NativeDpadState {
            up: false,
            down: true,
            left: false,
            right: true,
        },
        Some(4) => NativeDpadState {
            up: false,
            down: true,
            left: false,
            right: false,
        },
        Some(5) => NativeDpadState {
            up: false,
            down: true,
            left: true,
            right: false,
        },
        Some(6) => NativeDpadState {
            up: false,
            down: false,
            left: true,
            right: false,
        },
        Some(7) => NativeDpadState {
            up: true,
            down: false,
            left: true,
            right: false,
        },
        _ => NativeDpadState {
            up: false,
            down: false,
            left: false,
            right: false,
        },
    }
}

pub fn normalize_hid_axis(raw: i32, logical_min: i32, logical_max: i32) -> f64 {
    if logical_max <= logical_min {
        return 0.0;
    }
    let span = f64::from(logical_max - logical_min);
    let normalized = ((f64::from(raw - logical_min) / span) * 2.0) - 1.0;
    normalized.clamp(-1.0, 1.0)
}

pub fn normalize_hid_trigger(raw: i32, logical_min: i32, logical_max: i32) -> f64 {
    if logical_max <= logical_min {
        return 0.0;
    }
    let span = f64::from(logical_max - logical_min);
    (f64::from(raw - logical_min) / span).clamp(0.0, 1.0)
}

pub fn parse_dualsense_usb_report(
    device_id: &str,
    report: &[u8],
    timestamp_ms: u64,
    native_timestamp_us: u64,
) -> Option<NativeControllerState> {
    if report.len() < 11 || report[0] != 0x01 {
        return None;
    }

    let lx = normalize_hid_axis(i32::from(report[1]), 0, 255);
    let ly = normalize_hid_axis(i32::from(report[2]), 0, 255);
    let rx = normalize_hid_axis(i32::from(report[3]), 0, 255);
    let ry = normalize_hid_axis(i32::from(report[4]), 0, 255);
    let lt = normalize_hid_trigger(i32::from(report[5]), 0, 255);
    let rt = normalize_hid_trigger(i32::from(report[6]), 0, 255);
    let seq = u32::from(report[7]);

    let b8 = report[8];
    let b9 = report[9];
    let b10 = report[10];

    let dpad = decode_hid_hat_switch(u32::from(b8 & 0x0F), 0, 7);

    let btn = |pressed: bool| NativeButtonState {
        pressed,
        value: if pressed { 1.0 } else { 0.0 },
    };

    // Standard Gamepad 17-button layout + Touchpad Click (17) + Mute (18)
    let buttons = vec![
        btn((b8 & 0x20) != 0), // 0: Cross
        btn((b8 & 0x40) != 0), // 1: Circle
        btn((b8 & 0x10) != 0), // 2: Square
        btn((b8 & 0x80) != 0), // 3: Triangle
        btn((b9 & 0x01) != 0), // 4: L1
        btn((b9 & 0x02) != 0), // 5: R1
        NativeButtonState {
            pressed: (b9 & 0x04) != 0 || report[5] > 20,
            value: lt,
        }, // 6: L2
        NativeButtonState {
            pressed: (b9 & 0x08) != 0 || report[6] > 20,
            value: rt,
        }, // 7: R2
        btn((b9 & 0x10) != 0), // 8: Create
        btn((b9 & 0x20) != 0), // 9: Options
        btn((b9 & 0x40) != 0), // 10: L3
        btn((b9 & 0x80) != 0), // 11: R3
        btn(dpad.up),          // 12: DPad Up
        btn(dpad.down),        // 13: DPad Down
        btn(dpad.left),        // 14: DPad Left
        btn(dpad.right),       // 15: DPad Right
        btn((b10 & 0x01) != 0), // 16: PS
        btn((b10 & 0x02) != 0), // 17: Touchpad Click
        btn((b10 & 0x04) != 0), // 18: Mute
    ];

    Some(NativeControllerState {
        id: device_id.to_owned(),
        connected: true,
        timestamp_ms,
        native_timestamp_us,
        packet_number: Some(seq),
        source_kind: "hid".to_owned(),
        buttons,
        axes: vec![lx, ly, rx, ry],
        triggers: NativeTriggerState {
            left: lt,
            right: rt,
        },
        dpad,
        raw_button_count: 19,
        raw_axis_count: 4,
    })
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg(windows)]
mod win_native {
    use super::*;
    use std::ffi::c_void;
    use windows::core::PCWSTR;
    use windows::Win32::Devices::DeviceAndDriverInstallation::{
        SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInfo, SetupDiEnumDeviceInterfaces,
        SetupDiGetClassDevsW, SetupDiGetDeviceInstanceIdW, SetupDiGetDeviceInterfaceDetailW,
        SetupDiGetDeviceRegistryPropertyW, DIGCF_ALLCLASSES, DIGCF_DEVICEINTERFACE, DIGCF_PRESENT,
        HDEVINFO, SPDRP_CLASS, SPDRP_DEVICEDESC, SPDRP_MFG, SPDRP_SERVICE,
        SP_DEVICE_INTERFACE_DATA, SP_DEVICE_INTERFACE_DETAIL_DATA_W, SP_DEVINFO_DATA,
    };
    use windows::Win32::Devices::HumanInterfaceDevice::{
        HidD_FreePreparsedData, HidD_GetAttributes, HidD_GetHidGuid, HidD_GetInputReport,
        HidD_GetManufacturerString, HidD_GetPreparsedData, HidD_GetProductString,
        HidD_GetSerialNumberString, HidP_GetButtonCaps, HidP_GetCaps, HidP_GetScaledUsageValue,
        HidP_GetUsageValue, HidP_GetUsages, HidP_GetValueCaps, HidP_Input, HIDD_ATTRIBUTES,
        HIDP_BUTTON_CAPS, HIDP_CAPS, HIDP_VALUE_CAPS, PHIDP_PREPARSED_DATA,
    };
    use windows::Win32::Foundation::{
        CloseHandle, ERROR_IO_PENDING, HANDLE, INVALID_HANDLE_VALUE, WAIT_OBJECT_0,
    };
    use windows::Win32::Storage::FileSystem::{
        CreateFileW, ReadFile, FILE_FLAGS_AND_ATTRIBUTES, FILE_FLAG_OVERLAPPED, FILE_SHARE_READ,
        FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows::Win32::System::Threading::{CreateEventW, ResetEvent, WaitForSingleObject};
    use windows::Win32::System::IO::{CancelIoEx, GetOverlappedResult, OVERLAPPED};
    use windows::Win32::UI::Input::XboxController::{
        XInputGetBatteryInformation, XInputGetCapabilities, XInputGetState, XInputSetState,
        BATTERY_DEVTYPE_GAMEPAD, BATTERY_LEVEL_EMPTY, BATTERY_LEVEL_FULL, BATTERY_LEVEL_LOW,
        BATTERY_LEVEL_MEDIUM, BATTERY_TYPE_ALKALINE, BATTERY_TYPE_DISCONNECTED, BATTERY_TYPE_NIMH,
        BATTERY_TYPE_WIRED, XINPUT_BATTERY_INFORMATION, XINPUT_CAPABILITIES, XINPUT_FLAG_GAMEPAD,
        XINPUT_STATE, XINPUT_VIBRATION,
    };

    const GENERIC_READ_ACCESS: u32 = 0x8000_0000;

    struct DevInfoGuard(HDEVINFO);
    impl Drop for DevInfoGuard {
        fn drop(&mut self) {
            unsafe {
                let _ = SetupDiDestroyDeviceInfoList(self.0);
            }
        }
    }

    struct HandleGuard(HANDLE);
    impl Drop for HandleGuard {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = CloseHandle(self.0);
                }
            }
        }
    }

    struct PreparsedGuard(PHIDP_PREPARSED_DATA);
    impl Drop for PreparsedGuard {
        fn drop(&mut self) {
            if self.0 .0 != 0 {
                unsafe {
                    let _ = HidD_FreePreparsedData(self.0);
                }
            }
        }
    }

    fn utf16_z_to_string(buf: &[u16]) -> String {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        String::from_utf16_lossy(&buf[..len]).trim().to_owned()
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn get_devinfo_prop_string(
        dev_info: HDEVINFO,
        dev_data: &SP_DEVINFO_DATA,
        prop: u32,
    ) -> Option<String> {
        let mut buf = vec![0u16; 512];
        let mut req_size = 0u32;
        let ok = unsafe {
            SetupDiGetDeviceRegistryPropertyW(
                dev_info,
                dev_data,
                std::mem::transmute(prop),
                None,
                Some(std::slice::from_raw_parts_mut(
                    buf.as_mut_ptr() as *mut u8,
                    buf.len() * 2,
                )),
                Some(&mut req_size),
            )
        };
        if ok.is_ok() {
            let s = utf16_z_to_string(&buf);
            if !s.is_empty() {
                return Some(s);
            }
        }
        None
    }

    #[derive(Debug, Clone)]
    struct PnpControllerNode {
        instance_id: String,
        desc: String,
        manufacturer: Option<String>,
        service: Option<String>,
        vendor_id: Option<String>,
        product_id: Option<String>,
    }

    fn enumerate_pnp_controller_nodes() -> Vec<PnpControllerNode> {
        let mut nodes = Vec::new();
        let dev_info = match unsafe {
            SetupDiGetClassDevsW(None, PCWSTR::null(), None, DIGCF_ALLCLASSES | DIGCF_PRESENT)
        } {
            Ok(h) => DevInfoGuard(h),
            Err(_) => return nodes,
        };

        let mut index = 0u32;
        loop {
            let mut dev_data = SP_DEVINFO_DATA {
                cbSize: std::mem::size_of::<SP_DEVINFO_DATA>() as u32,
                ..Default::default()
            };
            if unsafe { SetupDiEnumDeviceInfo(dev_info.0, index, &mut dev_data) }.is_err() {
                break;
            }
            index += 1;

            let mut id_buf = vec![0u16; 512];
            let mut req = 0u32;
            if unsafe {
                SetupDiGetDeviceInstanceIdW(
                    dev_info.0,
                    &dev_data,
                    Some(&mut id_buf),
                    Some(&mut req),
                )
            }
            .is_err()
            {
                continue;
            }
            let instance_id = utf16_z_to_string(&id_buf);
            let upper_id = instance_id.to_ascii_uppercase();

            let pnp_class = get_devinfo_prop_string(dev_info.0, &dev_data, SPDRP_CLASS.0);
            let desc = get_devinfo_prop_string(dev_info.0, &dev_data, SPDRP_DEVICEDESC.0)
                .unwrap_or_default();
            let manufacturer = get_devinfo_prop_string(dev_info.0, &dev_data, SPDRP_MFG.0);
            let service = get_devinfo_prop_string(dev_info.0, &dev_data, SPDRP_SERVICE.0);

            let lower_desc = desc.to_ascii_lowercase();
            let lower_mfg = manufacturer.as_deref().unwrap_or("").to_ascii_lowercase();
            let lower_svc = service.as_deref().unwrap_or("").to_ascii_lowercase();
            let lower_cls = pnp_class.as_deref().unwrap_or("").to_ascii_lowercase();

            let is_relevant = upper_id.contains("VID_054C")
                || upper_id.contains("VID_057E")
                || upper_id.contains("IG_")
                || lower_cls.contains("xbox360")
                || lower_cls.contains("gamecontroller")
                || lower_svc.contains("mshidumdf")
                || lower_svc.contains("dshidmini")
                || lower_mfg.contains("nefarius")
                || lower_desc.contains("playstation")
                || lower_desc.contains("dualshock")
                || lower_desc.contains("dualsense")
                || lower_desc.contains("xbox")
                || lower_desc.contains("xinput")
                || lower_desc.contains("pro controller");

            if !is_relevant {
                continue;
            }

            let (vendor_id, product_id) = extract_vid_pid(&instance_id);
            nodes.push(PnpControllerNode {
                instance_id,
                desc,
                manufacturer,
                service,
                vendor_id,
                product_id,
            });
        }
        nodes
    }

    #[derive(Debug, Clone)]
    pub struct HidEnumeratedDevice {
        pub path: String,
        pub instance_id: String,
        pub vendor_id: String,
        pub product_id: String,
        pub manufacturer: Option<String>,
        pub product: Option<String>,
        pub serial_number: Option<String>,
        pub firmware_version: Option<String>,
        pub usage_page: u16,
        pub usage: u16,
        pub input_report_len: usize,
        pub button_count: usize,
        pub axis_count: usize,
        pub is_xinput_shadow: bool,
    }

    pub fn enumerate_hid_gamepads() -> Vec<HidEnumeratedDevice> {
        let mut results = Vec::new();
        let hid_guid = unsafe { HidD_GetHidGuid() };
        let dev_info = match unsafe {
            SetupDiGetClassDevsW(
                Some(&hid_guid),
                PCWSTR::null(),
                None,
                DIGCF_PRESENT | DIGCF_DEVICEINTERFACE,
            )
        } {
            Ok(h) => DevInfoGuard(h),
            Err(_) => return results,
        };

        let mut index = 0u32;
        loop {
            let mut iface_data = SP_DEVICE_INTERFACE_DATA {
                cbSize: std::mem::size_of::<SP_DEVICE_INTERFACE_DATA>() as u32,
                ..Default::default()
            };
            if unsafe {
                SetupDiEnumDeviceInterfaces(dev_info.0, None, &hid_guid, index, &mut iface_data)
            }
            .is_err()
            {
                break;
            }
            index += 1;

            let mut required_size = 0u32;
            let _ = unsafe {
                SetupDiGetDeviceInterfaceDetailW(
                    dev_info.0,
                    &iface_data,
                    None,
                    0,
                    Some(&mut required_size),
                    None,
                )
            };
            if required_size == 0 || required_size > 4096 {
                continue;
            }

            let mut buffer = vec![0u8; required_size as usize];
            let detail_ptr = buffer.as_mut_ptr() as *mut SP_DEVICE_INTERFACE_DETAIL_DATA_W;
            unsafe {
                (*detail_ptr).cbSize =
                    std::mem::size_of::<SP_DEVICE_INTERFACE_DETAIL_DATA_W>() as u32;
            }
            let mut dev_data = SP_DEVINFO_DATA {
                cbSize: std::mem::size_of::<SP_DEVINFO_DATA>() as u32,
                ..Default::default()
            };

            if unsafe {
                SetupDiGetDeviceInterfaceDetailW(
                    dev_info.0,
                    &iface_data,
                    Some(detail_ptr),
                    required_size,
                    None,
                    Some(&mut dev_data),
                )
            }
            .is_err()
            {
                continue;
            }

            let path_ptr = unsafe { (*detail_ptr).DevicePath.as_ptr() };
            let mut path_len = 0usize;
            while path_len < 1024 && unsafe { *path_ptr.add(path_len) } != 0 {
                path_len += 1;
            }
            let path =
                String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(path_ptr, path_len) });

            let mut id_buf = vec![0u16; 512];
            let mut req_id = 0u32;
            let instance_id = if unsafe {
                SetupDiGetDeviceInstanceIdW(
                    dev_info.0,
                    &dev_data,
                    Some(&mut id_buf),
                    Some(&mut req_id),
                )
            }
            .is_ok()
            {
                utf16_z_to_string(&id_buf)
            } else {
                path.clone()
            };

            let wide_path = to_wide_null(&path);
            let handle = match unsafe {
                CreateFileW(
                    PCWSTR(wide_path.as_ptr()),
                    0,
                    FILE_SHARE_READ | FILE_SHARE_WRITE,
                    None,
                    OPEN_EXISTING,
                    FILE_FLAGS_AND_ATTRIBUTES(0),
                    None,
                )
            } {
                Ok(h) if h != INVALID_HANDLE_VALUE => HandleGuard(h),
                _ => continue,
            };

            let mut attrs = HIDD_ATTRIBUTES {
                Size: std::mem::size_of::<HIDD_ATTRIBUTES>() as u32,
                ..Default::default()
            };
            if unsafe { !HidD_GetAttributes(handle.0, &mut attrs) } {
                continue;
            }

            let mut preparsed_ptr = PHIDP_PREPARSED_DATA::default();
            if unsafe { !HidD_GetPreparsedData(handle.0, &mut preparsed_ptr) } {
                continue;
            }
            let preparsed = PreparsedGuard(preparsed_ptr);

            let mut caps = HIDP_CAPS::default();
            if unsafe { HidP_GetCaps(preparsed.0, &mut caps) }
                != windows::Win32::Devices::HumanInterfaceDevice::HIDP_STATUS_SUCCESS
            {
                continue;
            }

            // Filter to HID Gamepad (0x05) or Joystick (0x04) on Generic Desktop (0x01)
            let is_gamepad_hid =
                caps.UsagePage == 0x01 && (caps.Usage == 0x04 || caps.Usage == 0x05);
            if !is_gamepad_hid {
                continue;
            }

            let mut str_buf = [0u16; 128];
            let manufacturer = unsafe {
                if HidD_GetManufacturerString(
                    handle.0,
                    str_buf.as_mut_ptr() as *mut c_void,
                    (str_buf.len() * 2) as u32,
                ) {
                    let s = utf16_z_to_string(&str_buf);
                    if s.is_empty() {
                        None
                    } else {
                        Some(s)
                    }
                } else {
                    None
                }
            };
            str_buf.fill(0);
            let product = unsafe {
                if HidD_GetProductString(
                    handle.0,
                    str_buf.as_mut_ptr() as *mut c_void,
                    (str_buf.len() * 2) as u32,
                ) {
                    let s = utf16_z_to_string(&str_buf);
                    if s.is_empty() {
                        None
                    } else {
                        Some(s)
                    }
                } else {
                    None
                }
            };
            str_buf.fill(0);
            let serial_number = unsafe {
                if HidD_GetSerialNumberString(
                    handle.0,
                    str_buf.as_mut_ptr() as *mut c_void,
                    (str_buf.len() * 2) as u32,
                ) {
                    let s = utf16_z_to_string(&str_buf);
                    if s.is_empty() {
                        None
                    } else {
                        Some(s)
                    }
                } else {
                    None
                }
            };

            let mut button_count = 0usize;
            if caps.NumberInputButtonCaps > 0 {
                let mut bcaps_len = caps.NumberInputButtonCaps;
                let mut bcaps = vec![HIDP_BUTTON_CAPS::default(); bcaps_len as usize];
                if unsafe {
                    HidP_GetButtonCaps(HidP_Input, bcaps.as_mut_ptr(), &mut bcaps_len, preparsed.0)
                } == windows::Win32::Devices::HumanInterfaceDevice::HIDP_STATUS_SUCCESS
                {
                    for cap in &bcaps[..bcaps_len as usize] {
                        if cap.IsRange {
                            let r = unsafe { cap.Anonymous.Range };
                            if r.UsageMax >= r.UsageMin {
                                button_count += usize::from(r.UsageMax - r.UsageMin + 1);
                            }
                        } else {
                            button_count += 1;
                        }
                    }
                }
            }

            let axis_count = usize::from(caps.NumberInputValueCaps);
            let is_xinput_shadow = instance_id.to_ascii_uppercase().contains("&IG_");

            let firmware_version = if attrs.VersionNumber != 0 {
                Some(format!("0x{:04X}", attrs.VersionNumber))
            } else {
                None
            };

            results.push(HidEnumeratedDevice {
                path,
                instance_id,
                vendor_id: format!("{:04X}", attrs.VendorID),
                product_id: format!("{:04X}", attrs.ProductID),
                manufacturer,
                product,
                serial_number,
                firmware_version,
                usage_page: caps.UsagePage,
                usage: caps.Usage,
                input_report_len: usize::from(caps.InputReportByteLength),
                button_count,
                axis_count,
                is_xinput_shadow,
            });
        }

        results
    }

    fn probe_xinput_battery(slot: u32) -> NativeBatteryInfo {
        let mut info = XINPUT_BATTERY_INFORMATION::default();
        let rc = unsafe { XInputGetBatteryInformation(slot, BATTERY_DEVTYPE_GAMEPAD, &mut info) };
        if rc != 0 {
            return NativeBatteryInfo::unavailable(
                "Batería no disponible mediante este protocolo (XInput no devolvió lectura).",
            );
        }
        if info.BatteryType == BATTERY_TYPE_WIRED {
            return NativeBatteryInfo {
                available: false,
                level_label: None,
                power_source: "wired".to_owned(),
                note: "Alimentación por USB; batería no disponible mediante este protocolo."
                    .to_owned(),
            };
        }
        if info.BatteryType == BATTERY_TYPE_ALKALINE || info.BatteryType == BATTERY_TYPE_NIMH {
            let label = if info.BatteryLevel == BATTERY_LEVEL_FULL {
                "Llena (nivel XInput)"
            } else if info.BatteryLevel == BATTERY_LEVEL_MEDIUM {
                "Media (nivel XInput)"
            } else if info.BatteryLevel == BATTERY_LEVEL_LOW {
                "Baja (nivel XInput)"
            } else if info.BatteryLevel == BATTERY_LEVEL_EMPTY {
                "Vacía (nivel XInput)"
            } else {
                "Desconocida"
            };
            return NativeBatteryInfo {
                available: true,
                level_label: Some(label.to_owned()),
                power_source: "wireless".to_owned(),
                note: "XInput expone 4 niveles discretos sin porcentaje exacto.".to_owned(),
            };
        }
        if info.BatteryType == BATTERY_TYPE_DISCONNECTED {
            return NativeBatteryInfo::unavailable(
                "Batería no disponible mediante este protocolo (sin reporte de batería).",
            );
        }
        NativeBatteryInfo::unavailable("Batería no disponible mediante este protocolo.")
    }

    pub fn scan_all_controllers() -> Vec<NativeControllerDevice> {
        let pnp_nodes = enumerate_pnp_controller_nodes();
        let hid_devices = enumerate_hid_gamepads();

        // Check active XInput slots 0..3
        let mut active_xinput_slots = Vec::new();
        for slot in 0u32..4 {
            let mut state = XINPUT_STATE::default();
            if unsafe { XInputGetState(slot, &mut state) } == 0 {
                let mut caps = XINPUT_CAPABILITIES::default();
                let _ = unsafe { XInputGetCapabilities(slot, XINPUT_FLAG_GAMEPAD, &mut caps) };
                active_xinput_slots.push((slot, caps));
            }
        }

        let mut devices = Vec::new();

        // Check if DsHidMini DualShock 3 PnP node is present
        let dshidmini_ps3 = pnp_nodes.iter().find(|n| {
            n.vendor_id.as_deref() == Some("054C") && n.product_id.as_deref() == Some("0268")
        });

        // 1. Add non-IG_ HID gamepads (direct HID: DS3 in SDF/GPJ/SXS mode, DS4, DualSense, Switch Pro, generic USB)
        let mut ds3_covered_by_hid = false;
        for hid in hid_devices.iter().filter(|h| !h.is_xinput_shadow) {
            let is_ds3 = hid.vendor_id == "054C" && hid.product_id == "0268";
            if is_ds3 {
                ds3_covered_by_hid = true;
            }
            let name_hint = hid.product.as_deref().unwrap_or("");
            let reg =
                lookup_model_by_vid_pid(Some(&hid.vendor_id), Some(&hid.product_id), name_hint);
            let driver_hint = if is_ds3 {
                Some("DsHidMini (Modo HID nativo)".to_owned())
            } else {
                None
            };

            devices.push(NativeControllerDevice {
                id: format!("hid-{}-{}-{}", hid.vendor_id, hid.product_id, devices.len()),
                model_id: reg.model_id.to_owned(),
                model_name: reg.model_name.to_owned(),
                family: reg.family.to_owned(),
                manufacturer: hid
                    .manufacturer
                    .clone()
                    .unwrap_or_else(|| reg.manufacturer.to_owned()),
                product: hid
                    .product
                    .clone()
                    .unwrap_or_else(|| reg.model_name.to_owned()),
                serial_number: hid.serial_number.clone(),
                firmware_version: hid.firmware_version.clone(),
                vendor_id: Some(hid.vendor_id.clone()),
                product_id: Some(hid.product_id.clone()),
                instance_id: hid.instance_id.clone(),
                device_path: Some(hid.path.clone()),
                hid_interfaces: vec![format!(
                    "HID UsagePage=0x{:02X} Usage=0x{:02X} ({}B)",
                    hid.usage_page, hid.usage, hid.input_report_len
                )],
                protocol: "HID".to_owned(),
                driver_hint,
                status: "OK".to_owned(),
                readable: hid.input_report_len > 0,
                read_error: if hid.input_report_len == 0 {
                    Some("La interfaz HID no reporta longitud de entrada.".to_owned())
                } else {
                    None
                },
                xinput_slot: None,
                supports_rumble: false,
                supports_independent_motors: false,
                battery: NativeBatteryInfo::unavailable(
                    "Batería no disponible mediante este protocolo HID genérico.",
                ),
                button_count: hid.button_count,
                axis_count: hid.axis_count,
            });
        }

        // 2. Add active XInput slots, correlating DsHidMini DualShock 3 if present
        let xinput_hid_shadows: Vec<&HidEnumeratedDevice> =
            hid_devices.iter().filter(|h| h.is_xinput_shadow).collect();

        for (idx, (slot, _caps)) in active_xinput_slots.iter().enumerate() {
            let shadow = xinput_hid_shadows.get(idx).copied();
            // If DsHidMini PS3 PnP is present and not already covered by a direct HID gamepad,
            // correlate XInput slot 0 with the physical DualShock 3!
            if idx == 0 && !ds3_covered_by_hid {
                if let Some(ps3_node) = dshidmini_ps3 {
                    devices.push(NativeControllerDevice {
                        id: format!("xinput-slot-{slot}"),
                        model_id: "ps3".to_owned(),
                        model_name: "Sony PlayStation 3 DualShock 3".to_owned(),
                        family: "playstation".to_owned(),
                        manufacturer: ps3_node
                            .manufacturer
                            .clone()
                            .unwrap_or_else(|| "Sony / Nefarius DsHidMini".to_owned()),
                        product: if ps3_node.desc.is_empty() {
                            "PLAYSTATION(R)3 Controller".to_owned()
                        } else {
                            ps3_node.desc.clone()
                        },
                        serial_number: shadow.and_then(|s| s.serial_number.clone()),
                        firmware_version: shadow.and_then(|s| s.firmware_version.clone()),
                        vendor_id: Some("054C".to_owned()),
                        product_id: Some("0268".to_owned()),
                        instance_id: ps3_node.instance_id.clone(),
                        device_path: shadow.map(|s| s.path.clone()),
                        hid_interfaces: shadow
                            .map(|s| {
                                vec![
                                    format!("PnP {}", ps3_node.instance_id),
                                    format!("XInput Virtual HID ({})", s.instance_id),
                                ]
                            })
                            .unwrap_or_else(|| vec![format!("PnP {}", ps3_node.instance_id)]),
                        protocol: "XInput".to_owned(),
                        driver_hint: Some("DsHidMini (Modo XInput)".to_owned()),
                        status: "OK".to_owned(),
                        readable: true,
                        read_error: None,
                        xinput_slot: Some(*slot),
                        supports_rumble: true,
                        supports_independent_motors: true,
                        battery: probe_xinput_battery(*slot),
                        button_count: 17,
                        axis_count: 4,
                    });
                    continue;
                }
            }

            let vid = shadow.map(|s| s.vendor_id.clone());
            let pid = shadow.map(|s| s.product_id.clone());
            let name_hint = shadow
                .and_then(|s| s.product.as_deref())
                .unwrap_or("Xbox XInput Controller");
            let reg = lookup_model_by_vid_pid(vid.as_deref(), pid.as_deref(), name_hint);

            devices.push(NativeControllerDevice {
                id: format!("xinput-slot-{slot}"),
                model_id: reg.model_id.to_owned(),
                model_name: reg.model_name.to_owned(),
                family: reg.family.to_owned(),
                manufacturer: shadow
                    .and_then(|s| s.manufacturer.clone())
                    .unwrap_or_else(|| reg.manufacturer.to_owned()),
                product: shadow
                    .and_then(|s| s.product.clone())
                    .unwrap_or_else(|| format!("XInput Controller #{slot}")),
                serial_number: shadow.and_then(|s| s.serial_number.clone()),
                firmware_version: shadow.and_then(|s| s.firmware_version.clone()),
                vendor_id: vid,
                product_id: pid,
                instance_id: shadow
                    .map(|s| s.instance_id.clone())
                    .unwrap_or_else(|| format!("XINPUT\\SLOT_{slot}")),
                device_path: shadow.map(|s| s.path.clone()),
                hid_interfaces: shadow
                    .map(|s| vec![format!("XInput HID ({})", s.instance_id)])
                    .unwrap_or_default(),
                protocol: "XInput".to_owned(),
                driver_hint: None,
                status: "OK".to_owned(),
                readable: true,
                read_error: None,
                xinput_slot: Some(*slot),
                supports_rumble: true,
                supports_independent_motors: true,
                battery: probe_xinput_battery(*slot),
                button_count: 17,
                axis_count: 4,
            });
        }

        // 3. If DsHidMini PS3 PnP is present but neither HID gamepad nor XInput slot was readable
        //    (e.g., DsHidMini in SXS/Sixaxis restricted mode or missing ViGEmBus), surface honest diagnostic!
        if !ds3_covered_by_hid && !devices.iter().any(|d| d.model_id == "ps3") {
            if let Some(ps3_node) = dshidmini_ps3 {
                devices.push(NativeControllerDevice {
                    id: "pnp-054C-0268".to_owned(),
                    model_id: "ps3".to_owned(),
                    model_name: "Sony PlayStation 3 DualShock 3".to_owned(),
                    family: "playstation".to_owned(),
                    manufacturer: ps3_node
                        .manufacturer
                        .clone()
                        .unwrap_or_else(|| "Nefarius Software Solutions e.U.".to_owned()),
                    product: if ps3_node.desc.is_empty() {
                        "PLAYSTATION(R)3 Controller".to_owned()
                    } else {
                        ps3_node.desc.clone()
                    },
                    serial_number: None,
                    firmware_version: None,
                    vendor_id: Some("054C".to_owned()),
                    product_id: Some("0268".to_owned()),
                    instance_id: ps3_node.instance_id.clone(),
                    device_path: None,
                    hid_interfaces: vec![format!("PnP {}", ps3_node.instance_id)],
                    protocol: "HID".to_owned(),
                    driver_hint: ps3_node.service.clone(),
                    status: "DEGRADED".to_owned(),
                    readable: false,
                    read_error: Some(
                        "Windows detectó el DualShock 3 (DsHidMini), pero no expone interfaz XInput ni colección HID Gamepad legible. En DsHidMini Control selecciona modo XInput, SDF o GPJ."
                            .to_owned(),
                    ),
                    xinput_slot: None,
                    supports_rumble: false,
                    supports_independent_motors: false,
                    battery: NativeBatteryInfo::unavailable(
                        "Batería no disponible mediante este protocolo.",
                    ),
                    button_count: 17,
                    axis_count: 4,
                });
            }
        }

        devices
    }

    #[cfg_attr(not(test), allow(dead_code))]
    pub fn read_hid_input_snapshot(
        device_id: &str,
        path: &str,
        timestamp_ms: u64,
        native_timestamp_us: u64,
    ) -> Option<NativeControllerState> {
        let wide_path = to_wide_null(path);
        let handle = match unsafe {
            CreateFileW(
                PCWSTR(wide_path.as_ptr()),
                GENERIC_READ_ACCESS,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                None,
                OPEN_EXISTING,
                FILE_FLAG_OVERLAPPED,
                None,
            )
        } {
            Ok(h) if h != INVALID_HANDLE_VALUE => HandleGuard(h),
            _ => return None,
        };

        let mut preparsed_ptr = PHIDP_PREPARSED_DATA::default();
        if unsafe { !HidD_GetPreparsedData(handle.0, &mut preparsed_ptr) } {
            return None;
        }
        let preparsed = PreparsedGuard(preparsed_ptr);

        let mut caps = HIDP_CAPS::default();
        if unsafe { HidP_GetCaps(preparsed.0, &mut caps) }
            != windows::Win32::Devices::HumanInterfaceDevice::HIDP_STATUS_SUCCESS
            || caps.InputReportByteLength == 0
        {
            return None;
        }

        let mut attrs = HIDD_ATTRIBUTES {
            Size: std::mem::size_of::<HIDD_ATTRIBUTES>() as u32,
            ..Default::default()
        };
        let _ = unsafe { HidD_GetAttributes(handle.0, &mut attrs) };

        let mut report = vec![0u8; usize::from(caps.InputReportByteLength)];
        let event = match unsafe { CreateEventW(None, true, false, PCWSTR::null()) } {
            Ok(ev) => HandleGuard(ev),
            Err(_) => return None,
        };
        let mut overlapped = OVERLAPPED {
            hEvent: event.0,
            ..Default::default()
        };

        let read_res =
            unsafe { ReadFile(handle.0, Some(&mut report), None, Some(&mut overlapped)) };
        let mut got_report = read_res.is_ok();
        if !got_report {
            let err = unsafe { windows::Win32::Foundation::GetLastError() };
            if err == ERROR_IO_PENDING {
                let wait = unsafe { WaitForSingleObject(event.0, 50) };
                if wait == WAIT_OBJECT_0 {
                    let mut bytes = 0u32;
                    if unsafe { GetOverlappedResult(handle.0, &overlapped, &mut bytes, false) }
                        .is_ok()
                        && bytes > 0
                    {
                        got_report = true;
                    }
                } else {
                    unsafe {
                        let _ = CancelIoEx(handle.0, Some(&overlapped));
                    }
                }
            }
        }

        if !got_report {
            if unsafe {
                !HidD_GetInputReport(
                    handle.0,
                    report.as_mut_ptr() as *mut c_void,
                    report.len() as u32,
                )
            } {
                return None;
            }
        }

        parse_hid_report_buffer(
            device_id,
            attrs.VendorID,
            attrs.ProductID,
            preparsed.0,
            &caps,
            &mut report,
            timestamp_ms,
            native_timestamp_us,
        )
    }

    pub fn parse_hid_report_buffer(
        device_id: &str,
        vendor_id: u16,
        product_id: u16,
        preparsed: PHIDP_PREPARSED_DATA,
        caps: &HIDP_CAPS,
        report: &mut [u8],
        timestamp_ms: u64,
        native_timestamp_us: u64,
    ) -> Option<NativeControllerState> {
        if vendor_id == 0x054C && (product_id == 0x0CE6 || product_id == 0x0DF2) {
            if let Some(ds_state) =
                parse_dualsense_usb_report(device_id, report, timestamp_ms, native_timestamp_us)
            {
                return Some(ds_state);
            }
        }

        // Read active buttons on UsagePage 0x09 (Button)
        let max_buttons = 32usize;
        let mut usage_list = vec![0u16; max_buttons];
        let mut usage_len = max_buttons as u32;
        let _ = unsafe {
            HidP_GetUsages(
                HidP_Input,
                0x09,
                None,
                usage_list.as_mut_ptr(),
                &mut usage_len,
                preparsed,
                report,
            )
        };
        let active_usages = &usage_list[..usize::min(usage_len as usize, max_buttons)];

        let mut vcaps_len = caps.NumberInputValueCaps;
        let mut vcaps = vec![HIDP_VALUE_CAPS::default(); vcaps_len as usize];
        if vcaps_len > 0 {
            let _ = unsafe {
                HidP_GetValueCaps(HidP_Input, vcaps.as_mut_ptr(), &mut vcaps_len, preparsed)
            };
        }

        let mut lx = 0.0;
        let mut ly = 0.0;
        let mut rx = 0.0;
        let mut ry = 0.0;
        let mut lt = 0.0;
        let mut rt = 0.0;
        let mut dpad = NativeDpadState {
            up: false,
            down: false,
            left: false,
            right: false,
        };

        for cap in &vcaps[..vcaps_len as usize] {
            if cap.UsagePage != 0x01 || cap.IsRange {
                continue;
            }
            let usage = unsafe { cap.Anonymous.NotRange.Usage };
            let mut raw_u32 = 0u32;
            let status = unsafe {
                HidP_GetUsageValue(
                    HidP_Input,
                    cap.UsagePage,
                    None,
                    usage,
                    &mut raw_u32,
                    preparsed,
                    report,
                )
            };
            if status != windows::Win32::Devices::HumanInterfaceDevice::HIDP_STATUS_SUCCESS {
                continue;
            }
            let mut scaled_i32 = 0i32;
            let scaled_ok = unsafe {
                HidP_GetScaledUsageValue(
                    HidP_Input,
                    cap.UsagePage,
                    None,
                    usage,
                    &mut scaled_i32,
                    preparsed,
                    report,
                )
            } == windows::Win32::Devices::HumanInterfaceDevice::HIDP_STATUS_SUCCESS;

            let val_i32 = if scaled_ok {
                scaled_i32
            } else {
                raw_u32 as i32
            };
            match usage {
                0x30 => lx = normalize_hid_axis(val_i32, cap.LogicalMin, cap.LogicalMax),
                0x31 => ly = normalize_hid_axis(val_i32, cap.LogicalMin, cap.LogicalMax),
                0x32 => rx = normalize_hid_axis(val_i32, cap.LogicalMin, cap.LogicalMax),
                0x35 => ry = normalize_hid_axis(val_i32, cap.LogicalMin, cap.LogicalMax),
                0x33 => lt = normalize_hid_trigger(val_i32, cap.LogicalMin, cap.LogicalMax),
                0x34 => rt = normalize_hid_trigger(val_i32, cap.LogicalMin, cap.LogicalMax),
                0x39 => dpad = decode_hid_hat_switch(raw_u32, cap.LogicalMin, cap.LogicalMax),
                _ => {}
            }
        }

        let has_btn = |usage_num: u16| active_usages.contains(&usage_num);
        let btn = |pressed: bool| NativeButtonState {
            pressed,
            value: if pressed { 1.0 } else { 0.0 },
        };

        let buttons = vec![
            btn(has_btn(2)), // Cross / A
            btn(has_btn(3)), // Circle / B
            btn(has_btn(1)), // Square / X
            btn(has_btn(4)), // Triangle / Y
            btn(has_btn(5)), // L1 / LB
            btn(has_btn(6)), // R1 / RB
            NativeButtonState {
                pressed: has_btn(7) || lt > 0.15,
                value: if lt > 0.01 {
                    lt
                } else if has_btn(7) {
                    1.0
                } else {
                    0.0
                },
            },
            NativeButtonState {
                pressed: has_btn(8) || rt > 0.15,
                value: if rt > 0.01 {
                    rt
                } else if has_btn(8) {
                    1.0
                } else {
                    0.0
                },
            },
            btn(has_btn(9)),  // Select / Share
            btn(has_btn(10)), // Start / Options
            btn(has_btn(11)), // L3
            btn(has_btn(12)), // R3
            btn(dpad.up),
            btn(dpad.down),
            btn(dpad.left),
            btn(dpad.right),
            btn(has_btn(13)), // PS / Guide
        ];

        Some(NativeControllerState {
            id: device_id.to_owned(),
            connected: true,
            timestamp_ms,
            native_timestamp_us,
            packet_number: None,
            source_kind: "hid".to_owned(),
            buttons,
            axes: vec![lx, ly, rx, ry],
            triggers: NativeTriggerState {
                left: lt,
                right: rt,
            },
            dpad,
            raw_button_count: 17,
            raw_axis_count: 4,
        })
    }

    pub struct HidStreamWorker {
        stop_flag: Arc<AtomicBool>,
        latest_state: Arc<Mutex<Option<NativeControllerState>>>,
        last_error: Arc<Mutex<Option<String>>>,
        handle: Option<thread::JoinHandle<()>>,
    }

    impl HidStreamWorker {
        pub fn start(device_id: String, path: String, stream_start: Instant) -> Self {
            let stop_flag = Arc::new(AtomicBool::new(false));
            let latest_state = Arc::new(Mutex::new(None));
            let last_error = Arc::new(Mutex::new(None));

            let stop_c = Arc::clone(&stop_flag);
            let state_c = Arc::clone(&latest_state);
            let err_c = Arc::clone(&last_error);

            let handle = thread::spawn(move || {
                let wide_path = to_wide_null(&path);
                let dev_handle = match unsafe {
                    CreateFileW(
                        PCWSTR(wide_path.as_ptr()),
                        GENERIC_READ_ACCESS,
                        FILE_SHARE_READ | FILE_SHARE_WRITE,
                        None,
                        OPEN_EXISTING,
                        FILE_FLAG_OVERLAPPED,
                        None,
                    )
                } {
                    Ok(h) if h != INVALID_HANDLE_VALUE => HandleGuard(h),
                    Err(e) => {
                        if let Ok(mut g) = err_c.lock() {
                            *g = Some(format!("No se pudo abrir interfaz HID: {e}"));
                        }
                        return;
                    }
                    _ => return,
                };

                let mut preparsed_ptr = PHIDP_PREPARSED_DATA::default();
                if unsafe { !HidD_GetPreparsedData(dev_handle.0, &mut preparsed_ptr) } {
                    if let Ok(mut g) = err_c.lock() {
                        *g = Some("HidD_GetPreparsedData falló.".to_owned());
                    }
                    return;
                }
                let preparsed = PreparsedGuard(preparsed_ptr);

                let mut caps = HIDP_CAPS::default();
                if unsafe { HidP_GetCaps(preparsed.0, &mut caps) }
                    != windows::Win32::Devices::HumanInterfaceDevice::HIDP_STATUS_SUCCESS
                    || caps.InputReportByteLength == 0
                {
                    return;
                }

                let mut attrs = HIDD_ATTRIBUTES {
                    Size: std::mem::size_of::<HIDD_ATTRIBUTES>() as u32,
                    ..Default::default()
                };
                let _ = unsafe { HidD_GetAttributes(dev_handle.0, &mut attrs) };

                let event = match unsafe { CreateEventW(None, true, false, PCWSTR::null()) } {
                    Ok(ev) => HandleGuard(ev),
                    Err(_) => return,
                };

                let mut report = vec![0u8; usize::from(caps.InputReportByteLength)];
                while !stop_c.load(Ordering::SeqCst) {
                    let _ = unsafe { ResetEvent(event.0) };
                    let mut overlapped = OVERLAPPED {
                        hEvent: event.0,
                        ..Default::default()
                    };

                    let ok = unsafe {
                        ReadFile(dev_handle.0, Some(&mut report), None, Some(&mut overlapped))
                    };

                    let mut bytes_read = 0u32;
                    if ok.is_ok() {
                        bytes_read = report.len() as u32;
                    } else {
                        let err = unsafe { windows::Win32::Foundation::GetLastError() };
                        if err == ERROR_IO_PENDING {
                            let wait = unsafe { WaitForSingleObject(event.0, 20) };
                            if wait == WAIT_OBJECT_0 {
                                if unsafe {
                                    GetOverlappedResult(
                                        dev_handle.0,
                                        &overlapped,
                                        &mut bytes_read,
                                        false,
                                    )
                                }
                                .is_err()
                                {
                                    break;
                                }
                            } else {
                                unsafe {
                                    let _ = CancelIoEx(dev_handle.0, Some(&overlapped));
                                }
                                continue;
                            }
                        } else {
                            if let Ok(mut g) = err_c.lock() {
                                *g = Some(format!("Error de lectura HID ({})", err.0));
                            }
                            break;
                        }
                    }

                    if bytes_read > 0 {
                        let ts = now_epoch_ms();
                        let native_us = stream_start.elapsed().as_micros() as u64;
                        let slice_len = usize::min(report.len(), bytes_read as usize);
                        if let Some(parsed) = parse_hid_report_buffer(
                            &device_id,
                            attrs.VendorID,
                            attrs.ProductID,
                            preparsed.0,
                            &caps,
                            &mut report[..slice_len],
                            ts,
                            native_us,
                        ) {
                            if let Ok(mut g) = state_c.lock() {
                                *g = Some(parsed);
                            }
                        }
                    }
                }
            });

            Self {
                stop_flag,
                latest_state,
                last_error,
                handle: Some(handle),
            }
        }

        pub fn latest(&self) -> (Option<NativeControllerState>, Option<String>) {
            let st = self.latest_state.lock().ok().and_then(|g| g.clone());
            let err = self.last_error.lock().ok().and_then(|mut g| g.take());
            (st, err)
        }
    }

    impl Drop for HidStreamWorker {
        fn drop(&mut self) {
            self.stop_flag.store(true, Ordering::SeqCst);
            if let Some(h) = self.handle.take() {
                let _ = h.join();
            }
        }
    }

    pub fn poll_xinput_slot(
        device_id: &str,
        slot: u32,
        timestamp_ms: u64,
        native_timestamp_us: u64,
    ) -> Option<NativeControllerState> {
        let mut state = XINPUT_STATE::default();
        if unsafe { XInputGetState(slot, &mut state) } != 0 {
            return None;
        }
        Some(normalize_xinput_state(
            device_id,
            state.Gamepad.wButtons.0,
            state.Gamepad.bLeftTrigger,
            state.Gamepad.bRightTrigger,
            state.Gamepad.sThumbLX,
            state.Gamepad.sThumbLY,
            state.Gamepad.sThumbRX,
            state.Gamepad.sThumbRY,
            timestamp_ms,
            native_timestamp_us,
            Some(state.dwPacketNumber),
        ))
    }

    pub fn set_xinput_vibration(slot: u32, strong: f64, weak: f64) -> Result<(), String> {
        let vib = XINPUT_VIBRATION {
            wLeftMotorSpeed: (strong.clamp(0.0, 1.0) * 65535.0).round() as u16,
            wRightMotorSpeed: (weak.clamp(0.0, 1.0) * 65535.0).round() as u16,
        };
        let code = unsafe { XInputSetState(slot, &vib) };
        if code == 0 {
            Ok(())
        } else {
            Err(format!("XInputSetState devolvió código {code}"))
        }
    }
}

#[derive(Clone)]
pub struct ControllerService {
    inner: Arc<ControllerServiceInner>,
}

struct ControllerServiceInner {
    streaming: AtomicBool,
    devices: Mutex<Vec<NativeControllerDevice>>,
    connectivity: Mutex<NativeConnectivityStats>,
}

impl ControllerService {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(ControllerServiceInner {
                streaming: AtomicBool::new(false),
                devices: Mutex::new(Vec::new()),
                connectivity: Mutex::new(NativeConnectivityStats::default()),
            }),
        }
    }

    fn record_event(&self, kind: &str, device_id: &str, detail: String) {
        if let Ok(mut conn) = self.inner.connectivity.lock() {
            match kind {
                "disconnect" => conn.disconnect_count += 1,
                "reconnect" => conn.reconnect_count += 1,
                "hid_error" => {
                    conn.hid_errors += 1;
                    conn.read_errors += 1;
                }
                "xinput_error" => {
                    conn.xinput_errors += 1;
                    conn.read_errors += 1;
                }
                "protocol_change" => conn.protocol_changes += 1,
                _ => {}
            }
            conn.events.push(NativeConnectivityEvent {
                timestamp_ms: now_epoch_ms(),
                kind: kind.to_owned(),
                device_id: device_id.to_owned(),
                detail,
            });
            if conn.events.len() > 30 {
                let excess = conn.events.len() - 30;
                conn.events.drain(0..excess);
            }
        }
    }

    pub fn scan(&self) -> NativeScanResult {
        #[cfg(windows)]
        let devices = win_native::scan_all_controllers();
        #[cfg(not(windows))]
        let devices = Vec::new();

        if let Ok(mut guard) = self.inner.devices.lock() {
            for prev in guard.iter() {
                if !devices.iter().any(|d| d.instance_id == prev.instance_id) {
                    self.record_event(
                        "disconnect",
                        &prev.id,
                        format!("{} desconectado ({})", prev.model_name, prev.instance_id),
                    );
                }
            }
            for curr in &devices {
                if let Some(prev) = guard.iter().find(|d| d.instance_id == curr.instance_id) {
                    if prev.protocol != curr.protocol {
                        self.record_event(
                            "protocol_change",
                            &curr.id,
                            format!(
                                "{} cambió de {} a {}",
                                curr.model_name, prev.protocol, curr.protocol
                            ),
                        );
                    }
                } else if !guard.is_empty() {
                    self.record_event(
                        "reconnect",
                        &curr.id,
                        format!("{} detectado en {}", curr.model_name, curr.protocol),
                    );
                }
            }
            *guard = devices.clone();
        }

        let connectivity = self
            .inner
            .connectivity
            .lock()
            .map(|c| c.clone())
            .unwrap_or_default();

        NativeScanResult {
            devices,
            scanned_at_ms: now_epoch_ms(),
            connectivity,
        }
    }

    pub fn start_stream(&self, app: AppHandle) {
        if self
            .inner
            .streaming
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }

        let initial = self.scan();
        let _ = app.emit("evo://controllers-updated", &initial);

        let service = self.clone();
        thread::spawn(move || {
            let stream_start = Instant::now();
            let mut last_rescan = Instant::now();
            #[cfg(windows)]
            let mut hid_workers: std::collections::HashMap<
                String,
                win_native::HidStreamWorker,
            > = std::collections::HashMap::new();

            while service.inner.streaming.load(Ordering::SeqCst) {
                if last_rescan.elapsed() >= Duration::from_millis(1000) {
                    let scan = service.scan();
                    let _ = app.emit("evo://controllers-updated", &scan);
                    last_rescan = Instant::now();
                }

                #[cfg(windows)]
                {
                    let snapshot_devices = service
                        .inner
                        .devices
                        .lock()
                        .map(|g| g.clone())
                        .unwrap_or_default();

                    // Reconcile persistent overlapped HID workers with currently connected non-XInput HID devices
                    let active_hid_paths: std::collections::HashSet<String> = snapshot_devices
                        .iter()
                        .filter(|d| d.readable && d.xinput_slot.is_none())
                        .filter_map(|d| d.device_path.clone())
                        .collect();
                    hid_workers.retain(|path, _| active_hid_paths.contains(path));

                    for dev in &snapshot_devices {
                        if dev.readable && dev.xinput_slot.is_none() {
                            if let Some(path) = dev.device_path.as_ref() {
                                if !hid_workers.contains_key(path) {
                                    hid_workers.insert(
                                        path.clone(),
                                        win_native::HidStreamWorker::start(
                                            dev.id.clone(),
                                            path.clone(),
                                            stream_start,
                                        ),
                                    );
                                }
                            }
                        }
                    }

                    let ts = now_epoch_ms();
                    let native_us = stream_start.elapsed().as_micros() as u64;
                    let mut states = Vec::new();

                    for dev in &snapshot_devices {
                        if !dev.readable {
                            continue;
                        }
                        if let Some(slot) = dev.xinput_slot {
                            if let Some(state) =
                                win_native::poll_xinput_slot(&dev.id, slot, ts, native_us)
                            {
                                states.push(state);
                            } else {
                                service.record_event(
                                    "xinput_error",
                                    &dev.id,
                                    format!("XInputGetState falló en slot {slot}"),
                                );
                            }
                        } else if let Some(path) = dev.device_path.as_deref() {
                            if let Some(worker) = hid_workers.get(path) {
                                let (st_opt, err_opt) = worker.latest();
                                if let Some(state) = st_opt {
                                    states.push(state);
                                }
                                if let Some(err) = err_opt {
                                    service.record_event("hid_error", &dev.id, err);
                                }
                            }
                        }
                    }

                    let _ = app.emit("evo://controller-states", &states);
                }

                thread::sleep(Duration::from_millis(8));
            }
        });
    }

    pub fn stop_stream(&self) {
        self.inner.streaming.store(false, Ordering::SeqCst);
    }

    pub fn vibrate(
        &self,
        device_id: &str,
        strong: f64,
        weak: f64,
        duration_ms: u64,
    ) -> Result<NativeVibrationResult, String> {
        #[cfg(windows)]
        {
            let slot = self
                .inner
                .devices
                .lock()
                .ok()
                .and_then(|list| {
                    list.iter()
                        .find(|d| d.id == device_id)
                        .and_then(|d| d.xinput_slot)
                })
                .ok_or_else(|| {
                    "Este dispositivo no expone un canal de vibración XInput nativo.".to_owned()
                })?;

            let start = Instant::now();
            win_native::set_xinput_vibration(slot, strong, weak)?;
            let latency_ms = start.elapsed().as_secs_f64() * 1000.0;
            let clamped_ms = duration_ms.clamp(50, 1500);
            thread::spawn(move || {
                thread::sleep(Duration::from_millis(clamped_ms));
                let _ = win_native::set_xinput_vibration(slot, 0.0, 0.0);
            });
            Ok(NativeVibrationResult {
                sent: true,
                command_latency_ms: (latency_ms * 1000.0).round() / 1000.0,
                strong,
                weak,
                duration_ms: clamped_ms,
                error: None,
                note: "Comando XInputSetState aceptado por Windows. El giro físico del motor requiere verificación manual.".to_owned(),
            })
        }
        #[cfg(not(windows))]
        {
            let _ = (device_id, strong, weak, duration_ms);
            Err("Vibración nativa solo disponible en Windows.".to_owned())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifies_all_required_controller_models_by_vid_pid() {
        let ds3 = lookup_model_by_vid_pid(Some("054C"), Some("0268"), "PLAYSTATION(R)3");
        assert_eq!(ds3.model_id, "ps3");
        assert_eq!(ds3.family, "playstation");

        let ds4 = lookup_model_by_vid_pid(Some("054C"), Some("09CC"), "Wireless Controller");
        assert_eq!(ds4.model_id, "ps4");

        let ds5 = lookup_model_by_vid_pid(Some("054C"), Some("0CE6"), "DualSense");
        assert_eq!(ds5.model_id, "ps5");

        let ds5_edge = lookup_model_by_vid_pid(Some("054C"), Some("0DF2"), "DualSense Edge");
        assert_eq!(ds5_edge.model_id, "ps5");
        assert_eq!(ds5_edge.model_name, "Sony PlayStation 5 DualSense Edge");

        let sony_unknown = lookup_model_by_vid_pid(Some("054C"), Some("9999"), "Sony Device");
        assert_eq!(sony_unknown.model_id, "generic-usb");

        let x360 = lookup_model_by_vid_pid(Some("045E"), Some("028E"), "Xbox 360");
        assert_eq!(x360.model_id, "xbox-360");

        let xone = lookup_model_by_vid_pid(Some("045E"), Some("02EA"), "Xbox One");
        assert_eq!(xone.model_id, "xbox-one");

        let xseries = lookup_model_by_vid_pid(Some("045E"), Some("0B12"), "Xbox Series");
        assert_eq!(xseries.model_id, "xbox-series");

        let switch = lookup_model_by_vid_pid(Some("057E"), Some("2009"), "Pro Controller");
        assert_eq!(switch.model_id, "switch-pro");

        let generic = lookup_model_by_vid_pid(Some("0079"), Some("0006"), "USB Gamepad");
        assert_eq!(generic.model_id, "generic-usb");
    }

    #[test]
    fn normalizes_xinput_controls_preserving_analog_ranges() {
        // Cross/A (0x1000) + L2 (128) + R2 (255) + DPad Up (0x0001) + LS full right (32767)
        let state = normalize_xinput_state(
            "xinput-slot-0",
            0x1001,
            128,
            255,
            32767,
            -32768,
            0,
            0,
            12345,
            12345000,
            Some(1),
        );
        assert!(state.buttons[0].pressed);
        assert!(state.dpad.up);
        assert!((state.triggers.left - (128.0 / 255.0)).abs() < 0.001);
        assert!((state.triggers.right - 1.0).abs() < 0.001);
        assert!((state.axes[0] - 1.0).abs() < 0.001);
        assert!((state.axes[1] - 1.0).abs() < 0.001); // -(-1.0) = +1.0 down
    }

    #[test]
    fn decodes_hid_hat_switch_and_axes() {
        let ne = decode_hid_hat_switch(1, 0, 7);
        assert!(ne.up && ne.right && !ne.down && !ne.left);

        let neutral = decode_hid_hat_switch(8, 0, 7);
        assert!(!neutral.up && !neutral.down && !neutral.left && !neutral.right);

        assert!((normalize_hid_axis(128, 0, 255) - 0.0039).abs() < 0.01);
        assert!((normalize_hid_trigger(255, 0, 255) - 1.0).abs() < 0.001);
    }

    #[test]
    fn parses_dualsense_usb_report_controls_and_triggers() {
        let mut report = [0u8; 64];
        report[0] = 0x01;
        report[1] = 255; // LX full right
        report[2] = 0; // LY full up
        report[3] = 128; // RX center
        report[4] = 128; // RY center
        report[5] = 128; // L2 ~50%
        report[6] = 255; // R2 100%
        report[7] = 42; // Seq
        report[8] = 0x20 | 0x02; // Cross + DPad East
        report[9] = 0x10 | 0x20 | 0x01; // Create + Options + L1
        report[10] = 0x01 | 0x02 | 0x04; // PS + Touchpad Click + Mute

        let state = parse_dualsense_usb_report("hid-054C-0CE6-0", &report, 1000, 5000)
            .expect("valid DualSense USB report");
        assert_eq!(state.packet_number, Some(42));
        assert_eq!(state.raw_button_count, 19);
        assert!((state.axes[0] - 1.0).abs() < 0.001);
        assert!((state.axes[1] + 1.0).abs() < 0.001);
        assert!((state.triggers.left - (128.0 / 255.0)).abs() < 0.001);
        assert!((state.triggers.right - 1.0).abs() < 0.001);
        assert!(state.dpad.right);
        assert!(state.buttons[0].pressed); // Cross
        assert!(state.buttons[4].pressed); // L1
        assert!(state.buttons[8].pressed); // Create
        assert!(state.buttons[9].pressed); // Options
        assert!(state.buttons[16].pressed); // PS
        assert!(state.buttons[17].pressed); // Touchpad click
        assert!(state.buttons[18].pressed); // Mute
    }

    #[test]
    #[ignore]
    fn hardware_probe_connected_controllers() {
        let svc = ControllerService::new();
        let scan = svc.scan();
        println!(
            "SCANNED DEVICES ({}): {:#?}",
            scan.devices.len(),
            scan.devices
        );
        #[cfg(windows)]
        for dev in &scan.devices {
            if let Some(slot) = dev.xinput_slot {
                let state = win_native::poll_xinput_slot(&dev.id, slot, 0, 0);
                println!("XINPUT SLOT {} STATE: {:#?}", slot, state);
            } else if let Some(path) = dev.device_path.as_deref() {
                let state = win_native::read_hid_input_snapshot(&dev.id, path, 0, 0);
                println!("HID {} STATE: {:#?}", dev.id, state);
            }
        }
    }
}

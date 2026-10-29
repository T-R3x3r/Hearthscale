//! USB and HID devices connected and removed, from the configuration
//! manager's notices of device interfaces: every USB device, and every HID
//! device not on USB, such as one on Bluetooth; a HID device on USB is
//! heard as its USB device. The ids come from the interface's path, and
//! the name from the product words the device reports, where it reports
//! them. A device with several interfaces, as a Bluetooth keyboard has one
//! per HID collection, fires once: an event fires only when it differs
//! from the last one of the same device. The notices arrive on the
//! system's thread pool. The keyboards and mice present are read from the
//! devices of their setup classes.

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::{Mutex, OnceLock};

use serde_json::json;
use windows::Win32::Devices::DeviceAndDriverInstallation::{
    CM_GETIDLIST_FILTER_CLASS, CM_GETIDLIST_FILTER_PRESENT, CM_Get_DevNode_PropertyW,
    CM_Get_Device_ID_List_SizeW, CM_Get_Device_ID_ListW, CM_Get_Device_Interface_PropertyW,
    CM_LOCATE_DEVNODE_PHANTOM, CM_Locate_DevNodeW, CM_NOTIFY_ACTION,
    CM_NOTIFY_ACTION_DEVICEINTERFACEARRIVAL, CM_NOTIFY_ACTION_DEVICEINTERFACEREMOVAL,
    CM_NOTIFY_EVENT_DATA, CM_NOTIFY_FILTER, CM_NOTIFY_FILTER_0, CM_NOTIFY_FILTER_0_0,
    CM_NOTIFY_FILTER_TYPE_DEVICEINTERFACE, CM_Register_Notification, CONFIGRET, CR_SUCCESS,
    GUID_DEVCLASS_KEYBOARD, GUID_DEVCLASS_MOUSE, HCMNOTIFICATION,
};
use windows::Win32::Devices::HumanInterfaceDevice::GUID_DEVINTERFACE_HID;
use windows::Win32::Devices::Properties::{
    DEVPKEY_Device_BusReportedDeviceDesc, DEVPKEY_Device_ContainerId, DEVPKEY_Device_InstanceId,
    DEVPROP_TYPE_GUID, DEVPROP_TYPE_STRING, DEVPROPTYPE,
};
use windows::Win32::Devices::Usb::GUID_DEVINTERFACE_USB_DEVICE;
use windows::Win32::Foundation::ERROR_SUCCESS;
use windows::core::{GUID, PCWSTR};

use super::{wide, wide_z};
use crate::protocol::{DeviceFilter, fire};

static WATCHES: Mutex<Vec<(String, Vec<DeviceFilter>)>> = Mutex::new(Vec::new());

/// The last event fired for each device, by its container, or its
/// interface where the container cannot be read, and its ids.
static LAST: Mutex<Option<HashMap<String, &'static str>>> = Mutex::new(None);

/// Hears the watches in place of the last ones; answers the refused.
pub fn set(watches: Vec<(String, Vec<DeviceFilter>)>) -> Vec<(String, String)> {
    static REGISTERED: OnceLock<Result<(), String>> = OnceLock::new();
    if watches.is_empty() {
        WATCHES
            .lock()
            .expect("the device watches are never poisoned")
            .clear();
        return vec![];
    }
    match REGISTERED.get_or_init(register) {
        Ok(()) => {
            *WATCHES
                .lock()
                .expect("the device watches are never poisoned") = watches;
            vec![]
        }
        Err(why) => watches
            .into_iter()
            .map(|(watch, _)| (watch, why.clone()))
            .collect(),
    }
}

/// Asks for the notices of both interface classes, for the life of the
/// helper.
fn register() -> Result<(), String> {
    for class in [GUID_DEVINTERFACE_USB_DEVICE, GUID_DEVINTERFACE_HID] {
        let filter = CM_NOTIFY_FILTER {
            cbSize: size_of::<CM_NOTIFY_FILTER>() as u32,
            Flags: 0,
            FilterType: CM_NOTIFY_FILTER_TYPE_DEVICEINTERFACE,
            Reserved: 0,
            u: CM_NOTIFY_FILTER_0 {
                DeviceInterface: CM_NOTIFY_FILTER_0_0 { ClassGuid: class },
            },
        };
        let mut notice = HCMNOTIFICATION::default();
        let registered =
            unsafe { CM_Register_Notification(&filter, None, Some(heard), &mut notice) };
        if registered != CR_SUCCESS {
            return Err(format!(
                "The system's notices of devices could not be heard (configuration manager error {}).",
                registered.0
            ));
        }
    }
    Ok(())
}
unsafe extern "system" fn heard(
    _notice: HCMNOTIFICATION,
    _context: *const c_void,
    action: CM_NOTIFY_ACTION,
    data: *const CM_NOTIFY_EVENT_DATA,
    _size: u32,
) -> u32 {
    let event = match action {
        CM_NOTIFY_ACTION_DEVICEINTERFACEARRIVAL => "connected",
        CM_NOTIFY_ACTION_DEVICEINTERFACEREMOVAL => "removed",
        _ => return ERROR_SUCCESS.0,
    };
    let (class, link) = unsafe {
        let interface = &raw const (*data).u.DeviceInterface;
        (
            (*interface).ClassGuid,
            wide(&raw const (*interface).SymbolicLink as *const u16),
        )
    };
    let path = link.to_lowercase();
    if class == GUID_DEVINTERFACE_HID && path.starts_with(r"\\?\hid#vid_") {
        return ERROR_SUCCESS.0;
    }
    let Some((vendor, product)) = ids(&path) else {
        return ERROR_SUCCESS.0;
    };
    let watches: Vec<String> = WATCHES
        .lock()
        .expect("the device watches are never poisoned")
        .iter()
        .filter(|(_, filters)| filters.iter().any(|f| f.names(vendor, product)))
        .map(|(watch, _)| watch.clone())
        .collect();
    if watches.is_empty() {
        return ERROR_SUCCESS.0;
    }
    let node = node_of(&link);
    let device = node.and_then(container).unwrap_or(path.clone());
    {
        let mut last = LAST.lock().expect("the devices' events are never poisoned");
        let last = last.get_or_insert_with(HashMap::new);
        let key = format!("{device}|{vendor}:{product}");
        if last.get(&key) == Some(&event) {
            return ERROR_SUCCESS.0;
        }
        last.insert(key, event);
    }
    let mut data = json!({ "event": event, "vendorId": vendor, "productId": product });
    if let Some(name) = node.and_then(product_name) {
        data["name"] = json!(name);
    }
    for watch in watches {
        fire(&watch, data.clone());
    }
    ERROR_SUCCESS.0
}

/// The vendor's and the product's ids of every keyboard and mouse present,
/// by the devices of the system's Keyboard and Mouse classes, once each.
pub fn input_devices() -> Vec<(String, String)> {
    let mut found: Vec<(String, String)> = Vec::new();
    for class in [GUID_DEVCLASS_KEYBOARD, GUID_DEVCLASS_MOUSE] {
        let filter = wide_z(&format!("{{{class:?}}}"));
        let flags = CM_GETIDLIST_FILTER_CLASS | CM_GETIDLIST_FILTER_PRESENT;
        let mut len = 0;
        let sized =
            unsafe { CM_Get_Device_ID_List_SizeW(&mut len, PCWSTR(filter.as_ptr()), flags) };
        if sized != CR_SUCCESS || len == 0 {
            continue;
        }
        let mut list = vec![0u16; len as usize];
        let listed = unsafe { CM_Get_Device_ID_ListW(PCWSTR(filter.as_ptr()), &mut list, flags) };
        if listed != CR_SUCCESS {
            continue;
        }
        for instance in list.split(|&c| c == 0).filter(|id| !id.is_empty()) {
            let instance = String::from_utf16_lossy(instance).to_lowercase();
            if let Some((vendor, product)) = ids(&instance) {
                let pair = (vendor.to_string(), product.to_string());
                if !found.contains(&pair) {
                    found.push(pair);
                }
            }
        }
    }
    found
}

/// The vendor's and the product's ids in an interface's path, in
/// lowercase: `vid_046d&pid_c52b` on USB; on Bluetooth `vid&0002046d`,
/// whose last four digits are the vendor's after the digits of the ids'
/// source.
fn ids(path: &str) -> Option<(&str, &str)> {
    let vendor = match hex_after(path, "vid_") {
        Some(hex) => hex.get(..4)?,
        None => {
            let hex = hex_after(path, "vid&")?;
            hex.get(hex.len().checked_sub(4)?..)?
        }
    };
    let product = hex_after(path, "pid_")
        .or_else(|| hex_after(path, "pid&"))?
        .get(..4)?;
    Some((vendor, product))
}

/// The hex digits that follow the first `mark` in `path`.
fn hex_after<'a>(path: &'a str, mark: &str) -> Option<&'a str> {
    let rest = &path[path.find(mark)? + mark.len()..];
    let len = rest
        .find(|c: char| !c.is_ascii_hexdigit())
        .unwrap_or(rest.len());
    Some(&rest[..len])
}

/// The device node of an interface, also once the device is removed.
fn node_of(link: &str) -> Option<u32> {
    let link = wide_z(link);
    let instance = property(|kind, buffer, size| unsafe {
        CM_Get_Device_Interface_PropertyW(
            PCWSTR(link.as_ptr()),
            &DEVPKEY_Device_InstanceId,
            kind,
            Some(buffer),
            size,
            0,
        )
    })?;
    let instance = wide_z(&instance);
    let mut node = 0;
    let located = unsafe {
        CM_Locate_DevNodeW(
            &mut node,
            PCWSTR(instance.as_ptr()),
            CM_LOCATE_DEVNODE_PHANTOM,
        )
    };
    (located == CR_SUCCESS).then_some(node)
}

/// The container of a device node, which every node of one physical
/// device shares.
fn container(node: u32) -> Option<String> {
    let mut id = GUID::zeroed();
    let mut size = size_of::<GUID>() as u32;
    let mut kind = DEVPROPTYPE::default();
    let read = unsafe {
        CM_Get_DevNode_PropertyW(
            node,
            &DEVPKEY_Device_ContainerId,
            &mut kind,
            Some((&raw mut id).cast()),
            &mut size,
            0,
        )
    };
    (read == CR_SUCCESS && kind == DEVPROP_TYPE_GUID).then(|| format!("{id:?}"))
}

/// The product words a device reports, at most 200 characters.
fn product_name(node: u32) -> Option<String> {
    let name = property(|kind, buffer, size| unsafe {
        CM_Get_DevNode_PropertyW(
            node,
            &DEVPKEY_Device_BusReportedDeviceDesc,
            kind,
            Some(buffer),
            size,
            0,
        )
    })?;
    let name = name.trim();
    (!name.is_empty()).then(|| name.chars().take(200).collect())
}

/// A string property the configuration manager reads into a buffer.
fn property(read: impl FnOnce(*mut DEVPROPTYPE, *mut u8, *mut u32) -> CONFIGRET) -> Option<String> {
    let mut buffer = [0u16; 512];
    let mut size = size_of_val(&buffer) as u32;
    let mut kind = DEVPROPTYPE::default();
    if read(&mut kind, buffer.as_mut_ptr().cast(), &mut size) != CR_SUCCESS
        || kind != DEVPROP_TYPE_STRING
    {
        return None;
    }
    let text = &buffer[..(size as usize / 2).min(buffer.len())];
    let len = text.iter().position(|&c| c == 0).unwrap_or(text.len());
    Some(String::from_utf16_lossy(&text[..len]))
}

//! Microsoft's signature on a program Setup downloads and runs. The file
//! stays open from the check until the program has started, and no other
//! program can write to it or delete it while it is open, so what runs is
//! what was checked.

use std::ffi::c_void;
use std::fs::{File, OpenOptions};
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::io::AsRawHandle;
use std::path::Path;

use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::Security::Cryptography::{
    CertGetNameStringW, CERT_NAME_SIMPLE_DISPLAY_TYPE,
};
use windows_sys::Win32::Security::WinTrust::{
    WTHelperGetProvCertFromChain, WTHelperGetProvSignerFromChain, WTHelperProvDataFromStateData,
    WinVerifyTrust, WINTRUST_ACTION_GENERIC_VERIFY_V2, WINTRUST_DATA, WINTRUST_FILE_INFO,
    WTD_CHOICE_FILE, WTD_REVOKE_NONE, WTD_STATEACTION_CLOSE, WTD_STATEACTION_VERIFY, WTD_UI_NONE,
};
use windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ;

/// Opens the file shared for reading alone, checks its Authenticode
/// signature with Windows and that its signer is Microsoft Corporation,
/// and answers the open file, which holds it until it is dropped. The
/// failure is the reason, in words that follow "because".
pub fn microsoft(file: &Path) -> Result<File, String> {
    let held = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(file)
        .map_err(|e| format!("it could not be opened ({e})"))?;
    let path: Vec<u16> = file
        .to_string_lossy()
        .encode_utf16()
        .chain(Some(0))
        .collect();
    let mut info = WINTRUST_FILE_INFO {
        cbStruct: size_of::<WINTRUST_FILE_INFO>() as u32,
        pcwszFilePath: path.as_ptr(),
        hFile: held.as_raw_handle() as HANDLE,
        pgKnownSubject: std::ptr::null_mut(),
    };
    // SAFETY: WINTRUST_DATA is plain data, and zero is the documented
    // start for each field the request does not set.
    let mut data: WINTRUST_DATA = unsafe { std::mem::zeroed() };
    data.cbStruct = size_of::<WINTRUST_DATA>() as u32;
    data.dwUIChoice = WTD_UI_NONE;
    data.fdwRevocationChecks = WTD_REVOKE_NONE;
    data.dwUnionChoice = WTD_CHOICE_FILE;
    data.Anonymous.pFile = &mut info;
    data.dwStateAction = WTD_STATEACTION_VERIFY;
    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    let verify = |action: &mut _, data: &mut WINTRUST_DATA| unsafe {
        WinVerifyTrust(std::ptr::null_mut(), action, data as *mut _ as *mut c_void)
    };
    let status = verify(&mut action, &mut data);
    let signer = (status == 0).then(|| signer(data.hWVTStateData)).flatten();
    data.dwStateAction = WTD_STATEACTION_CLOSE;
    verify(&mut action, &mut data);
    match (status, signer) {
        (0, Some(name)) if name == "Microsoft Corporation" => Ok(held),
        (0, Some(name)) => Err(format!("it is signed by {name}, not Microsoft Corporation")),
        (0, None) => Err("Windows names no signer for it".to_string()),
        (code, _) => Err(format!(
            "Windows does not trust its signature (0x{:08X})",
            code as u32
        )),
    }
}

/// The simple name of the certificate that signed a verified file.
fn signer(state: HANDLE) -> Option<String> {
    unsafe {
        let provider = WTHelperProvDataFromStateData(state);
        if provider.is_null() {
            return None;
        }
        let signer = WTHelperGetProvSignerFromChain(provider, 0, 0, 0);
        if signer.is_null() {
            return None;
        }
        let certificate = WTHelperGetProvCertFromChain(signer, 0);
        if certificate.is_null() || (*certificate).pCert.is_null() {
            return None;
        }
        let mut name = [0u16; 256];
        let length = CertGetNameStringW(
            (*certificate).pCert,
            CERT_NAME_SIMPLE_DISPLAY_TYPE,
            0,
            std::ptr::null(),
            name.as_mut_ptr(),
            name.len() as u32,
        );
        (length > 1).then(|| String::from_utf16_lossy(&name[..length as usize - 1]))
    }
}

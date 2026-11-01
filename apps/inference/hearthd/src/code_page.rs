//! The UTF-8 code page of a Windows build's programs. A program that reads
//! its command line and opens its files through the ANSI calls reads them
//! in the system's code page, so a path under a profile whose name holds
//! letters that page lacks, and a text with them, reach it as question
//! marks. Windows runs a program in UTF-8 where its embedded manifest
//! declares `activeCodePage`, which is added here as an `application`
//! element of the program's manifest.

use std::io::Read;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};

use anyhow::{bail, ensure, Context, Result};
use windows_sys::core::{BOOL, PCWSTR};
use windows_sys::Win32::Foundation::{FreeLibrary, HMODULE};
use windows_sys::Win32::System::LibraryLoader::{
    BeginUpdateResourceW, EndUpdateResourceW, EnumResourceLanguagesW, FindResourceExW,
    LoadLibraryExW, LoadResource, LockResource, SizeofResource, UpdateResourceW,
    LOAD_LIBRARY_AS_DATAFILE, LOAD_LIBRARY_AS_IMAGE_RESOURCE,
};
use windows_sys::Win32::UI::WindowsAndMessaging::RT_MANIFEST;

/// The resource id of the manifest Windows reads as a program starts.
const PROCESS_MANIFEST: PCWSTR = 1 as PCWSTR;

/// The language a linker gives the manifest it embeds, English (United
/// States).
const LINKER_LANGUAGE: u16 = 0x409;

const APPLICATION: &str = r#"<application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><activeCodePage xmlns="http://schemas.microsoft.com/SMI/2019/WindowsSettings">UTF-8</activeCodePage></windowsSettings></application>"#;

/// Gives every program under a build's folder the UTF-8 code page. A
/// program that declares a code page already is left as it is, and so is
/// one with bytes past its last section, a signature or data appended to
/// it, which a rewrite of its resources does not keep. A program that
/// cannot be rewritten is logged and runs as it was.
pub fn utf8(dir: &Path) {
    let mut changed = 0;
    for program in programs(dir) {
        match patch(&program) {
            Ok(true) => changed += 1,
            Ok(false) => {}
            Err(error) => tracing::warn!(
                "{} keeps the system's code page: {error:#}",
                program.display()
            ),
        }
    }
    if changed > 0 {
        tracing::info!(
            "{}: {changed} of its programs run in the UTF-8 code page",
            dir.display()
        );
    }
}

fn programs(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        match entry.file_type() {
            Ok(kind) if kind.is_dir() => found.extend(programs(&path)),
            Ok(kind)
                if kind.is_file()
                    && path
                        .extension()
                        .is_some_and(|ext| ext.eq_ignore_ascii_case("exe")) =>
            {
                found.push(path)
            }
            _ => {}
        }
    }
    found
}

/// Adds the code page to a program's manifests, or gives a program with
/// none a manifest that holds only the code page; answers whether the
/// program was rewritten.
fn patch(program: &Path) -> Result<bool> {
    if !sections_end_the_file(program)? {
        return Ok(false);
    }
    let manifests = read(program)?;
    if manifests.is_empty() {
        let created = format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">{APPLICATION}</assembly>"#
        );
        write(program, &[(LINKER_LANGUAGE, created)])?;
        return Ok(true);
    }
    let mut merged = Vec::new();
    for (language, bytes) in manifests {
        let text = String::from_utf8(bytes).context("its manifest is not UTF-8")?;
        if text.contains("activeCodePage") {
            return Ok(false);
        }
        merged.push((language, with_code_page(&text)?));
    }
    write(program, &merged)?;
    Ok(true)
}

/// A manifest with the code page's `application` element added at the end
/// of its root. A manifest with an `application` element of its own is
/// refused, since the code page belongs in that element's
/// `windowsSettings`.
fn with_code_page(text: &str) -> Result<String> {
    let application = text.split('<').skip(1).any(|tag| {
        let name = tag
            .split(|ch: char| ch.is_whitespace() || ch == '>' || ch == '/')
            .next()
            .unwrap_or_default();
        name.rsplit(':').next() == Some("application")
    });
    ensure!(!application, "its manifest has an application element");
    let end = text
        .rfind("</assembly>")
        .context("its manifest does not end with </assembly>")?;
    Ok(format!("{}{APPLICATION}{}", &text[..end], &text[end..]))
}

/// Whether a program's file ends where its last section ends, so nothing
/// follows that a rewrite of its resources would drop.
fn sections_end_the_file(program: &Path) -> Result<bool> {
    let mut file = std::fs::File::open(program)?;
    let length = file.metadata()?.len();
    let mut head = Vec::new();
    file.by_ref().take(4096).read_to_end(&mut head)?;
    let u16_at = |at: usize| {
        head.get(at..at + 2)
            .map(|bytes| u16::from_le_bytes([bytes[0], bytes[1]]))
    };
    let u32_at = |at: usize| {
        head.get(at..at + 4)
            .map(|bytes| u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]))
    };
    let pe = u32_at(0x3c).context("it is not a program")? as usize;
    ensure!(
        head.get(pe..pe + 4) == Some(b"PE\0\0".as_slice()),
        "it is not a program"
    );
    let sections = u16_at(pe + 6).context("it is not a program")? as usize;
    let optional = u16_at(pe + 20).context("it is not a program")? as usize;
    let table = pe + 24 + optional;
    let mut end = 0u64;
    for index in 0..sections {
        let header = table + index * 40;
        let size = u32_at(header + 16).context("its section table is cut short")?;
        let start = u32_at(header + 20).context("its section table is cut short")?;
        end = end.max(u64::from(start) + u64::from(size));
    }
    Ok(end >= length)
}

fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain([0]).collect()
}

/// The program's process manifests, each with its language.
fn read(program: &Path) -> Result<Vec<(u16, Vec<u8>)>> {
    unsafe extern "system" fn language(
        _: HMODULE,
        _: PCWSTR,
        _: PCWSTR,
        language: u16,
        found: isize,
    ) -> BOOL {
        (*(found as *mut Vec<u16>)).push(language);
        1
    }
    let module = unsafe {
        LoadLibraryExW(
            wide(program).as_ptr(),
            std::ptr::null_mut(),
            LOAD_LIBRARY_AS_DATAFILE | LOAD_LIBRARY_AS_IMAGE_RESOURCE,
        )
    };
    if module.is_null() {
        return Err(std::io::Error::last_os_error()).context("it could not be read");
    }
    let mut languages: Vec<u16> = Vec::new();
    // A program with no manifest answers that the type or the name is not
    // found, and is read as one with none.
    unsafe {
        EnumResourceLanguagesW(
            module,
            RT_MANIFEST,
            PROCESS_MANIFEST,
            Some(language),
            &mut languages as *mut Vec<u16> as isize,
        )
    };
    let manifests = languages
        .into_iter()
        .map(|language| unsafe {
            let found = FindResourceExW(module, RT_MANIFEST, PROCESS_MANIFEST, language);
            if found.is_null() {
                bail!("its manifest could not be found again");
            }
            let size = SizeofResource(module, found) as usize;
            let data = LockResource(LoadResource(module, found)) as *const u8;
            if data.is_null() {
                bail!("its manifest could not be loaded");
            }
            Ok((language, std::slice::from_raw_parts(data, size).to_vec()))
        })
        .collect();
    unsafe { FreeLibrary(module) };
    manifests
}

fn write(program: &Path, manifests: &[(u16, String)]) -> Result<()> {
    let update = unsafe { BeginUpdateResourceW(wide(program).as_ptr(), 0) };
    if update.is_null() {
        return Err(std::io::Error::last_os_error()).context("it could not be opened to write");
    }
    for (language, text) in manifests {
        let written = unsafe {
            UpdateResourceW(
                update,
                RT_MANIFEST,
                PROCESS_MANIFEST,
                *language,
                text.as_ptr().cast(),
                text.len() as u32,
            )
        };
        if written == 0 {
            let error = std::io::Error::last_os_error();
            unsafe { EndUpdateResourceW(update, 1) };
            return Err(error).context("its manifest could not be replaced");
        }
    }
    if unsafe { EndUpdateResourceW(update, 0) } == 0 {
        return Err(std::io::Error::last_os_error()).context("it could not be written");
    }
    Ok(())
}

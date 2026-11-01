//! Requests to the internet: through the proxy the person set, with every
//! certificate chain checked by Windows, and with timeouts that end a
//! stalled connection. A download resumes where an earlier one was cut.
//! Requests to this computer's own Server go straight to it.

use std::fs::OpenOptions;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use rustls::ClientConfig;
use rustls_platform_verifier::BuilderVerifierExt;
use windows_sys::core::PWSTR;
use windows_sys::Win32::Foundation::GlobalFree;
use windows_sys::Win32::Networking::WinHttp::{
    WinHttpCloseHandle, WinHttpGetIEProxyConfigForCurrentUser, WinHttpGetProxyForUrl, WinHttpOpen,
    WINHTTP_ACCESS_TYPE_NAMED_PROXY, WINHTTP_ACCESS_TYPE_NO_PROXY, WINHTTP_AUTOPROXY_AUTO_DETECT,
    WINHTTP_AUTOPROXY_CONFIG_URL, WINHTTP_AUTOPROXY_OPTIONS, WINHTTP_AUTO_DETECT_TYPE_DHCP,
    WINHTTP_AUTO_DETECT_TYPE_DNS_A, WINHTTP_CURRENT_USER_IE_PROXY_CONFIG, WINHTTP_PROXY_INFO,
};

/// The time a connection may take to open, and the time a read may wait
/// for its next bytes.
const CONNECT: Duration = Duration::from_secs(30);
const READ: Duration = Duration::from_secs(30);

/// Windows checks each certificate chain against its own store, so a root
/// that an antivirus program or a company added there is trusted, and a
/// root Windows has not fetched yet is fetched as a browser would.
fn tls() -> Result<Arc<ClientConfig>, String> {
    static CONFIG: OnceLock<Result<Arc<ClientConfig>, String>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
                .with_safe_default_protocol_versions()
                .and_then(|b| b.with_platform_verifier())
                .map(|b| Arc::new(b.with_no_client_auth()))
                .map_err(|e| e.to_string())
        })
        .clone()
}

/// The proxy a request to the URL goes through: the environment's, where
/// the person set one, else the one Windows' proxy setting names for it,
/// its proxy script or its detected one included. A request to this
/// computer goes through none.
fn proxy_for(url: &str) -> Option<ureq::Proxy> {
    let parsed = url::Url::parse(url).ok()?;
    let loopback = match parsed.host()? {
        url::Host::Domain(name) => name.eq_ignore_ascii_case("localhost"),
        url::Host::Ipv4(ip) => ip.is_loopback(),
        url::Host::Ipv6(ip) => ip.is_loopback(),
    };
    if loopback {
        return None;
    }
    let server = variable(parsed.scheme()).or_else(|| windows_proxy(url, parsed.scheme()))?;
    ureq::Proxy::new(server).ok()
}

/// Whether the person set an internet proxy, in the environment or in
/// Windows' proxy setting.
pub fn proxy_set() -> bool {
    variable("https").is_some()
        || variable("http").is_some()
        || setting().is_some_and(|s| s.script.is_some() || s.proxy.is_some())
}

fn variable(scheme: &str) -> Option<String> {
    let names: &[&str] = if scheme == "https" {
        &["HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy"]
    } else {
        &["HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]
    };
    names.iter().find_map(|name| {
        std::env::var(name)
            .ok()
            .map(|v| v.trim().to_owned())
            .filter(|v| !v.is_empty())
    })
}

struct Setting {
    detect: bool,
    script: Option<String>,
    proxy: Option<String>,
}

/// Takes a string WinHTTP allocated, and frees it.
unsafe fn take(text: PWSTR) -> Option<String> {
    if text.is_null() {
        return None;
    }
    let length = (0..).take_while(|&i| *text.add(i) != 0).count();
    let owned = String::from_utf16_lossy(std::slice::from_raw_parts(text, length));
    GlobalFree(text.cast());
    Some(owned).filter(|t| !t.trim().is_empty())
}

fn setting() -> Option<Setting> {
    unsafe {
        let mut config: WINHTTP_CURRENT_USER_IE_PROXY_CONFIG = std::mem::zeroed();
        if WinHttpGetIEProxyConfigForCurrentUser(&mut config) == 0 {
            return None;
        }
        take(config.lpszProxyBypass);
        Some(Setting {
            detect: config.fAutoDetect != 0,
            script: take(config.lpszAutoConfigUrl),
            proxy: take(config.lpszProxy),
        })
    }
}

/// The proxy Windows' setting names for the URL: the answer of its proxy
/// script or of the one it detects on the network, where it has one, else
/// its own proxy.
fn windows_proxy(url: &str, scheme: &str) -> Option<String> {
    let setting = setting()?;
    let found = if setting.detect || setting.script.is_some() {
        unsafe { proxy_script(url, setting.detect, setting.script.as_deref()) }
    } else {
        None
    };
    let list = match found {
        Some(answer) => answer?,
        None => setting.proxy?,
    };
    first(&list, scheme)
}

/// What a proxy script answers for the URL: a proxy list, or nothing for
/// a direct connection. None where no script was found or ran.
unsafe fn proxy_script(url: &str, detect: bool, script: Option<&str>) -> Option<Option<String>> {
    let wide = |text: &str| text.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let session = WinHttpOpen(
        wide("Hearthscale Setup").as_ptr(),
        WINHTTP_ACCESS_TYPE_NO_PROXY,
        std::ptr::null(),
        std::ptr::null(),
        0,
    );
    if session.is_null() {
        return None;
    }
    let script = script.map(wide);
    let mut options: WINHTTP_AUTOPROXY_OPTIONS = std::mem::zeroed();
    if detect {
        options.dwFlags |= WINHTTP_AUTOPROXY_AUTO_DETECT;
        options.dwAutoDetectFlags = WINHTTP_AUTO_DETECT_TYPE_DHCP | WINHTTP_AUTO_DETECT_TYPE_DNS_A;
    }
    if let Some(script) = &script {
        options.dwFlags |= WINHTTP_AUTOPROXY_CONFIG_URL;
        options.lpszAutoConfigUrl = script.as_ptr();
    }
    options.fAutoLogonIfChallenged = 1;
    let mut info: WINHTTP_PROXY_INFO = std::mem::zeroed();
    let found = WinHttpGetProxyForUrl(session, wide(url).as_ptr(), &mut options, &mut info) != 0;
    WinHttpCloseHandle(session);
    let list = take(info.lpszProxy);
    take(info.lpszProxyBypass);
    found.then(|| list.filter(|_| info.dwAccessType == WINHTTP_ACCESS_TYPE_NAMED_PROXY))
}

/// The first proxy of a Windows proxy list for the scheme. Entries are
/// split by `;` or white space, and read `host:port` for every scheme or
/// `scheme=host:port` for one.
fn first(list: &str, scheme: &str) -> Option<String> {
    list.split(|c: char| c == ';' || c.is_whitespace())
        .filter(|entry| !entry.is_empty())
        .find_map(|entry| match entry.split_once('=') {
            Some((key, server)) => key.eq_ignore_ascii_case(scheme).then(|| server.to_owned()),
            None => Some(entry.to_owned()),
        })
}

fn agent(url: &str) -> Result<ureq::Agent, String> {
    let mut builder = ureq::AgentBuilder::new()
        .tls_config(tls()?)
        .timeout_connect(CONNECT)
        .timeout_read(READ);
    if let Some(proxy) = proxy_for(url) {
        builder = builder.proxy(proxy);
    }
    Ok(builder.build())
}

pub fn get(url: &str) -> Result<ureq::Request, String> {
    Ok(agent(url)?.get(url))
}

pub fn post(url: &str) -> Result<ureq::Request, String> {
    Ok(agent(url)?.post(url))
}

/// The file a download writes until it is whole.
fn part_of(file: &Path) -> PathBuf {
    let mut name = file.as_os_str().to_owned();
    name.push(".part");
    PathBuf::from(name)
}

/// Downloads the URL into `file`, calling `progress` with the bytes
/// received and the whole size as they grow; the size is 0 where the
/// server names none. The bytes land in `<file>.part`, which becomes
/// `file` once whole: a download cut short resumes from the part with a
/// range request, and starts again where the server does not take one.
pub fn download(url: &str, file: &Path, mut progress: impl FnMut(u64, u64)) -> Result<(), String> {
    let part = part_of(file);
    let mut from = std::fs::metadata(&part).map_or(0, |m| m.len());
    // A compressed answer has no byte ranges of the file itself.
    let mut request = get(url)?.set("Accept-Encoding", "identity");
    if from > 0 {
        request = request.set("Range", &format!("bytes={from}-"));
    }
    let response = match request.call() {
        Ok(response) => response,
        // The part is the whole file, or longer than the file is now.
        Err(ureq::Error::Status(416, _)) => {
            std::fs::remove_file(&part).map_err(|e| e.to_string())?;
            return download(url, file, progress);
        }
        Err(e) => return Err(e.to_string()),
    };
    if response.status() == 206 {
        let start = response
            .header("Content-Range")
            .and_then(|range| range.strip_prefix("bytes "))
            .and_then(|range| range.split('-').next())
            .and_then(|start| start.parse::<u64>().ok());
        if start != Some(from) {
            std::fs::remove_file(&part).map_err(|e| e.to_string())?;
            return download(url, file, progress);
        }
    } else {
        from = 0;
    }
    let length: u64 = response
        .header("Content-Length")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    let total = if length > 0 { from + length } else { 0 };
    let mut sink = OpenOptions::new()
        .create(true)
        .write(true)
        .append(from > 0)
        .truncate(from == 0)
        .open(&part)
        .map_err(|e| format!("{} cannot be written. {e}", part.display()))?;
    let mut source = response.into_reader();
    let mut buffer = vec![0u8; 128 * 1024];
    let mut received = from;
    let mut shown = 0u64;
    progress(received, total);
    loop {
        let read = source.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        sink.write_all(&buffer[..read])
            .map_err(|e| format!("{} cannot be written. {e}", part.display()))?;
        received += read as u64;
        // One call per whole percent, or per megabyte where the size is
        // unknown: a progress line is not a message storm.
        let step = (received * 100)
            .checked_div(total)
            .unwrap_or(received >> 20);
        if step > shown {
            shown = step;
            progress(received, total);
        }
    }
    if total > 0 && received != total {
        return Err(format!(
            "the connection closed after {received} of {total} bytes"
        ));
    }
    drop(sink);
    std::fs::rename(&part, file).map_err(|e| format!("{} cannot be written. {e}", file.display()))
}

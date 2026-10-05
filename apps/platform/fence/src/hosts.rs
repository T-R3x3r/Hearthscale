//! The host rules the relay and the fence's proxy share: an allowlist
//! entry is `host[:port]` or `*.domain[:port]`, and a name is dialled only
//! at an address it resolved to when it was checked. A name that resolves
//! to a loopback, link-local or private address is refused unless the
//! allowlist names that host itself, which is its own consent fact.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

/// A URL's host without the brackets of an IPv6 address.
pub fn bare(hostname: &str) -> &str {
    hostname
        .strip_prefix('[')
        .and_then(|h| h.strip_suffix(']'))
        .unwrap_or(hostname)
}

/// An address, an IPv4 address written as IPv6 in its IPv4 form.
fn plain(address: IpAddr) -> IpAddr {
    match address {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map_or(address, IpAddr::V4),
        v4 => v4,
    }
}

fn in_v4(address: Ipv4Addr, net: [u8; 4], prefix: u32) -> bool {
    let mask = u32::MAX.checked_shl(32 - prefix).unwrap_or(0);
    u32::from(address) & mask == u32::from(Ipv4Addr::from(net)) & mask
}

fn in_v6(address: Ipv6Addr, net: Ipv6Addr, prefix: u32) -> bool {
    let mask = u128::MAX.checked_shl(128 - prefix).unwrap_or(0);
    u128::from(address) & mask == u128::from(net) & mask
}

/// Whether an address reaches this computer itself: the loopback and
/// unspecified ranges. An IPv4 address written as IPv6 counts as its IPv4
/// form.
pub fn on_this_computer(address: IpAddr) -> bool {
    match plain(address) {
        IpAddr::V4(v4) => in_v4(v4, [0, 0, 0, 0], 8) || in_v4(v4, [127, 0, 0, 0], 8),
        IpAddr::V6(v6) => v6 == Ipv6Addr::UNSPECIFIED || v6 == Ipv6Addr::LOCALHOST,
    }
}

/// Whether an address is unspecified, loopback, link-local, private or
/// shared. An IPv4 address written as IPv6 matches its IPv4 range.
pub fn is_private_address(address: IpAddr) -> bool {
    match plain(address) {
        IpAddr::V4(v4) => [
            ([0, 0, 0, 0], 8),
            ([10, 0, 0, 0], 8),
            ([100, 64, 0, 0], 10),
            ([127, 0, 0, 0], 8),
            ([169, 254, 0, 0], 16),
            ([172, 16, 0, 0], 12),
            ([192, 168, 0, 0], 16),
        ]
        .iter()
        .any(|&(net, prefix)| in_v4(v4, net, prefix)),
        IpAddr::V6(v6) => {
            v6 == Ipv6Addr::UNSPECIFIED
                || v6 == Ipv6Addr::LOCALHOST
                || in_v6(v6, Ipv6Addr::new(0xfc00, 0, 0, 0, 0, 0, 0, 0), 7)
                || in_v6(v6, Ipv6Addr::new(0xfe80, 0, 0, 0, 0, 0, 0, 0), 10)
        }
    }
}

/// An entry's host, lowercased, and the port it names as written: an
/// IPv6 address stands alone or in brackets before its port.
fn split(entry: &str) -> (String, Option<&str>) {
    if entry.parse::<Ipv6Addr>().is_ok() {
        return (entry.to_lowercase(), None);
    }
    if let Some(inner) = entry.strip_prefix('[')
        && let Some((host, rest)) = inner.split_once(']')
        && !host.is_empty()
    {
        let port = rest
            .strip_prefix(':')
            .filter(|p| p.bytes().all(|b| b.is_ascii_digit()));
        if rest.is_empty() || port.is_some_and(|p| !p.is_empty()) {
            return (host.to_lowercase(), port);
        }
    }
    match entry.rfind(':') {
        None => (entry.to_lowercase(), None),
        Some(at) => (entry[..at].to_lowercase(), Some(&entry[at + 1..])),
    }
}

/// Whether one allowlist entry covers a host and port. A port that is no
/// number covers none.
fn covers(entry: &str, host: &str, port: u16) -> bool {
    let (e, entry_port) = split(entry);
    if let Some(text) = entry_port
        && text.parse::<u16>().ok() != Some(port)
    {
        return false;
    }
    let h = host.to_lowercase();
    match e.strip_prefix('*') {
        Some(suffix) if suffix.starts_with('.') => h.ends_with(suffix) && h.len() > suffix.len(),
        _ => h == e,
    }
}

/// Whether an allowlist lets a host and port through.
pub fn allows(allow: &[String], host: &str, port: u16) -> bool {
    allow.iter().any(|entry| covers(entry, host, port))
}

/// Whether the allowlist names the host literally, port aside.
fn named(host: &str, allow: &[String]) -> bool {
    let h = host.to_lowercase();
    allow.iter().any(|entry| split(entry).0 == h)
}

/// Every address a host resolves to, in the order the system gives them,
/// or the refusal of a name that does not resolve, in words. An address
/// resolves to itself.
pub async fn lookup_host(host: &str) -> Result<Vec<IpAddr>, String> {
    let refusal = || format!("{host} does not resolve: getaddrinfo ENOTFOUND {host}");
    let found: Vec<IpAddr> = tokio::net::lookup_host((host, 0))
        .await
        .map_err(|_| refusal())?
        .map(|a| a.ip())
        .collect();
    if found.is_empty() {
        return Err(refusal());
    }
    Ok(found)
}

/// A host as the words name it: an IPv6 address in its short form, and
/// an IPv4 address written as IPv6 in its IPv4 form.
pub fn address_words(host: &str) -> String {
    match host.parse::<Ipv6Addr>() {
        Ok(v6) => plain(IpAddr::V6(v6)).to_string(),
        Err(_) => host.to_string(),
    }
}

/// A host and a port as the words name them, an IPv6 address in
/// brackets.
pub fn host_port(host: &str, port: u16) -> String {
    let name = address_words(host);
    if name.parse::<Ipv6Addr>().is_ok() {
        format!("[{name}]:{port}")
    } else {
        format!("{name}:{port}")
    }
}

/// The refusal of a host that resolves to a loopback, link-local or
/// private address the allowlist does not name, in words; none when it
/// may be reached.
pub fn private_refusal(host: &str, found: &[IpAddr], allow: &[String]) -> Option<String> {
    (found.iter().any(|&a| is_private_address(a)) && !named(host, allow))
        .then(|| format!("{host} resolves to a private address, which may not be reached"))
}

/// The address a host is dialled at, or the refusal in words: a name that
/// does not resolve, or one that lands on a private address the allowlist
/// does not name.
pub async fn resolve_allowed(host: &str, allow: &[String]) -> Result<IpAddr, String> {
    let found = lookup_host(host).await?;
    match private_refusal(host, &found, allow) {
        Some(refusal) => Err(refusal),
        None => Ok(found[0]),
    }
}

//! Addresses as the words name them.

use std::net::{IpAddr, Ipv6Addr};

/// An address, an IPv4 address written as IPv6 in its IPv4 form.
pub fn plain(address: IpAddr) -> IpAddr {
    match address {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map_or(address, IpAddr::V4),
        v4 => v4,
    }
}

/// A host as the words name it: an IPv6 address in its short form, and an
/// IPv4 address written as IPv6 in its IPv4 form.
pub fn address_words(host: &str) -> String {
    match host.parse::<Ipv6Addr>() {
        Ok(v6) => plain(IpAddr::V6(v6)).to_string(),
        Err(_) => host.to_string(),
    }
}

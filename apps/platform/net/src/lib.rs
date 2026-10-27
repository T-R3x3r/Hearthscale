//! The connections the platform makes: the HTTP client, over TCP or over
//! one iroh connection, and the iroh dialer that reaches a peer by its
//! endpoint id.

pub mod dial;
pub mod http;

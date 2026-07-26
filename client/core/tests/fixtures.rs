//! The Rust half of the cross-language protocol contract.
//!
//! `packages/protocol/test/fixtures.test.ts` asserts every file in
//! `packages/protocol/fixtures/` still satisfies the Zod schemas. This asserts
//! the same files survive a serde round trip through the structs in
//! [`hearth_core::protocol`]. Between them, a schema change that Rust has not
//! mirrored cannot reach `main` green.
//!
//! Round-tripping — not merely deserialising — is what makes this worth
//! having: a field Rust forgot to declare would deserialise fine (unknown
//! fields are ignored by design) and only show up as a hole in the re-encoded
//! output. Comparing the two JSON values catches it.

use std::fs;
use std::path::PathBuf;

use hearth_core::catalog::Catalog;
use hearth_core::protocol::{
    parse_message, PairInitResponse, PairPollResponse, ParseErrorCode, MESSAGE_TYPES,
};
use serde_json::Value;

fn fixture_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/protocol/fixtures")
}

struct Fixture {
    name: String,
    kind: String,
    value: Value,
}

fn load_fixtures() -> Vec<Fixture> {
    let dir = fixture_dir();
    let mut entries: Vec<_> = fs::read_dir(&dir)
        .unwrap_or_else(|err| panic!("cannot read {}: {err}", dir.display()))
        .map(|entry| entry.expect("readable dir entry").path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
        .collect();
    entries.sort();

    assert!(!entries.is_empty(), "no fixtures found in {}", dir.display());

    entries
        .into_iter()
        .map(|path| {
            let text = fs::read_to_string(&path).expect("fixture is readable");
            let parsed: Value = serde_json::from_str(&text)
                .unwrap_or_else(|err| panic!("{} is not valid JSON: {err}", path.display()));
            Fixture {
                name: path.file_stem().expect("named file").to_string_lossy().into_owned(),
                kind: parsed["kind"].as_str().expect("fixture has a kind").to_owned(),
                value: parsed["value"].clone(),
            }
        })
        .collect()
}

/// JSON objects are unordered, and the two implementations emit their keys in
/// different orders (declaration order on each side). Compare parsed values.
fn assert_round_trips(name: &str, original: &Value, reencoded: &Value) {
    assert_eq!(
        original, reencoded,
        "{name} did not survive the round trip\n  from TypeScript: {original:#}\n  back from Rust:  {reencoded:#}"
    );
}

#[test]
fn every_fixture_round_trips() {
    for fixture in load_fixtures() {
        let name = &fixture.name;
        let reencoded = match fixture.kind.as_str() {
            "message" => {
                let text = serde_json::to_string(&fixture.value).expect("re-serialisable");
                let message = parse_message(&text)
                    .unwrap_or_else(|err| panic!("{name} failed to parse: {err}"));
                serde_json::from_str(&message.to_json()).expect("output is valid JSON")
            }
            "pair-init" => {
                let parsed: PairInitResponse = serde_json::from_value(fixture.value.clone())
                    .unwrap_or_else(|err| panic!("{name} failed to parse: {err}"));
                serde_json::to_value(&parsed).expect("re-serialisable")
            }
            "pair-poll" => {
                let parsed: PairPollResponse = serde_json::from_value(fixture.value.clone())
                    .unwrap_or_else(|err| panic!("{name} failed to parse: {err}"));
                serde_json::to_value(&parsed).expect("re-serialisable")
            }
            // The catalog is not a wire message, but it crosses the same
            // TypeScript/Rust boundary and gets the same guarantee: the shape
            // the API serves is the shape the client parses.
            "catalog" => {
                let parsed: Catalog = serde_json::from_value(fixture.value.clone())
                    .unwrap_or_else(|err| panic!("{name} failed to parse: {err}"));
                parsed
                    .validate(name)
                    .unwrap_or_else(|err| panic!("{name} is not a usable catalog: {err}"));
                serde_json::to_value(&parsed).expect("re-serialisable")
            }
            other => panic!("{name} has unknown fixture kind {other:?}"),
        };

        assert_round_trips(name, &fixture.value, &reencoded);
    }
}

#[test]
fn fixtures_cover_every_message_type() {
    let covered: Vec<String> = load_fixtures()
        .iter()
        .filter(|f| f.kind == "message")
        .filter_map(|f| f.value["type"].as_str().map(str::to_owned))
        .collect();

    for expected in MESSAGE_TYPES {
        assert!(
            covered.iter().any(|seen| seen == expected),
            "no fixture covers {expected} — regenerate with UPDATE_FIXTURES=1"
        );
    }
}

/// The Rust registry and the TypeScript one must list the same types. Without
/// this, Rust could quietly treat a real message type as unknown.
#[test]
fn message_type_registry_matches_typescript() {
    let messages_ts = fixture_dir().join("../src/messages.ts");
    let source = fs::read_to_string(&messages_ts)
        .unwrap_or_else(|err| panic!("cannot read {}: {err}", messages_ts.display()));

    let registry = source
        .split_once("export const payloadSchemas = {")
        .expect("payloadSchemas registry is present")
        .1
        .split_once("} as const;")
        .expect("registry is terminated")
        .0;

    let declared: Vec<&str> = registry
        .lines()
        .filter_map(|line| line.trim().strip_prefix('\''))
        .filter_map(|line| line.split('\'').next())
        .collect();

    assert_eq!(
        declared,
        MESSAGE_TYPES.to_vec(),
        "MESSAGE_TYPES has drifted from packages/protocol/src/messages.ts"
    );
}

#[test]
fn rejects_bad_input_without_panicking() {
    // Conformance rule 1. Each of these must come back typed, not blow up.
    let cases: [(&str, ParseErrorCode); 6] = [
        ("", ParseErrorCode::MalformedMessage),
        ("not json at all", ParseErrorCode::MalformedMessage),
        ("[1, 2, 3]", ParseErrorCode::MalformedMessage),
        (
            r#"{"v":2,"type":"device.heartbeat","id":"11111111-1111-4111-8111-111111111111","payload":{"activeRequests":0}}"#,
            ParseErrorCode::UnsupportedVersion,
        ),
        (
            r#"{"v":1,"type":"device.teleport","id":"11111111-1111-4111-8111-111111111111","payload":{}}"#,
            ParseErrorCode::UnknownMessageType,
        ),
        (
            r#"{"v":1,"type":"device.heartbeat","id":"11111111-1111-4111-8111-111111111111","payload":{"activeRequests":-1}}"#,
            ParseErrorCode::MalformedMessage,
        ),
    ];

    for (input, expected) in cases {
        let error = parse_message(input).expect_err("should not parse");
        assert_eq!(error.code, expected, "wrong code for input {input:?}");
    }
}

/// Rule 4: a newer peer may add payload fields; an older client ignores them.
#[test]
fn ignores_unknown_payload_fields() {
    let input = r#"{
        "v": 1,
        "type": "inference.chunk",
        "id": "11111111-1111-4111-8111-111111111111",
        "payload": { "requestId": "0f8a1c2d-3e4b-4a5c-9d6e-7f8a9b0c1d2e", "delta": "hi", "tokenIndex": 7 }
    }"#;

    let message = parse_message(input).expect("parses despite the unknown field");
    assert_eq!(message.type_name(), "inference.chunk");
}

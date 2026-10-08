//! The helpers the agent harness and the platform share: path
//! containment, atomic writes, short ids, JavaScript's own words and
//! orders for the files and answers the platform writes, and JSON Schema
//! checks worded as the checks of `packages/contract` word them.

pub mod addresses;
pub mod edit_match;
pub mod files;
pub mod ids;
pub mod js;
pub mod kinds;
pub mod paths;
pub mod schema_text;
pub mod schemas;
pub mod walk;

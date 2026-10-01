//! The parts of the app manifest the session log carries.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// A transcript mark an app's manifest names for a tool.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum ChatIconRole {
    Back,
    Brain,
    Camera,
    Check,
    ChevronDown,
    Alert,
    Clock,
    Code,
    Eye,
    Globe,
    Hammer,
    Image,
    Keyboard,
    Click,
    Scroll,
    Search,
    Pen,
    Terminal,
    X,
    Compact,
    Agent,
    Lightbulb,
    Music,
    Speech,
    Transcript,
    Connector,
    Question,
    View,
}

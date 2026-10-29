//! The kinds of file Hearthscale names by extension, as the client names
//! them in `@hearthscale/contract/file-kinds`: the media type a file is
//! served and uploaded under.

const KINDS: &[(&str, &str)] = &[
    (".pdf", "application/pdf"),
    (".png", "image/png"),
    (".jpg", "image/jpeg"),
    (".jpeg", "image/jpeg"),
    (".gif", "image/gif"),
    (".webp", "image/webp"),
    (".bmp", "image/bmp"),
    (".avif", "image/avif"),
    (".ico", "image/x-icon"),
    (".svg", "image/svg+xml"),
    (".wav", "audio/wav"),
    (".mp3", "audio/mpeg"),
    (".ogg", "audio/ogg"),
    (".oga", "audio/ogg"),
    (".flac", "audio/flac"),
    (".m4a", "audio/mp4"),
    (".aac", "audio/aac"),
    (".mp4", "video/mp4"),
    (".m4v", "video/mp4"),
    (".webm", "video/webm"),
    (".mov", "video/quicktime"),
    (".ogv", "video/ogg"),
    (".md", "text/markdown"),
    (".markdown", "text/markdown"),
    (".txt", "text/plain"),
    (".log", "text/plain"),
    (".csv", "text/csv"),
    (".json", "application/json"),
    (".html", "text/html"),
    (".htm", "text/html"),
    (".js", "text/javascript"),
    (".mjs", "text/javascript"),
    (".css", "text/css"),
    (".woff2", "font/woff2"),
    (".rtf", "application/rtf"),
    (
        ".docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
    (
        ".xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ),
    (
        ".pptx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ),
    (".odt", "application/vnd.oasis.opendocument.text"),
    (".ods", "application/vnd.oasis.opendocument.spreadsheet"),
    (".odp", "application/vnd.oasis.opendocument.presentation"),
    (".doc", "application/msword"),
    (".xls", "application/vnd.ms-excel"),
    (".ppt", "application/vnd.ms-powerpoint"),
    (".zip", "application/zip"),
    (".7z", "application/x-7z-compressed"),
    (".tar", "application/x-tar"),
    (".gz", "application/gzip"),
    (".rar", "application/vnd.rar"),
    (".py", "text/plain"),
    (".rs", "text/plain"),
    (".ts", "text/plain"),
    (".tsx", "text/plain"),
    (".jsx", "text/plain"),
    (".c", "text/plain"),
    (".h", "text/plain"),
    (".cpp", "text/plain"),
    (".hpp", "text/plain"),
    (".cs", "text/plain"),
    (".java", "text/plain"),
    (".kt", "text/plain"),
    (".go", "text/plain"),
    (".rb", "text/plain"),
    (".php", "text/plain"),
    (".swift", "text/plain"),
    (".sh", "text/plain"),
    (".ps1", "text/plain"),
    (".toml", "text/plain"),
    (".yaml", "text/plain"),
    (".yml", "text/plain"),
    (".xml", "text/plain"),
    (".ini", "text/plain"),
    (".sql", "text/plain"),
];

/// The lowercase extension of a name or a path, with its dot; empty for a
/// name without one or one that starts with its only dot.
pub fn extension_of(name: &str) -> String {
    let dot = name.rfind('.');
    let slash = name.rfind(['/', '\\']);
    match (dot, slash) {
        (Some(dot), Some(slash)) if dot > slash + 1 => name[dot..].to_lowercase(),
        (Some(dot), None) if dot > 0 => name[dot..].to_lowercase(),
        _ => String::new(),
    }
}

/// The media type of a file by its name or its path.
pub fn media_type_of(name: &str) -> &'static str {
    let extension = extension_of(name);
    KINDS
        .iter()
        .find(|(e, _)| *e == extension)
        .map_or("application/octet-stream", |(_, t)| t)
}

/// The kind of a file a view surface's `opens` names: the extension of
/// its name, else the first extension of its media type, its parameters
/// dropped; empty with neither. The client reads a kind by the same rule.
pub fn kind_of(name: &str, media_type: &str) -> String {
    let named = extension_of(name);
    if !named.is_empty() {
        return named;
    }
    extension_for(media_type)
        .map(String::from)
        .unwrap_or_default()
}

/// The first extension the kinds name for a media type, with its dot;
/// none for a type they do not name.
fn extension_for(media_type: &str) -> Option<&'static str> {
    let bare = media_type.split(';').next().unwrap_or_default().trim();
    KINDS
        .iter()
        .find(|(_, t)| t.eq_ignore_ascii_case(bare))
        .map(|(e, _)| *e)
}

/// The picture formats a vision model reads. Any other attachment, a BMP
/// included, is a file the model opens with the read tool.
pub fn is_image(media_type: &str) -> bool {
    matches!(
        media_type,
        "image/png" | "image/jpeg" | "image/gif" | "image/webp"
    )
}

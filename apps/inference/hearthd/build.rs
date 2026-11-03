fn main() {
    updater();
    windows_resources();
}

/// The release's signing key and update manifest, kept once, in the window
/// app's updater configuration.
fn updater() {
    let path = "../shell/tauri.conf.json";
    println!("cargo:rerun-if-changed={path}");
    let config: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(path).expect("the shell's tauri.conf.json reads"),
    )
    .expect("the shell's tauri.conf.json parses");
    let updater = &config["plugins"]["updater"];
    let key = updater["pubkey"]
        .as_str()
        .expect("the updater names a pubkey");
    let manifest = updater["endpoints"][0]
        .as_str()
        .expect("the updater names an endpoint");
    println!("cargo:rustc-env=HEARTHSCALE_UPDATE_KEY={key}");
    println!("cargo:rustc-env=HEARTHSCALE_UPDATE_MANIFEST={manifest}");
}

fn windows_resources() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    println!("cargo:rerun-if-changed=icon.ico");
    let mut resource = tauri_winres::WindowsResource::new();
    resource
        .set_icon("icon.ico")
        .set("ProductName", "Hearthscale Server")
        .set("FileDescription", "Hearthscale Server")
        .set("CompanyName", "Hearthscale");
    resource.compile().expect("the Windows resources compile");
}

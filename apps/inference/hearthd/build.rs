//! Embeds, on Windows, the icon and the version information Windows shows
//! for this executable: in the file's properties, and in the firewall
//! dialog the iroh endpoint's socket raises.
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    println!("cargo:rerun-if-changed=icon.ico");
    let mut resource = tauri_winres::WindowsResource::new();
    resource
        .set_icon("icon.ico")
        .set("ProductName", "Hearthscale Server")
        .set("FileDescription", "Hearthscale inference engine")
        .set("CompanyName", "Hearthscale");
    resource.compile().expect("the Windows resources compile");
}

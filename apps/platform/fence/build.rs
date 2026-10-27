//! Embeds, on Windows, the icon and the version information Windows shows
//! for the `srt-win` helper: in the prompt for administrator rights that
//! its sandbox set-up and removal raise, and in the file's properties.

use std::env;

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        println!("cargo:rerun-if-changed=../icon.ico");
        let mut resource = tauri_winres::WindowsResource::new();
        resource
            .set_icon("../icon.ico")
            .set("ProductName", "Hearthscale")
            .set("FileDescription", "Hearthscale sandbox")
            .set("CompanyName", "Hearthscale");
        resource
            .compile_for(&["srt-win"])
            .expect("the Windows resources compile");
    }
}

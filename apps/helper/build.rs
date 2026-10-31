//! An N or KN edition of Windows without its Media Feature Pack has no
//! Media Foundation. The helper binds its libraries at their first call
//! instead of at its start, so it starts on every edition and only the
//! camera's watch is refused where they are missing.

fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        println!("cargo:rustc-link-arg-bins=/DELAYLOAD:mfplat.dll");
        println!("cargo:rustc-link-arg-bins=/DELAYLOAD:mfsensorgroup.dll");
        println!("cargo:rustc-link-lib=delayimp");
    }
}

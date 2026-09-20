# Hearthscale installer

The Windows bootstrapper reads the release manifest, verifies and installs its
package, then uses the installed Server to survey hardware and download the
selected models and runtime. The `server` feature selects the Server product;
`preview` rehearses the screens without installing a package.

`ui/` is the React interface on `@hearthscale/ui`. Model offer and download
events carry the Server catalogue's resolved publisher identity; artwork uses
the shared `ModelAvatar`, never a model-name or architecture guess. These event
shapes are mirrored in `src/setup.rs` and `ui/src/App.tsx`.

Build the UI before the native executable. This is a separate Cargo workspace:
set `CARGO_TARGET_DIR` to `$LOCALAPPDATA/hearthscale-installer-target` to keep
build outputs outside Dropbox. Changes to the offer also need to compile with
`--features preview`, which supplies the rehearsal data in `src/main.rs`.

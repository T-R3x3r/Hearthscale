# Hearthscale installer

The Windows bootstrapper reads the release manifest, verifies and installs its
package, makes sure Microsoft's Visual C++ runtime is whole, then uses the
installed Server to survey hardware and download the selected models and
runtime. The `server` feature selects the Server product; `preview` rehearses
the screens without installing a package.

The offer comes once the text engine runs and the Server's recommendations
are in; the other runtimes download behind it, and Setup waits for them after
the models, before it hands over. The recommendations take no time limit:
the Server's question and its checks end by their own.

The offer shows the Server's models folder and its drive's free space. A
person may choose another folder before the first download, and the chosen
models must fit that drive. A folder other than the Server's is posted to
`POST /local/models/folder` as picked before the pack and any pull, and
the set-up waits while the Server moves the models already on disk there
(a kept data root may hold some); the Server, not the picker, puts them in
a `Hearthscale models` folder inside a folder that holds files. Its
refusal or a failed move ends the run. The
rehearsal rehearses a move when another folder is chosen.

`ui/` is the React interface on `@hearthscale/ui`. Model offer and download
events carry the Server catalogue's resolved publisher identity; artwork uses
the shared `ModelAvatar`, never a model-name or architecture guess. These event
shapes are mirrored in `src/setup.rs` and `ui/src/App.tsx`, and
`src/setup.rs` mirrors the Server's `/local/models/folder` answer by hand.
Before accepting the selection, Setup asks `/local/models/folder/check`
to check space for relocation, the selected downloads and the engine pack.
A refusal leaves the offer open so the person can change it.

Every internet request goes through `src/net.rs`: Windows verifies each
certificate chain (antivirus programs and companies add their own roots), the
proxy comes from the environment or from Windows' setting as WinHTTP reads
it, proxy script and detection included, and a cut download resumes from its
`.part` file. Requests to the Server on 127.0.0.1 never take a proxy. A
Microsoft program Setup runs (WebView2's bootstrapper, the Visual C++
redistributable) is held open from its signature check until it starts
(`src/signature.rs`).

`src/report.rs` builds the body of the api's `POST /api/install-reports`; a
change to its shape changes the api's route in the same commit.

Build the UI before the native executable. This is a separate Cargo workspace
with its own `target/`. Changes to the offer also need to compile with
`--features preview`, which supplies the rehearsal data in `src/main.rs`.

Traps:

- `tauri-plugin-single-instance` 2.5 needs tauri 2.12; the lock keeps 2.4,
  the line the Server shell uses with tauri 2.11. A plain `cargo update`
  moves tauri with it.
- A program started from a sandboxed agent shell sees a mirrored file system,
  so the folder check finds `C:\Program Files` writable there. Run the preview
  from a native shell to see real permissions.

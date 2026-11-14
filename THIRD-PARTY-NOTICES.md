# Third-party notices

Hearthscale ships the following third-party programs and libraries. Each is
used under the licence named beside it; the full text of each licence travels
with that component's own source distribution. Where this repository carries
material from another project, the last section holds that project's notice in
full.

## Programs in this install

| Component                                                                                                                                                                                                        | Where                                                                                                         | Licence                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Electron (with Chromium and Node.js)                                                                                                                                                                             | `Hearthscale.exe` and the runtime beside it                                                                   | MIT; Chromium BSD-3-Clause; Node.js MIT                                               |
| Tauri                                                                                                                                                                                                            | `Hearthscale Server.exe`, the installer                                                                       | MIT OR Apache-2.0                                                                     |
| Microsoft's MXC SDK                                                                                                                                                                                              | `hearthscale-fence.exe` beside the platform's bundle                                                          | MIT                                                                                   |
| Git for Windows, its MSYS2 runtime and GNU Awk                                                                                                                                                                   | `shell` beside the platform's bundle, on Windows; `shell/SOURCES.txt` names where the source of each is       | GPL-2.0, LGPL-3.0-or-later and GPL-3.0-or-later                                       |
| esbuild                                                                                                                                                                                                          | `esbuild` beside the platform, for `hearthscale pack` and `dev`                                               | MIT                                                                                   |
| CPython 3.14, as python-build-standalone builds it, and uv                                                                                                                                                       | `python` beside the platform's bundle, on Windows and Linux; `python/SOURCES.txt` names where each comes from | PSF-2.0 and the licences of its libraries; uv MIT OR Apache-2.0                       |
| NumPy, pandas, Matplotlib, Pillow, openpyxl, XlsxWriter, python-docx, python-pptx, lxml, pypdf, pdfplumber, pdfminer.six, pypdfium2, cryptography, Requests, Beautiful Soup, tabulate and the packages they need | the site-packages of `python`, each package's licence in its `.dist-info` folder                              | BSD-3-Clause, BSD-2-Clause, MIT, MIT-CMU, Apache-2.0, PSF-2.0, MPL-2.0, Zlib, CC0-1.0 |

## Programs the Server downloads on first use

The Server fetches each runtime from its publisher's own release and verifies
it against the digest in `engine-set.json`; nothing below is inside the
installer.

| Component                                                                                                                                             | Source                                                | Licence                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| llama.cpp                                                                                                                                             | `ggml-org/llama.cpp` releases                         | MIT                                                                                             |
| stable-diffusion.cpp                                                                                                                                  | `leejet/stable-diffusion.cpp` releases                | MIT                                                                                             |
| whisper.cpp                                                                                                                                           | `ggml-org/whisper.cpp` releases                       | MIT                                                                                             |
| sherpa-onnx, and its Kokoro and Piper voice packs                                                                                                     | `k2-fsa/sherpa-onnx` releases                         | Apache-2.0; voices as published                                                                 |
| NeMo-Speech.cpp                                                                                                                                       | `NVIDIA/NeMo-Speech.cpp` releases                     | Apache-2.0                                                                                      |
| transcribe.cpp                                                                                                                                        | `handy-computer/transcribe.cpp` releases              | MIT                                                                                             |
| audio.cpp                                                                                                                                             | `0xShug0/audio.cpp` releases                          | Apache-2.0                                                                                      |
| Silero VAD 6.2, the voice detector that removes silence from transcription streams                                                                    | `handy-computer/silero-vad-v6.2-gguf` on Hugging Face | MIT                                                                                             |
| uv                                                                                                                                                    | `astral-sh/uv` releases                               | MIT OR Apache-2.0                                                                               |
| CPython 3.12                                                                                                                                          | uv's managed Python                                   | PSF-2.0                                                                                         |
| PyTorch                                                                                                                                               | pytorch.org wheels                                    | BSD-3-Clause                                                                                    |
| Diffusers, Transformers, Accelerate, huggingface-hub, safetensors                                                                                     | PyPI                                                  | Apache-2.0                                                                                      |
| NumPy, SoundFile                                                                                                                                      | PyPI                                                  | BSD-3-Clause                                                                                    |
| NVIDIA CUDA runtime libraries (cudart, cuBLAS, cuBLASLt, cuFFT), in the CUDA builds of llama.cpp, stable-diffusion.cpp, audio.cpp and NeMo-Speech.cpp | each runtime's CUDA release assets                    | NVIDIA CUDA Toolkit End User License Agreement, as redistributable files under its Attachment A |

## Libraries in the client, the Server's pages and the platform's connectors

| Component                                                                                   | Licence               |
| ------------------------------------------------------------------------------------------- | --------------------- |
| @floating-ui/dom                                                                            | MIT                   |
| @ghostery/adblocker-electron, its preload, and the @ghostery and @remusao packages they use | MPL-2.0               |
| @modelcontextprotocol/sdk, @modelcontextprotocol/ext-apps                                   | MIT                   |
| @napi-rs/keyring                                                                            | MIT                   |
| @paper-design/shaders-react                                                                 | Apache-2.0            |
| @tauri-apps/api                                                                             | Apache-2.0 OR MIT     |
| @tiptap/core, @tiptap/pm, @tiptap/react, @tiptap/starter-kit                                | MIT                   |
| Ajv, ajv-formats                                                                            | MIT                   |
| @xterm/xterm, @xterm/addon-fit, @xterm/addon-web-links                                      | MIT                   |
| DOMPurify                                                                                   | MPL-2.0 OR Apache-2.0 |
| electron-updater                                                                            | MIT                   |
| fflate                                                                                      | MIT                   |
| Hono and @hono/node-server                                                                  | MIT                   |
| input-otp                                                                                   | MIT                   |
| koffi                                                                                       | MIT                   |
| Mermaid                                                                                     | MIT                   |
| ProseMirror (through @tiptap/pm)                                                            | MIT                   |
| React and React DOM                                                                         | MIT                   |
| react-markdown, remark-gfm, remark-directive, rehype-raw, rehype-sanitize, unist-util-visit | MIT                   |
| remark-parse, unified                                                                       | MIT                   |
| Shiki                                                                                       | MIT                   |
| tldts-experimental, tldts-core                                                              | MIT                   |
| undici                                                                                      | MIT                   |
| Vega, Vega-Lite, vega-interpreter                                                           | BSD-3-Clause          |
| Zod                                                                                         | MIT                   |

## Libraries in the cloud service and the site

| Component                                                             | Licence                                      |
| --------------------------------------------------------------------- | -------------------------------------------- |
| Better Auth and @better-auth/drizzle-adapter                          | MIT                                          |
| countries-and-timezones, the usage dashboard's countries by time zone | MIT                                          |
| Drizzle ORM                                                           | Apache-2.0                                   |
| Express                                                               | MIT                                          |
| MiniSearch                                                            | MIT                                          |
| node-postgres (pg)                                                    | MIT                                          |
| posthog-js, the website's analytics                                   | Apache-2.0 and MIT                           |
| world-atlas, the countries of the usage dashboard's map               | ISC; the shapes Natural Earth, public domain |
| Zod                                                                   | MIT                                          |

## Rust crates in the Server, its shell, the installer and the sandbox helper

| Crate                                                                                                                                                                                               | Licence                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| anyhow, base64, bzip2, clap, flate2, fs4, futures-util, hex, iroh, iroh-mdns-address-lookup, keyring, rand, reqwest, serde, serde_json, sha1, sha2, tar, tempfile, unicode-width, ureq, windows-sys | MIT OR Apache-2.0         |
| axum, crossterm, data-encoding, http-body-util, hyper, hyper-util, inquire, open, ratatui, rfd, tokio, tower-http, tracing, tracing-subscriber, winreg, zip                                         | MIT                       |
| arboard                                                                                                                                                                                             | MIT OR Apache-2.0         |
| tauri, tauri-plugin-single-instance                                                                                                                                                                 | Apache-2.0 OR MIT         |
| windows                                                                                                                                                                                             | MIT OR Apache-2.0         |
| rusqlite, with SQLite built in                                                                                                                                                                      | MIT; SQLite public domain |

## Rust crates in the platform, the `hearthscale` command line and the JS host

| Crate                                                                                                                                                                                                                                                                                                             | Licence                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| axum, bytes, deno_core, deno_error, esbuild_client, fancy-regex, http-body-util, hyper, hyper-util, jsonschema, junction, lopdf, portable-pty, referencing, schemars, sysinfo, tokio, tokio-util, tower-service, tree-sitter, tree-sitter-bash, zip                                                               | MIT                                                 |
| async-trait, base64, chrono, clap, futures-util, getrandom, hmac, iana-time-zone, indexmap, iroh, iroh-base, keyring, keyring-core, landlock, libc, md-5, percent-encoding, regex, reqwest, rustls-platform-verifier, serde, serde_json, serde_with, sha1, sha2, sse-stream, tokio-rustls, url, uuid, windows-sys | MIT OR Apache-2.0                                   |
| rustls, hyper-rustls                                                                                                                                                                                                                                                                                              | Apache-2.0 OR ISC OR MIT                            |
| rustix                                                                                                                                                                                                                                                                                                            | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT |
| seccompiler                                                                                                                                                                                                                                                                                                       | Apache-2.0 OR BSD-3-Clause                          |
| rmcp, gethostname                                                                                                                                                                                                                                                                                                 | Apache-2.0                                          |
| icu_collator, icu_normalizer                                                                                                                                                                                                                                                                                      | Unicode-3.0                                         |
| dunce                                                                                                                                                                                                                                                                                                             | CC0-1.0 OR MIT-0 OR Apache-2.0                      |
| notify                                                                                                                                                                                                                                                                                                            | CC0-1.0                                             |
| rusqlite, with SQLite built in                                                                                                                                                                                                                                                                                    | MIT; SQLite public domain                           |
| V8, inside `hearthscale-jshost` through deno_core's `v8` crate                                                                                                                                                                                                                                                    | BSD-3-Clause; the `v8` crate MIT                    |

## Fonts and icons

| Component                    | Licence                             |
| ---------------------------- | ----------------------------------- |
| Inter                        | SIL Open Font License 1.1           |
| JetBrains Mono               | SIL Open Font License 1.1           |
| Remix Icon                   | Apache-2.0                          |
| LobeHub icons (vendor logos) | MIT; each logo its owner's mark     |
| Simple Icons (vendor logos)  | CC0-1.0; each logo its owner's mark |

## Notices that travel with copied material

### Anthropic

`apps/platform/fence/src/linux.rs` and `apps/platform/fence/src/seatbelt.rs`
are derived from the Linux and macOS sandboxes of Anthropic's sandbox-runtime,
Copyright 2025 Anthropic, used under the Apache License 2.0, whose full text
is under Paper Shaders below, and say so in their first lines.

### T3 Tools Inc.

The coding surfaces and the chat copy work from the T3 Code monorepo: the
`RenderablePatch` shape, the `<review_comment>` prompt block, the diff comment
that rides the next prompt, the terminal contract, the right panel as an ordered
list of typed surface descriptors, the transcript's work-log derivation and
grouping, a streaming reply drawn by its finished Markdown blocks and parsed
after its last closed fence, the turn fold, the activity rows, the composer
surface, its drawers and its banner, the approval and question panels, the
command menu, the context ring, the model picker layout, the Tiptap editor with
inline chips, and the image lightbox with zoom.

```
MIT License

Copyright (c) 2026 T3 Tools Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### @xterm/xterm and its addons

The terminal panel draws with `@xterm/xterm` and loads two addons from the same
project, `@xterm/addon-fit` and `@xterm/addon-web-links`. All three carry this
notice.

```
Copyright (c) 2017-2019, The xterm.js authors (https://github.com/xtermjs/xterm.js)
Copyright (c) 2014-2016, SourceLair Private Company (https://www.sourcelair.com)
Copyright (c) 2012-2013, Christopher Jeffrey (https://github.com/chjj/)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### Tiptap

The composer's editor is built with `@tiptap/core`, `@tiptap/pm`,
`@tiptap/react` and `@tiptap/starter-kit`, with the extensions the starter kit
brings. All of them carry this notice.

```
MIT License

Copyright (c) 2025, Tiptap GmbH

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### ProseMirror

`@tiptap/pm` re-exports the ProseMirror packages: prosemirror-changeset,
-commands, -dropcursor, -gapcursor, -history, -inputrules, -keymap, -model,
-schema-list, -state, -tables, -transform and -view. prosemirror-tables carries
the second copyright line; every other package carries the first.

```
Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
Copyright (C) 2015-2016 by Marijn Haverbeke <marijnh@gmail.com> and others

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### koffi

The client's main process calls the operating system through `koffi`.

```
MIT License

Copyright (C) 2026  Niels Martignène <niels.martignene@protonmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the “Software”), to deal in
the Software without restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.
```

### Remix Icon

Every icon the client draws, and the font every app view loads, come from the
`remixicon` package pinned at 4.8.0, Copyright Remix Design, under the Apache
License 2.0, whose full text is under Paper Shaders below. Later releases ship
the Remix Icon License v1.0 instead.

### LobeHub vendor logos

`packages/ui/src/brand-svg.ts` contains logos from `@lobehub/icons-static-svg`
1.95.0. Source: https://github.com/lobehub/lobe-icons/tree/v1.95.0

MIT License

Copyright (c) 2023 LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### Simple Icons vendor logos

Other vendor logos in `brand-svg.ts` come from Simple Icons 16.30.0 (CC0 1.0).
Source: https://github.com/simple-icons/simple-icons/tree/16.30.0

### Tux

`packages/ui/brand/linux-tux.svg`, the Linux mark in `brand-svg.ts`, is Tux by
Larry Ewing, from https://commons.wikimedia.org/wiki/File:Tux.svg.

> Permission to use and/or modify this image is granted provided you
> acknowledge me lewing@isc.tamu.edu and The GIMP if someone asks.

### Windows tile

`packages/ui/brand/windows-tile.svg`, the Windows mark in `brand-svg.ts`, is
four squares in Microsoft's colours, as `@lobehub/icons-static-svg` carries
them (MIT, noticed above under LobeHub vendor logos), on a white square with an
edge one unit wide, the width of the gap between the squares.

### world-atlas

`packages/ui/src/world-paths.ts`, the map of the usage dashboard, holds the
countries of `world-atlas` 2.0.2, projected and written as paths by
`scripts/world-map.mjs`. Their shapes are Natural Earth's 1:110m Admin 0
countries, which are in the public domain (https://www.naturalearthdata.com).

> Copyright 2013-2019 Michael Bostock
>
> Permission to use, copy, modify, and/or distribute this software for any
> purpose with or without fee is hereby granted, provided that the above
> copyright notice and this permission notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
> WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
> MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY
> SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER
> RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF
> CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN
> CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

### Paper Shaders

`@paper-design/shaders-react` and `@paper-design/shaders` 0.0.80 are used under
Apache-2.0.

Paper Shaders
Copyright 2026 Paper

Powered by Paper Shaders:
https://shaders.paper.design

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

1.  Definitions.

    "License" shall mean the terms and conditions for use, reproduction,
    and distribution as defined by Sections 1 through 9 of this document.

    "Licensor" shall mean the copyright owner or entity authorized by
    the copyright owner that is granting the License.

    "Legal Entity" shall mean the union of the acting entity and all
    other entities that control, are controlled by, or are under common
    control with that entity. For the purposes of this definition,
    "control" means (i) the power, direct or indirect, to cause the
    direction or management of such entity, whether by contract or
    otherwise, or (ii) ownership of fifty percent (50%) or more of the
    outstanding shares, or (iii) beneficial ownership of such entity.

    "You" (or "Your") shall mean an individual or Legal Entity
    exercising permissions granted by this License.

    "Source" form shall mean the preferred form for making modifications,
    including but not limited to software source code, documentation
    source, and configuration files.

    "Object" form shall mean any form resulting from mechanical
    transformation or translation of a Source form, including but
    not limited to compiled object code, generated documentation,
    and conversions to other media types.

    "Work" shall mean the work of authorship, whether in Source or
    Object form, made available under the License, as indicated by a
    copyright notice that is included in or attached to the work
    (an example is provided in the Appendix below).

    "Derivative Works" shall mean any work, whether in Source or Object
    form, that is based on (or derived from) the Work and for which the
    editorial revisions, annotations, elaborations, or other modifications
    represent, as a whole, an original work of authorship. For the purposes
    of this License, Derivative Works shall not include works that remain
    separable from, or merely link (or bind by name) to the interfaces of,
    the Work and Derivative Works thereof.

    "Contribution" shall mean any work of authorship, including
    the original version of the Work and any modifications or additions
    to that Work or Derivative Works thereof, that is intentionally
    submitted to Licensor for inclusion in the Work by the copyright owner
    or by an individual or Legal Entity authorized to submit on behalf of
    the copyright owner. For the purposes of this definition, "submitted"
    means any form of electronic, verbal, or written communication sent
    to the Licensor or its representatives, including but not limited to
    communication on electronic mailing lists, source code control systems,
    and issue tracking systems that are managed by, or on behalf of, the
    Licensor for the purpose of discussing and improving the Work, but
    excluding communication that is conspicuously marked or otherwise
    designated in writing by the copyright owner as "Not a Contribution."

    "Contributor" shall mean Licensor and any individual or Legal Entity
    on behalf of whom a Contribution has been received by Licensor and
    subsequently incorporated within the Work.

2.  Grant of Copyright License. Subject to the terms and conditions of
    this License, each Contributor hereby grants to You a perpetual,
    worldwide, non-exclusive, no-charge, royalty-free, irrevocable
    copyright license to reproduce, prepare Derivative Works of,
    publicly display, publicly perform, sublicense, and distribute the
    Work and such Derivative Works in Source or Object form.

3.  Grant of Patent License. Subject to the terms and conditions of
    this License, each Contributor hereby grants to You a perpetual,
    worldwide, non-exclusive, no-charge, royalty-free, irrevocable
    (except as stated in this section) patent license to make, have made,
    use, offer to sell, sell, import, and otherwise transfer the Work,
    where such license applies only to those patent claims licensable
    by such Contributor that are necessarily infringed by their
    Contribution(s) alone or by combination of their Contribution(s)
    with the Work to which such Contribution(s) was submitted. If You
    institute patent litigation against any entity (including a
    cross-claim or counterclaim in a lawsuit) alleging that the Work
    or a Contribution incorporated within the Work constitutes direct
    or contributory patent infringement, then any patent licenses
    granted to You under this License for that Work shall terminate
    as of the date such litigation is filed.

4.  Redistribution. You may reproduce and distribute copies of the
    Work or Derivative Works thereof in any medium, with or without
    modifications, and in Source or Object form, provided that You
    meet the following conditions:

    (a) You must give any other recipients of the Work or
    Derivative Works a copy of this License; and

    (b) You must cause any modified files to carry prominent notices
    stating that You changed the files; and

    (c) You must retain, in the Source form of any Derivative Works
    that You distribute, all copyright, patent, trademark, and
    attribution notices from the Source form of the Work,
    excluding those notices that do not pertain to any part of
    the Derivative Works; and

    (d) If the Work includes a "NOTICE" text file as part of its
    distribution, then any Derivative Works that You distribute must
    include a readable copy of the attribution notices contained
    within such NOTICE file, excluding those notices that do not
    pertain to any part of the Derivative Works, in at least one
    of the following places: within a NOTICE text file distributed
    as part of the Derivative Works; within the Source form or
    documentation, if provided along with the Derivative Works; or,
    within a display generated by the Derivative Works, if and
    wherever such third-party notices normally appear. The contents
    of the NOTICE file are for informational purposes only and
    do not modify the License. You may add Your own attribution
    notices within Derivative Works that You distribute, alongside
    or as an addendum to the NOTICE text from the Work, provided
    that such additional attribution notices cannot be construed
    as modifying the License.

    You may add Your own copyright statement to Your modifications and
    may provide additional or different license terms and conditions
    for use, reproduction, or distribution of Your modifications, or
    for any such Derivative Works as a whole, provided Your use,
    reproduction, and distribution of the Work otherwise complies with
    the conditions stated in this License.

5.  Submission of Contributions. Unless You explicitly state otherwise,
    any Contribution intentionally submitted for inclusion in the Work
    by You to the Licensor shall be under the terms and conditions of
    this License, without any additional terms or conditions.
    Notwithstanding the above, nothing herein shall supersede or modify
    the terms of any separate license agreement you may have executed
    with Licensor regarding such Contributions.

6.  Trademarks. This License does not grant permission to use the trade
    names, trademarks, service marks, or product names of the Licensor,
    except as required for reasonable and customary use in describing the
    origin of the Work and reproducing the content of the NOTICE file.

7.  Disclaimer of Warranty. Unless required by applicable law or
    agreed to in writing, Licensor provides the Work (and each
    Contributor provides its Contributions) on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
    implied, including, without limitation, any warranties or conditions
    of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
    PARTICULAR PURPOSE. You are solely responsible for determining the
    appropriateness of using or redistributing the Work and assume any
    risks associated with Your exercise of permissions under this License.

8.  Limitation of Liability. In no event and under no legal theory,
    whether in tort (including negligence), contract, or otherwise,
    unless required by applicable law (such as deliberate and grossly
    negligent acts) or agreed to in writing, shall any Contributor be
    liable to You for damages, including any direct, indirect, special,
    incidental, or consequential damages of any character arising as a
    result of this License or out of the use or inability to use the
    Work (including but not limited to damages for loss of goodwill,
    work stoppage, computer failure or malfunction, or any and all
    other commercial damages or losses), even if such Contributor
    has been advised of the possibility of such damages.

9.  Accepting Warranty or Additional Liability. While redistributing
    the Work or Derivative Works thereof, You may choose to offer,
    and charge a fee for, acceptance of support, warranty, indemnity,
    or other liability obligations and/or rights consistent with this
    License. However, in accepting such obligations, You may act only
    on Your own behalf and on Your sole responsibility, not on behalf
    of any other Contributor, and only if You agree to indemnify,
    defend, and hold each Contributor harmless for any liability
    incurred by, or claims asserted against, such Contributor by reason
    of your accepting any such warranty or additional liability.

END OF TERMS AND CONDITIONS

APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

Copyright [yyyy] [name of copyright owner]

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.

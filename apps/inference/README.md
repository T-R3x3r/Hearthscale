# Hearthscale Server

The Rust inference plane: `hearthd`, the daemon, and `shell`, the Tauri
program that embeds it and draws the tray and the dashboard (`shell/ui`, the
pnpm member `@hearthscale/inference-ui`, on `@hearthscale/ui` and
`@hearthscale/contract`). The platform reaches it through the contract in
`hearthd/src/contract.rs` and routes of its local plane: model pulls
(`/local/models/pull`), the usage data (`/local/telemetry`,
`/local/telemetry/sharing`, `/local/telemetry/installation`) and the
shared sign-in (`/local/account`, `/local/link/companion`,
`/local/link/approve`, `/local/unlink`). The desktop
only starts it and probes `/control/health`. It never runs model-generated
tools.

The dashboard draws in two windows, each naming its `Host` (`host.ts`)
before the first render: the Server's own window (`tauri-host.ts`, the
daemon on loopback with the install token), and the desktop client's window
of a Server on another device that the client manages
(`apps/desktop/src/renderer/src/server.tsx`, which imports
`@hearthscale/inference-ui/dashboard`). That window reaches the Server's
management routes over iroh through the platform's
`/models/servers/{server}/manage/*`, and leaves out what only the Server's
own device does: starting and stopping it, the Local API's address and
token, the logs folder, importing and linking files, moving the models
folder, the Hugging Face token and the account link.

## Runtimes

`engine-set.json` names one runtime family per major model type, the GitHub
repository each family's releases come from, and one row per host with the
asset, its SHA-256 and its shape. A family's rows of one host that are
`default` are in order of preference: a Windows or Linux x64 family lists
its Vulkan build, then its CPU build, and Linux x64 llama.cpp lists its
CUDA build before both. A default built for one maker's graphics cards
is a default only where the probe finds a device of that maker: DXGI's
vendor id on Windows, NVML or the amdgpu counters on Linux, Apple on a
Mac. Only the engine set names defaults; a discovered row and a record
that no engine set row is are never one. A row that is `upgrade` is the
build a family moves to once setup is done, where the probe finds a
device of the row's maker; a family has at most one on a host. On
Windows x64 they are the CUDA builds of llama.cpp, stable-diffusion.cpp,
NeMo-Speech.cpp and audio.cpp, and the defaults stay the small Vulkan
builds. Only the engine set names them. Refresh reads each family's
upstream and the forks the user added on the family's card
(`engines.rs`); a fork is one
more source of builds, read with the family's release layout and listed in
the family's dropdown with its source. Installs verify the digest, unpack
into staging and survey the executable: it must run, and every program a
family's adapters run must publish the long options they always put on
its command line (`engines::Required`, kept beside each command line:
`router::REQUIRED`, `sd::GENERATE` and `UPSCALE`, `audio::SPEAK`,
`SHERPA_TRANSCRIBE` and `DIARIZE`, `resident::SERVE`, `audiocpp::RUN`;
whisper-cli takes short options alone).

A build is its release assets, by address and digest, not its name. At
load, an installed record whose assets a listed row (the engine set's or
the catalogue's, a fork's included) carries is that row: it keeps its
folder and takes the row's name. A record of a native family that no row
lists takes the name its first release asset reads as in the family's
release layout (`runtime_catalog::release_name`), as discovery would name
it. The selection, `wanted` and the plans that named a record follow it
(`plans::follow_renames`). A record under the name and tag of an engine
set row of its own repository whose assets differ is an earlier build of
that row: its folder is removed, and the row, which the selection still
names, is fetched at start. Of two records of one build, the copy whose
program is on disk is kept, the selected one first, and the other folder
removed. Load and every refresh leave out a row whose name or assets a
listed row has (`add_rows`), so a build is listed once. An installed
record this Server cannot run (`valid_spec`, as a Diffusers build of an
older lock) is left out with a log line, its folder removed where its
path is a safe segment, and a selection of it dropped. A family with no
selection takes, first, the listed build of the dropped selection's name
and repository, the shipped one where several are; then the build on its
disk, the newest by tag where several are; then its first default where
the record was not read (a first boot, or an `engines.json` that does not
parse) or names families (`families`, the shipped ones of the Server that
wrote it) without this one, so a family a release adds is installed as
on a new installation, and one the person removed stays removed. The
start fetches a selected build that is not on disk. Where the record was
not read, the forks the catalogue lists builds of are known again. The
managed Python runtime's rows ship with the Server (`managed_python::rows`,
the pinned uv's archive with its checksum, and the lock's digest in the
build), so a Server update that changes the lock puts the new build in
place of the old one at its first start.

A first boot fetches each family's selected default, the server families'
first, and a server family's router starts as soon as its own build is on
disk, so chat does not wait for a download of another family that is
slow or fails; a row a request or a plan installs is left to it. Where
two surveys find a selected default cannot run here (a Vulkan llama.cpp
build that lists no Vulkan device, a Vulkan audio.cpp or NeMo-Speech.cpp
program that does not load without `vulkan-1.dll`), the same update that
stores the survey moves the family to its next default, so
`GET /local/engines` never shows a selected build that cannot run while
a later default is still to be tried; the build is removed and the boot
fetches the next one. A survey that did not finish
(`ErrorSurveyingHardware`: a probe that timed out or could not start, as
under an antivirus lock) moves nothing. Only the first boot moves a
selection: a build a request, a plan or an update installs stays
selected where it cannot run, and its row says why, as does the row of
a family on its last default. A family with no selection that needs a
build takes its first default that no survey found unusable.
stable-diffusion.cpp's Vulkan build needs no Vulkan device: with none,
it runs on the CPU.

On Windows, every program of a build but the managed Python runtime's
runs in the UTF-8 code page (`code_page.rs`): an `application` element
that declares `activeCodePage` is added to its embedded manifest in
staging, as the build is installed or updated, and a build in place is
never rewritten. Without it, whisper.cpp, sherpa-onnx and NeMo-Speech.cpp
read their command line and paths in the ANSI code page, so they fail
under a profile whose name has letters such as é or 田, and sherpa-onnx
speaks "Grüße" as "Gr??e". A program that declares a code page already
(llama.cpp, audio.cpp) is left as it is, and so is one with bytes past
its last section, a signature or appended data, which a rewrite of its
resources would drop. A manifest with an `application` element of its
own, or no closing `</assembly>`, is left too, with a log line.

One build per family is on disk: the selected build, and a build a plan
that waits for a decision or installs names (`PlanState::holds_build`).
Installing a build from the Runtime page or `hearthd runtime install`
installs it and makes it the selection: once the family is idle it
switches (`switch_when_idle`, `switch_build`), and the build it replaced
is removed (`AppState::retire`). A family switches to one build at a time
(`AppState::switches`), and until the switch itself begins the install
or update can be cancelled (`/local/engines/cancel`, the card,
`hearthd runtime cancel`). The selection moves only once the new build's
settings hold and its devices are read; a build that does not start
after that puts the family back on its old build. A build that does not
take over leaves its words on its row, where the card and the command
line read them, and stays until the next start. A plan that ends lets go
of its build: it is no longer fetched at start unless another such plan
names it, and goes where nothing else holds it. At start, before any
family runs, every installed build no family selects and no such plan
names is removed (`retire_unselected`), except at a start whose record
could not be read, which removes nothing.

A family's newer build (`Engines::updates`) is the newest listed build of
the selected build's name and repository whose tag is newer. Tags order
only in the shapes the releases use: `b<N>` and `master-<N>-<commit>` by
N, `v<X>.<Y>.<Z>` by its numbers; any other tag is never newer. A version
keeps to its line, its major version or, for major 0, its major and minor
version, unless the engine set ships the build, so sherpa-onnx never
offers v2 on its own. `updates.rs` reads each source whose last read with
no failure is a day old, at start and each hour after
(`<engines>/updates.json` keeps each source's stamp), and a Runtime card
reads its own family's at once on **Check for updates**; neither downloads
anything. A read GitHub limits says the local time the limit ends. Each
newer version raises one notice per family, whatever its backend:
`updates.json` keeps the tag each family's notice named and whether the
person saw it. My models, the tray, `/control/health`'s `runtimeUpdates`
(the desktop's Server rung) show it until the Runtime page is opened; the
card's mark stays until the build is installed. **Install** on the card
(`/local/engines/update`, `hearthd runtime update`) downloads the newer
build, surveys it, checks the family's model settings on it and, for a
server family, that its fit tool reads every present model the selected
build reads. It then waits until the family is idle and switches, so a
loaded model loads again on the new build at its next request, and removes
the old build unless such a plan names it. **Cancel update** stops it
before the switch. Where a step fails or the update is cancelled, the old
build stays selected (a router that does not start on the new build is
started on the old one again, and the words say so where that fails too),
a newer build the update fetched is removed unless it is selected, wanted
or held by a plan, and the family's update carries the words.

At the first start of each Server version, once the Server holds its port,
`follow_release` runs the same steps for each family whose selected build
is older than the engine set's row of its name and repository, so the
runtimes update with the Server. `updates.json` records the version once
every update it started has ended, done, failed or cancelled, so a stop
part way or an update that could not start is tried at the next start. A
fork's build and a build newer than the pin stay, and a step that fails
leaves the selected build with the words on its card.

The same steps move a family from a default to its `upgrade` row
(`updates::upgrade`), one family at a time, while the setting
`upgradeRuntimes` (the Runtime page's **Install faster builds
automatically**, on by default) is on. A move starts only where the
family's selected build is installed and one of its defaults, every
selected build is on disk, and no model download, runtime install or
switch runs, so a first boot fetches only the small defaults and setup
does not wait for the large builds. The survey of a family that is not a
server runs only `--help` and proves no device, so its move also needs a
device of the row's framework among those the selected llama.cpp build
lists, which llama.cpp's own move, the first, gives. The Server looks for a family to move
once it holds its port, and again when a model download, a runtime
install or a switch ends and when the setting is turned on, so a family a
later release adds, or a release that adds an `upgrade` row, moves too.
`updates.json` records each family a move put on its new build, found
unable to run here (a survey, a check or a start that failed) or saw
cancelled on its card, and each family whose build the person chose with
`/local/engines/install` (the card's **Install** and **Use this build**,
`hearthd runtime install`), and no move touches those families again. A
download that failed, except on a wrong checksum, and a survey that did
not finish are tried again at the next start. A move keeps no
words on the card: its failure goes to the log. Turning the setting off
cancels the move under way before its switch begins, and the family is
tried again once the setting is on. A build a move selected follows later
pins through `follow_release` as any selection does.

Each family's pin is its newest release that runs every model kind the
Server gives it. sherpa-onnx stays on the newest v1.x: v2.0.0 removed its
espeak-ng text front end and ignores `--vits-data-dir` and
`--kokoro-data-dir`, so a voice that reads its text through the
`espeak-ng-data` it carries speaks nothing right, and v2 takes only a
lexicon file or phonemes made outside it. Its Windows builds are the MT
ones, which link the C++ runtime in and load only system libraries; an
MD build needs the Visual C++ runtime installed. Before an x64 CPU or
Vulkan build is pinned, its programs and libraries are scanned for
AVX-512 instructions: only code picked for the processor at run time may
hold them, as a `ggml-cpu-*` variant, which ggml loads for it, or the
Earshot VAD kernels in audio.cpp's programs, which run only where
`cpuid` and `xgetbv` report AVX-512.

The selected build reads every present model of its family with its fit
tool (`reads.rs`): at start, after each change of the library or the
engines, and before each load. A model whose file it cannot read — a
tensor type, a format or an architecture that build does not know — is
listed `unavailable`, in words that name the family's installed build
that can read it or say that none can and that forks are added on the
Server window's Runtime page, and a load of it is refused as
`model_unavailable`. The fit tool's own words go to the log.

Three shapes (`Shape` in `engines.rs`): a **server** family (llama.cpp) runs
one router child (`router.rs`) on a loopback port with a per-start key; a
**resident** family (NeMo-Speech.cpp, transcribe.cpp) runs one child per model,
started on first need, held in the memory broker and stopped after the
keep-alive (`resident.rs`); a **job** family (stable-diffusion.cpp, whisper.cpp,
sherpa-onnx, audio.cpp, the managed-Python Diffusers worker under
`hearthd/runtimes/`) runs one process per request through `job.rs`. A
family keeps only what it puts on the command line and reads from the
output. NeMo-Speech.cpp's resident engine serves transcription only; a
Sortformer diarization model runs one `nemo-speech diarize` per job on the
CPU.

transcribe.cpp ships libraries and no program, so its child is the Server
relaunched: `transcribe-host` as the first argument (`transcribe_host.rs`) loads
`transcribe.dll` through its C ABI and serves the same routes as
NeMo-Speech.cpp's engine, so `resident.rs` drives both alike. Each release's
`contract.json` states the hash of its header, and a build with another hash is
refused with the reason until the mirrored types follow. Its GGUFs name their
network in `general.architecture` (`parakeet`, `qwen3_asr`) and carry
`stt.variant`, by which a local file is recognised; a Hub repository is
recognised by the pipeline tag `automatic-speech-recognition` on a GGUF whose
architecture is not `asr`. The file names one runtime when it is downloaded, as
every file does.

An audio.cpp model is what the spec in its GGUF header says
(`audiocpp.rs`): `general.architecture = audiocpp`, the family, the tasks
(`music` makes a music model, `sep` a separation model), the typed request
options the adapter's schema is built from, and the packages of files. A
pull takes the one package that holds the named file, all its files, so
MiniMax-Music3's component directory is one model; a component GGUF with
no spec of its own takes the spec of the GGUF beside it that names it. The
record keeps the spec, so a catalogue row carries it too.

An image or video model's family (`diffusion_families.rs`) is read from its
main weights' header, a GGUF's tensor directory or a safetensors header, by
the rules and in the order of stable-diffusion.cpp's model loader at the
pinned build; never from a name. The family sets the model's role, whatever
its repository's task says. The family names the companion roles the
Hugging Face reader asks for (`vae`, `audio_vae`, `clip_l`, `clip_g`,
`clip_vision`, `t5xxl`, `llm`, `embeddings_connectors`, `tokenizer`), the
roles it takes where an install names a file (`offers`:
`llm_vision`, the vision projector a GGUF encoder lacks, for the families
whose encoder reads the reference pictures; `sd.rs` passes it only to a job
with references), and the picture size, steps and guidance the model's
settings start from (`library::with_family`, at load and as a record
enters the library, beneath the catalogue row's own defaults and the
person's). Where a family's releases share one layout and draw with other
values, a distilled release beside its base (Z-Image and Z-Image-Turbo,
FLUX.2 klein and klein base), it starts from guidance 1, which the
distilled release needs, and the base's steps. The one thing a name
decides is the pair of a Wan 2.2 A14B model: its low-noise and high-noise
networks have one layout, so a video file named low-noise asks for a
`high_noise_diffusion_model`, and a file named high-noise is never offered
alone. A video family also states what a clip of it is (`Clip`): the steps
of its sides and of its frames, which pictures it starts from and ends on
(`video.rs` leaves the rest out of the job's schema), and the length and
frame rate it starts from. A family the Server does not run is refused in
words that name it: Stable Video Diffusion, Wan S2V and VACE, the
inpainting and control variants, PiD, Ideogram 4, LLaDA-Image and
SenseNova-U1.5. A
`.ckpt` has no header to read and is refused. Each job's schema states the
model's resolved settings as its fields' `default`s (`adapters::defaults`),
and an image job whose settings state no size or steps is refused. An
image model's `modelArgs` setting takes the keys the selected build's help
lists for `--model-args`, read at its survey; the runtime sets
`qwen_image_zero_cond_t` itself for a file that carries the
`__index_timestep_zero__` marker, so the Server states no family value for
it.

Image weights and companion files must be standalone: numbered shards
are excluded from their file lists and refused on pull. A language model's
GGUF shard set is downloaded together and checked for complete numbering.

A stable-diffusion.cpp image model's schema offers `references` by how it
loads, not by its family (`sd.rs`): an edit model and the text-to-image
model of its family (FLUX.1 Kontext and dev, Qwen-Image-Edit and
Qwen-Image) have the same tensors and metadata, and the engine gives both
one version. Each reference is one `--ref-image`; the engine places
several as the family takes them, and `--increase-ref-index` would force
increasing positions on every family.

A transcription stream (`streams.rs`) on a model that streams goes to its
resident engine's realtime WebSocket, which says what it heard as words
come; on any other model the Server cuts the sound at pauses and
transcribes each segment. A stream may ask for silence to be left out
(`silence.rs`): a voice detector on `transcribe.cpp`'s library, a child on the
processor whose file the engine set names, scores each 32 ms for a gate in front of
either path. No stream waits for the detector: it comes in the background, and a
stream opened before it runs keeps all its sound. Nothing installs the runtime for
it. The text of every path is spelled by the request's words and aliases
(`spelling.rs`). A resident engine on the graphics card under automatic hardware
whose process dies or whose connection breaks moves to the processor, and a live
stream hears its open segment again there; an engine that refuses what it was sent
stays. NeMo-Speech.cpp starts without its warmup run,
in under a second; the first decode on a device's graphics card builds
the Vulkan shader cache, about 15 s.

## Memory

`memory/` keeps one budget for the whole device. `probe.rs` reads free
memory from the system, never from a runtime: on Windows, DXGI names each
adapter and its PDH counters give the used memory (CUDA's own free figure
is 1.6 to 2.7 GB too high on an RTX 3080, a Vulkan budget about 2 GB); NVML
and the amdgpu counters on Linux; one pool on a Mac. On Linux the system
memory is `/proc/meminfo` held to the smallest limit and the least room of
the cgroups over the process, on v2 or on v1's memory controller, where
the page cache no process maps counts as room; in a container that is the
container's memory limit, which `/proc/meminfo` does not show. On Windows
it also
reads what the system can still commit: Windows charges a program's
graphics memory to the commit (RAM and page file together) as well, so a
model on the card takes commit it never takes of RAM. A program's commit
counts whether or not it touches the memory, and Windows grows a page
file it manages when the commit reaches its limit, so what can still be
committed is the limit less the commit plus the growth the Server counts
on: each disk's page files' largest sizes (`SystemPageFileInformationEx`,
which the public headers do not name) less their sizes now, within what
the disk has free beyond a tenth of its size (at most 32 GiB) kept for
downloads and outputs, and in all no more than the RAM. Windows sizes a
page file it manages up to three times the RAM, and grows it only on
demand.

A language model's load follows one plan (`memory/plan.rs`), and the
catalogue states the same plan for each present model (`memory` on the row:
the figures and the words the dashboard and the picker show). The plan
reads `llama-fit-params` (`fit.rs`) with the server's slots (four, sharing
one cache, where none is set), and adds what no buffer line states: the
graphics memory the process takes of its own on each device (the most any
load without a projector showed per device, kept in the measurement record
and read again at start), the system memory the runtime takes of its own
(learned per build and model from each load: the process's private bytes
less its graphics memory less its buffers, kept in the measurement record;
before a build's first measured load, the bytes the build's files hold on
disk), the prompt cache (`cache-ram`,
half of what stays free beside the load) and the context checkpoints of a
model with recurrent or sliding-window state (the Server sets
`ctx-checkpoints` to the spacing the build publishes over the context, plus
three a task adds). The claim holds what the process holds once loaded and
what it may still fill; the measured claim takes the system's figure for
the process. With no context set, the plan takes the longest whose every
layer fits the graphics cards, as the runtime's own fit would; a load that
unloads idle models first takes the room they leave, where that unloads no
other model and keeps every layer on the cards.

A resident engine claims its plan at least, raised to the most its process
is read to hold whenever the broker weighs it: NeMo-Speech.cpp reads its
weights at its first request, not at its start.

`decide` in `memory/mod.rs` gives a load its budget, or unloads idle models
first, or has it wait for busy ones where it fits once they finish, or
refuses it. With `allMemory` on, nothing is kept free, neither free memory
nor the commit nor a limit refuses it, and past what the system can hold
the runtime's allocation fails. Otherwise a load must fit what is free now
(system memory less 1 GiB kept free, less what loaded models may still
fill) and on Windows what can still be committed, less 1 GiB kept for other
programs: a program that cannot commit fails its allocation rather than
slowing the computer, and Windows still grows its page file into the disk
space the Server does not count on. Where it does not fit, the plan
shortens its context down to `fitMinContext`, and past that the load is
refused in words (`memory::Crowded::words`) that state the plan's figures,
the limit that stops it (the system memory free, or Windows' commit limit
with the page file), what is free under it, and what helps: close other
programs, a larger page file for the commit, or a smaller model. The
catalogue states that one plan: a row's `memory` is the decision a load or
a job of its size meets as it starts, `ready` where it starts now or after
the busy holders finish, and the sweeper says `catalog/changed` whenever a
row's `ready` changes, as the memory other programs hold moves. The budget reaches the engine as that model's own `fit-target`,
stated in the build's view of free memory. A device whose budget holds no
more than the runtime's own memory and its compute buffers there has no
room for a layer, and the load leaves it off the engine's `device` list
(`none` where no device is left): the runtime opens every device on its
list, and on each takes that memory for the matrix products it sends
there, whatever the budget. On
a card a chat model filled, an embedding model given nothing there took
366 MiB of it all the same, and Windows then moved memory between the two
processes whenever both worked, which ran both up to 200 times slower. A
CUDA process with no device still takes 125 to 190 MiB of the card, as
the engine reads each device's memory at verbosity 4, which the Server
needs for the sizes of its buffers; the memory kept free there for other
programs holds that. A smaller model does not push
out a larger one used within two minutes where it can load beside it, in
part in system memory; where it cannot, the larger one unloads and the
smaller takes what the card then gives. A load the Server's other models
and jobs that are not kept loaded hold to a shorter context or to less of
the card than it takes without them does not stay that way: once a model
or a job has let go of memory since, or two minutes after the load last
weighed it, a request that finds no other request streaming through it
plans the load again as if the resident instance had let go: from the
survey's estimate where the survey read the model under the settings the
instance runs with, and, where every layer then goes on the card or, held
back by none of them, the context is longer, or where the survey has no
such estimate, from the fit tool's exact read. Where that plan loads it
larger, the instance unloads and loads again under the settings it ran
with, its pin kept. Every other request, and a token count,
takes the resident instance as it is. A chat prompt the runtime refuses
as longer than the loaded context loads the model again and runs once
more: the load must hold the prompt's tokens and one more, the least it
asks, and takes the room its answer asks, its `max_tokens` or 4,096, up
to the longest context the model states, as a wish where memory holds it
now (`state::Asked`); an answer that finds less room ends at the context.
A prompt longer than the longest context is refused at once, and one that
memory cannot hold ends in `context_overflow` with the longest context
memory holds (`state::Holds`), on which a client shortens its
conversation. What a request asked is kept once a load holds it, and
every later load of the model plans at the wish kept and, where that
does not load at once, at the least kept, so room that memory cannot
hold never refuses or holds up a later request; requests
that fill the context their slots share end in `context_overflow`, which
names the model and its context, as llama.cpp's own words do not. Any reload of a resident instance
unloads it only once the plan that counts its memory as free loads. The
sweeper unloads an idle model whose process lost graphics
memory to the driver since it loaded: Windows
moves memory off a full card without an error, and the model then runs
several times slower. `GET /local/memory` is the dashboard's Memory view.

A model goes by one label (`library::label`): each catalogue row carries
it as `label`, the dashboard, the tray and the platform show it, and every
word of the broker names the model by it. No client builds it again.

Hearthscale's api recommends the models (`recommend.rs`). The Server asks
`POST /api/models/recommend` with the device's memory, its graphics memory,
whether the two are shared, and the runtimes its own system has builds of
(`engines::ensure_host`), as soon as the text engine's build is on disk, whose
devices the question states, every day after, and whenever one of these
changes. A first boot fetches the other runtimes once the first install of
that question has settled, so a person chooses models while they download.
`POST /local/models/recommendations` asks again and answers once the first
install has settled. The Server keeps the
last answer in memory and in `recommended-models.json` beside its other
records; a file it cannot write leaves the answer in memory, and the next
question waits its usual time. Reports and usage events name every model by
its public source, whatever the answer ranks.

The api ranks by the files' sizes alone, so the Server checks each chat row of
an answer on this device before it offers the row. The selected build's fit
tool reads the row's weights from their GGUF headers, written as files whose
rest is a hole (`huggingface::header_file`), and `plan_load` plans the load
at the answer's `contextTokens` or at the most context any request has asked
of this Server, kept in `asked-context.json`. What the load then takes, less
what the graphics devices give models, must leave half of the system's memory
free (`memory::holds_load`). Free memory plays no part, so the result is the
same at every start. The first install's chat rows are checked first and the
answer is kept at once; the other rows are checked after, outside the turn of
questions, and merged into the answer kept by then, by their checks' keys. A
check under way is not repeated: another check of the same row takes its
result, and a first-install row that could not be read is not read again in
the same question. A row whose build cannot plan its load reads nothing from
the Hub. The rows of each step are checked
together: their headers come from the Hub at once, each read ending when the
header is whole, then their fit tools run at once under the load lock, as
model reads do. A row that fails is not offered, and in the
first install the best chat row that holds takes its place. A check is
kept with the answer, by the row's files, the context, the build and the
device; a row that could not be read is checked again 5 minutes later, and a
request that asks more context than any before checks every row again. The
answer's rows are the
offers of the library, in its order, so an unavailable answer leaves what was
told; with no answer and no earlier one the library holds only what is on disk,
and `recommendations.problem` in `/control/models` says so in words. The answer's
`usualParts` follow the files `huggingface.rs` finds for a companion role, by the
family a file's header holds, and a pull takes one at the revision the answer pins.

`/control/models` states `recommendations`: each kind's rows best first, and the
first install's models with the role each fills and whether the offer ticks it.
`recommended` holds the ticked ones by role, and each kind's best row for a kind
the first install does not name, less one whose runtime this device has none of;
`graphics` says whether the device runs models on a graphics device. An
embedding row states how the answer writes its inputs (`embedding`: query and
document templates, an untitled form, a length), carried onto the record on
disk and its catalogue row. The installer, the Server window's My models page, the setup page and
the client's first-run card read them, and the platform runs a kind on its
recommended model while no role names one, and utility work on the `utility`
row where it is ready, else on the chat choice. A row whose files changed states
`newerBytes` on the record on disk, and `POST /local/models/pull` with
`update: true` takes them. `HEARTHSCALE_MODELS_API` names another address for the
question alone, which the tests use.

`/local/host` states `computer`, the computer as the question states it, and
each catalogue row states `projectorBytes`. The window's fit mark weighs them by
`modelFit` of `@hearthscale/contract`, the rule the api ranks by, so a
recommended row and the same files found by a search get the same mark.

Each catalogue row of a present language model states `cramped`
(`memory::cramped_words`) where the device cannot hold the model's files
and still leave half of its system memory to the person's programs, the
system and the platform (`memory::roomy`). It weighs total memory only,
never what is free at the moment, so it reads the same at every start.
Where nothing recommends a model, the platform's pick passes over a
cramped row, and names its words when every row is cramped.

Media jobs run on three lanes (`render.rs`): images, video and music on the first
graphics card, speech and transcription on the CPU, and the transcriptions of
a resident engine on their own, so a person's dictation never waits behind
another app's speaker diarization. A job follows a plan
too (`memory/media.rs`), which the same broker weighs (`reserve_job`), and
the catalogue states the same plan for each present media model: for a
picture of the size its settings ask, a clip of the length they ask, else
the longest text, audio or clip a request may carry. A runtime may commit
several times the memory it touches (audio.cpp's HTDemucs commits 2.8 GB
and touches 0.4 GB, Stable Audio 3 Small 7.2 GB and 1.2 GB, NeMo-Speech's
Sortformer 1.7 GB and 0.2 GB), and memory it never touches takes neither
RAM nor page file, so a job is weighed on two figures: what it touches
against the memory free, and what it commits against what the system can
still commit. `job.rs` reads each job's process every 100 ms: on Windows
its working set, its commit (graphics memory included) and its graphics
memory, and at its end the system's own peaks of the first two; on Linux
its resident memory, and the kernel's peak on every 25 ms pass, since a
zombie's status names no memory; on a Mac nothing. Each byte counts once
(`probe::Watch`). A card of its own counts its dedicated usage as graphics
memory; its shared usage holds the buffers the runtime pins for it, which
the working set holds too (a stable-diffusion.cpp job with 4.3 GB of
weights in Vulkan host memory shows 4.3 GB of shared usage inside a
4.4 GB working set), and what the driver moves to system memory from a
full card, which it does not, so the system memory a job held is the
larger of its working set and that shared usage. An integrated adapter's
memory, dedicated and shared, lies outside the working set and counts as
the graphics memory of a unified device, which the broker counts in
system memory. The measurement record keeps what the latest job of
each request size held, by build, model and whether an image was drawn in
tiles. The plan for a request is what a job of that size held; between
two sizes, for an image the line through them and otherwise what the
larger held; past the largest, the growth between the two largest sizes
goes on, in the square of the pixels for an image. Past one size alone it
grows by the build's other models' steepest growth, and not at all where
none shows: one job cannot show which part of what it held grows with its
request. A measured job's graphics memory plans at least the model's main
weights on a device where the job computes on one: a job measured while
the card was full of other work held them in system memory, which the
plan would ask of RAM where the card has room. A model with no measured job on its build takes the most its
jobs held on the family's other builds, else its weights and the most the
build's other models held beyond theirs. A build's first job plans, where
it computes on a graphics card, its main weights there
(`library::main_mib`: the `weights`, `shard` or `diffusion_model` files)
and its other files with the build's in system memory, and what the
device does not give of the main weights goes to system memory too:
stable-diffusion.cpp's `--auto-fit` keeps the encoders and the VAE in
system memory even where the budget holds every weight, since each part
it places on the card needs its work reserve beside it. Such a first plan
that the broker would refuse is weighed again with all the weights on the
device, and refused only where that does not fit either, so no model is
refused for good before a job of it has been measured. Where the whole
picture does not get the
graphics memory it needs now, the plan draws it in tiles; past that the
job is refused before its process starts, in the words of a language
model's load. While a job runs within its plan it runs on. Past its plan,
`job.rs` stops it at once where the system's free memory falls below what
the Server keeps free (1 GiB of system memory) and what
the other models and jobs could still take as it started, or on Windows
what the system can still commit falls below the 1 GiB kept and what the
others could still commit, or
where what it touches passes the share of system memory models may take
beside the other models and jobs (within the limit in Model defaults);
the system is read only while a process is past its plan. Its job fails
as `model_unavailable`, in words that name the pool it outgrew; what it
held is kept as a stop, and the plan for that size and larger takes at
least that until a job of that size or larger runs to its end. A stop
shows the least the job needs, never more, so a model's plan rises stop by
stop toward what it needs and falls back to what a job that ran to its end
held. The ledger holds the plan while the job runs,
one-at-a-time jobs too: what the plan has the job touch and commit, less
what its readings show, counts as taken for every other decision, as a
starting engine's whole plan does. The runtime may take all a new load could
have of the device: stable-diffusion.cpp places its parts itself under
`--auto-fit --max-vram` where the person set no placement of their own,
with `on` (and `off` otherwise) for a build whose help lists `on|off` for
`--auto-fit`, so
what a job holds follows what the card has free. The music worker holds
PyTorch to that budget and, where the person chose no memory mode, gets
`none`, `model` or `group` by what fits. In one-at-a-time mode a job waits
for its turn and unloads every text model, and is refused before its
process starts where its plan does not fit even then; the catalogue plans
such a job the same way, every text model and idle engine gone.

`measurements.rs` appends one JSON line per load, completion and media job
to `<data>/measurements.jsonl` (rotated at 8 MiB): load seconds with the
planned and measured claims and the runtime's own memory beside its
buffers, in system memory and on each device, prompt and answer speed from the engine's own
`timings`, job seconds with the request's size, the plan and what the
process held. No prompt, answer, file name or path. The broker weighs an eviction by the model's last measured load time.

`reports.rs` builds the daily performance report from that record: the
hardware (`sysinfo`, the probe, the driver versions), and per model its
public identity (a catalogue id or its Hub or GitHub source, else
`custom`), load counts and medians, prompt and answer speed, and job times.
The reports follow the Share usage data switch (`telemetry.rs`): while it
is on, `<data>/telemetry/reports.json` holds when it turned on, the last
day reported and a report the api has not taken yet, and a file that does
not parse starts the reports again from the next start; the Server posts
each finished day, midnight to midnight in UTC, to the api's
`/api/reports`, tries again within the hour when it cannot, and keeps the
last 30 sent reports in `<data>/reports/`.

`telemetry.rs` keeps the Server's id (a random UUID made at the first
start, never the iroh key), the switch (on from the first start), the
installation id the desktop on this device tells it and the version
that ran last, in `<data>/telemetry/server.json`. Every event also carries
`device_id`, the SHA-256 of `hearthscale-device:` and the system's machine
id in lowercase (`MachineGuid`, `/etc/machine-id` or `IOPlatformUUID`; the
Server's id under `HEARTHSCALE_CONTAINER`), the same as the desktop's. `/hello` names the
Server's id, so a platform knows which Server a model runs on. While the
switch is on, the Server records the usage events of
`packages/contract/src/telemetry.ts`: `server_installed` and
`server_updated` when the record is read, `server_started` once the
text engine's fetch has ended (its survey names the graphics cards), a
download's and a load's end where they end (a load also where the broker
refuses it), `model_usage` per model and origin every hour and at quit,
and `runtime_failed` for a router that does not start or ends on its own
and for a failed media job, with the model, the exit code or signal, and
the source file and line of the runtime's last log line, without its
folders, where the Server knows them. Names the system gives keep only the
characters the contract allows; a model is named as the reports name it.
An event carries that installation id once told and, while the Server is
linked, the account's usage id: the directory's `account.id`, which
`link.rs` keeps beside the device token.
Each event is one line of `<data>/telemetry/queue.jsonl` (30 days, 10,000
events), sent in batches of 100 to the api's `/api/telemetry` at start,
every five minutes and at quit, with the wait doubling to an hour after a
failed send; a batch the api answered moves to `sent.jsonl` (the last
200), byte for byte. `/local/telemetry` shows the switch, the id, the
queue (oldest first), the sent events (newest first), the next report and
the sent ones, and `/local/events` says `telemetry/changed` when they
move; `PUT /local/telemetry/sharing` sets the switch, and off deletes the
queue at once. The desktop client on the same device sets the switch
through that route and also leaves it in `<data>/telemetry/client-switch.json`;
the Server takes that file at start, before it records anything, and
removes it whenever the route sets the switch.

## Plans

A Hub download is an installation plan (`plans.rs`): one record under
`<data>/plans/<digest>.json`, named by a digest of its owner, target, runtime
and model. A plan names its model as a Hugging Face file or as a row of this
Server's catalogue, which is how a paired platform asks for a model the
Server lacks. `prepared` until approved, `installing` while the engine install
and the model pull it started run, then `ready` or `failed`; `cancelled`,
`denied` and `expired` end it. A plan may name the build its model needs by
repository and tag; a build the family does not list is read from that
repository and the repository recorded as a fork, and a named build becomes
the family's selection once ready. The owner is the user's library or one
inference slot of an app; the requester is the channel's principal
(`loopback` for this device's platform, the endpoint id for a peer).
`/control/plans` serves prepare, read, submit, cancel and delete for a
requester's own plans; `submit` parks a plan in `awaiting_approval`, and
only the local plane's approve and deny decide it. The `plan/changed` frame
reaches the requester that made the plan.

## Models

Each installed model has `<models>/<publisher>/<model>/model.json`, where
`<models>` is `<data>/models` or the folder the settings' `modelsFolder`
names, and its part files are in `<models>/.partial`. Only
`POST /local/models/folder` (`models_folder.rs`) changes it, by moving
the models: only `.partial`, `.shared` and model directories with a `model.json` or
download intent, renamed on one volume (volume GUID paths compared), copied
and then removed across volumes, with the setting written (synced) once
every file is in place. A folder that holds files gets a `Hearthscale
models` folder inside it; a folder inside the data root, the models
folder or a program folder an uninstall removes is refused. A move holds
the folder's gate for writing; loads, engine starts until the engine is
placed, router presets, jobs, downloads, deletes and links hold it for
reading, so a move is refused while any runs and each of them is refused
while a move runs. `models-move.json` records a move until every step
succeeded; the next start, and the next change, take back a move that
ended before the setting changed, or remove the sources one left after
it. An unresolved journal blocks model file operations and another move;
retrying a folder change retries recovery. An unavailable chosen folder
is never recreated on startup. Standalone text and image weights use `.shared`,
addressed by checksum and format; directory-bound assets retain their layout.
Records and download intents own shared files. Reuse verifies a copy before
atomically changing its existing owner's record; redundant owned copies are
removed under the exclusive file gate once no model is loaded or active.
Cleanup stops on unreadable ownership records. Deleting
one model keeps shared files referenced by another model or pending download.
Installer acceptance checks moved bytes, selected downloads and the engine
pack's archive and unpacked files on their respective drives before setup proceeds.
Overrides live in `model-settings.json`, download state in
`download-intents.json`; pending downloads keep their approved revisions and
components across restarts. Explore reads Hugging Face tasks, variants and
lineage (`model_identity.rs` resolves publisher artwork from declared
lineage, never from a name). Downloads pin a commit and verify digests;
multi-file models need their complete companions.

Image companions come from the model's declared family and pipeline index;
encoder configurations identify compatible releases, preferring a declared
origin, then the image base's publisher, then global matches by downloads.
Flat and nested text fields and the documented Transformers RoPE type names
are compared semantically; missing dimensions are not supplied.
Modified derivatives of that encoder are excluded. Default encoder files and
manually selected files are checked against their tensor headers; successful
header reads are cached by repository commit and path. sd-cli requires
standalone files, so sharded and
Python-quantized parts are excluded. Discovery shares a one-hour cache by base
and roles, cleared whenever the access token is saved; transient failures and
unresolved gated repositories are not cached. Metadata requests and discovery
have deadlines. A missing companion's Download tooltip names the selection
needed, or the relevant gated base or encoder whose access is missing.
Compatible installed components are preferred, including alternatives to a
repository's bundled files. Their recorded checksum, size and pinned source
are preserved and checked again at pull; a changed selection is refused.
Local imports need an exact published component checksum to
establish origin. Download selects the optional vision projector too, unless
the chosen text encoder's tensors already contain the matching vision model.
`local_import.rs` imports GGUF files through a native picker, copying and
hashing into managed storage.

`elsewhere.rs` lists the GGUF language models other apps keep: LM Studio,
Ollama, Msty, Jan, GPT4All, the llama.cpp cache, and the Hugging Face hub
cache where `huggingface_hub` keeps it on every system (`HF_HUB_CACHE`,
else `hub` under `HF_HOME`, else `huggingface/hub` under `XDG_CACHE_HOME`
or `~/.cache`). **Use in place** writes a row of source kind `elsewhere`
whose file names its path (`ModelFile.at`); the Server reads the file there
and never writes or removes it, and a delete removes only the row. A path
the runtime preset cannot carry (`#`, `;`, a line break, a space at an
edge) is refused at the link. When the other app's file is gone, the row
is `unavailable` with the app's name and the path, the window
offers only Delete, and a pull of the row is refused.

A LoRA adapter is a row of role `adapter`: a GGUF whose `general.type` is
`adapter` and `adapter.type` is `lora`. Import takes one, and the Hub
listing names a file one by its own name (a `lora` segment and no
`merged`); `write_record` checks the file's metadata either way. An adapter
never loads, pins or serves on its own: a model's load settings name
adapters in `loras`, each with a weight from -2 to 2, its architecture
must be the model's, and it cannot be deleted while a model's settings
name it. The preset key `lora` lists the files split at commas, since the
engine's weighted list `--lora-scaled` takes no path with a drive's
colon; each chat request carries the weights of the adapters the resident
model loaded with as `lora`, by their order, unless the request names its
own. A weight changes with the next load, as every load setting does.

An image model's LoRA adapter is a row of role `adapter` on
stable-diffusion.cpp: a safetensors file of an image repository whose
header holds LoRA halves (`lora_down`/`lora_up`, `lora_A`/`lora_B`,
LyCORIS LoHa), never told by its name. It fits a model whose files hold a
weight of the same input size for each layer it changes, with an output a
whole multiple of its own (`loras.rs`); the listing marks the installed
models a file fits before the download, and the catalogue row's `fits`
the present ones. An image job names adapters in `loras`, each with a
weight; the Server writes `--lora-model-dir` (the models folder) and one
`<lora:path:weight>` tag per adapter, the path below that folder, since
sd-cli's tag takes no drive letter, and refuses a prompt that holds
`<lora:` itself. The engine skips a tensor whose name it does not convert
and says so in its output: a LoRA whose names it converts only in part
applies only in part.

A chat model's thinking levels come from the chat template it runs, the
one its prompt settings set, else its GGUF's default, which `thinking.rs`
renders as llama.cpp's own check does (minijinja with Python's string
methods): with `enable_thinking` true and false, and with each
`reasoning_effort` word. A template that renders otherwise with
`enable_thinking` false has `none`. One that renders two levels' words
otherwise than each other has each level whose word renders otherwise than
every lower level's, `minimal` standing for `low` where it has no `low` and
`xhigh` for `max` where it has no `max`. Any other model thinks at `low`, `medium` and `high` within a
budget of thinking tokens where its runtime publishes `--reasoning-budget`,
and at `max` with none. The catalogue row lists the levels and the one a
request without `reasoning_effort` gets under the model's settings. A
request names a level in Hearthscale's words or OpenAI's, `minimal` being
`low` and `xhigh` being `max`, in `reasoning_effort`, in
`reasoning.effort` on `/v1/responses`, or in Anthropic's
`output_config.effort` on `/v1/messages`, and runs at the nearest level
the model has; `auto` runs at the level of a request that names none. On
`/v1/messages`, Anthropic's `thinking` of type `disabled` is `none`
whatever the effort; without an effort, `enabled` is `max` within the
budget it states and `adaptive` is the level the model's settings name;
`enabled` without `budget_tokens` is refused, as Anthropic's API refuses
it, in that API's error shape with the Server's code beside its type.
A template the renderer refuses has no `none` and no words, and the
library's load logs it with the model's id.

The Server marks a runtime **Unused** when it is installed,
recommended by no default row and named by no model record and no plan.

## Interfaces

The contract plane (`/hello`, `/control/*`, `/v1/*`) serves authenticated
loopback and, over iroh, granted peers and the devices of the Server's
account, and never an open bind on the local network: another device
reaches the engine over iroh with pairing or the account; contract major
5, ALPN `hearthscale/contract/5`. Each stream of a connection checks
again, with no network, that the peer holds a grant or is on the kept
directory, and a peer that is neither loses every connection. A peer with
neither is refused and its knock recorded (`knocks.json`: past 50
records the pending one seen longest ago goes; answers stay); the knock
raises a request when it becomes pending (the first dial, the first after
a revoke) and when the peer asks again on `hearthscale/knock/1`, at most
once per 30 seconds a peer and a refusal at most once per 10 minutes.
While the Server is linked, a dial's request waits for a read of the
directory that began after the dial and finds the peer off the account;
a peer it finds on the account loses its record, and where the read
fails the request only joins the list (an ask raises all the same;
`knocks/changed` on `/local/events`; a raised request is `peer/knock`).
For 10 minutes after a device leaves the kept directory, by a read that
no longer lists it or at an unlink or a 401, its dial is refused with no
knock at all. The Server's window
comes to the front at most once a minute, at a card per waiting request,
kept on top while the cards show; API & access lists the waiting and the
refused ones, and the account's devices connected now.

`link.rs` links the Server to an account in a browser, or, as a
companion of this device's platform, with no browser
(`POST /local/link/companion` names the platform's endpoint id as the
partner that approves the link, `DELETE` ends a companion link that
waits; `/local/link/approve` takes the platform's link id and endpoint id
and approves the link with the Server's token and its key's signature
over `hearthscale-approve:<linkId>:<endpointId>`); a browser link ends a
companion link that waits, and so does an unlink. A companion link is
refused (409) only while the Server is linked with that same partner or
a browser link waits: a Server linked with no partner or another one
keeps its token until the new link completes and replaces it, and a
link that fails leaves the old one. The account service records the two programs
as partners, the token record keeps the partner, and every page groups a
device's two programs by that relation. `GET /local/account` answers
whether the Server is linked or linking, the account service it uses, its
partner (null for a link approved in the browser), whether a companion
link waits, and, given `?challenge=` of 64 lowercase hex digits, `proof`:
the base64 signature of the Server's key over
`hearthscale-local:<challenge>`, by which the platform knows it reached
this install's Server. An unlink whose removal the service refuses or
cannot take, other than a 401, keeps the token and says why. While linked
the Server reads the directory every five minutes, keeps the answer for
admission, in memory and in `directory.json` beside `device-token.json`
with the SHA-256 of the token it was read with (read at start, so a
Server that starts offline still lets in the account's devices on its
network; used only while that hash is the current token's; deleted at an
unlink and a 401), and reads it again on a peer it lacks, at most every 10
seconds, and at each `/local/directory` but one asked with `?kept=1`,
which answers the directory as last read; after each read, a 401 and an
unlink, the connections of peers with no grant that are not on the
account close. The account service keeps no presence: `/local/directory`
adds each Server's models, read over iroh from the daemon's own
endpoint, 5 seconds a Server, with `online` true where it answered (this
Server always), and to each platform `connected`, whether it holds a
connection to this Server now.

Chat takes three request shapes, each on its own route of the contract
plane and answered by the router in its own shape: OpenAI's Chat
Completions (`/v1/chat/completions`), Anthropic's Messages
(`/v1/messages`, and `/v1/messages/count_tokens`, which counts a request's
input tokens), and OpenAI's Responses (`/v1/responses`). llama.cpp makes
a chat completion of the other two shapes and answers each in its own;
`server::ChatRoute` holds what the Server does beside it. It reads a
request's parameters by the
chat completion it becomes and puts the model's settings the request
leaves out where llama.cpp reads them: the top level of a chat
completion, a Messages request's `system` or a Responses request's
`instructions` for the system prompt, and the other shapes'
`extra_params` for the rest. It turns the thinking level a request names
(`reasoning_effort`, `reasoning.effort`, Anthropic's `thinking` and
`output_config.effort`) into what the model's chat template takes. It
moves each run of system or developer messages after the start of the
chat (after a Messages request's `system`, a Responses request's
`instructions`, or the first message), in its order, to the start of the
user turn it belongs to, the user message right after the run, else the
one right before it, else a user message of its own: many chat templates
take a system message only first; the run's text goes before the user's
own text, so the model reads it as the context of the request; and the
turn stays the same from request to request, so the runtime's cache of
the conversation holds. It refuses what Anthropic's API refuses and
llama.cpp would not refuse as the request's fault: a Messages request
without `messages`, and `thinking` enabled without a budget. Every shape
loads the model, takes a turn, carries the adapters' weights, and loads
again once for a prompt longer than the context, whose refusal llama.cpp
states alike on every route; a request llama.cpp refuses as its fault
keeps llama.cpp's status. The answer it changes is a refusal of its own,
which takes the route's shape (`ChatRoute::shape`): the Server's error on
a chat completion, Anthropic's on Messages with the Server's `code`
beside Anthropic's `type`, OpenAI's on Responses. An overflow reads as
each API states one, on which its clients shorten the conversation:
Anthropic's `prompt is too long: <tokens> tokens > <context> maximum`,
and OpenAI's `context_length_exceeded`, which a streamed Responses
request receives in a `response.failed` event. A stream ends at its
shape's closing event (`[DONE]`, `message_stop`, `response.completed`),
and one cut short ends with the failure as the error event of its shape:
a `data` line with the error on a chat completion, `event: error` on
Messages, `event: response.failed` on Responses. An error event of
llama.cpp's own, which the start of a line marks, ends the stream the
same way, with llama.cpp's words. An answer's tokens count
toward the usage from llama.cpp's own timings where the answer carries
them, a chat completion and a streamed Responses answer, and otherwise
from the usage of its API, which states no speeds.

The contract plane carries Discover's reads of Hugging Face,
read-only and with no token, so an app or a paired platform finds the
public files this Server's runtimes run (`/control/discover` searches one
task, `/control/discover/{owner}/{repo}` lists one repository's runnable
files with their companion needs; the window's `/local/discover` routes
read the same with the person's token), and
`/v1/publishers/{owner}/picture` answers a Hub publisher's picture, which
`publisher_pictures.rs` reads with no token and keeps under
`publisher-pictures/`, a found one checked again after seven days and a
publisher without one after a day; chat, `/v1/embeddings` and
`/v1/rerank` (`vectors.rs`: the runtime embeds 64 texts at a time, each
part in a turn of its own, and a ranking request takes at most 64
documents; one whose `x-hearthscale-priority` header is `batch`, an
index's own work, waits until no request a person waits on runs on the
Server; an embedding or rerank model waits
for no model, takes what the graphics devices have left, and unloads only
an idle model not kept loaded and unused for two minutes, where the count
of models or system memory leaves no other room (`Need::beside`), and
gives way once idle: another load plans its window as though the idle
index model had unloaded, and the end of its request has every instance
it held back weigh a larger load at its next request, takes
one batch of context unless its
settings set one, reads each input in one physical batch, and runs below
normal priority, so the processor goes to the person's chat model first), and one queue
of media jobs (`render.rs`) for images, video, music,
speech and transcription, which `/control/renders` submits and follows and the
OpenAI routes under `/v1/images`, `/v1/videos` and `/v1/audio` also feed. A job kind is
an adapter of `adapters.rs`: the JSON Schema of its input on each model,
which `/control/models` lists in the model's `jobs` and a submit is
checked against, and the job it queues; on each lane
the interactive jobs, which the OpenAI routes and a request that says so
make, run before the batch. A job's files arrive before it as uploads
(`uploads.rs`): streamed bodies of `/control/uploads`, each its
requester's, kept once the free disk holds the length they state, and
removed when the job that took them ends, when the request that named
them is refused, on the requester's `DELETE`, or an hour after they came.
A job reads its pictures and recordings from those files, and keeps its
outputs as files under `jobs/` until they are taken. A recording of any
length is heard whole where its engine holds it, else in parts
`audio.rs` cuts at pauses. A media job, like a plan, is its requester's:
`/control/renders` and the `render/progress` frame show a job only to the
peer, or to loopback, that asked for it, a revoked peer's jobs are
cancelled, and `/local/renders` lists and cancels every job for the
Server's window. `streams.rs` serves the transcription streams
under `/v1/audio/transcriptions/streams`: on a model that does not stream,
it cuts the sound it takes at pauses and runs each segment as an
interactive job. The local
plane (`/local/*`) changes the host: runtimes, plans, settings, grants,
account linking, logs. On loopback it needs the install token. Its
management routes (`server::manage_router`, the dashboard's) are served
over iroh too, to a peer that manages this Server: Hearthscale on a
device of the account (a directory row of kind `platform`) unless it is
in `stopped-managers.json` (a file that can't be read stops them all), or
a granted peer in `managers.json` (`grants.rs`, the API & access page's
Can manage, `hearthd access manage`). Ids are kept as iroh prints them
(`grants::normal`). `require_manager` checks each request, so a switch
turned off refuses the next one. A peer may turn Can manage off, but only
loopback turns it on, and only loopback answers a knock with management.
A Server served with its setup page (`AppState::headless`: the image, or
`run --setup`) has nobody at it, so there any manager turns it on, every
device of the account always manages, and while the account has no
Hearthscale the Server keeps its one manager: neither switch nor revoke
removes the last (`server::kept`, under one lock with the change).
`/local/surfaces` names each row's `switch` for the asker; the
window, `hearthd access` and the dashboard read it. The window's page
comes from the client, so the route keeps its path across versions and a
row without `switch` shows none. The routes that act on this
device itself stay loopback only (`local_router`): its desktop
(`/local/open`, `/local/logs/open`), paths a picker here chose (import,
link, folder check), the account link, the client's installation beside
it, the appearance file and `/local/quit`; the routes they share a path
with refuse a request over iroh (`here_only`): saving the Hugging Face
token, moving the models folder, adding a fork, and the proof a challenge
to `/local/account` asks for. Over iroh, a build or a plan that installs
one comes only from a family's upstream or a fork already added
(`source_here_only`), Hugging Face is read without the token, and
`/local/account` leaves out the link's approval page. `diagnostics.rs`
keeps a 1,000-event buffer beside the rotating file log, redacted by
default.

`reqwest::Client::new()` reads the manual proxy of Windows' Internet
settings and sends calls to 127.0.0.1 to it, so every client of a
loopback address is built with `.no_proxy()`: `AppState::loopback` for
the routers and resident engines, and `client.rs` for the command
line's and the shell's calls to the daemon. Calls to the internet
(`AppState::http`) go through the proxy Windows names.

## The setup page

`hearthd run --setup ADDRESS` serves the setup page of a Server with no
screen on its network (`setup.rs`), from the `setup/` folder beside the
executable (`apps/landing`'s `build:setup`). The container image runs it on
`0.0.0.0:7285`. Until the Server has a manager (it is linked, or a
granted device manages it, `link::has_manager`), the page starts the
account link and shows its approval page instead of opening a browser on
the Server (`link::approval`), and answers the devices that ask to
reach the Server: a device allowed there also manages it. After that
the page shows only the state and refuses every change; one lock holds
each check with its write, and an answer acts only on a device that
waits. It has no sign-in: until the Server has a manager, a person who
reaches the page on its network can set it up. It answers only a device
on a private, shared or link-local address that names the Server by an IP
address, a single-label name, or a name under `.local`, `.lan`, `.home`,
`.internal` or `home.arpa`, so a site that rebinds its name to the Server
cannot reach it. A change takes a JSON body, which a page of another site
cannot send there without a preflight the listener never answers.

## The command line

`hearthd run` is the daemon; every other verb (`src/cli/`) is a client of
the local plane of the daemon already running, so the terminal and the
Server's window do one thing in one way — a revoked grant drops the peer's
connection, an approved plan is the plan the window would have approved.
`status`, `models`, `runtime`, `requests` (the daemon's plans), `access`
(its grants and knocks), `account`, `huggingface`, `telemetry`, `logs` and `stop` cover a
machine with no screen, named with the Server window's words; each listing takes
`--json` (`telemetry` prints its lists as JSON), and `models install`,
`models delete` and `runtime remove` ask first unless `--yes` is given. A verb whose argument is left out offers what fits
in an `inquire` picker, but only when stdin and stdout are both a terminal;
a script gets an error naming what to pass. `hello` checks a device's
handshake and `chat` streams one prompt's answer, over loopback or, with
`--node`, over iroh to another device. `run`, `id`, `token`, `service` and
the two verbs with `--node` work with no daemon: `id` reads the key files,
`service` writes what the platform uses to start a person's own programs —
a systemd user unit, a launchd agent, a logon entry — and everything else
says which command starts one.

A bare `hearthd` opens the dashboard (`src/cli/dashboard/`, ratatui), on
the window's pages: Overview, Explore, My models, Runtime, API & access and
Account. It reads the same routes again whenever the daemon's event
streams say something changed, every 3 seconds besides, and at once after
each action, and it runs the commands' own actions: each command's module keeps its rows, its states and which rows an
action fits, and both the tables and the dashboard draw from them. Where no daemon answers,
the dashboard starts one in its own process, logging only to the file, and
stops it on quit. `run`, `status` and the dashboard open with
`web/brand/terminal-mark.txt`, which `web/brand/generate-terminal-mark.mjs`
draws from the mark.

`apps/landing/public/install-hearthd.{sh,ps1}` install that command line
on a machine with no screen, from the `hearthd-<os>-<arch>` archive
`release.yml` publishes beside the client: the daemon and its setup page,
checked against the release's `SHA256SUMS`, into the
user's own folders and PATH.

## Lifetime

The desktop launches the Server with `--no-tray` and holds its stdin open;
EOF shuts down the daemon and engines. An independent Server keeps its tray.
`shell/src/lifecycle.rs` owns the daemon's runtime and exposes
start/status/shutdown to the dashboard, which stays open when inference is
stopped. Engine children get a null stdin so they cannot inherit the
ownership pipe.

`/local/restart`, the Restart server of a Server's window on another
device, sets `AppState::restart` and fires `quit`, as an installed update
does: `hearthd` starts its own program again once the runtime has stopped,
in place on Unix, so a container keeps running, and the window app starts
its daemon again in the same process. `/local/host` names the run's
`startedAt`, which the window waits on to change.

A router that ends on its own takes its models with it: the Server sees
the end within a quarter of a second, records the family's models out of
memory (which ends their pins), records `runtime_failed`, and reports the
runtime failed until the next model load starts the router again. A model
whose own process ends while its router runs on is recorded the same way,
and its next request loads it again. A request that a runtime stopped
before it answered fails as `engine_failed`, "The runtime stopped before
it answered. Send the request again."; an event stream it ended part way
closes with that failure as an `error` event, which the platform reads.

## Updates

A Server inside the desktop client updates with the client. Every other
package reads the release's `server.json`, Tauri's updater manifest, at
start and every hour (`server_update.rs`), and a release with a
`stagingPercentage` reaches the installs whose share in
`<data>/update-share` is below it. The archive's `hearthd` downloads its
`<os>-<arch>-hearthd` package, checks its minisign signature against the
key `build.rs` reads from `shell/tauri.conf.json`, starts the new program
with `--version`, since the signature names no version, then moves the
files it replaces into a backup folder and the new ones in, the program
last, and moves them back if a step fails. Once the daemon's runtime has
stopped, it starts the new program with the same arguments: in its place
on Unix, and on Windows beside it, waiting for it and exiting with its
exit code. The window app installs through Tauri's updater
(`shell/src/update.rs`) from the endpoint in `tauri.conf.json`, so
`HEARTHSCALE_MOCK_UPDATES` reaches only `hearthd`, and a container only
shows that a newer image is out. The window's Update row, `hearthd update` and
`hearthd status` read `/local/server-update`.

## Development

A separate Cargo workspace, which builds into its own `target/`:

```
cargo check --workspace
cargo build --release --workspace
```

The daemon lives inside the Server executable, so a daemon change needs the
release build staged into `apps/desktop/resources/inference` by
`tools/release/stage-resources.mjs`, which needs the platform's release
build too, before the dev desktop shows it. A dashboard change needs `pnpm build` in
`shell/ui` before that build, since the page is embedded at compile time.
No runtime binary is packaged: the daemon fetches each family's default build on
its first boot.

## Traps

- An `engines.json` that predates a new required field stops the boot;
  there is no migration, delete or rewrite the record. A `plans/*.json`
  that does not parse is logged and left out.
- An Electron main-process exception on the desktop opens a modal "Error"
  dialog that freezes every request to the platform; look for that window
  before hunting a deadlock in the Server.
- `tauri signer sign` needs `TAURI_SIGNING_PRIVATE_KEY` holding the key
  itself, not its path, and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; only the
  release's signing step has them.
- procps' `kill -9 -<group>` reads a group id from 1 to 64 as a signal
  number, which in a container is where the runtimes' groups are, so
  `supervise.rs` signals a group through `rustix`.

# Hardcoded

What code still names that data should hold: a model, a file, a repository, a
maker or a provider. Each entry says where it is, why it stays, and what
removes it. When an entry goes, its line goes.

- **Three voices.** `apps/inference/hearthd/src/model_packs.rs` lists three
  voice packs of the `tts-models` release of `k2-fsa/sherpa-onnx`:
  `kokoro-int8-multi-lang-v1_1`, `kokoro-int8-en-v0_19` and
  `vits-piper-en_US-amy-low-int8`. They stay because the api's offers take only
  Hugging Face sources, its add-row form reads only GGUF repositories, and the
  voices' Hugging Face repositories carry no task tag, so search finds them
  badly. The api offering voice packs, with their files and digests, removes
  them.
- **Whisper by name.** `apps/inference/hearthd/src/huggingface.rs` reads a
  `ggml-*.bin` file as a whisper.cpp model when its repository's name contains
  "whisper" or its task tag is speech recognition. Reading the file's own
  header, as GGUF files are read, removes it.
- **Anthropic's version header.** `apps/platform/models/src/openai.rs` sends
  `anthropic-version` to `api.anthropic.com` on the list of models, because
  that interface requires it. It names a provider's protocol, not a model. A
  provider row that carries its own headers removes it.
- **Two coding tools.** `apps/platform/contract/src/model_api.rs` names
  Claude Code (`claude`) and Codex (`codex`) as the tools that
  `hearthscale launch` starts, and `apps/platform/hearthp/src/cli/model_api.rs`
  sets each one up: Claude Code through `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`,
  `ANTHROPIC_MODEL`, `ANTHROPIC_DEFAULT_OPUS_MODEL`,
  `ANTHROPIC_DEFAULT_SONNET_MODEL`, `ANTHROPIC_DEFAULT_HAIKU_MODEL` and
  `CLAUDE_CODE_MAX_CONTEXT_TOKENS`, without `ANTHROPIC_API_KEY`; Codex
  through `-c` options that define the provider `hearthscale` (`base_url`,
  `wire_api = "responses"`, `env_key`) and select it, `model_context_window`,
  `-m` and `HEARTHSCALE_MODEL_API_TOKEN`. Settings → Model API names them
  too. They stay because each tool reads its address, token, model and
  context window under names only its maker defines, and the launcher must
  know them. Each tool's program, variables and options kept as data, which
  a release ships as it ships `engine-set.json`, removes them.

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
- **The coding tools.** `apps/platform/models/src/coding_tools.rs` holds the
  one table of the tools `hearthscale launch` starts, Claude Code (`claude`)
  and Codex (`codex`), and everything the launcher gives each one: the
  variables it sets (Claude Code's `ANTHROPIC_BASE_URL`, `ANTHROPIC_MODEL`,
  the `ANTHROPIC_DEFAULT_*_MODEL` variables, `CLAUDE_CODE_MAX_CONTEXT_TOKENS`
  and the token as `ANTHROPIC_AUTH_TOKEN`; Codex's token as
  `HEARTHSCALE_MODEL_API_TOKEN`), the variables it keeps from each, Claude
  Code's inline `--settings` and `--model`, and Codex's `--config` keys of
  the provider `hearthscale` (`base_url`, `wire_api`, `env_key`),
  `model_provider`, `model_context_window` and `--model`. The session state
  and Settings → Model API list the tools from the table. A new tool adds an
  entry to the table, a brand mark where it has one, and its docs. The
  table stays in code because each tool reads its address, token, model and
  context window under names only its maker defines; the same table kept as
  data, which a release ships as it ships `engine-set.json`, removes it.

# Managed inference runtimes

`diffusers.py` is Hearthscale's trusted, offline inference adapter. Models supply
configuration and safetensors, never Python code. MiniMax Music 3 uses Diffusers
0.40.0 and its component layout; the original `.pth` layout is not downloaded.

The platform-specific requirements files pin every dependency and its published
SHA-256 hashes. Python 3.12.12 is managed by uv, separately from system Python.
CUDA 13 wheels come from `https://download.pytorch.org/whl/cu130`; other wheels
come from PyPI. Installation uses `uv pip sync --require-hashes --only-binary :all:`.
Update the locks with uv's `pip compile --generate-hashes` for each target and
verify the resulting runtime through the Server UI before publishing it.

The low-memory group-offload mode moves the language model's leaves to the
GPU with synchronous transfers; streamed transfers would pin a second copy of
the model in host memory. Eight GB describes VRAM, not download size.

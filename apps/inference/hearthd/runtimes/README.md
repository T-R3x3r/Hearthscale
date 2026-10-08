# Managed inference runtimes

`diffusers.py` is Hearthscale's trusted, offline inference adapter for music
jobs. Models supply configuration and safetensors, never Python code. The worker loads whatever
modular pipeline a repository's `modular_model_index.json` names, provided the
installed Diffusers exports that class; its `--probe` lists those classes.

The platform-specific requirements files pin every dependency and its published
SHA-256 hashes. Python 3.12.12 is managed by uv, separately from system Python.
CUDA 13 wheels come from `https://download.pytorch.org/whl/cu130`; other wheels
come from PyPI. Installation uses `uv pip sync --require-hashes --only-binary :all:`.
Update the locks with uv's `pip compile --generate-hashes` for each target and
verify the resulting runtime through the Server UI before publishing it.

The worker runs in one of three memory modes: `none` keeps the whole pipeline
on the GPU, `model` moves each component there as it runs, and `group` moves
the heaviest component's leaves there with synchronous transfers; streamed
transfers would pin a second copy of the model in host memory. With a budget
from the Server's memory broker, PyTorch's allocator is held to it.

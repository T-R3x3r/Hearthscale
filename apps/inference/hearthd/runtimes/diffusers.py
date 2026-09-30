import json
import logging
import os
import sys
import traceback
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"


def emit(progress):
    print(json.dumps({"progress": progress}), flush=True)


def phase(message):
    print(json.dumps({"phase": message}), flush=True)


def probe(torch, diffusers, transformers):
    # The modular pipelines this environment exports, so the Server can
    # tell before a download whether a repository's pipeline class runs here.
    pipelines = sorted(name for name in dir(diffusers) if name.endswith("ModularPipeline"))
    print(json.dumps({"diffusers": diffusers.__version__, "torch": torch.__version__,
                      "transformers": transformers.__version__, "device": torch.cuda.get_device_name(),
                      "pipelines": pipelines}))


def largest_module(pipe, torch):
    modules = [c for c in pipe.components.values() if isinstance(c, torch.nn.Module)]
    return max(modules, key=lambda m: sum(p.numel() for p in m.parameters()), default=None)


def sampling_rate(pipe):
    rate = getattr(pipe, "sampling_rate", None)
    if rate:
        return int(rate)
    for component in pipe.components.values():
        config = getattr(component, "config", None)
        if config is not None and getattr(config, "sampling_rate", None):
            return int(config.sampling_rate)
    raise RuntimeError("The pipeline states no sampling rate for its audio")


def main():
    import torch
    import diffusers
    import transformers
    import soundfile as sf

    if not torch.cuda.is_available():
        raise RuntimeError("This runtime requires an NVIDIA GPU and a compatible CUDA driver.")
    if not torch.cuda.is_bf16_supported():
        raise RuntimeError("This runtime requires an NVIDIA GPU with bfloat16 support (Ampere or newer).")
    if sys.argv[1] == "--probe":
        probe(torch, diffusers, transformers)
        return

    phase("Importing model libraries")
    from diffusers import ComponentsManager, ModularPipeline
    from diffusers.hooks import apply_group_offloading

    request = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    if request["task"] != "music":
        raise ValueError("Unsupported Diffusers task: " + request["task"])
    root = str(Path(request["model"]).resolve(strict=True))
    config = request["config"]
    offload = config.get("offload", "group")
    manager = ComponentsManager()
    # With a budget from the Server's memory broker, PyTorch's allocator
    # fails past it instead of the driver moving memory to much slower
    # system memory, and the offload keeps components off the device past
    # it: its margin is stated against the free figure CUDA reports now,
    # so the two hold as memory changes.
    budget = request.get("budgetMib")
    margin = None
    if budget is not None:
        total = torch.cuda.get_device_properties(0).total_memory
        torch.cuda.set_per_process_memory_fraction(min(1.0, budget * 2**20 / total))
        margin = max(0, torch.cuda.mem_get_info()[0] - budget * 2**20)
    if offload != "none":
        if margin is None:
            manager.enable_auto_cpu_offload(device="cuda")
        else:
            manager.enable_auto_cpu_offload(device="cuda", memory_reserve_margin=margin)
    phase("Loading pipeline and component configuration")
    # The index names the pipeline's class; the class the installed library
    # exports under that name is what runs. Nothing the repository ships is
    # imported.
    pipe = ModularPipeline.from_pretrained(
        root, components_manager=manager, local_files_only=True, trust_remote_code=False
    )
    # What the request offers is matched to the pipeline's inputs before
    # any weight loads, so a request the pipeline cannot take fails fast.
    blocks = pipe.blocks
    accepted = set(blocks.input_names)
    seed = config.get("seed")
    if seed is None:
        seed = int.from_bytes(os.urandom(4), "little")
    duration = config.get("durationSeconds")
    offered = {
        "prompt": request["prompt"],
        "lyrics": request["lyrics"],
        "audio_duration": duration,
        "num_inference_steps": config.get("steps"),
        "guidance_scale": config.get("guidanceScale"),
        "generator": torch.Generator("cpu").manual_seed(seed),
        "output_type": "pt",
    }
    # An input the request leaves empty is not offered; the pipeline's own
    # default and its own required-input check decide what that means.
    inputs = {name: value for name, value in offered.items()
              if name in accepted and value is not None and value != ""}
    required = [p.name for p in blocks.inputs if p.required and p.name not in inputs]
    if required:
        raise ValueError("This pipeline needs inputs the music request does not carry: " + ", ".join(required))
    outputs = blocks.output_names
    if not outputs:
        raise RuntimeError("This pipeline declares no output")
    if "guidanceScale" in config and "guider" not in pipe.config_component_names and "guidance_scale" not in accepted:
        raise ValueError("This pipeline has no guidance scale to set")

    phase("Loading model weight shards into RAM")
    # A component that fails to load is a warning to Diffusers, which keeps
    # going; the warning's last line is the reason the failure reports.
    warnings = []
    handler = logging.Handler()
    handler.emit = lambda record: warnings.append(record.getMessage())
    logging.getLogger("diffusers").addHandler(handler)
    pipe.load_components(dtype=torch.bfloat16, pretrained_model_name_or_path=root, local_files_only=True)
    logging.getLogger("diffusers").removeHandler(handler)
    if pipe.null_component_names:
        reason = warnings[-1].strip().splitlines()[-1] if warnings else "no reason was logged"
        raise RuntimeError("Components did not load: " + ", ".join(pipe.null_component_names) + " (" + reason + ")")
    if offload == "none":
        pipe.to("cuda")
    elif offload == "group":
        # Low-memory mode keeps the heaviest component's leaves in RAM
        # and streams each to the GPU as it runs.
        heaviest = largest_module(pipe, torch)
        if heaviest is not None:
            apply_group_offloading(heaviest, onload_device=torch.device("cuda"),
                                   offload_type="leaf_level", use_stream=False)

    if "guidanceScale" in config and "guider" in pipe.config_component_names:
        spec = pipe.get_component_spec("guider")
        spec.config = {**dict(spec.config or {}), "guidance_scale": config["guidanceScale"]}
        pipe.update_components(guider=spec.create())

    phase("Generating audio")
    # Progress is measurable only where the pipeline states how many frames
    # a second of audio takes; otherwise the bar stays indeterminate. A
    # language-model wrapper is called through its inner model, frame by
    # frame, so that is where the frames are counted.
    frame_rate = getattr(pipe, "frame_rate", None)
    counted = largest_module(pipe, torch)
    counted = getattr(counted, "model", counted)
    frames = 0

    def frame_progress(_module, _args, _result):
        nonlocal frames
        frames += 1
        if frame_rate and duration and frames % 10 == 0:
            emit(min(0.85, 0.05 + 0.8 * frames / (duration * frame_rate)))

    handle = counted.register_forward_hook(frame_progress) if counted is not None else None
    emit(0.05)
    with torch.inference_mode():
        audio = pipe(**inputs, output=outputs[0])
    if handle is not None:
        handle.remove()
    if not hasattr(audio, "__len__") or len(audio) == 0:
        raise RuntimeError("The pipeline returned no audio")
    audio = audio[0]
    if hasattr(audio, "float"):
        audio = audio.float().cpu().numpy()
    emit(0.95)
    phase("Encoding WAV audio")
    sf.write(request["output"], audio.T, sampling_rate(pipe), subtype="PCM_16")
    emit(1.0)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        traceback.print_exc()
        print(json.dumps({"error": f"{type(error).__name__}: {error}"}), flush=True)
        sys.exit(1)

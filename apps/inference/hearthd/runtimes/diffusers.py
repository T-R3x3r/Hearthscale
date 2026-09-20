import json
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


def main():
    import torch
    import diffusers
    import transformers
    import soundfile as sf

    if not torch.cuda.is_available():
        raise RuntimeError("This runtime requires an NVIDIA GPU and a compatible CUDA driver.")
    if not torch.cuda.is_bf16_supported():
        raise RuntimeError("Music 3 requires an NVIDIA GPU with bfloat16 support (Ampere or newer).")
    if sys.argv[1] == "--probe":
        print(json.dumps({"diffusers": diffusers.__version__, "torch": torch.__version__,
                          "transformers": transformers.__version__, "device": torch.cuda.get_device_name()}))
        return

    phase("Importing model libraries")
    from diffusers import ComponentsManager, MiniMaxMusic3ModularPipeline
    from diffusers.hooks import apply_group_offloading

    request = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    if request["task"] != "music":
        raise ValueError("Unsupported Diffusers task: " + request["task"])
    root = str(Path(request["model"]).resolve(strict=True))
    config = request["config"]
    duration = config.get("durationSeconds", 30.0)
    offload = config.get("offload", "group")
    manager = ComponentsManager()
    if offload != "none":
        manager.enable_auto_cpu_offload(device="cuda")
    phase("Loading pipeline and component configuration")
    pipe = MiniMaxMusic3ModularPipeline.from_pretrained(
        root, components_manager=manager, local_files_only=True, trust_remote_code=False
    )
    phase("Loading model weight shards into RAM")
    pipe.load_components(dtype=torch.bfloat16, pretrained_model_name_or_path=root,
                         local_files_only=True, trust_remote_code=False)
    if offload == "none":
        pipe.to("cuda")
    elif offload == "group":
        apply_group_offloading(pipe.language_model, onload_device=torch.device("cuda"),
                               offload_type="leaf_level", use_stream=False)
    if "guidanceScale" in config:
        pipe.update_components(guider=diffusers.ClassifierFreeGuidance(guidance_scale=config["guidanceScale"]))
    phase("Generating audio tokens with GPU / CPU offloading" if offload != "none" else "Generating audio tokens on GPU")
    emit(0.05)
    frames = 0

    def frame_progress(_module, _args, _result):
        nonlocal frames
        frames += 1
        if frames % 10 == 0:
            emit(min(0.85, 0.05 + 0.8 * frames / (duration * pipe.frame_rate)))

    handle = pipe.language_model.model.register_forward_hook(frame_progress)
    seed = config.get("seed")
    if seed is None:
        seed = int.from_bytes(os.urandom(4), "little")
    with torch.inference_mode():
        audio = pipe(prompt=request["prompt"], lyrics=request["lyrics"].strip() or "[instrumental]",
                     audio_duration=duration, num_inference_steps=config.get("steps", 30),
                     generator=torch.Generator("cuda").manual_seed(seed),
                     output_type="pt", output="audios")[0]
    handle.remove()
    emit(0.95)
    phase("Encoding WAV audio")
    sf.write(request["output"], audio.T.float().cpu().numpy(), pipe.sampling_rate, subtype="PCM_16")
    emit(1.0)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        traceback.print_exc()
        print(json.dumps({"error": f"{type(error).__name__}: {error}"}), flush=True)
        sys.exit(1)

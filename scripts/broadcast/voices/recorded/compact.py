"""Single-scene VibeVoice worker. Use render_one.py for the resource guard."""
import gc
import json
from pathlib import Path
import sys
import time

from batch import conversation
from render_one import MIB, memory


def tiles(rows, block=2048):
    """Safetensors rejects a slice ending beyond the last row, even on the last tile."""
    for start in range(0, rows, block):
        yield start, min(start + block, rows)


def fill(model, source, key):
    """Stream one weight into its final allocation. No duplicate FP32 audio model."""
    import torch

    parent, attr = key.rsplit(".", 1)
    layer = model.get_submodule(parent)
    target = getattr(layer, attr)
    half = key.startswith("model.language_model.layers.")
    dtype = torch.bfloat16 if half else torch.float32
    if not target.is_meta or min(memory()) < 3000 + target.numel() * (2 if half else 4) // MIB:
        raise RuntimeError("Unexpected weight or low memory before " + key)
    data = torch.empty(target.shape, device="cuda:0", dtype=dtype)
    if target.numel() > 64 * MIB:
        src = source.get_slice(key)
        if list(src.get_shape()) != list(target.shape) or src.get_dtype() != "BF16":
            raise ValueError(key)
        for start, end in tiles(target.shape[0]):
            data[start:end].copy_(src[start:end].to(dtype))
    else:
        src = source.get_tensor(key)
        if src.dtype != torch.bfloat16 or src.shape != target.shape:
            raise ValueError(key)
        if half:
            data.copy_(src)
        else:
            dest = data.view(-1)
            for i, block in enumerate(src.reshape(-1).split(2 * MIB)):
                offset = i * 2 * MIB
                dest[offset:offset + block.numel()].copy_(block.float())
    setattr(layer, attr, torch.nn.Parameter(data, requires_grad=False))


def load(directory, mark):
    import torch
    from safetensors import safe_open
    from transformers import AutoConfig, VibeVoiceForConditionalGeneration

    from perform import halve

    config = AutoConfig.from_pretrained(directory, local_files_only=True)
    with torch.device("meta"):
        model = VibeVoiceForConditionalGeneration(config)
    model.generation_config = type(model.generation_config).from_pretrained(directory, local_files_only=True)
    index = json.loads((directory / "model.safetensors.index.json").read_text())["weight_map"]
    if len(index) != 1204 or set(index) != set(model.state_dict()) - {"lm_head.weight"}:
        raise ValueError("Expected the local BF16 VibeVoice 1.5B checkpoint with a tied head")
    seen = set()
    for part in sorted(set(index.values())):
        path = (directory / part).resolve()
        if path.parent != directory or path.suffix != ".safetensors":
            raise ValueError("Unexpected shard path")
        with safe_open(str(path), framework="pt", device="cpu", backend="pread") as source:
            for key in source.keys():
                if key in seen or index[key] != part:
                    raise ValueError(key)
                fill(model, source, key)
                seen.add(key)
                if len(seen) % 180 == 0:
                    mark(f"{len(seen)} tensors")
        mark(part)
    if seen != set(index):
        raise ValueError("Missing checkpoint tensors")

    # These two non-persistent buffers were created on meta and are absent from the files.
    lm = model.model.language_model
    model.lm_head.weight = lm.embed_tokens.weight
    lm.rotary_emb = type(lm.rotary_emb)(lm.config).to("cuda:0")
    head = model.model.diffusion_head
    head.timestep_embedding = type(head.timestep_embedding)(config.diffusion_head_config).to("cuda:0")
    for layer in lm.layers:
        halve(layer)
    model.eval().requires_grad_(False)
    for name, param in model.named_parameters():
        dtype = torch.bfloat16 if name.startswith("model.language_model.layers.") else torch.float32
        if not param.is_cuda or param.dtype != dtype:
            raise RuntimeError("Wrong dtype or device " + name)
    if not all(t.is_cuda for t in model.buffers()):
        raise RuntimeError("Missing CUDA buffer")
    gc.collect()
    torch.cuda.empty_cache()
    mark("loaded final precision")
    return model


def reference_once(core, release):
    """Only the prompt uses audio input. Keep the decoder and semantic encoder alive."""
    original = core.get_audio_features
    consumed = False

    def once(*args, **kwargs):
        nonlocal consumed
        if consumed:
            raise RuntimeError("Second reference request requires a fresh scene")
        result = original(*args, **kwargs)
        consumed = True
        release()
        return result

    core.get_audio_features = once


def render(item, directory):
    start = time.monotonic()
    print("initial RAM and commit", memory())
    import torch
    from transformers import AutoProcessor

    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    processor = AutoProcessor.from_pretrained(directory, local_files_only=True)
    processor.tokenizer.padding_side = "left"
    print("processor", memory())
    free, total = torch.cuda.mem_get_info(0)
    budget = min(9290 * MIB, free - 1100 * MIB)
    if budget < 8490 * MIB:
        raise RuntimeError("Insufficient free GPU memory")
    torch.cuda.set_per_process_memory_fraction(budget / total, 0)
    print(torch.cuda.get_device_name(0), "torch cap MiB", budget // MIB)

    def mark(stage):
        torch.cuda.synchronize(0)
        free = torch.cuda.mem_get_info(0)[0] // MIB
        head = memory()
        print(round(time.monotonic() - start, 2), stage, "host", head, "free GPU", free,
              "allocated/reserved/peak_reserved", torch.cuda.memory_allocated() // MIB,
              torch.cuda.memory_reserved() // MIB, torch.cuda.max_memory_reserved() // MIB)
        if min(head) < 2900 or free < 820:
            raise RuntimeError("Memory margin")

    mark("context")
    model = load(directory, mark)
    core = model.model
    torch.manual_seed(item["seed"])
    inputs = processor.apply_chat_template(
        [conversation(item)], padding=True, return_dict=True, tokenize=True, add_generation_prompt=True
    ).to(model.device, model.dtype)
    mark("inputs")
    frames = 0

    def release():
        mark("reference complete")
        core.audio_tower.encoder = torch.nn.Identity()
        if (core.audio_tower.device.type != "cuda" or not next(core.audio_tower.decoder.parameters()).is_cuda
                or not next(core.semantic_tokenizer_encoder.parameters()).is_cuda):
            raise RuntimeError("Decoder or semantic encoder moved off GPU")
        gc.collect()
        torch.cuda.empty_cache()
        mark("reference encoder released")

    def frame(module, args, output):
        nonlocal frames
        frames += 1
        if frames == 1:
            if not isinstance(core.audio_tower.encoder, torch.nn.Identity):
                raise RuntimeError("Missing reference")
            mark("first frame before cache release")
            torch.cuda.empty_cache()
        if frames in (1, 5) or frames % 40 == 0:
            mark(f"audio frame {frames}")

    reference_once(core, release)
    core.semantic_tokenizer_encoder.register_forward_hook(frame)
    with torch.inference_mode():
        wave, = model.generate(**inputs, guidance_scale=item["cfg"], max_new_tokens=item["max"])
    mark("generated")
    if wave is None or not frames or not torch.isfinite(wave).all():
        raise RuntimeError("Invalid audio")
    path = Path(item["out"])
    tmp = path.with_suffix(".partial.wav")
    if path.exists() or tmp.exists():
        raise FileExistsError(path)
    try:
        processor.save_audio([wave], str(tmp))
        tmp.rename(path)
    finally:
        tmp.unlink(missing_ok=True)
    print("Saved", path.name, path.stat().st_size, "bytes", frames, "frames")


if __name__ == "__main__":
    selected, directory = map(Path, sys.argv[1:])
    item, = json.loads(selected.read_text(encoding="utf8"))
    render(item, directory)

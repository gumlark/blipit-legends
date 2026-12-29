"""Run equal-sized scenes together on CUDA using the same VibeVoice checkpoint as perform.py.

Usage: python batch.py takes.json model_dir [batch_size]
Only uses installed torch operators and local weights. Keep groups and their order fixed for retakes.
"""
import json
import os
import sys
import time
from itertools import groupby
from pathlib import Path


def conversation(take):
    turns, seen = [], set()
    for role, group in groupby(take["lines"], lambda line: line[0]):
        text = take.get("join", " ... ").join(line for _, line in group)
        content = [{"type": "text", "text": text}]
        if role not in seen:
            content.append({"type": "audio", "path": take["voices"][role]})
            seen.add(role)
        turns.append({"role": role, "content": content})
    return turns


def load(directory):
    from transformers import VibeVoiceForConditionalGeneration

    from perform import HALF, halve

    # Loading the whole checkpoint as float32 on the CPU first can exhaust Windows commit space.
    model = VibeVoiceForConditionalGeneration.from_pretrained(
        directory, dtype=HALF, device_map="cuda", use_kernels=False, local_files_only=True
    ).eval()
    core = model.model
    for param in core.parameters(recurse=False):
        param.data = param.data.float()
    for name, layer in core.named_children():
        if name != "language_model":
            layer.float()
    for layer in [core.language_model.embed_tokens, core.language_model.norm, model.lm_head]:
        layer.float()
    for layer in core.language_model.layers:
        halve(layer)
    return model


def groups(takes, size):
    if size < 1:
        raise ValueError("Batch size must be positive")
    for cfg, series in groupby(takes, lambda t: t.get("cfg", 1.4)):
        rows = list(series)
        for i in range(0, len(rows), size):
            yield cfg, rows[i:i + size]


def main():
    import torch
    from transformers import AutoProcessor

    sheet, directory = sys.argv[1:3]
    size = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    torch.set_num_threads(2)
    takes = json.loads(Path(sheet).read_text(encoding="utf8"))
    if size < 1 or len({Path(t["out"]) for t in takes}) != len(takes):
        raise ValueError("Use a positive group size and a distinct output for each take")
    if all(Path(t["out"]).is_file() for t in takes):
        return
    processor = AutoProcessor.from_pretrained(directory, local_files_only=True)
    processor.tokenizer.padding_side = "left"
    model = load(directory)
    for cfg, batch in groups(takes, size):
        if all(Path(t["out"]).is_file() for t in batch):
            continue
        started = time.monotonic()
        torch.manual_seed(batch[0]["seed"])
        inputs = processor.apply_chat_template(
            [conversation(t) for t in batch], padding=True, return_dict=True,
            tokenize=True, add_generation_prompt=True
        ).to(model.device, model.dtype)
        with torch.inference_mode():
            waves = model.generate(
                **inputs, guidance_scale=cfg, max_new_tokens=max(t["max"] for t in batch)
            )
        for wave, take in zip(waves, batch, strict=True):
            output = Path(take["out"])
            if output.exists():
                continue
            if wave is None:
                raise RuntimeError(f"No audio for {output}")
            output.parent.mkdir(parents=True, exist_ok=True)
            tmp = output.with_suffix(".partial.wav")
            try:
                processor.save_audio([wave], str(tmp))
                os.replace(tmp, output)
            finally:
                tmp.unlink(missing_ok=True)
        print(batch[0]["out"], len(batch), round(time.monotonic() - started), "s", flush=True)


if __name__ == "__main__":
    main()

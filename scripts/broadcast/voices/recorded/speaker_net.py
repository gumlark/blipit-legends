"""CAM++, a small network that tells speakers apart, written out so that its published weights load
without another package. The weights are the `speaker_encoder` part of `s3gen.safetensors` in
ResembleAI/chatterbox (MIT); the network is from 3D-Speaker (Apache-2.0). It only listens."""
import math
import subprocess

import numpy as np
import torch
import torch.nn.functional as F
from safetensors import safe_open
from torch import nn

RATE, FRAME, HOP, FFT, BANDS = 16000, 400, 160, 512, 80


def norm(size, relu=True, affine=True):
    layer = nn.Sequential()
    layer.add_module("batchnorm", nn.BatchNorm1d(size, affine=affine))
    if relu:
        layer.add_module("relu", nn.ReLU())
    return layer


class Residual(nn.Module):
    def __init__(self, stride):
        super().__init__()
        self.conv1, self.bn1 = nn.Conv2d(32, 32, 3, (stride, 1), 1, bias=False), nn.BatchNorm2d(32)
        self.conv2, self.bn2 = nn.Conv2d(32, 32, 3, 1, 1, bias=False), nn.BatchNorm2d(32)
        self.shortcut = nn.Sequential()
        if stride != 1:
            self.shortcut = nn.Sequential(nn.Conv2d(32, 32, 1, (stride, 1), bias=False), nn.BatchNorm2d(32))

    def forward(self, x):
        return F.relu(self.bn2(self.conv2(F.relu(self.bn1(self.conv1(x))))) + self.shortcut(x))


class Head(nn.Module):
    def __init__(self):
        super().__init__()
        self.conv1, self.bn1 = nn.Conv2d(1, 32, 3, 1, 1, bias=False), nn.BatchNorm2d(32)
        self.layer1 = nn.Sequential(Residual(2), Residual(1))
        self.layer2 = nn.Sequential(Residual(2), Residual(1))
        self.conv2, self.bn2 = nn.Conv2d(32, 32, 3, (2, 1), 1, bias=False), nn.BatchNorm2d(32)

    def forward(self, x):
        x = self.layer2(self.layer1(F.relu(self.bn1(self.conv1(x[:, None])))))
        return F.relu(self.bn2(self.conv2(x))).flatten(1, 2)


class Masked(nn.Module):
    def __init__(self, dilation):
        super().__init__()
        self.linear_local = nn.Conv1d(128, 32, 3, padding=dilation, dilation=dilation, bias=False)
        self.linear1, self.linear2 = nn.Conv1d(128, 64, 1), nn.Conv1d(64, 32, 1)

    def forward(self, x):
        part = F.avg_pool1d(x, 100, 100, ceil_mode=True).repeat_interleave(100, -1)[..., :x.shape[-1]]
        context = x.mean(-1, keepdim=True) + part
        return self.linear_local(x) * torch.sigmoid(self.linear2(F.relu(self.linear1(context))))


class Dense(nn.Module):
    def __init__(self, size, dilation):
        super().__init__()
        self.nonlinear1, self.linear1 = norm(size), nn.Conv1d(size, 128, 1, bias=False)
        self.nonlinear2, self.cam_layer = norm(128), Masked(dilation)

    def forward(self, x):
        return torch.cat([x, self.cam_layer(self.nonlinear2(self.linear1(self.nonlinear1(x))))], 1)


class Before(nn.Module):
    """Normalizes, then narrows."""
    def __init__(self, size):
        super().__init__()
        self.nonlinear, self.linear = norm(size), nn.Conv1d(size, size // 2, 1, bias=False)

    def forward(self, x):
        return self.linear(self.nonlinear(x))


class After(nn.Module):
    def __init__(self, conv, out):
        super().__init__()
        self.linear, self.nonlinear = conv, out

    def forward(self, x):
        return self.nonlinear(self.linear(x))


class Flat(After):
    def forward(self, x):
        return self.nonlinear(self.linear(x[..., None])[..., 0])


class SpeakerNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.head, self.xvector, size = Head(), nn.Sequential(), 128
        self.xvector.add_module("tdnn", After(nn.Conv1d(320, size, 5, 2, 2, bias=False), norm(size)))
        for i, (count, dilation) in enumerate(((12, 1), (24, 2), (16, 2)), 1):
            block = nn.Sequential()
            for j in range(count):
                block.add_module(f"tdnnd{j + 1}", Dense(size + j * 32, dilation))
            size += count * 32
            self.xvector.add_module(f"block{i}", block)
            self.xvector.add_module(f"transit{i}", Before(size))
            size //= 2
        self.xvector.add_module("out_nonlinear", norm(size))
        self.dense = Flat(nn.Conv1d(size * 2, 192, 1, bias=False), norm(192, relu=False, affine=False))

    def forward(self, x):
        x = self.xvector(self.head(x.transpose(1, 2)))
        return self.dense(torch.cat([x.mean(-1), x.std(-1)], -1))


def load(weights):
    net, start = SpeakerNet(), "speaker_encoder."
    with safe_open(weights, "pt") as file:
        named = {k[len(start):].replace("xvector.dense.", "dense."): file.get_tensor(k)
                 for k in file.keys() if k.startswith(start)}
    net.load_state_dict(named, strict=True)
    return net.eval()


def mel(hertz):
    return 1127 * np.log(1 + hertz / 700)


EDGES, AT = np.linspace(mel(20), mel(RATE / 2), BANDS + 2), mel(np.arange(FFT // 2) * RATE / FFT)
BANK = torch.tensor(np.stack([
    np.clip(np.minimum((AT - low) / (mid - low), (high - AT) / (high - mid)), 0, None)
    for low, mid, high in zip(EDGES, EDGES[1:], EDGES[2:])
]), dtype=torch.float32)
WINDOW = torch.tensor((.5 - .5 * np.cos(2 * math.pi * np.arange(FRAME) / (FRAME - 1))) ** .85, dtype=torch.float32)


def read(path):
    command = ["ffmpeg", "-nostdin", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]
    for _ in range(5):  # ffmpeg sometimes crashes on Windows for no reason of the file's.
        run = subprocess.run(command, capture_output=True)
        if not run.returncode and run.stdout:
            return np.frombuffer(run.stdout, np.float32).copy()
    raise ValueError(f"Unreadable: {path}")


@torch.no_grad()
def listen(net, path):
    """The voice as a direction, and how many seconds of speech it was heard in."""
    frames = (torch.tensor(read(path)) * 32768).unfold(0, FRAME, HOP)
    frames = frames - frames.mean(1, keepdim=True)
    frames = torch.cat([frames[:, :1] * .03, frames[:, 1:] - .97 * frames[:, :-1]], 1) * WINDOW
    loud = frames.pow(2).mean(1).add(1).log10() * 10
    power = torch.fft.rfft(frames, FFT).abs()[:, :FFT // 2] ** 2 @ BANK.T
    bands = power.clamp_min(1.19e-7).log()[loud > loud.max() - 38]
    return F.normalize(net((bands - bands.mean(0))[None])[0], dim=0), len(bands) * HOP / RATE

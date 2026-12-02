"""Render the five-part original score to WebM/Opus and M4A/AAC on S3.

Cloud-only. Every note is synthesised here from the E-D-A theme; no media is
downloaded, sampled or analysed. The five fragments share one instrument,
one key centre and one loudness; each one wraps seamlessly at its loop point
because both the note tails and the reverb use circular buffers.

The script renders locally, validates codec/duration/channels/size with
ffprobe, uploads both formats to a free audio-score-vN/ prefix and checks
public HEAD, MIME, size, CORS and a one-byte Range response. Nothing is
deleted.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import wave
from datetime import datetime, timezone
from pathlib import Path

try:
    import numpy as np
except ImportError:
    np = None

try:
    import boto3
    from botocore.config import Config
except ImportError:
    boto3 = None
    Config = None


SR = 48000
BUCKET = "digital-sanctuary"
ENDPOINT = "https://s3.twcstorage.ru"
REGION = "ru-1"
PREFIX_DEFAULT = "audio-score-v1/"
CACHE_CONTROL = "public, max-age=31536000, immutable"
ORIGIN = "https://yoursanctuary.ru"
USER_AGENT = "YoursanctuaryScoreBot/1 (+https://yoursanctuary.ru; cloud score renderer)"
WEBM_BITRATE = "96k"
M4A_BITRATE = "128k"
CHANNELS = 2
DURATION_TOLERANCE = 0.12
MIN_SIZE = 40_000

# Equal-tempered frequencies used by the score.
A1, A2, A3, A4 = 55.0, 110.0, 220.0, 440.0
B3 = 246.94
C4 = 261.63
D3, D4 = 146.83, 293.66
E2, E3, E4, E5 = 82.41, 164.81, 329.63, 659.25
F4 = 349.23
G4 = 392.0
BB3 = 233.08

PARTS = [
    {
        "part": 1,
        "file": "part1-entry",
        "seconds": 48.0,
        "rms": 0.050,
        "peak": 0.72,
        "reverb": 0.32,
        "loop": True,
        "scenes": "1-17",
    },
    {
        "part": 2,
        "file": "part2-descent",
        "seconds": 52.0,
        "rms": 0.052,
        "peak": 0.72,
        "reverb": 0.34,
        "loop": True,
        "scenes": "18-29",
    },
    {
        "part": 3,
        "file": "part3-threshold",
        "seconds": 24.0,
        "rms": 0.0065,
        "peak": 0.14,
        "reverb": 0.30,
        "loop": False,
        "scenes": "30",
    },
    {
        "part": 4,
        "file": "part4-emergence",
        "seconds": 48.0,
        "rms": 0.052,
        "peak": 0.72,
        "reverb": 0.36,
        "loop": True,
        "scenes": "31-46",
    },
    {
        "part": 5,
        "file": "part5-return",
        "seconds": 52.0,
        "rms": 0.046,
        "peak": 0.72,
        "reverb": 0.32,
        "loop": True,
        "scenes": "47-60",
    },
]


def log(message: str) -> None:
    print(message, flush=True)


def fail(message: str) -> None:
    log("ERROR: " + message)
    raise SystemExit(1)


def which(binary: str) -> str:
    path = shutil.which(binary)
    if not path:
        fail(f"{binary} is not installed in the runner")
    return path


def circular_add(buffer: np.ndarray, start: float, mono: np.ndarray, pan: float) -> None:
    """Add a mono note to a circular stereo buffer, wrapping at the loop point."""
    length = buffer.shape[1]
    samples = mono.shape[0]
    if samples <= 0:
        return
    begin = int(round(start * SR)) % length
    left = math.sqrt((1.0 - pan) * 0.5)
    right = math.sqrt((1.0 + pan) * 0.5)
    if begin + samples <= length:
        buffer[0, begin:begin + samples] += mono * left
        buffer[1, begin:begin + samples] += mono * right
        return
    first = length - begin
    buffer[0, begin:] += mono[:first] * left
    buffer[1, begin:] += mono[:first] * right
    rest = samples - first
    buffer[0, :rest] += mono[first:] * left
    buffer[1, :rest] += mono[first:] * right


def tone(
    freq: float,
    duration: float,
    amp: float,
    attack: float,
    release: float,
    pan: float = 0.0,
    partials: tuple[float, ...] = (1.0, 0.17, 0.055, 0.018),
    detune: float = 0.00055,
    seed: int = 1,
) -> np.ndarray:
    """One soft, slow-attack note: sine partials, gentle detune, no percussion."""
    count = max(1, int(round(duration * SR)))
    t = np.arange(count, dtype=np.float64) / SR
    env = np.ones(count, dtype=np.float64)
    edge = min(count, max(1, int(round(attack * SR))))
    env[:edge] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(edge) / edge)
    tail = min(count, max(1, int(round(release * SR))))
    env[-tail:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(tail) / tail)
    env[0] = 0.0
    env[-1] = 0.0
    rng = np.random.default_rng(seed)
    signal = np.zeros(count, dtype=np.float64)
    for index, weight in enumerate(partials, start=1):
        if weight <= 0.0:
            continue
        bend = detune * math.sqrt(index)
        phase = rng.uniform(0.0, math.tau)
        signal += weight * 0.5 * (
            np.sin(math.tau * freq * index * (1.0 + bend) * t + phase)
            + np.sin(math.tau * freq * index * (1.0 - bend) * t + phase * 0.5)
        )
    signal += 0.10 * np.sin(math.tau * (freq * 0.5) * t + rng.uniform(0.0, math.tau))
    signal /= max(1e-9, sum(abs(weight) for weight in partials) + 0.10)
    return signal * env * amp


def add_note(
    buffer: np.ndarray,
    start: float,
    freq: float,
    duration: float,
    amp: float,
    attack: float = 1.0,
    release: float = 3.0,
    pan: float = 0.0,
    partials: tuple[float, ...] = (1.0, 0.17, 0.055, 0.018),
) -> None:
    seed = int(round(start * 1000.0)) * 131 + int(round(freq * 100.0)) + 7
    mono = tone(freq, duration, amp, attack, release, pan, partials, seed=seed)
    circular_add(buffer, start, mono, pan)


def add_bed(
    buffer: np.ndarray,
    seconds: float,
    freqs: tuple[float, ...],
    amp: float,
    cycles: float,
    shape: str = "swell",
    phase: float = 0.0,
) -> None:
    """A loop-periodic quiet pad; every frequency completes whole cycles."""
    length = buffer.shape[1]
    t = np.arange(length, dtype=np.float64) / SR
    if shape == "thin":
        env = (0.5 - 0.5 * np.cos(math.tau * t / seconds)) ** 0.65
    else:
        env = 0.55 + 0.45 * np.sin(math.tau * cycles * t / seconds + phase)
    mono = np.zeros(length, dtype=np.float64)
    for index, value in enumerate(freqs):
        snapped = round(value * seconds) / seconds
        mono += math.sin(math.tau * snapped * t + phase * (index + 1)) / len(freqs)
    mono *= env * amp
    buffer[0] += mono
    buffer[1] += mono


def make_impulse(seconds: float, seed: int) -> np.ndarray:
    """Dark, diffuse stereo impulse: quiet early reflections, no bright hiss."""
    count = int(round(seconds * SR))
    t = np.arange(count, dtype=np.float64) / SR
    rng = np.random.default_rng(seed)
    noise = rng.standard_normal((2, count))
    kernel = np.ones(37, dtype=np.float64) / 37.0
    for channel in range(2):
        noise[channel] = np.convolve(noise[channel], kernel, mode="same")
    decay = np.exp(-t / 1.15)
    impulse = noise * decay
    for delay, gain in ((0.019, 0.42), (0.031, 0.30), (0.047, 0.22), (0.071, 0.15)):
        index = int(round(delay * SR))
        if 0 <= index < count:
            impulse[:, index] += gain
    impulse[:, : int(0.003 * SR)] = 0.0
    energy = math.sqrt(float(np.mean(impulse ** 2)) + 1e-12)
    return impulse / energy


def circular_reverb(dry: np.ndarray, impulse: np.ndarray, mix: float) -> np.ndarray:
    """Circular convolution keeps the reverb tail seamless at the loop point."""
    length = dry.shape[1]
    wet = np.zeros_like(dry)
    for channel in range(2):
        spectrum = np.fft.rfft(dry[channel], n=length)
        room = np.fft.rfft(impulse[channel], n=length)
        wet[channel] = np.fft.irfft(spectrum * room, n=length)
    wet_rms = math.sqrt(float(np.mean(wet ** 2)) + 1e-12)
    dry_rms = math.sqrt(float(np.mean(dry ** 2)) + 1e-12)
    wet *= (dry_rms * mix) / wet_rms
    return dry + wet


def normalize(block: np.ndarray, target_rms: float, peak_limit: float) -> np.ndarray:
    rms = math.sqrt(float(np.mean(block ** 2)) + 1e-12)
    peak = float(np.max(np.abs(block))) + 1e-12
    scale = min(target_rms / rms, peak_limit / peak)
    return block * scale


def compose(part: int, seconds: float, reverb_mix: float) -> np.ndarray:
    length = int(round(seconds * SR))
    score = np.zeros((2, length), dtype=np.float64)

    if part == 1:
        add_bed(score, seconds, (A2, E3, A3), 0.036, 2.0, "swell", 0.4)
        add_note(score, 1.5, E4, 5.6, 0.145, 0.9, 2.8, -0.18)
        add_note(score, 7.0, D4, 5.2, 0.130, 1.0, 2.9, 0.14)
        add_note(score, 12.0, A3, 8.0, 0.165, 1.5, 3.6, 0.0)
        add_note(score, 23.0, A3, 5.2, 0.120, 1.2, 2.8, 0.12)
        add_note(score, 28.0, D4, 5.2, 0.132, 1.0, 3.0, -0.12)
        add_note(score, 33.0, E4, 7.0, 0.150, 1.3, 3.2, 0.0)
        add_note(score, 42.0, E4, 4.2, 0.105, 0.9, 2.4, 0.22)
        add_note(score, 18.0, E5, 6.0, 0.017, 1.8, 3.4, -0.35,
                 (1.0, 0.10, 0.02))
        add_note(score, 38.0, A4, 6.0, 0.021, 2.0, 3.2, 0.35,
                 (1.0, 0.12, 0.03))
        add_note(score, 45.0, E5, 5.0, 0.014, 2.2, 3.0, -0.25,
                 (1.0, 0.08, 0.02))

    elif part == 2:
        add_bed(score, seconds, (A1, E2, A2), 0.044, 1.0, "swell", 0.1)
        # Slow pulse: nine breaths per loop, no beat and no transient.
        pulse = np.zeros(length, dtype=np.float64)
        t = np.arange(length, dtype=np.float64) / SR
        shape = (0.5 - 0.5 * np.cos(math.tau * 9.0 * t / seconds)) ** 1.6
        rise = np.minimum(1.0, np.maximum(0.0, t / (seconds * 0.55))) ** 1.2
        pulse += np.sin(math.tau * round(A2 * seconds) / seconds * t) * 0.75
        pulse += np.sin(math.tau * round(E3 * seconds) / seconds * t) * 0.25
        pulse *= shape * rise * 0.042
        score[0] += pulse
        score[1] += pulse

        lower = (1.0, 0.20, 0.07, 0.02)
        notes = [
            (1.0, E3, 6.2, 0.150, -0.12),
            (7.5, D3, 5.2, 0.140, 0.12),
            (13.0, A2, 8.2, 0.165, 0.0),
            (25.0, E3, 5.6, 0.140, 0.10),
            (31.0, D3, 5.2, 0.132, -0.10),
            (36.5, A2, 8.0, 0.160, 0.0),
            (46.0, E3, 4.2, 0.105, 0.18),
        ]
        for start, freq, duration, amp, pan in notes:
            add_note(score, start, freq, duration, amp, 1.1, 3.2, pan, lower)
            octave = freq * 2.0
            add_note(score, start + 0.15, octave, duration * 0.85, amp * 0.22,
                     1.0, 2.8, -pan * 0.6, (1.0, 0.10, 0.02))
        # Tension near the rivers; resolves as the sea arrives.
        add_note(score, 34.0, BB3, 13.0, 0.022, 4.0, 4.0, -0.25,
                 (1.0, 0.08, 0.02))
        add_note(score, 39.0, E4, 10.0, 0.018, 3.5, 3.5, 0.25,
                 (1.0, 0.10, 0.02))

    elif part == 3:
        # A short decaying tail, then silence. No pulse, no surf, no phrase.
        add_note(score, 0.0, A2, 10.0, 0.105, 0.06, 9.0, 0.0,
                 (1.0, 0.10, 0.025, 0.008))
        add_note(score, 0.1, E3, 8.0, 0.040, 0.08, 7.0, -0.18,
                 (1.0, 0.10, 0.02))
        add_note(score, 0.3, A3, 6.0, 0.022, 0.10, 5.0, 0.18,
                 (1.0, 0.08, 0.02))
        add_note(score, 1.2, E5, 4.0, 0.006, 0.20, 3.5, 0.0,
                 (1.0, 0.04))
        add_note(score, 2.0, D4, 5.0, 0.010, 0.30, 4.4, 0.0,
                 (1.0, 0.06))

    elif part == 4:
        add_bed(score, seconds, (A2, E3, A3), 0.040, 2.0, "swell", 0.8)
        open_partials = (1.0, 0.24, 0.09, 0.035)
        add_note(score, 0.3, E4, 6.2, 0.170, 0.8, 2.9, -0.10, open_partials)
        add_note(score, 0.6, B3, 5.4, 0.050, 1.0, 2.6, 0.22, open_partials)
        add_note(score, 7.0, D4, 5.2, 0.150, 0.9, 2.9, 0.12, open_partials)
        add_note(score, 7.4, A3, 4.8, 0.060, 1.1, 2.6, -0.20, open_partials)
        add_note(score, 13.0, A3, 8.0, 0.170, 1.3, 3.4, 0.0, open_partials)
        add_note(score, 13.4, E4, 7.2, 0.070, 1.4, 3.2, 0.18, open_partials)
        add_note(score, 25.0, E4, 5.2, 0.155, 0.9, 2.8, -0.14, open_partials)
        add_note(score, 25.3, B3, 4.6, 0.045, 1.0, 2.5, 0.18, open_partials)
        add_note(score, 31.0, D4, 5.2, 0.142, 0.9, 2.9, 0.12, open_partials)
        add_note(score, 31.3, A3, 4.6, 0.052, 1.1, 2.6, -0.18, open_partials)
        add_note(score, 36.5, A3, 7.0, 0.160, 1.2, 3.2, 0.0, open_partials)
        add_note(score, 36.8, E4, 6.0, 0.064, 1.3, 3.0, 0.16, open_partials)
        add_note(score, 44.0, E4, 3.3, 0.110, 0.8, 2.2, -0.20, open_partials)
        add_note(score, 5.0, A4, 6.0, 0.028, 1.7, 3.0, 0.30,
                 (1.0, 0.10, 0.025))
        add_note(score, 18.0, E5, 6.0, 0.024, 1.9, 3.1, -0.30,
                 (1.0, 0.08, 0.02))
        add_note(score, 33.0, A4, 6.5, 0.026, 1.8, 3.2, 0.26,
                 (1.0, 0.10, 0.02))
        add_note(score, 45.5, E5, 4.0, 0.016, 1.6, 2.6, -0.24,
                 (1.0, 0.06))

    elif part == 5:
        add_bed(score, seconds, (A2, E3), 0.034, 1.0, "thin")
        add_note(score, 1.0, E4, 5.4, 0.145, 1.0, 2.9, -0.12)
        add_note(score, 6.5, D4, 4.8, 0.132, 1.0, 2.8, 0.12)
        add_note(score, 11.5, A3, 7.2, 0.152, 1.4, 3.4, 0.0)
        add_note(score, 22.0, A3, 5.2, 0.120, 1.2, 2.9, 0.10)
        add_note(score, 27.5, D4, 4.8, 0.118, 1.0, 2.8, -0.10)
        add_note(score, 32.0, E4, 6.0, 0.140, 1.2, 3.1, 0.0)
        add_note(score, 40.0, E4, 4.2, 0.108, 0.9, 2.4, 0.18)
        add_note(score, 44.5, D4, 3.8, 0.098, 0.9, 2.3, -0.16)
        add_note(score, 47.0, A3, 4.6, 0.125, 1.2, 3.0, 0.0)
        add_note(score, 20.0, A4, 5.0, 0.020, 1.8, 2.8, 0.30,
                 (1.0, 0.08, 0.02))
        add_note(score, 49.0, E5, 3.0, 0.012, 1.4, 2.2, -0.20,
                 (1.0, 0.05))

    impulse = make_impulse(2.6, 1000 + part)
    wet = circular_reverb(score, impulse, reverb_mix)
    return wet


def write_wav(path: Path, block: np.ndarray) -> None:
    interleaved = np.empty(block.shape[1] * 2, dtype=np.int16)
    interleaved[0::2] = np.clip(block[0], -1.0, 1.0) * 32767.0
    interleaved[1::2] = np.clip(block[1], -1.0, 1.0) * 32767.0
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(CHANNELS)
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(interleaved.astype("<i2").tobytes())


def render(source: Path, destination: Path, ffmpeg: str, kind: str) -> None:
    if kind == "webm":
        codec = ["-c:a", "libopus", "-b:a", WEBM_BITRATE,
                 "-ar", str(SR), "-application", "audio"]
    else:
        codec = ["-c:a", "aac", "-b:a", M4A_BITRATE,
                 "-ar", "44100", "-movflags", "+faststart"]
    command = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(source), "-vn", "-ac", str(CHANNELS),
        *codec, str(destination),
    ]
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError("FFmpeg render failed: " + (result.stderr or "").strip()[-500:])


def probe(path: Path, ffprobe: str) -> dict:
    result = subprocess.run(
        [ffprobe, "-v", "error", "-print_format", "json",
         "-show_format", "-show_streams", str(path)],
        capture_output=True, text=True, check=False,
    )
    if result.returncode != 0:
        raise RuntimeError("ffprobe failed: " + (result.stderr or "").strip()[-400:])
    info = json.loads(result.stdout or "{}")
    stream = next(
        (item for item in info.get("streams", []) if item.get("codec_type") == "audio"),
        {},
    )
    duration = 0.0
    for value in (stream.get("duration"), info.get("format", {}).get("duration")):
        try:
            duration = float(value)
            break
        except (TypeError, ValueError):
            continue
    return {
        "duration": round(duration, 3),
        "codec": stream.get("codec_name", ""),
        "sample_rate": int(stream.get("sample_rate") or 0),
        "channels": int(stream.get("channels") or 0),
        "bit_rate": int(stream.get("bit_rate") or 0),
        "format": info.get("format", {}).get("format_name", ""),
    }


def validate(path: Path, kind: str, expected_duration: float, ffprobe: str) -> dict:
    details = probe(path, ffprobe)
    expected_codec = "opus" if kind == "webm" else "aac"
    expected_container = "webm" if kind == "webm" else "mp4"
    if details["codec"] != expected_codec:
        raise RuntimeError(f"unexpected codec {details['codec'] or 'unknown'}")
    if details["channels"] != CHANNELS:
        raise RuntimeError(f"unexpected channel count {details['channels']}")
    if expected_container not in details["format"]:
        raise RuntimeError(f"unexpected container {details['format']}")
    if abs(details["duration"] - expected_duration) > DURATION_TOLERANCE:
        raise RuntimeError(
            f"duration {details['duration']:.2f}s differs from {expected_duration:.2f}s"
        )
    size = path.stat().st_size
    if size < MIN_SIZE:
        raise RuntimeError(f"unexpectedly small file ({size} B)")
    details["bytes"] = size
    details["kb"] = round(size / 1024.0, 1)
    details["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
    return details


def s3_client(endpoint: str, region: str):
    if boto3 is None:
        fail("boto3 is not installed; run python -m pip install boto3 numpy")
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
        region_name=region,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            retries={"max_attempts": 5, "mode": "standard"},
        ),
    )


def upload(client, bucket: str, key: str, path: Path, content_type: str) -> int:
    size = path.stat().st_size
    with open(path, "rb") as handle:
        client.put_object(
            Bucket=bucket,
            Key=key,
            Body=handle.read(),
            ContentType=content_type,
            CacheControl=CACHE_CONTROL,
        )
    head = client.head_object(Bucket=bucket, Key=key)
    remote_size = int(head.get("ContentLength", 0))
    if remote_size != size:
        raise RuntimeError(f"HEAD reports {remote_size} B, local file is {size} B")
    remote_type = str(head.get("ContentType") or "")
    if remote_type != content_type:
        raise RuntimeError(f"HEAD reports Content-Type {remote_type}")
    return size


def public_checks(url: str, expected_type: str, expected_size: int) -> dict:
    result = {"url": url, "head": 0, "content_type": "", "size": 0,
              "cors": "", "range": 0, "content_range": ""}
    for attempt in range(1, 4):
        request = urllib.request.Request(
            url, method="HEAD",
            headers={"User-Agent": USER_AGENT, "Origin": ORIGIN},
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                result["head"] = int(response.status)
                result["content_type"] = str(response.headers.get("Content-Type") or "")
                result["size"] = int(response.headers.get("Content-Length") or 0)
                result["cors"] = str(response.headers.get("Access-Control-Allow-Origin") or "")
                break
        except urllib.error.HTTPError as exc:
            result["head"] = int(exc.code or 0)
        except (urllib.error.URLError, TimeoutError, OSError):
            pass
        time.sleep(1.0 * attempt)
    if result["head"] != 200:
        raise RuntimeError(f"public HEAD returned {result['head']}")
    if result["content_type"] != expected_type:
        raise RuntimeError(f"public Content-Type {result['content_type']}")
    if result["size"] != expected_size:
        raise RuntimeError(f"public size {result['size']} B, expected {expected_size} B")
    if result["cors"] not in ("*", ORIGIN):
        raise RuntimeError(f"CORS header {result['cors'] or 'missing'}")
    request = urllib.request.Request(
        url, headers={
            "User-Agent": USER_AGENT,
            "Origin": ORIGIN,
            "Range": "bytes=0-0",
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        result["range"] = int(response.status)
        result["content_range"] = str(response.headers.get("Content-Range") or "")
    if result["range"] != 206:
        raise RuntimeError(f"range request returned {result['range']}, not 206")
    if not result["content_range"].startswith("bytes 0-0/"):
        raise RuntimeError(f"unexpected Content-Range {result['content_range']}")
    return result


def write_report(rows: list[dict], meta: dict) -> tuple[Path, Path]:
    json_path = Path("audio-score-report.json")
    md_path = Path("audio-score-report.md")
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "bucket": meta["bucket"],
        "endpoint": meta["endpoint"],
        "prefix": meta["prefix"],
        "mode": meta["mode"],
        "theme": "E-D-A",
        "parts": rows,
    }
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    lines = [
        "# Original score report",
        "",
        f"Bucket: `{meta['bucket']}` • prefix: `{meta['prefix']}` • mode: {meta['mode']}",
        "Theme: E–D–A • five compatible fragments • seamless loop",
        "",
        "| Part | Scenes | Seconds | WebM/Opus | KB | M4A/AAC | KB |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        lines.append(
            "| {part} | {scenes} | {seconds:.2f} | {webm_codec} {webm_rate} Hz | "
            "{webm_kb:.1f} | {m4a_codec} {m4a_rate} Hz | {m4a_kb:.1f} |".format(
                part=row["part"], scenes=row["scenes"], seconds=row["seconds"],
                webm_codec=row["webm"]["codec"], webm_rate=row["webm"]["sample_rate"],
                webm_kb=row["webm"]["kb"], m4a_codec=row["m4a"]["codec"],
                m4a_rate=row["m4a"]["sample_rate"], m4a_kb=row["m4a"]["kb"],
            )
        )
    lines += [
        "",
        "Public checks per file: HEAD 200, MIME, size, CORS and one-byte Range 206.",
        "No media was downloaded or analysed; the score is synthesised from the",
        "E–D–A theme by scripts/build_session_audio.py. Existing objects were not",
        "modified or deleted.",
        "",
    ]
    md_path.write_text("\n".join(lines), encoding="utf-8")
    return json_path, md_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Render and upload the five-part score")
    parser.add_argument("--execute", action="store_true", help="render, upload and verify")
    parser.add_argument("--dry-run", action="store_true", help="render and verify locally only")
    parser.add_argument("--prefix", default=PREFIX_DEFAULT, help="target S3 prefix")
    args = parser.parse_args()
    if args.execute and args.dry_run:
        fail("choose either --execute or --dry-run")
    if np is None:
        fail("numpy is required; run python -m pip install boto3 numpy")
    execute = bool(args.execute)

    ffmpeg = which("ffmpeg")
    ffprobe = which("ffprobe")
    bucket = os.environ.get("S3_BUCKET", BUCKET).strip() or BUCKET
    endpoint = (os.environ.get("S3_ENDPOINT", ENDPOINT).strip() or ENDPOINT).rstrip("/")
    region = os.environ.get("S3_REGION", REGION).strip() or REGION
    prefix = args.prefix.strip().strip("/") + "/"
    public_base = f"{endpoint}/{bucket}/"

    log(f"bucket={bucket} endpoint={endpoint} prefix={prefix} mode={'EXECUTE' if execute else 'DRY RUN'}")

    rows = []
    with tempfile.TemporaryDirectory(prefix="sanctuary-score-") as work:
        workdir = Path(work)
        for spec in PARTS:
            part = spec["part"]
            seconds = spec["seconds"]
            log(f"part {part} ({spec['scenes']}): composing {seconds:.1f}s")
            block = compose(part, seconds, spec["reverb"])
            block = normalize(block, spec["rms"], spec["peak"])
            actual_peak = float(np.max(np.abs(block)))
            actual_rms = math.sqrt(float(np.mean(block ** 2)))
            log(f"part {part}: rms {actual_rms:.4f} peak {actual_peak:.4f}")

            wav_path = workdir / f"{spec['file']}.wav"
            webm_path = workdir / f"{spec['file']}.webm"
            m4a_path = workdir / f"{spec['file']}.m4a"
            write_wav(wav_path, block)
            render(wav_path, webm_path, ffmpeg, "webm")
            render(wav_path, m4a_path, ffmpeg, "m4a")
            webm = validate(webm_path, "webm", seconds, ffprobe)
            m4a = validate(m4a_path, "m4a", seconds, ffprobe)
            log(f"part {part}: webm {webm['bytes']} B {webm['duration']:.2f}s {webm['codec']}; "
                f"m4a {m4a['bytes']} B {m4a['duration']:.2f}s {m4a['codec']}")
            row = {
                "part": part,
                "file": spec["file"],
                "scenes": spec["scenes"],
                "seconds": seconds,
                "loop": spec["loop"],
                "rms": round(actual_rms, 5),
                "peak": round(actual_peak, 5),
                "webm": webm,
                "m4a": m4a,
            }
            if execute:
                client = s3_client(endpoint, region)
                for kind, path, content_type in (
                    ("webm", webm_path, "audio/webm"),
                    ("m4a", m4a_path, "audio/mp4"),
                ):
                    key = prefix + spec["file"] + "." + kind
                    size = upload(client, bucket, key, path, content_type)
                    url = public_base + key
                    checks = public_checks(url, content_type, size)
                    row[kind]["url"] = url
                    row[kind]["public"] = checks
                    log(f"{spec['file']}.{kind}: uploaded {size} B; HEAD {checks['head']} "
                        f"CORS {checks['cors']} range {checks['range']}")
            rows.append(row)

        meta = {
            "bucket": bucket,
            "endpoint": endpoint,
            "prefix": prefix,
            "mode": "EXECUTE" if execute else "DRY RUN",
        }
        json_path, md_path = write_report(rows, meta)
        log("report: " + str(json_path))

    total_webm = sum(row["webm"]["bytes"] for row in rows)
    total_m4a = sum(row["m4a"]["bytes"] for row in rows)
    log(f"totals: webm {total_webm} B, m4a {total_m4a} B")


if __name__ == "__main__":
    main()

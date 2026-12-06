import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import statistics
import subprocess
import tempfile
import re

import boto3
from botocore.exceptions import ClientError

ROOT = Path(__file__).resolve().parents[1]
DEST = "color_synced/"
EXT = {".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi", ".mts", ".m2ts", ".mpg", ".mpeg", ".3gp"}

def run(*args):
    return subprocess.check_output(args, stderr=subprocess.PIPE, text=True)

def probe(path):
    data = json.loads(run("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)))
    return next(s for s in data["streams"] if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic"))

def conversion(s):
    def tag(key, default):
        value = s.get(key)
        return default if value in (None, "unknown", "unspecified") else value
    t = tag("color_transfer", "bt709")
    hdr = t in ("smpte2084", "arib-std-b67")
    dv = next((x for x in s.get("side_data_list", []) if "DOVI" in x.get("side_data_type", "")), None)
    if dv and (dv.get("dv_profile") == 5 or not hdr):
        raise ValueError("Dolby Vision without supported HDR base layer; manual conversion required")
    p = tag("color_primaries", "bt2020" if hdr else "bt709")
    m = tag("color_space", "bt2020nc" if hdr else "bt709")
    rng = "full" if s.get("color_range") == "pc" or s.get("pix_fmt", "").startswith("yuvj") else "limited"
    base = f"zscale=pin={p}:tin={t}:min={m}:rin={rng}"
    if hdr:
        return base + ":t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=mobius:desat=2,zscale=t=bt709:m=bt709:r=limited,format=yuv420p"
    return base + ":p=bt709:t=bt709:m=bt709:r=limited,format=yuv420p"

def grade(src, base):
    # Sample luminance across the entire clip, not frame-by-frame gain.
    result = run("ffmpeg", "-hide_banner", "-loglevel", "error", "-filter_threads", "1", "-i", str(src), "-an", "-vf", base + ",fps=2,scale=160:-2,signalstats,metadata=print:file=-", "-f", "null", "-")
    def median(name):
        vals = re.findall(r"lavfi.signalstats." + name + r"=([0-9.]+)", result)
        return statistics.median(map(float, vals))
    avg, low, high = median("YAVG"), median("YLOW"), median("YHIGH")
    brightness = max(-0.045, min(0.045, (105-avg)/219 * 0.15))
    contrast = max(0.92, min(1.08, 1 + (135-(high-low))/400))
    return f"eq=brightness={brightness:.5f}:contrast={contrast:.5f}:saturation=0.98"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prefix", default="")
    ap.add_argument("--journey20", action="store_true")
    ap.add_argument("--journey-rest", action="store_true")
    ap.add_argument("--upscale4k", action="store_true")
    ap.add_argument("--mode", choices=["dry_run", "full"], default="dry_run")
    args = ap.parse_args()
    bucket = os.environ["S3_BUCKET"]
    client = boto3.client("s3", endpoint_url=os.getenv("S3_ENDPOINT") or "https://s3.twcstorage.ru", region_name=os.getenv("S3_REGION") or "ru-1", aws_access_key_id=os.environ["S3_ACCESS_KEY"], aws_secret_access_key=os.environ["S3_SECRET_KEY"])
    dest = "color_synced_4k/" if args.upscale4k else DEST
    lut = ROOT / "color.cube"
    recipe = hashlib.sha256(Path(__file__).read_bytes() + (lut.read_bytes() if lut.exists() else b"")).hexdigest()
    count = failed = skipped = 0
    report = []
    keys = ["mp4-1080-new/sc-05.mp4","mp4-1080-pexels/px-01-28716851.mp4","mp4-1080-new/sc-10.mp4","mp4-1080-pexels/px-17-35319003.mp4","mp4-1080-new/sc-09.mp4","mp4-1080-pexels/px-03-30682768.mp4","mp4-1080-new/sc-03.mp4","mp4-1080-new/sc-02.mp4","mp4-1080-new/sc-07.mp4","mp4-1080-pexels/px-04-28462206.mp4","mp4-1080-pexels/px-16-32039323.mp4","mp4-1080-new/sc-16.mp4","mp4-1080-pexels/px-02-38839630.mp4","mp4-1080-new/sc-08.mp4","mp4-1080-pexels/px-05-5873218.mp4","mp4-1080-new/sc-18.mp4","mp4-1080-pexels/px-19-16193169.mp4","mp4-1080-pexels/px-06-27692774.mp4","mp4-1080-pexels/px-18-16546157.mp4","mp4-1080-pexels/px-08-8859850.mp4"]
    if args.journey_rest:
        keys = ["mp4-1080-new/sc-14.mp4","mp4-1080-pexels/px-21-20545943.mp4","mp4-1080-new/sc-12.mp4","mp4-1080-pexels/px-09-28992162.mp4","mp4-1080-new/sc-28.mp4","mp4-1080-new/sc-15.mp4","mp4-1080-new/sc-17.mp4","mp4-1080-pexels/px-22-40384693.mp4","mp4-1080-pexels/px-24-32282066.mp4","mp4-1080-pexels/px-15-36687354.mp4","mp4-1080-new/sc-21.mp4","mp4-1080-pexels/px-10-38952301.mp4","mp4-1080-new/sc-24.mp4","mp4-1080-new/sc-20.mp4","mp4-1080-pexels/px-11-40323728.mp4","mp4-1080-new/sc-19.mp4","mp4-1080-pexels/px-25-32043628.mp4","mp4-1080-new/sc-22.mp4","mp4-1080-new/sc-06.mp4","mp4-1080-pexels/px-07-36805605.mp4","mp4-1080-pexels/px-12-28903256.mp4","mp4-1080-new/sc-04.mp4","mp4-1080-new/sc-13.mp4","mp4-1080-pexels/px-26-40346192.mp4","mp4-1080-new/sc-23.mp4","mp4-1080-pexels/px-27-30830800.mp4","mp4-1080-new/sc-25.mp4","mp4-1080-pexels/px-20-34461995.mp4","mp4-1080-pexels/px-13-31862745.mp4","mp4-1080-new/sc-26.mp4","mp4-1080-pexels/px-29-27977624.mp4","mp4-1080-new/sc-29.mp4","mp4-1080-new/sc-27.mp4","mp4-1080-pexels/px-28-26974682.mp4","mp4-1080-new/sc-30.mp4","mp4-1080-new/sc-01.mp4","mp4-1080-pexels/px-14-17701266.mp4","mp4-1080-new/sc-11.mp4","mp4-1080-pexels/px-23-32995163.mp4","mp4-1080-pexels/px-30-38391515.mp4"]
    def selected():
        for k in keys:
            obj = client.head_object(Bucket=bucket, Key=k)
            yield {"Contents": [dict(obj, Key=k, Size=obj["ContentLength"])]}
    pages = selected() if (args.journey20 or args.journey_rest) else client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=args.prefix)
    for page in pages:
        for obj in page.get("Contents", []):
            key = obj["Key"]
            if key.startswith((DEST, "color_synced_4k/")) or Path(key).suffix.lower() not in EXT:
                continue
            # Preserve MP4 paths; append .mp4 to other extensions to avoid collisions.
            target = dest + key + ("" if key.lower().endswith(".mp4") else ".mp4")
            identity = hashlib.sha256((key + obj["ETag"] + str(obj["Size"]) + str(obj["LastModified"])).encode()).hexdigest()
            try:
                if args.mode == "full":
                    try:
                        meta = client.head_object(Bucket=bucket, Key=target)["Metadata"]
                        if meta.get("source-id") == identity and meta.get("recipe") == recipe:
                            skipped += 1
                            continue
                    except ClientError as exc:
                        if exc.response["Error"]["Code"] not in ("404", "NoSuchKey", "NotFound"):
                            raise
                count += 1
                with tempfile.TemporaryDirectory() as tmp:
                    if shutil.disk_usage(tmp).free < obj["Size"] * 4 + 1024**3:
                        raise RuntimeError("Insufficient disk space")
                    src = Path(tmp) / ("input" + Path(key).suffix)
                    out = Path(tmp) / "output.mp4"
                    client.download_file(bucket, key, str(src))
                    s = probe(src)
                    base = conversion(s)
                    vf = base + "," + grade(src, base)
                    if lut.exists():
                        shutil.copyfile(lut, Path(tmp) / "color.cube")
                        vf += ",format=gbrp,lut3d=file=color.cube"
                    if args.upscale4k:
                        if (s["width"], s["height"]) != (1080, 1920):
                            raise ValueError("Expected native vertical 1080p source")
                        vf += ",scale=2160:3840:flags=lanczos,unsharp=5:5:0.25:5:5:0.0"
                    vf += ",pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p"
                    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-filter_threads", "1", "-i", str(src), "-map", f"0:{s['index']}", "-map", "0:a?", "-vf", vf, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "24M" if args.upscale4k else "8M" if min(s["width"], s["height"]) > 720 else "3M", "-bufsize", "48M" if args.upscale4k else "16M" if min(s["width"], s["height"]) > 720 else "6M", "-c:a", "aac", "-b:a", "128k", "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "-movflags", "+faststart", "-map_metadata", "-1", str(out)], cwd=tmp, check=True)
                    check = probe(out)
                    if args.upscale4k and (check["width"], check["height"]) != (2160, 3840):
                        raise RuntimeError("4K dimension validation failed")
                    expected = {"codec_name":"h264","pix_fmt":"yuv420p","color_space":"bt709","color_transfer":"bt709","color_primaries":"bt709","color_range":"tv"}
                    if any(check.get(k) != v for k,v in expected.items()):
                        raise RuntimeError("Output metadata validation failed")
                    subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(out),"-f","null","-"],check=True)
                    if args.mode == "full":
                        client.upload_file(str(out), bucket, target, ExtraArgs={"ContentType":"video/mp4","Metadata":{"source-id":identity,"recipe":recipe}})
                    else:
                        Path("color-preview").mkdir(exist_ok=True)
                        shutil.copyfile(out, Path("color-preview") / f"{count}.mp4")
                    report.append({"source":key,"target":target,"bytes":out.stat().st_size,"filter":vf})
                    print("OK", repr(key), flush=True)
            except Exception as exc:
                failed += 1
                print("FAILED", repr(key), str(exc), flush=True)
            if args.mode == "dry_run" and count >= (40 if args.journey_rest else 20 if args.journey20 else 3):
                break
        if args.mode == "dry_run" and count >= (20 if args.journey20 else 3):
            break
    Path("color-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print(f"attempted={count} skipped={skipped} failed={failed}")
    if failed or not (count or skipped):
        raise SystemExit(1)

if __name__ == "__main__":
    main()

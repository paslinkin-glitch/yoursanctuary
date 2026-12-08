#!/usr/bin/env python3
"""Upload exactly 30 explicitly approved, openly licensed Fate recordings."""
import argparse
import hashlib
import json
import os
import subprocess
import tempfile
import urllib.request
from pathlib import Path
from urllib.parse import urlparse
import boto3
from botocore.config import Config

KEY_PREFIX = "releases/ys-audio-v30/m4a/"
CONTENT_TYPE = "audio/mp4"
CACHE_CONTROL = "public, max-age=3600"
LICENSES = {"CC0-1.0", "CC-BY-3.0", "CC-BY-4.0", "Public-Domain"}

def fail(message):
    raise SystemExit(message)

def s3_client(bucket: str, endpoint: str, region: str):
    if boto3 is None:
        fail("boto3 is not installed; run python -m pip install boto3")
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


def upload_loop(client, bucket: str, key: str, path: Path) -> int:
    size = path.stat().st_size
    with open(path, "rb") as handle:
        client.put_object(
            Bucket=bucket,
            Key=key,
            Body=handle.read(),
            ContentType=CONTENT_TYPE,
            CacheControl=CACHE_CONTROL,
        )
    head = client.head_object(Bucket=bucket, Key=key)
    remote_size = int(head.get("ContentLength", 0))
    if remote_size and remote_size != size:
        raise RuntimeError(f"HEAD reports {remote_size} B, local file is {size} B")
    return size



def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--manifest", default="scripts/fate-audio-v30.json")
    args = parser.parse_args()
    rows = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    if len(rows) != 30:
        fail("Exactly 30 approved tracks required")
    seen = set()
    for row in rows:
        for field in ("artist", "title", "source_url", "download_url", "license", "license_url"):
            if not isinstance(row.get(field), str) or not row[field].strip():
                fail("Missing manifest field: " + field)
        if row["license"] not in LICENSES:
            fail("Unsupported license: " + row["license"])
        for field in ("source_url", "download_url", "license_url"):
            if urlparse(row[field]).scheme != "https":
                fail("HTTPS required: " + field)
        identity = (row["artist"].casefold(), row["title"].casefold())
        if identity in seen:
            fail("Duplicate track")
        seen.add(identity)
    execute = args.execute and not args.dry_run
    bucket = os.environ.get("S3_BUCKET") or "digital-sanctuary"
    if bucket != "digital-sanctuary":
        fail("Unexpected bucket")
    report = []
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        hashes = set()
        for i, row in enumerate(rows, 1):
            source = root / f"source-{i}"
            target = root / f"fate-{i:02d}.m4a"
            request = urllib.request.Request(row["download_url"], headers={"User-Agent":"YoursanctuaryAudio/30"})
            with urllib.request.urlopen(request, timeout=120) as response, source.open("wb") as out:
                data = response.read(100 * 1024 * 1024 + 1)
                if len(data) > 100 * 1024 * 1024:
                    fail("Source exceeds size limit")
                out.write(data)
            digest = hashlib.sha256(data).hexdigest()
            if digest in hashes:
                fail("Duplicate audio source")
            hashes.add(digest)
            subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-i",str(source),"-vn","-af","loudnorm=I=-20:TP=-3:LRA=11","-c:a","aac","-b:a","192k","-ar","44100","-ac","2","-movflags","+faststart",str(target)],check=True)
            probe = json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(target)]))
            stream = next(x for x in probe["streams"] if x["codec_type"] == "audio")
            if stream["codec_name"] != "aac" or stream["sample_rate"] != "44100" or stream["channels"] != 2 or float(probe["format"]["duration"]) < 10:
                fail("Invalid rendered audio")
            report.append(dict(row, key=KEY_PREFIX+target.name, bytes=target.stat().st_size, sha256=hashlib.sha256(target.read_bytes()).hexdigest(), status="RENDERED"))
        # All 30 must render successfully before any overwrite.
        if execute:
            client = s3_client(bucket, os.environ["S3_ENDPOINT"], os.environ.get("S3_REGION") or "ru-1")
            for i, row in enumerate(report, 1):
                target = root / f"fate-{i:02d}.m4a"
                upload_loop(client,bucket,row["key"],target)
                remote = client.get_object(Bucket=bucket,Key=row["key"])["Body"].read()
                if hashlib.sha256(remote).hexdigest() != row["sha256"]:
                    fail("Remote checksum mismatch: "+row["key"])
                row["status"] = "UPLOADED"
            client.put_object(Bucket=bucket,Key=KEY_PREFIX+"credits.json",Body=json.dumps(report,ensure_ascii=False).encode(),ContentType="application/json")
        Path("audio-replace-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")

if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Prepare the exact approved lab assets. No network or writes to S3."""
import argparse, hashlib, json, pathlib, tarfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
def sha(p):
    with p.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--media-dir',required=True,type=pathlib.Path)
    parser.add_argument('--output',required=True,type=pathlib.Path)
    args=parser.parse_args()
    manifest=ROOT/'docs/freedom-v2-assets.json'
    rows=json.loads(manifest.read_text())
    assert len(rows)==36 and len({r['s3_key'] for r in rows})==36
    for r in rows:
        p=args.media_dir/r['filename']
        if not p.is_file() or p.stat().st_size!=r['size'] or sha(p)!=r['sha256']:
            raise SystemExit(f"Missing or changed approved asset: {r['filename']}")
    with tarfile.open(args.output,'w') as t:
        t.add(manifest,arcname='manifest.json')
        for r in rows: t.add(args.media_dir/r['filename'],arcname='media/'+r['filename'])
    print(f"Verified {len(rows)} files, {sum(r['size'] for r in rows)} bytes; prepared {args.output}. No S3 writes.")
if __name__=='__main__':main()

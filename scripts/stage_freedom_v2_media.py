#!/usr/bin/env python3
"""Dry-run by default. Upload only authorized, verified Freedom v2 release assets into new keys."""
import argparse, hashlib, json, os, pathlib, sys
ROOT=pathlib.Path(__file__).resolve().parents[1]
PREFIX='new_relise_v2/freedom_dramaturgy_20270101/'
def verify(rows, media_dir):
    if len(rows)!=36 or len({r['s3_key'] for r in rows})!=36:
        raise ValueError('Expected 36 unique assets')
    for row in rows:
        name=row['filename']
        if pathlib.Path(name).name!=name or row['s3_key']!=PREFIX+name:
            raise ValueError(f'Invalid destination key: {name}')
        path=media_dir/name
        if not path.is_file() or path.stat().st_size!=row['size']:
            raise ValueError(f'Missing or different size: {name}')
        with path.open('rb') as stream:
            if hashlib.file_digest(stream,'sha256').hexdigest()!=row['sha256']:
                raise ValueError(f'Hash mismatch: {name}')
def stage(client,bucket,rows,media_dir):
    from botocore.exceptions import ClientError
    missing=[]
    # Fail before any upload if a destination exists with conflicting bytes.
    for row in rows:
        try: h=client.head_object(Bucket=bucket,Key=row['s3_key'])
        except ClientError as e:
            if str(e.response.get('Error',{}).get('Code')) not in ('404','NoSuchKey','NotFound'):raise
            missing.append(row);continue
        if h.get('ContentLength')!=row['size'] or h.get('Metadata',{}).get('sha256')!=row['sha256']:
            raise RuntimeError(f"Refusing to overwrite existing key {row['s3_key']}")
    for row in missing:
        with (media_dir/row['filename']).open('rb') as stream:
            client.put_object(Bucket=bucket,Key=row['s3_key'],Body=stream,ContentLength=row['size'],ContentType='video/mp4',
                              CacheControl='public,max-age=31536000,immutable',Metadata={'sha256':row['sha256']},IfNoneMatch='*')
    for row in rows:
        h=client.head_object(Bucket=bucket,Key=row['s3_key'])
        if h.get('ContentLength')!=row['size'] or h.get('Metadata',{}).get('sha256')!=row['sha256'] or h.get('ContentType')!='video/mp4':
            raise RuntimeError(f"Staging verification failed: {row['s3_key']}")
        r=client.get_object(Bucket=bucket,Key=row['s3_key'],Range='bytes=0-0');r['Body'].close()
        if r.get('ResponseMetadata',{}).get('HTTPStatusCode')!=206:raise RuntimeError(f"Range failed: {row['s3_key']}")
    return len(missing)
def main():
    p=argparse.ArgumentParser();p.add_argument('--media-dir',required=True,type=pathlib.Path);p.add_argument('--apply',action='store_true');p.add_argument('--confirm-release-rights',action='store_true')
    a=p.parse_args();rows=json.loads((ROOT/'docs/freedom-v2-assets.json').read_text());verify(rows,a.media_dir)
    if not a.apply:
        print(f'DRY RUN: {len(rows)} assets, {sum(r["size"] for r in rows)} bytes; no S3 access');return
    if not a.confirm_release_rights:sys.exit('Public use clearance and owner approval required before staging')
    import boto3
    client=boto3.client('s3',endpoint_url='https://s3.twcstorage.ru',region_name='ru-1',aws_access_key_id=os.environ['S3_ACCESS_KEY'],aws_secret_access_key=os.environ['S3_SECRET_KEY'])
    print('New verified uploads:',stage(client,'digital-sanctuary',rows,a.media_dir),'; all 36 staged keys verified; shell unpublished')
if __name__=='__main__':main()

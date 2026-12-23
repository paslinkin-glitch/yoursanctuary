#!/usr/bin/env python3
"""Build the optional gesture-only frame pack from the original public S3 MP4.
No S3 writes. Run: python build_ocean_frames.py [output]
Requires ffmpeg and Python 3. The default puts the package alongside index.html.
"""
import pathlib, struct, subprocess, tempfile, urllib.request, sys
src = "https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/random/sc-11-1080.mp4"
out = pathlib.Path(sys.argv[1] if len(sys.argv)>1 else pathlib.Path(__file__).with_name("ocean-frames.bin"))
with tempfile.TemporaryDirectory() as tmp:
    folder = pathlib.Path(tmp)
    urllib.request.urlretrieve(src, folder/"ocean.mp4")
    subprocess.run(["ffmpeg","-v","error","-i",str(folder/"ocean.mp4"),"-vf","fps=24,scale=540:960:flags=lanczos","-c:v","libwebp","-quality","77","-compression_level","2",str(folder/"%03d.webp")],check=True)
    frames=[f.read_bytes() for f in sorted(folder.glob("*.webp"))]
    if len(frames)!=168:
        raise ValueError("Expected 168 frames")
    offsets=[0]
    for frame in frames:
        offsets.append(offsets[-1]+len(frame))
    out.write_bytes(struct.pack("<II",24,len(frames))+struct.pack("<"+"I"*len(offsets),*offsets)+b"".join(frames))
print(out, out.stat().st_size)

"""Container signatures checked before a downloaded file reaches ffprobe.

The signatures are anchored: a text document that happens to contain the word
"ftyp" somewhere in its head is not a video container.
"""
from __future__ import annotations

ISO_BMFF_BOXES = frozenset({
    b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip", b"styp",
})


def looks_like_video_head(head) -> bool:
    data = bytes(head or b"")
    if data.startswith(b"\x1aE\xdf\xa3"):
        return True
    if len(data) >= 8 and data[4:8] in ISO_BMFF_BOXES:
        return True
    if data.startswith(b"OggS"):
        return True
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"AVI ":
        return True
    if data.startswith(b"\x00\x00\x01\xba"):
        return True
    return False

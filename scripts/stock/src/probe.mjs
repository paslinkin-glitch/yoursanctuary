import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function rotationOf(stream) {
  let rotation = 0;
  for (const entry of stream?.side_data_list || []) {
    if (entry && entry.rotation != null) {
      rotation = Number(entry.rotation) || 0;
    }
  }
  if (!rotation) rotation = Number(stream?.tags?.rotate || 0) || 0;
  return rotation;
}

export function parseFfprobe(payload) {
  const data = typeof payload === 'string' ? JSON.parse(payload) : payload;
  const video = (data.streams || []).find((stream) => stream.codec_type === 'video');
  if (!video) throw new Error('no video stream');
  const rawWidth = Number(video.width) || 0;
  const rawHeight = Number(video.height) || 0;
  const rotation = rotationOf(video);
  const displayWidth = Math.abs(rotation) % 180 === 90 ? rawHeight : rawWidth;
  const displayHeight = Math.abs(rotation) % 180 === 90 ? rawWidth : rawHeight;
  const duration = Number(video.duration) || Number(data.format?.duration) || 0;
  return {
    width: displayWidth,
    height: displayHeight,
    rawWidth,
    rawHeight,
    rotation,
    durationSeconds: duration,
    fps: String(video.avg_frame_rate || video.r_frame_rate || ''),
    codec: String(video.codec_name || ''),
    format: String(data.format?.format_name || ''),
  };
}

async function runFfprobe(ffprobePath, target, { timeoutMs, maxBuffer, signal } = {}) {
  const { stdout } = await execFileAsync(
    ffprobePath,
    [
      '-v', 'error',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      '-select_streams', 'v:0',
      target,
    ],
    { timeout: timeoutMs, maxBuffer, signal, windowsHide: true },
  );
  return parseFfprobe(stdout);
}

export function createFfprobe({
  ffprobePath = process.env.FFPROBE_PATH || 'ffprobe',
  timeoutMs = 25000,
  maxBuffer = 4 * 1024 * 1024,
} = {}) {
  return async function probe(url, { signal } = {}) {
    if (!/^https:\/\//i.test(String(url || ''))) {
      throw new Error('ffprobe only accepts https URLs');
    }
    return runFfprobe(ffprobePath, url, { timeoutMs, maxBuffer, signal });
  };
}

export function createFfprobeFile({
  ffprobePath = process.env.FFPROBE_PATH || 'ffprobe',
  timeoutMs = 25000,
  maxBuffer = 4 * 1024 * 1024,
} = {}) {
  return async function probeFile(path, { signal } = {}) {
    return runFfprobe(ffprobePath, path, { timeoutMs, maxBuffer, signal });
  };
}

export const ffprobeRemote = createFfprobe();

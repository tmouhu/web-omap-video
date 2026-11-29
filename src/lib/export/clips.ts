/**
 * Real-time transition clips (STORY-46): each leg change of the (sped-up) main map video is also rendered at 1× as
 * its own clip, so a section slowed down to 1× in the video editor can use a full-frame-rate transition. Outside the
 * transition every clip frame equals the main video's frame at the same track time, so the clip can be cut in and
 * out anywhere in its padding. The leg change takes the same track time as in the main video (it is the main video's
 * move with all frames), and positions are given on the 1× timeline: the map video slowed down to real time.
 */
import type { CourseCamera } from '../anim/courseCamera';

export interface TransitionClip {
  /** Leg entered by the move (course legs: 1…n−1; n = the overview after the finish). */
  legIndex: number;
  /** Track seconds of the clip's first frame (on the main video's frame grid) and its end. */
  start: number;
  end: number;
  /** Frame of the exported (sped-up) main video that shows the same track time as the clip's first frame. */
  mainFrame: number;
  /**
   * Frame on the 1× timeline – the main video slowed down to real time (frame = track s since the range start × fps) –
   * where the clip starts. This is where the clip goes in the editor.
   */
  realFrame: number;
  /** Frames in the clip (1×). */
  frames: number;
}

export interface ClipPlanOptions {
  /** Main export range (track s). */
  rangeStart: number;
  rangeEnd: number;
  /** Main video speed (track s per video s) and frame rate. */
  speed: number;
  fps: number;
  /** Padding before the move and after its end (track s = clip s). */
  pad: number;
}

/**
 * Clip ranges from the clip camera's moves (a CourseCamera built with `transitionOverride`): from the move start
 * minus the padding to the later of the main video's move end and the clip's animation end, plus the padding,
 * clamped to the export range. Moves outside the range are skipped.
 */
export function planTransitionClips(cam: CourseCamera, o: ClipPlanOptions): TransitionClip[] {
  const out: TransitionClip[] = [];
  const step = o.speed / o.fps; // track s per main-video frame
  for (const m of cam.moves()) {
    if (!(m.start >= o.rangeStart && m.start <= o.rangeEnd)) continue;
    const mainFrame = Math.max(0, Math.floor((m.start - o.pad - o.rangeStart) / step + 1e-9));
    const start = o.rangeStart + mainFrame * step;
    const end = Math.min(o.rangeEnd, Math.max(m.end, m.animEnd) + o.pad);
    if (end <= start) continue;
    out.push({
      legIndex: m.legIndex,
      start,
      end,
      mainFrame,
      realFrame: Math.round((start - o.rangeStart) * o.fps),
      frames: Math.max(1, Math.round((end - start) * o.fps)),
    });
  }
  return out;
}

/** Editor timecode HH:MM:SS:FF of a frame number (non-drop-frame; fractional rates rounded). */
export function timecode(frame: number, fps: number, sep = ':'): string {
  const f = Math.round(fps);
  const p = (n: number) => String(n).padStart(2, '0');
  const ff = frame % f;
  const s = Math.floor(frame / f);
  return [p(Math.floor(s / 3600)), p(Math.floor(s / 60) % 60), p(s % 60), p(ff)].join(sep);
}

/**
 * Clip list (CSV) for lining the clips up in the editor. The first columns are positions on the 1× timeline (the map
 * video slowed down to real time), where the clips are placed; the `{speed}x` columns are the same points in the
 * exported, sped-up map video.
 */
export function clipListCsv(
  clips: (TransitionClip & { file: string; label: string })[],
  o: { fps: number; speed: number },
): string {
  const sx = `${o.speed}x`;
  const rows = [
    [
      'leg',
      'file',
      'in_timecode_1x',
      'out_timecode_1x',
      'in_frame_1x',
      'out_frame_1x',
      `in_timecode_${sx}`,
      `in_frame_${sx}`,
      'track_start_s',
      'track_end_s',
      'clip_frames',
    ],
  ];
  for (const c of clips) {
    const out1x = c.realFrame + c.frames;
    rows.push([
      c.label,
      c.file,
      timecode(c.realFrame, o.fps),
      timecode(out1x, o.fps),
      String(c.realFrame),
      String(out1x),
      timecode(c.mainFrame, o.fps),
      String(c.mainFrame),
      c.start.toFixed(3),
      c.end.toFixed(3),
      String(c.frames),
    ]);
  }
  return (
    rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n') + '\n'
  );
}

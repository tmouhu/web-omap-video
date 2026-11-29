import { describe, expect, it } from 'vitest';
import { CourseCamera, DEFAULT_COURSE_CAMERA } from '../src/lib/anim/courseCamera';
import { appendPoint, emptyCourse, finishAtLast } from '../src/lib/course/course';
import { matchCourse } from '../src/lib/course/match';
import { clipListCsv, planTransitionClips, timecode } from '../src/lib/export/clips';
import { Track } from '../src/lib/track/track';
import { pt } from './helpers';

const at = (n: number, e: number) => ({ lat: pt(n, e, 0).lat, lon: pt(n, e, 0).lon });
const wp: [number, number][] = [
  [0, 0],
  [0, 600],
  [500, 600],
  [500, 100],
];
let course = emptyCourse();
for (const [n, e] of wp) course = appendPoint(course, at(n, e));
course = finishAtLast(course);
const pts = [pt(0, 0, 0)];
let t = 0;
for (let k = 1; k < wp.length; k++) {
  const [n0, e0] = wp[k - 1];
  const [n1, e1] = wp[k];
  const steps = Math.round(Math.hypot(n1 - n0, e1 - e0) / 3);
  for (let s = 1; s <= steps; s++) pts.push(pt(n0 + ((n1 - n0) * s) / steps, e0 + ((e1 - e0) * s) / steps, ++t));
}
const track = new Track('T', pts);
const passings = matchCourse(track, course);
const speed = 10;
const fps = 30;
const input = {
  track,
  crsCode: 'EPSG:3067',
  course,
  passings,
  settings: { ...DEFAULT_COURSE_CAMERA, approachEnabled: false, transitionDuration: 1.5 },
  speed,
  frame: { width: 800, height: 450 },
};

describe('real-time transition clips (STORY-46)', () => {
  const main = new CourseCamera(input);
  // As the export does: the move takes the transition duration in TRACK seconds (1.5 video s × 10).
  const override = input.settings.transitionDuration * speed;
  const clipCam = new CourseCamera({ ...input, transitionOverride: override });
  const range = { rangeStart: passings[0].t, rangeEnd: passings[passings.length - 1].t };
  const clips = planTransitionClips(clipCam, { ...range, speed, fps, pad: 3 });

  it('one clip per leg change, covering the main video move plus padding, on the main frame grid', () => {
    expect(clips.map((c) => c.legIndex)).toEqual([1, 2]);
    for (const c of clips) {
      const li = c.legIndex;
      expect(c.start).toBeLessThanOrEqual(main.tStart[li] - 3 + 1e-9);
      expect(c.start).toBeGreaterThan(main.tStart[li] - 3 - speed / fps);
      expect(c.end).toBeCloseTo(main.tEnd[li] + 3, 9);
      // Frame grid: the clip start is a main-video frame time.
      expect(c.start).toBeCloseTo(range.rangeStart + (c.mainFrame * speed) / fps, 9);
      // On the 1× timeline (main video slowed to real time) the clip starts at its track time since the range start.
      expect(c.realFrame).toBe(Math.round((c.start - range.rangeStart) * fps));
      expect(c.realFrame).toBe(c.mainFrame * speed);
      expect(c.frames).toBe(Math.round((c.end - c.start) * fps));
    }
  });

  it('the clip move takes the same track time as in the main video (so it matches the video slowed to 1×)', () => {
    for (const c of clips) {
      const li = c.legIndex;
      expect(clipCam.tBlendEnd[li] - clipCam.tStart[li]).toBeCloseTo(main.tEnd[li] - main.tStart[li], 9);
      expect(clipCam.tBlendEnd[li] - clipCam.tStart[li]).toBeCloseTo(15, 9);
      for (let k = 0; k < c.frames; k += 7) {
        const tt = c.start + k / fps;
        expect(clipCam.viewAt(tt).view).toEqual(main.viewAt(tt).view);
      }
    }
  });

  it('with an instant leg change in the main video the clip still animates over the transition track time', () => {
    const instant = { ...input, settings: { ...input.settings, legChange: 'instant' as const } };
    const m = new CourseCamera(instant);
    const cc = new CourseCamera({ ...instant, transitionOverride: override });
    expect(m.tEnd[1]).toBe(m.tStart[1]);
    expect(cc.tBlendEnd[1] - cc.tStart[1]).toBeCloseTo(15, 9);
    const [c] = planTransitionClips(cc, { ...range, speed, fps, pad: 3 });
    expect(c.end).toBeCloseTo(cc.tStart[1] + 15 + 3, 9);
  });

  it('skips moves outside the export range and clamps to it', () => {
    const late = planTransitionClips(clipCam, {
      rangeStart: main.tStart[1] + 1,
      rangeEnd: main.tStart[2] + 1,
      speed,
      fps,
      pad: 3,
    });
    expect(late.map((c) => c.legIndex)).toEqual([2]);
    expect(late[0].end).toBeCloseTo(main.tStart[2] + 1, 9);
  });

  it('overview after the finish is a clip too', () => {
    const cam = new CourseCamera({
      ...input,
      settings: { ...input.settings, afterFinish: 'overview' },
      transitionOverride: override,
    });
    const all = planTransitionClips(cam, { rangeStart: 0, rangeEnd: track.duration + 60, speed, fps, pad: 2 });
    expect(all.map((c) => c.legIndex)).toEqual([1, 2, 3]);
  });

  it('timecodes and clip list', () => {
    expect(timecode(0, 30)).toBe('00:00:00:00');
    expect(timecode(30 * 75 + 12, 30)).toBe('00:01:15:12');
    expect(timecode(30 * 3600, 30, '-')).toBe('01-00-00-00');
    const csv = clipListCsv([{ ...clips[0], file: 'a.mp4', label: 'leg1-2' }], { fps, speed });
    const [head, row] = csv.trim().split('\n');
    const h = head.split(',');
    const v = Object.fromEntries(row.split(',').map((x, k) => [h[k], x]));
    expect(h[0]).toBe('leg');
    expect(v.file).toBe('a.mp4');
    // 1× timeline (map video slowed to real time) first, then the same point in the sped-up export.
    expect(v.in_frame_1x).toBe(String(clips[0].realFrame));
    expect(v.in_timecode_1x).toBe(timecode(clips[0].realFrame, fps));
    expect(v.out_frame_1x).toBe(String(clips[0].realFrame + clips[0].frames));
    expect(v['in_frame_10x']).toBe(String(clips[0].mainFrame));
  });
});

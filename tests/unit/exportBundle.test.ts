import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { bundleBase, bundleFiles, singleName, slug, zipBundle } from '../../src/recording/exportBundle';
import {
  classroomShareUrl,
  decodeLesson,
  lessonFromHash,
  studentLesson,
  studentLink,
  MAX_LINK_CHARS,
} from '../../src/live/share';
import { parseLesson } from '../../src/lessons/schema';
import energy from '../../src/lessons/templates/energy.json';

const lesson = () => parseLesson(structuredClone(energy));

describe('export bundle (spec 06 §8)', () => {
  const date = new Date(2026, 10, 29);
  const input = {
    title: 'Énergie & Momentum: Part 2!',
    date,
    video: { bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), mime: 'video/mp4' },
    cues: [{ start: 1000, end: 2500, text: 'Watch the ball' }],
    chapters: [
      { start: 0, end: 12_000, title: 'Intro' },
      { start: 12_000, end: 30_000, title: 'Drop test' },
    ],
    thumbnail: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    livelab: new Uint8Array([0x1f, 0x8b, 1]),
    link: { url: 'https://example.test/student.html#lesson=abc', tooLong: false },
  };

  it('slug + date names', () => {
    expect(slug(input.title)).toBe('energie-momentum-part-2');
    expect(slug('!!!')).toBe('lesson');
    expect(bundleBase(input.title, date)).toBe('energie-momentum-part-2-2026-11-29');
    expect(singleName('lesson.mp4', 'b')).toBe('b.mp4');
    expect(singleName('captions.vtt', 'b')).toBe('b.vtt');
    expect(singleName('chapters.txt', 'b')).toBe('b-chapters.txt');
    expect(singleName('lesson.livelab', 'b')).toBe('b.livelab');
  });

  it('the ZIP holds all 7 files with the right contents', () => {
    const z = unzipSync(zipBundle(bundleFiles(input)));
    expect(Object.keys(z).sort()).toEqual([
      'captions.srt',
      'captions.vtt',
      'chapters.txt',
      'lesson.livelab',
      'lesson.mp4',
      'student-link.txt',
      'thumbnail.png',
    ]);
    expect([...z['lesson.mp4']]).toEqual([...input.video.bytes]);
    expect(strFromU8(z['captions.srt'])).toContain('00:00:01,000 --> 00:00:02,500');
    expect(strFromU8(z['captions.vtt'])).toMatch(/^WEBVTT/);
    expect(strFromU8(z['chapters.txt'])).toBe('0:00 Intro\n0:12 Drop test\n');
    expect(strFromU8(z['student-link.txt'])).toContain(input.link.url);
  });

  it('picks items; leaves out empty ones; WebM keeps its extension; long links say "use the file"', () => {
    expect(Object.keys(bundleFiles(input, ['video', 'srt']))).toEqual(['lesson.mp4', 'captions.srt']);
    expect(
      Object.keys(bundleFiles({ ...input, cues: [], chapters: null }, ['srt', 'vtt', 'chapters'])),
    ).toEqual([]);
    expect(
      Object.keys(bundleFiles({ ...input, video: { ...input.video, mime: 'video/webm' } }, ['video'])),
    ).toEqual(['lesson.webm']);
    const t = bundleFiles({ ...input, link: { url: 'x', tooLong: true } }, ['link'])['student-link.txt'];
    expect(strFromU8(t)).toMatch(/too big for a link.*lesson\.livelab/s);
  });
});

describe('student share link (spec 08 §3)', () => {
  it('round-trips through the URL hash without speaker notes', () => {
    const l = lesson();
    l.scenes[0].notes = 'Secret teacher note';
    const { url, tooLong } = studentLink(l, 'https://livelab.test/app/index.html');
    expect(url.startsWith('https://livelab.test/app/student.html#lesson=')).toBe(true);
    expect(tooLong).toBe(false);
    expect(url.length).toBeLessThan(MAX_LINK_CHARS);
    const back = lessonFromHash(new URL(url).hash)!;
    expect(back.title).toBe(l.title);
    expect(back.scenes.length).toBe(l.scenes.length);
    expect(back.scenes.map((s) => s.notes)).toEqual(l.scenes.map(() => ''));
    expect(back.scenes[0].things.length).toBe(l.scenes[0].things.length);
    expect(studentLesson(l).scenes[0].notes).toBe('');
    expect(l.scenes[0].notes).toBe('Secret teacher note'); // the original is untouched
  });

  it('bad hashes decode to null; huge lessons are flagged tooLong', () => {
    expect(decodeLesson('not-lz')).toBeNull();
    expect(lessonFromHash('#other=1')).toBeNull();
    const l = lesson();
    for (const s of l.scenes) s.title = 'x'.repeat(200) + Math.random().toString(36).repeat(60);
    while (JSON.stringify(l).length < 60_000) l.scenes.push(...structuredClone(l.scenes));
    l.scenes.forEach((s, i) => (s.id = `s${i}-${Math.random()}`));
    expect(studentLink(l, 'https://a.test/').tooLong).toBe(true);
  });
});

describe('Google Classroom share (spec 08 §3)', () => {
  it('opens the share page with the student link encoded', () => {
    const link = 'https://livelab.test/student.html#lesson=N4Ig&x=1';
    const u = new URL(classroomShareUrl(link));
    expect(u.origin + u.pathname).toBe('https://classroom.google.com/share');
    expect(u.searchParams.get('url')).toBe(link);
    expect(classroomShareUrl(link)).toContain(encodeURIComponent('#lesson='));
  });
});

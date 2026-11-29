import LZ from 'lz-string';
import { parseLesson, type LessonJSON } from '../lessons/schema';
import { ASSET_REF } from '../lessons/livelabFile';

/** Share links (spec 08 §3): `student.html#lesson=<lz-string>` of the lesson without large assets. */
export const MAX_LINK_CHARS = 8192;

/** The lesson as students get it: no speaker notes, no asset references (images stay out of links). */
export function studentLesson(l: LessonJSON): LessonJSON {
  const copy = JSON.parse(JSON.stringify(l)) as LessonJSON;
  for (const s of copy.scenes) {
    s.notes = '';
    for (const st of s.steps) delete st.notes;
    if (s.board && ASSET_REF.test(s.board.image)) delete s.board;
    ASSET_REF.lastIndex = 0;
    if (s.background.image && /^asset:|^data:/.test(s.background.image))
      s.background = { mode: s.background.mode === 'replace' ? 'blur' : s.background.mode };
  }
  return copy;
}

export function encodeLesson(l: LessonJSON): string {
  return LZ.compressToEncodedURIComponent(JSON.stringify(studentLesson(l)));
}

export function decodeLesson(s: string): LessonJSON | null {
  try {
    const json = LZ.decompressFromEncodedURIComponent(s);
    return json ? parseLesson(JSON.parse(json)) : null;
  } catch {
    return null;
  }
}

/** Student link for a lesson; `tooLong` means: share the .livelab file instead. */
export function studentLink(l: LessonJSON, base: string): { url: string; tooLong: boolean } {
  const u = new URL('student.html', base);
  u.hash = `lesson=${encodeLesson(l)}`;
  const url = u.toString();
  return { url, tooLong: url.length > MAX_LINK_CHARS };
}

/** Lesson from a `#lesson=…` hash (student.html). */
export function lessonFromHash(hash: string): LessonJSON | null {
  const m = /(?:^#|&)lesson=([^&]+)/.exec(hash);
  return m ? decodeLesson(m[1]) : null;
}

/** Google Classroom share page for a link (spec 08 §3): no API key or sign-in from LiveLab. */
export function classroomShareUrl(link: string): string {
  return `https://classroom.google.com/share?url=${encodeURIComponent(link)}`;
}

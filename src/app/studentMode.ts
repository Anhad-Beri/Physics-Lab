/**
 * Student play mode (spec 08 §3): set once at boot by student.html. Features read it to drop
 * teacher-only parts (recording, notes, remote) and to let students answer predict cards themselves.
 */
export const studentMode = { on: false };
export const isStudent = (): boolean => studentMode.on;

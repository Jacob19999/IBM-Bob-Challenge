// Your recordings (storyboard §6). Copy/transcode them from demo-video/raw/ into public/clips/ (git-ignored),
// then set the path here. null = the shot shows a labelled placeholder built from page captures.
export const CLIPS: Record<'R1' | 'R2' | 'R3' | 'R5', string | null> = {
  R1: null, // intake → run (e.g. 'clips/R1.mp4')
  R2: null, // copilot chat
  R3: 'clips/R3-call.mp4', // phone-camera recording of the live call (53 s, upright 1080×1920, 30 fps)
  R5: null, // phone screen recording
};
// Trim points (frames into each clip at 30 fps) — set when the clips arrive.
export const CLIP_START: Record<keyof typeof CLIPS, number> = { R1: 0, R2: 0, R3: 0, R5: 0 };

// Audio: Retell call recording (R4) and narration takes, under public/audio/ (git-ignored).
export const CALL_AUDIO: string | null = 'audio/call/call.wav'; // denoised call audio from the same recording
export const CALL_AUDIO_START = 0; // frames into R4 where the 22 s excerpt starts
export const VO: (string | null)[] = [null, null, null, null, null]; // 'audio/vo/vo-1.wav' … vo-5

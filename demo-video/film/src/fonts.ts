import { continueRender, delayRender, staticFile } from 'remotion';

// Load the app's own font files (copied from the Next.js build) once per bundle.
let started = false;
export const ensureFonts = () => {
  if (started || typeof document === 'undefined') return;
  started = true;
  const handle = delayRender('fonts');
  const faces = [
    new FontFace('Inter', `url(${staticFile('fonts/Inter.woff2')}) format('woff2')`, { weight: '100 900' }),
    new FontFace('IBM Plex Sans', `url(${staticFile('fonts/IBMPlexSans.woff2')}) format('woff2')`, { weight: '100 700' }),
  ];
  Promise.all(faces.map((f) => f.load()))
    .then((loaded) => { loaded.forEach((f) => document.fonts.add(f)); continueRender(handle); })
    .catch((e) => { console.error(e); continueRender(handle); });
};

import { RetellWebClient } from 'retell-client-js-sdk';
window.joinAndListen = async ({ accessToken, callId, iceServers, maxMs }) => {
  const c = new RetellWebClient();
  const log = [];
  let spoke = false, lastLoud = 0, t0 = performance.now();
  c.on('audio', (s) => {
    let sum = 0; for (let i = 0; i < s.length; i++) sum += s[i] * s[i];
    const rms = Math.sqrt(sum / Math.max(1, s.length));
    if (rms > 0.01) { if (!spoke) log.push('first-audio ' + Math.round(performance.now() - t0)); spoke = true; lastLoud = performance.now(); }
  });
  c.on('error', (e) => log.push('error ' + String(e)));
  c.on('call_started', () => log.push('started ' + Math.round(performance.now() - t0)));
  c.on('call_ended', () => log.push('ended ' + Math.round(performance.now() - t0)));
  await c.startCall({ accessToken, callId, iceServers, transport: 'gateway', sampleRate: 48000, emitRawAudioSamples: true });
  await c.startAudioPlayback().catch(() => {});
  await new Promise((res) => {
    const iv = setInterval(() => {
      const now = performance.now();
      if ((spoke && now - lastLoud > 2600) || now - t0 > maxMs) { clearInterval(iv); res(); }
    }, 100);
  });
  log.push((spoke ? 'quiet-stop ' : 'timeout-stop ') + Math.round(performance.now() - t0));
  c.stopCall();
  await new Promise((r) => setTimeout(r, 800));
  return log;
};

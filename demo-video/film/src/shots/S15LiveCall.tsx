// S15 · The live call — `radial-ripple-phone-chips` → `voice-waveform-live`
// (demos/effects/radial-ripple-phone-chips/RadialRipplePhoneChips.tsx, demos/interaction/voice-waveform-live/VoiceWaveformLive.tsx).
// Kept from radial-ripple: four concentric discs (2240/1760/1280/840) breathing out of phase (1.7 rad apart) with a lit
// top edge and hairline rim, a soft light holding the subject, the subject rising 90 px into place (snappy, shadow
// tightening as it lands), a chip that spring-pops from the subject's side (damping 13, stiffness 190) and only then floats.
// Kept from voice-waveform-live: the pill with a mic button whose breathing rings follow the "now" level, 64 bars scrolling
// right→left at 1.6 f per sample with a sin^0.8 centre weight, quiet bars clamped to a 6 px dotted line, older bars fading;
// the transcript appears word by word as it is said, the newest words in the accent colour settling to ink.
// Changed: the subject is the owner's real phone recording of the call (R3, upright 1080×1920, top cropped to hide the
// browser tabs); the bars are driven by the real call audio (src/callEnvelope.json, RMS per frame of public/audio/call),
// not synthetic noise; the transcript is the real Retell transcript, revealed over each phrase's measured span; colours are
// the app's (agent = nav blue, burn center = emergency orange). The ~20 s case recital is cut and the cut is shown on screen.
import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EASE, Grain, mix, ramp } from '../fixtures/Polish';
import { Stage, alpha, springAt } from '../fixtures/Look';
import { LOOK_LIGHT, LowerThird } from '../theme';
import { C, FONT_UI } from '../tokens';
import { CALL_AUDIO, CLIPS } from '../clips';
import ENV from '../callEnvelope.json';

export const S15_DURATION = 700;
const L = LOOK_LIGHT;
const NAV = '#1d4ed8';
const ORANGE = '#ea580c';

// ── Edit: two excerpts of the 53 s recording (seconds in the source) ──
const SEG1_SRC = 5.7; // incoming-call screen (5.8 s) → swipe to answer (7.5 s) → agent's opening sentence
const SEG1_LEN = 349; // film frames → source 5.7–17.33 s (cut lands in the pause after "…referring physician.")
const SEG2_SRC = 37.2; // pause after the agent's bed question → answer → thanks → call ended
const SEG2_LEN = S15_DURATION - SEG1_LEN; // → source 37.2–48.9 s (before the camera pans to the laptop)
const XFADE = 6;
const ANSWER_AT = 7.5; // the in-call timer starts here (source seconds)
const srcAt = (f: number) => (f < SEG1_LEN ? SEG1_SRC + f / 30 : SEG2_SRC + (f - SEG1_LEN) / 30);
const env = (s: number) => {
  const i = Math.round(s * 30);
  return i < 0 || i >= ENV.length ? 0 : (ENV as number[])[i];
};

// ── Transcript (Retell transcript, phrase spans measured from the audio's pauses; source seconds) ──
type Phrase = { text: string; t0: number; t1: number };
const AGENT_1: Phrase[] = [
  { text: 'Hi,', t0: 8.1, t1: 8.3 },
  { text: ' this is an automated AI agent calling via Triaggent', t0: 8.6, t1: 11.5 },
  { text: ' for Hennepin Healthcare Burn Center on behalf of a referring physician.', t0: 11.8, t1: 17.1 },
];
const AGENT_Q = 'Do you currently have any open Burn ICU beds, how many are available, and what is your realistic ETA for an acceptance decision?';
const CENTER: Phrase[] = [
  { text: 'I do have two beds available.', t0: 37.8, t1: 39.7 },
  { text: ' The acceptance decision will take twenty minutes.', t0: 39.9, t1: 41.9 },
];
const AGENT_3: Phrase[] = [
  { text: 'Thank you very much for the information.', t0: 43.5, t1: 45.0 },
  { text: ' Triaggent will follow up if needed.', t0: 45.3, t1: 46.4 },
  { text: ' Have a great day!', t0: 46.9, t1: 47.6 },
];
const ENDED_AT = 48.0;

// words revealed so far: [word, age-in-seconds]
const spoken = (ps: Phrase[], s: number) => {
  const out: { w: string; age: number }[] = [];
  for (const p of ps) {
    const words = p.text.match(/\s*\S+/g) ?? [];
    words.forEach((w, i) => {
      const at = p.t0 + ((p.t1 - p.t0) * i) / words.length;
      if (s >= at) out.push({ w, age: s - at });
    });
  }
  return out;
};

// ── Layout ──
const CROP = { x: 40, y: 240, w: 1000, h: 1500 }; // source px kept (hides the laptop's tab and bookmark bars)
const CARD_H = 820;
const CK = CARD_H / CROP.h;
const CARD_W = Math.round(CROP.w * CK);
const CARD_X = 560 - CARD_W / 2;
const CARD_Y = 112;
const RCX = 560;
const RCY = CARD_Y + CARD_H / 2;
const COL_X = 930;
const COL_W = 860;
const RINGS = [
  { size: 2240, color: '#e2e8f1' },
  { size: 1760, color: '#e8edf5' },
  { size: 1280, color: '#eef2f8' },
  { size: 840, color: '#f4f7fb' },
].map((r, i) => ({ ...r, phase: i * 1.7 }));
const N_BARS = 64;
const SCROLL = 1.6;
const MAX_H = 86;

const Footage: React.FC<{ from: number; len: number; src: number; fadeIn?: boolean }> = ({ from, len, src, fadeIn }) => {
  const f = useCurrentFrame();
  if (!CLIPS.R3) return null;
  const o = fadeIn ? ramp(f, from, XFADE, EASE.linear) : 1;
  return (
    <Sequence from={from} durationInFrames={len} layout="none">
      <OffthreadVideo
        src={staticFile(CLIPS.R3)} trimBefore={Math.round(src * 30)} muted
        style={{ position: 'absolute', left: -CROP.x * CK, top: -CROP.y * CK, width: 1080 * CK, height: 1920 * CK, opacity: o }}
      />
    </Sequence>
  );
};

const Bubble: React.FC<{ who: 'agent' | 'center'; label: string; pop: number; children: React.ReactNode }> = ({ who, label, pop, children }) => {
  const agent = who === 'agent';
  const s = Math.min(1, pop);
  return (
    <div style={{
      alignSelf: agent ? 'flex-start' : 'flex-end', maxWidth: 700, flexShrink: 0, marginTop: 18 * s,
      opacity: Math.min(1, pop * 2), transform: `translateY(${((1 - s) * 18).toFixed(2)}px) scale(${(0.96 + 0.04 * s).toFixed(4)})`,
      transformOrigin: agent ? 'left bottom' : 'right bottom', maxHeight: 600 * s, overflow: 'hidden',
    }}>
      <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: agent ? NAV : ORANGE, margin: agent ? '0 0 8px 6px' : '0 6px 8px 0', textAlign: agent ? 'left' : 'right' }}>{label}</div>
      <div style={{
        padding: '18px 24px', borderRadius: 24, fontSize: 30, fontWeight: 500, lineHeight: 1.38, letterSpacing: '-0.01em',
        background: agent ? NAV : '#ffffff', color: agent ? '#ffffff' : C.ink900,
        borderBottomLeftRadius: agent ? 8 : 24, borderBottomRightRadius: agent ? 24 : 8,
        boxShadow: agent ? `0 14px 30px -14px ${alpha(NAV, 0.55)}` : `0 0 0 1.5px ${alpha(ORANGE, 0.35)}, 0 14px 30px -16px rgba(11,27,45,0.25)`,
      }}>{children}</div>
    </div>
  );
};

const Words: React.FC<{ ps: Phrase[]; s: number; agent: boolean; caret: boolean }> = ({ ps, s, agent, caret }) => {
  const ws = spoken(ps, s);
  const settled = agent ? '#ffffff' : '#0b1b2d';
  const fresh = agent ? '#bcd0ff' : ORANGE;
  return (
    <>
      {ws.map(({ w, age }, i) => {
        const p = Math.min(1, age / 0.22);
        const k = Math.min(1, Math.max(0, (age - 0.1) / 0.2));
        return <span key={i} style={{ opacity: 0.25 + 0.75 * p, color: k >= 1 ? settled : mixHex(fresh, settled, k) }}>{w}</span>;
      })}
      {caret && <span style={{ display: 'inline-block', width: 4, height: '0.9em', marginLeft: 4, verticalAlign: '-0.1em', borderRadius: 2, background: agent ? '#ffffff' : ORANGE }} />}
    </>
  );
};

export const S15LiveCall: React.FC = () => {
  const f = useCurrentFrame();
  const s = srcAt(f);
  const t = f / (S15_DURATION - 1);

  // subject rises into place (radial-ripple: 90 px, snappy, shadow tightens)
  const rise = ramp(f, 0, 26, EASE.snappy);
  const ringing = s < ANSWER_AT;
  // ring pulses while the phone rings: hairline rings expand from the card every 16 f
  const pulses = [0, 16, 32].map((k) => {
    const p = ((f - k + 48) % 48) / 48;
    const alive = f >= k && s < ANSWER_AT + 0.6 ? 1 : 0;
    return { p, o: alive * (1 - p) * (s < ANSWER_AT ? 1 : 1 - ramp(f, (ANSWER_AT - SEG1_SRC) * 30, 18, EASE.linear)) };
  });

  // right column
  const colIn = ramp(f, 14, 22, EASE.snappy);
  const timer = s < ANSWER_AT ? 'Ringing…' : (() => {
    const sec = Math.floor(Math.min(s, ENDED_AT) - ANSWER_AT);
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  })();
  const ended = s >= ENDED_AT;
  const speaking: 'agent' | 'center' | null = s >= 37.6 && s < 42.2 ? 'center' : env(s) > 0.18 && s > 8 && !ended ? 'agent' : null;

  // bubbles
  const b1 = ramp(f, (8.0 - SEG1_SRC) * 30, 12, EASE.snappy);
  const cut = SEG1_LEN;
  const skipIn = ramp(f, cut - 2, 14, EASE.snappy);
  const b2 = ramp(f, cut + 6, 12, EASE.snappy);
  const qChars = Math.round(AGENT_Q.length * ramp(f, cut + 8, 20, EASE.linear));
  const b3 = f >= cut ? ramp(f, cut + (37.75 - SEG2_SRC) * 30, 12, EASE.snappy) : 0;
  const b4 = f >= cut ? ramp(f, cut + (43.4 - SEG2_SRC) * 30, 12, EASE.snappy) : 0;
  const endIn = f >= cut ? ramp(f, cut + (ENDED_AT - SEG2_SRC) * 30, 14, EASE.snappy) : 0;

  // waveform (real envelope; rightmost bar = now)
  const bars = Array.from({ length: N_BARS }, (_, i) => {
    const sf = f - (N_BARS - 1 - i) * SCROLL;
    const v = sf < 0 ? 0 : env(srcAt(Math.round(sf)));
    const centre = Math.pow(Math.sin(((i + 0.5) / N_BARS) * Math.PI), 0.8);
    const jitter = 0.82 + 0.18 * Math.abs(Math.sin(i * 12.9898 + Math.floor(sf / 2) * 0.7));
    const srcI = srcAt(Math.max(0, Math.round(sf)));
    return { h: Math.max(6, v * v * centre * jitter * MAX_H * 1.25), who: srcI >= 37.6 && srcI < 42.2 ? 'center' : 'agent' };
  });
  const nowLvl = ended ? 0 : env(s);
  const barColor = (who: string, age: number) => (who === 'center' ? alpha(ORANGE, 0.55 + 0.45 * age) : alpha(NAV, 0.5 + 0.5 * age));

  // chip (spring pop from the card's side, then float)
  const chipT0 = 40;
  const chipS = springAt(f, chipT0, { damping: 13, stiffness: 190 });
  const chipFloat = Math.sin(t * Math.PI * 2 * 2) * 6 * ramp(f, chipT0 + 18, 24, EASE.smooth);

  return (
    <AbsoluteFill style={{ fontFamily: FONT_UI, overflow: 'hidden' }}>
      <Stage look={L} keyLight={{ x: 0.3, y: 0.05 }} fill={null} vignette={0.12} grain={0}>
        {RINGS.map(({ size, color, phase }, i) => (
          <div key={i} style={{
            position: 'absolute', left: RCX - size / 2, top: RCY - size / 2, width: size, height: size, borderRadius: '50%',
            background: `linear-gradient(180deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 40%), ${color}`,
            boxShadow: `inset 0 2px 0 rgba(255,255,255,0.9), 0 0 0 1.5px rgba(255,255,255,0.6), 0 10px 40px ${alpha('#0b1b2d', 0.04 + i * 0.012)}`,
            transform: `scale(${(1 + 0.05 * Math.sin(t * Math.PI * 2 * 2 + phase)).toFixed(5)})`,
          }} />
        ))}
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 22% 42% at ${(RCX / 1920) * 100}% 50%, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0) 100%)` }} />
        {pulses.map(({ p, o }, i) => o > 0.01 && (
          <div key={i} style={{
            position: 'absolute', left: RCX - 300, top: RCY - 300, width: 600, height: 600, borderRadius: '50%',
            border: `3px solid ${alpha(NAV, 0.45 * o)}`, transform: `scale(${(0.9 + 1.5 * p).toFixed(4)})`,
          }} />
        ))}
      </Stage>

      {/* ── footage card ── */}
      <div style={{ position: 'absolute', left: CARD_X, top: CARD_Y, width: CARD_W, height: CARD_H, transform: `translateY(${((1 - rise) * 90).toFixed(2)}px)`, opacity: Math.min(1, rise * 2.2) }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 36, boxShadow: `0 4px 10px rgba(11,27,45,0.14), 0 ${40 + (1 - rise) * 30}px ${80 + (1 - rise) * 40}px -20px rgba(11,27,45,0.34)` }} />
        <div style={{ position: 'absolute', inset: 0, borderRadius: 36, overflow: 'hidden', background: '#111', boxShadow: '0 0 0 6px #ffffff' }}>
          <Footage from={0} len={SEG1_LEN + XFADE} src={SEG1_SRC} />
          <Footage from={SEG1_LEN} len={SEG2_LEN} src={SEG2_SRC} fadeIn />
          {/* cut marker on the footage */}
          {f >= cut - 2 && f < cut + 40 && (
            <div style={{ position: 'absolute', left: 0, right: 0, top: 24, display: 'flex', justifyContent: 'center', opacity: ramp(f, cut - 2, 6, EASE.out) * (1 - ramp(f, cut + 28, 12, EASE.exit)) }}>
              <div style={{ padding: '8px 18px', borderRadius: 999, background: 'rgba(11,15,20,0.72)', color: '#fff', fontSize: 22, fontWeight: 650, display: 'flex', alignItems: 'center', gap: 8 }}><FF color="#fff" />+20 s</div>
            </div>
          )}
        </div>
        {/* chip */}
        <div style={{
          position: 'absolute', right: -34, top: 64, display: 'flex', alignItems: 'center', gap: 14, padding: '10px 24px 10px 10px', borderRadius: 999,
          background: '#ffffff', color: C.ink900, fontSize: 26, fontWeight: 650, letterSpacing: '-0.01em', whiteSpace: 'nowrap',
          boxShadow: '0 0 0 1px rgba(11,27,45,0.06), 0 3px 6px rgba(11,27,45,0.08), 0 22px 44px -16px rgba(11,27,45,0.32)',
          opacity: Math.min(1, Math.max(0, (f - chipT0) / 5)),
          transform: `translateX(${((1 - ramp(f, chipT0, 20, EASE.snappy)) * -28).toFixed(2)}px) translateY(${chipFloat.toFixed(2)}px) scale(${(0.8 + 0.2 * chipS).toFixed(4)})`,
          transformOrigin: 'left center',
        }}>
          <span style={{ width: 42, height: 42, borderRadius: 21, background: NAV, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
            </svg>
          </span>
          Real phone · live call
        </div>
      </div>

      {/* ── right column: header ── */}
      <div style={{ position: 'absolute', left: COL_X, top: 104, width: COL_W, opacity: colIn, transform: `translateY(${((1 - colIn) * 16).toFixed(2)}px)` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ width: 14, height: 14, borderRadius: 7, background: ended ? C.ink300 : C.stop, boxShadow: ended ? 'none' : `0 0 0 ${(4 + 8 * nowLvl).toFixed(1)}px ${alpha('#dc2626', 0.16)}` }} />
          <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: '0.16em', color: ended ? C.ink500 : C.stop }}>{ended ? 'CALL ENDED' : ringing ? 'INCOMING CALL' : 'LIVE CALL'}</span>
          <span style={{ fontSize: 22, fontWeight: 600, color: C.ink500, fontVariantNumeric: 'tabular-nums', marginLeft: 6 }}>{timer}</span>
        </div>
        <div style={{ marginTop: 10, fontSize: 38, fontWeight: 700, letterSpacing: '-0.025em', color: C.ink900 }}>
          Voice agent <span style={{ color: C.ink300, fontWeight: 500 }}>→</span> Hennepin burn center
        </div>
      </div>

      {/* ── transcript ── */}
      <div style={{
        position: 'absolute', left: COL_X, top: 214, width: COL_W, height: 562, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', overflow: 'hidden',
        WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, #000 14%, #000 100%)', maskImage: 'linear-gradient(180deg, transparent 0%, #000 14%, #000 100%)',
        opacity: colIn,
      }}>
        {b1 > 0 && (
          <Bubble who="agent" label="AI agent" pop={b1}>
            <Words ps={AGENT_1} s={f < cut ? s : 99} agent caret={f < cut && speaking === 'agent'} />
          </Bubble>
        )}
        {skipIn > 0 && (
          <div style={{ alignSelf: 'center', flexShrink: 0, marginTop: 18 * skipIn, opacity: skipIn, maxHeight: 80 * skipIn, overflow: 'hidden' }}>
            <div style={{ padding: '8px 20px', borderRadius: 999, background: 'rgba(11,27,45,0.06)', color: C.ink500, fontSize: 22, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 10 }}>
              <FF color={C.ink500} />20 s skipped · case brief: 29 y/o · 25% TBSA flame burn · ABA criteria
            </div>
          </div>
        )}
        {b2 > 0 && (
          <Bubble who="agent" label="AI agent" pop={b2}>
            {AGENT_Q.slice(0, qChars)}
          </Bubble>
        )}
        {b3 > 0 && (
          <Bubble who="center" label="Burn center · role-played" pop={b3}>
            <Words ps={CENTER} s={s} agent={false} caret={speaking === 'center'} />
          </Bubble>
        )}
        {b4 > 0 && (
          <Bubble who="agent" label="AI agent" pop={b4}>
            <Words ps={AGENT_3} s={s} agent caret={!ended && s > 43.4 && s < 47.8} />
          </Bubble>
        )}
      </div>

      {/* ── waveform pill ── */}
      <div style={{
        position: 'absolute', left: COL_X, top: 800, width: COL_W, height: 128, borderRadius: 64, boxSizing: 'border-box',
        background: 'linear-gradient(180deg, #ffffff 0%, #f6f8fb 100%)', display: 'flex', alignItems: 'center', padding: '0 26px', gap: 22,
        boxShadow: 'inset 0 1.5px 0 #ffffff, inset 0 0 0 1px rgba(11,27,45,0.07), 0 2px 4px rgba(11,27,45,0.06), 0 30px 60px -28px rgba(11,27,45,0.35)',
        opacity: colIn * (1 - 0.35 * endIn), transform: `scale(${mix(1.04, 1, colIn).toFixed(4)})`,
      }}>
        <div style={{ position: 'relative', width: 80, height: 80, flex: 'none' }}>
          {[0, 1].map((k) => (
            <div key={k} style={{ position: 'absolute', inset: -(6 + (10 + k * 10) * nowLvl), borderRadius: '50%', background: alpha(speaking === 'center' ? ORANGE : NAV, (0.14 - k * 0.06) * Math.min(1, nowLvl * 1.6)) }} />
          ))}
          <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: ended ? '#cbd5e1' : speaking === 'center' ? ORANGE : NAV, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width={38} height={38} viewBox="0 0 24 24" fill="none">
              <rect x={8.5} y={3} width={7} height={12} rx={3.5} fill="#fff" />
              <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" stroke="#fff" strokeWidth={1.9} strokeLinecap="round" />
              <path d="M12 18v3M9 21h6" stroke="#fff" strokeWidth={1.9} strokeLinecap="round" />
            </svg>
          </div>
        </div>
        <div style={{
          flex: 1, height: 100, display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden',
          WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, #000 14%, #000 100%)', maskImage: 'linear-gradient(90deg, transparent 0%, #000 14%, #000 100%)',
        }}>
          {bars.map(({ h, who }, i) => {
            const quiet = h <= 7;
            return <div key={i} style={{ flex: 1, height: h, borderRadius: 99, background: quiet ? alpha('#94a3b8', 0.55) : barColor(who, i / (N_BARS - 1)) }} />;
          })}
        </div>
        <div style={{ width: 170, flex: 'none', fontSize: 22, fontWeight: 650, color: speaking === 'center' ? ORANGE : speaking === 'agent' ? NAV : C.ink500, textAlign: 'right' }}>
          {ended ? 'Call ended' : ringing ? 'Ringing…' : speaking === 'center' ? 'Burn center' : speaking === 'agent' ? 'AI agent' : 'Listening'}
        </div>
      </div>

      <LowerThird text="Live AI call · demo number · simulated hospital" at={30} until={250} />

      {/* real call audio: the same two excerpts */}
      {CALL_AUDIO && (
        <>
          <Sequence from={0} durationInFrames={SEG1_LEN} layout="none"><Audio src={staticFile(CALL_AUDIO)} trimBefore={Math.round(SEG1_SRC * 30)} /></Sequence>
          <Sequence from={SEG1_LEN} durationInFrames={SEG2_LEN} layout="none"><Audio src={staticFile(CALL_AUDIO)} trimBefore={Math.round(SEG2_SRC * 30)} /></Sequence>
        </>
      )}
      <Grain opacity={0.035} blend="overlay" />
    </AbsoluteFill>
  );
};

const FF: React.FC<{ color: string }> = ({ color }) => (
  <svg width={22} height={16} viewBox="0 0 22 16"><path d="M1 1l9 7-9 7zM11 1l9 7-9 7z" fill={color} /></svg>
);

function mixHex(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a);
  const B = p(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}

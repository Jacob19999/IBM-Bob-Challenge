import React from 'react';
import { S01ColdOpen } from './S01ColdOpen';
import { S02FourQuestions } from './S02FourQuestions';
import { S03Hospitals } from './S03Hospitals';
import { S04UnderReferral } from './S04UnderReferral';
import { S05DistanceDive } from './S05DistanceDive';
import { S06BrandReveal } from './S06BrandReveal';
import { S07IntakeClip } from './S07IntakeClip';
import { S08ReferralScan } from './S08ReferralScan';
import { S09RoutingFlyover } from './S09RoutingFlyover';
import { S10CopilotClip } from './S10CopilotClip';
import { S11VerifierMerge } from './S11VerifierMerge';
import { S12FluidReceipt } from './S12FluidReceipt';
import { S13TransferPacket } from './S13TransferPacket';
import { S14StaleBeds } from './S14StaleBeds';
import { S15LiveCall } from './S15LiveCall';
import { S16BedConfirmed } from './S16BedConfirmed';
import { S17BuiltWith } from './S17BuiltWith';
import { S18Lockup } from './S18Lockup';

// Shot id → component. Shots not listed render a labelled placeholder (see Film.tsx).
export const SHOT_COMPONENTS: Record<string, React.FC | undefined> = {
  S1: S01ColdOpen,
  S2: S02FourQuestions,
  S3: S03Hospitals,
  S4: S04UnderReferral,
  S5: S05DistanceDive,
  S6: S06BrandReveal,
  S7: S07IntakeClip,
  S8: S08ReferralScan,
  S9: S09RoutingFlyover,
  S10: S10CopilotClip,
  S11: S11VerifierMerge,
  S12: S12FluidReceipt,
  S13: S13TransferPacket,
  S14: S14StaleBeds,
  S15: S15LiveCall,
  S16: S16BedConfirmed,
  S17: S17BuiltWith,
  S18: S18Lockup,
};

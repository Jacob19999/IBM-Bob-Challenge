// Regression checks for the conversational answer composer (no LLM, no network).
//
//   tsx scripts/eval-chat-prose.ts
//
// Focus: prose must never flip the polarity of a caution. Protocol "Don't"
// lists put the negation in a heading or a ✘ mark, so a verbatim span such as
// "Apply ice—it can worsen the damage." must never be shown or spoken as an
// instruction.

import { claimSentence, composeChatProse } from "../packages/clinical-rag/src/chat-prose.js";
import { spokenClaimSentence } from "../packages/clinical-rag/src/spoken.js";
import type { ClaimCategory, VerifiedClaim } from "../packages/clinical-rag/src/types.js";

function claim(over: Partial<VerifiedClaim> & { quote: string; sourceNum?: number }): VerifiedClaim {
  const { quote, sourceNum = 2, ...rest } = over;
  return {
    id: `c_${Math.random().toString(36).slice(2, 8)}`,
    category: "wound_thermal" as ClaimCategory,
    epistemicKind: "Protocol Procedure",
    title: "Guidance",
    text: quote,
    refs: [sourceNum],
    status: "supported",
    auditMethod: "deterministic_span_only",
    origin: "gv100_graph",
    verifiedSpans: [
      {
        sourceNum,
        passageId: `p${sourceNum}`,
        docTitle: "American Burn Association Burn First Aid Guidance",
        authorityTier: "2_clinical_practice_guideline",
        parserUsed: "test",
        pageStart: 1,
        sectionPath: "Don't",
        quote,
        start: 0,
        end: quote.length,
      },
    ],
    ...rest,
  };
}

const UNSAFE_INSTRUCTION_RX = /(?:^|[.!?]\s+)(?:apply|use|pack|put)\s+(?:ice|butter|oil|toothpaste)\b/i;
let failed = 0;
function check(name: string, ok: boolean, detail: string) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `\n     ${detail}`}`);
  if (!ok) failed += 1;
}

// 1. Bare "Don't"-list item from a caution claim → explicit avoid framing.
{
  const c = claim({
    quote: "Apply ice—it can worsen the damage.",
    category: "contraindication",
    title: "Caution: apply ice → burn first aid",
    text: "Do not: apply ice—it can worsen the damage.",
  });
  const s = claimSentence(c) ?? "";
  check("dont-list item is framed as avoid", /among things to avoid/.test(s) && !UNSAFE_INSTRUCTION_RX.test(s.replace(/“[^”]*”/g, "")), s);
  const spoken = spokenClaimSentence(c) ?? "";
  check("spoken dont-list item says avoid", /one thing to avoid/i.test(spoken), spoken);
}

// 2. A caution sentence that carries its own negation is shown as written.
{
  const c = claim({
    quote: "Cool the burn with running water and avoid using ice.",
    category: "contraindication",
    title: "Caution: ice → cool the burn with running water",
  });
  const s = claimSentence(c) ?? "";
  check("self-negated caution kept verbatim", s.startsWith("Cool the burn with running water and avoid using ice"), s);
}

// 3. ✘-marked item (any category) → avoid framing, mark stripped.
{
  const c = claim({ quote: "✘ Delay medical care for burns larger than a hand.", category: "transfer_rule", origin: "granite", text: "✘ Delay medical care for burns larger than a hand." });
  const s = claimSentence(c) ?? "";
  check("✘ item framed as avoid", /among things to avoid: “Delay medical care/.test(s) && !s.includes("✘"), s);
}

// 4. Caution claim without heading context or negation → left out of prose.
{
  const c = claim({ quote: "Apply ice packs to the area for comfort.", category: "contraindication", title: "Ice" });
  check("unframeable caution omitted", claimSentence(c) === null, String(claimSentence(c)));
}

// 5. In-quote reference markers never become citation chips.
{
  const c = claim({
    quote: "ice cubes can cause vasoconstriction of the wound blood vessels [21]; thus, they are not recommended for cooling burn wounds",
    category: "contraindication",
    title: "Caution: ice cubes",
    sourceNum: 11,
  });
  const s = claimSentence(c) ?? "";
  check("inline [21] stripped", !s.includes("[21]") && s.includes("[11]"), s);
}

// 5b. A Granite claim whose text already ends in its marker is cited once.
{
  const c = claim({ quote: "Follow a reverse triage system.", origin: "granite", text: "Initial triage should follow a reverse triage system [2].", sourceNum: 2 });
  const s = claimSentence(c) ?? "";
  check("no duplicated citation", s === "Initial triage should follow a reverse triage system [2].", s);
}

// 5c. Referral-criteria lists: the lead-in never stands alone; a bare item is quoted as a criterion.
{
  const section = "American Burn Association — Burn Center Referral Criteria > Patients who should be referred to a burn center";
  const lead = claim({ quote: "A burn center transfer is appropriate when any one of the following applies:", category: "transfer_rule", title: "Referral / Transfer Rule" });
  lead.verifiedSpans[0]!.sectionPath = section;
  check("list lead-in omitted", claimSentence(lead) === null, String(claimSentence(lead)));
  const item = claim({ quote: "**Partial-thickness burns greater than 10% total body surface area (TBSA).**", sourceNum: 4, title: "Wound & Thermal Care — Patients who should be referred to a burn center" });
  item.verifiedSpans[0]!.sectionPath = section;
  const s = claimSentence(item) ?? "";
  check("criterion item quoted", s === "One listed referral criterion is “Partial-thickness burns greater than 10% total body surface area (TBSA)” [4].", s);
}

// 5d. Spoken lead-ins are dropped before retrieval; plain questions are untouched.
{
  const { stripSpokenLeadIn } = await import("../packages/clinical-rag/src/chat-agent.js");
  const cases: Array<[string, string]> = [
    ["hey can you talk to me more about what is the aba burn criteria", "what is the aba burn criteria"],
    ["um so could you tell me a bit more about escharotomy", "escharotomy"],
    ["Can I put butter on this burn?", "Can I put butter on this burn?"],
    ["What should we NOT apply to this burn?", "What should we NOT apply to this burn?"],
    ["hey", "hey"],
  ];
  for (const [input, want] of cases) check(`lead-in: ${input}`, stripSpokenLeadIn(input) === want, stripSpokenLeadIn(input));
}

// 6. Composer: guard callback removes unsafe sentences; rates dropped without weight.
{
  const ice = claim({ quote: "Apply ice to the burn for ten minutes.", origin: "granite", category: "wound_thermal", text: "Apply ice to the burn for ten minutes." });
  const ok = claim({ quote: "Cool the burn with cool running water for 20 minutes.", sourceNum: 1 });
  const out = composeChatProse({
    verifiedLead: "",
    claims: [ice, ok],
    suppressRates: true,
    isSafeSentence: (s) => !/\bapply ice\b/i.test(s) || /\b(?:not|avoid)\b/i.test(s),
  });
  check("guard callback drops unsafe sentence", !/Apply ice to the burn/.test(out) && /Cool the burn/.test(out), out);
  const rate = composeChatProse({
    verifiedLead: "Start fluids at 250 mL/hr [1]. Cool the burn first [1].",
    claims: [ok],
    suppressRates: true,
  });
  check("hourly rate removed when weight unknown", !/mL\/hr/.test(rate), rate);
}

// 7. Population filter: adult cases suppress infant/pediatric sentences when clean guidance exists.
{
  const infant = claim({
    quote: "Avoid hypothermia, especially in infants, older people and people with large burns; cooling the entire person is not the aim.",
    category: "contraindication",
    sourceNum: 3,
  });
  const dnd = claim({
    quote: "Do not apply ice, oils, butter, toothpaste, traditional pastes or other household substances to a burn.",
    category: "contraindication",
    sourceNum: 4,
  });
  const out = composeChatProse({
    verifiedLead: "",
    claims: [infant, dnd],
    suppressRates: false,
    population: "adult",
  });
  check("adult population suppresses infant quote", !/\binfants?\b/i.test(out) && /Do not apply ice/.test(out), out);
}

console.log(failed ? `\n${failed} check(s) failed` : "\nall chat-prose checks passed");
process.exit(failed ? 1 : 0);

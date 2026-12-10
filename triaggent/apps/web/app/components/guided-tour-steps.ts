export type TourResultView =
  | { tab: "routing" | "evidence" | "chat" }
  | { tab: "stabilization"; filter: "all" | "fluid" | "transfer" };

interface TourStep {
  section: string;
  title: string;
  description: string;
  details?: string[];
  route?: "/intake" | "/calls" | "/knowledge" | "/admin" | "/methodology";
  target: string;
  view?: TourResultView;
  waitFor?: "preset" | "rank";
}

export const TOUR_STEPS: TourStep[] = [
  {
    section: "Start",
    title: "Follow a burn transfer case",
    description: "Run a built-in Minnesota case, compare receiving hospitals, and trace the clinical copilot’s output back to its evidence.",
    details: ["Use the synthetic cases for the walkthrough. You can explore the app while the guide is open or return to it anytime from Tour."],
    target: "hero-cta",
  },
  {
    section: "Intake",
    title: "Load a demo case",
    description: "Under Demo cases, select Trauma-Dominant Staged to see a two-leg transfer. Pediatric Scald (Weight Gap) shows how the calculator handles missing weight.",
    details: ["The preset fills the actual intake form. Try the other presets later for inhalation, chemical exposure, or a consult-only electrical injury."],
    route: "/intake",
    target: "demo-presets",
    waitFor: "preset",
  },
  {
    section: "Intake",
    title: "Run the recommendation",
    description: "Review the prefilled location, age, burn size, and mechanism. Then select Run triage recommendation in the intake form.",
    details: ["Weight, depth, airway signs, and trauma flags add clinical context. The patient count also supports cases with multiple patients."],
    route: "/intake",
    target: "run-triage",
    waitFor: "rank",
  },
  {
    section: "Routing",
    title: "See why and where to transfer",
    description: "Start with the referral decision and the matched American Burn Association rules, then inspect the receiving hospitals in Routing & transport.",
    details: ["The trauma preset shows the first leg to a Level I trauma center and the second leg to a burn center. Compare candidate capabilities and open the score breakdown to see what drove the rank."],
    route: "/intake",
    target: "referral-decision",
    view: { tab: "routing" },
  },
  {
    section: "Routing",
    title: "Compare transport and capacity",
    description: "Inspect ground and air estimates, capacity, and freshness on the receiving center card. Check beds opens the capacity workflow if confirmation is needed.",
    details: ["Air options reflect the route and weather data available. The route map and hospital cards also provide access to transfer-center contact, voice briefing, and pre-notification."],
    route: "/intake",
    target: "receiving-center",
    view: { tab: "routing" },
  },
  {
    section: "Clinical copilot",
    title: "Review cited stabilization guidance",
    description: "In Clinical copilot, select Red Flags, Stabilization, or Do-Not-Do to see what the app surfaces for this case. Open a numbered citation to read its source passage.",
    details: ["The copilot distinguishes findings, reference guidance, and unresolved exam gaps. Claims that fail verification are withheld."],
    route: "/intake",
    target: "copilot-filters",
    view: { tab: "stabilization", filter: "all" },
  },
  {
    section: "Clinical copilot",
    title: "Inspect the fluid math receipt",
    description: "The Fluid Math view shows the inputs, formula citation, and calculation steps when an estimate is available.",
    details: ["If you chose Pediatric Scald (Weight Gap), the receipt shows why a calculation was withheld. You can run that preset later to compare both outcomes."],
    route: "/intake",
    target: "fluid-receipt",
    view: { tab: "stabilization", filter: "fluid" },
  },
  {
    section: "Clinical copilot",
    title: "Ask a case-specific question",
    description: "Try typing “Why was this patient referred?” in the clinical chat. Inspect the answer’s citations and the evidence behind them.",
    details: ["The chat receives case context. It also offers voice and a photo attachment. Use only a non-patient sample image if you try photo observations."],
    route: "/intake",
    target: "copilot-chat",
    view: { tab: "chat" },
  },
  {
    section: "Evidence",
    title: "Trace what the verifier admitted",
    description: "Explore a node in Evidence & graph, then open a passage in the frozen evidence snapshot to see the original text.",
    details: ["The verification receipt shows the model, admitted and withheld claims, and source checks for this case."],
    route: "/intake",
    target: "case-evidence",
    view: { tab: "evidence" },
  },
  {
    section: "Handoff",
    title: "Review the transfer packet",
    description: "In Transfer & Rationale, compare fields already grounded in the case with fields a clinician still needs to confirm. Open Preview & Send Paperwork to inspect the packet when a receiving center is available.",
    details: ["The clinician review and sign-off form is below the sources. The walkthrough only needs a preview. You can close the packet and continue."],
    route: "/intake",
    target: "transfer-audit",
    view: { tab: "stabilization", filter: "transfer" },
  },
  {
    section: "Hospital calls",
    title: "Try a simulated hospital handoff",
    description: "Choose Bed Capacity Checkup and a hospital. In Website Call Simulator, select Auto-Simulate Hospital, then Start Capacity Checkup.",
    details: ["Read the transcript and check the session log for the bed update. The studio also offers a receiving-hospital conversation and an automatic pre-notification brief."],
    route: "/calls",
    target: "call-scenarios",
  },
  {
    section: "Knowledge",
    title: "Explore the full protocol graph",
    description: "Search Knowledge Explorer for a concept such as “inhalation injury,” select a node, and inspect its linked evidence.",
    details: ["Explore the graph or switch to the corpus to browse the source documents behind the case-specific answers."],
    route: "/knowledge",
    target: "knowledge-search",
  },
  {
    section: "Operations",
    title: "See the regional transfer network",
    description: "Regional Ops has Active cases, Nationwide, and Minnesota views. Open Minnesota to explore the facility map and case activity available in this environment.",
    details: ["The ops views bring together facility capabilities, capacity signals, and case status for transfer coordination."],
    route: "/admin",
    target: "ops-views",
  },
  {
    section: "Documentation",
    title: "See how BurnRoute works",
    description: "Read the methodology for referral rules, transport scoring, evidence verification, and safety. Open Architecture for a diagram of the system, data, and verification pipeline.",
    route: "/methodology",
    target: "pipeline",
  },
];

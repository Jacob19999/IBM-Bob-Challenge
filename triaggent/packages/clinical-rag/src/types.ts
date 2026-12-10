// IMPORTANT: this module must stay 100% free of Node built-ins (fs, crypto,
// path) so "use client" components can import "@triaggent/clinical-rag/types".
import type {
  AbaCriteriaVerdict,
  BurnDecision,
  BurnRegion,
  CaseInput,
  RankedCandidate,
} from "@triaggent/shared";

/** Flightline-inspired epistemic classification for every displayed clinical item. */
export type EpistemicKind =
  | "Intake Fact"
  | "Published Rule"
  | "Protocol Procedure"
  | "Facility Requirement"
  | "Contraindication"
  | "Unresolved / Verify"
  | "Visual Observation (Unconfirmed — Verify on Exam)";

/** Exact non-diagnostic epistemic label for every photo-derived cue. */
export const VISUAL_OBSERVATION_KIND: EpistemicKind =
  "Visual Observation (Unconfirmed — Verify on Exam)";

/** Mandatory explicit abstention sentence (spec invariant 2). */
export const ABSTENTION_MESSAGE =
  "Not established in the verified Triaggent clinical corpus — consult Medical Control or the receiving ABA burn center.";

export interface CorpusPassage {
  passage_id: string;
  parent_id?: string | null;
  doc_id: string;
  doc_title: string;
  collection: string;
  authority_tier: string;
  parser_used: string;
  publisher?: string;
  edition_or_date?: string;
  source_url?: string;
  page_start: number;
  page_end?: number;
  section_path: string;
  table_header?: string | null;
  char_start: number;
  char_end: number;
  word_count: number;
  clinical_tags: string[];
  text: string;
  embed_text?: string;
}

export interface GraphEvidenceRef {
  passage_id: string;
  doc_id: string;
  doc_title: string;
  authority_tier: string;
  page_start: number;
  section_path: string;
  quote: string;
  doc_char_start: number;
  doc_char_end: number;
}

export interface ClinicalGraphNode {
  id: string;
  label: string;
  type: string;
  mention_count: number;
  collections: string[];
  best_authority_tier: string;
  sample_passages: string[];
}

export interface ClinicalGraphEdge {
  source: string;
  relation: string;
  target: string;
  conditions: string[];
  support_count: number;
  best_authority_tier: string;
  evidence: GraphEvidenceRef[];
}

export interface SnapshotPassage extends CorpusPassage {
  /** 1-indexed citation key [1]..[N] frozen inside this EvidenceSnapshot */
  sourceNum: number;
  retrievalScore: number;
  retrievalChannels: Array<"bm25" | "qwen3_neighbor" | "gv100_graph" | "authority_anchor">;
}

export interface EvidenceSnapshot {
  snapshotId: string;
  createdAt: string;
  corpusVersion: string;
  corpusSha256: string;
  graphSchema: string;
  graphStats: {
    node_count: number;
    edge_count: number;
    verified_triple_mentions: number;
    rejected_ungrounded_triples: number;
  };
  plannerSubQueries: string[];
  passages: SnapshotPassage[];
  activeGraphEdges: ClinicalGraphEdge[];
}

export interface MathOperand {
  label: string;
  value: number;
  source: "intake" | "quoted_guideline" | "constant";
  sourceNum?: number;
  quote?: string;
}

export interface MathReceipt {
  id: string;
  status: "verified_computed" | "abstained_missing_weight" | "not_indicated";
  formulaName: string;
  formulaRuleSummary: string;
  formulaSourceNum?: number;
  formulaQuote?: string;
  total24hMl?: number;
  first8hMl?: number;
  first8hRateMlHr?: number;
  next16hRateMlHr?: number;
  expressions: Array<{
    label: string;
    expression: string;
    result: string;
  }>;
  operands: MathOperand[];
  abstentionReason?: string;
  clinicalCaveat: string;
}

export interface VerifiedSpan {
  sourceNum: number;
  passageId: string;
  docTitle: string;
  authorityTier: string;
  parserUsed: string;
  pageStart: number;
  sectionPath: string;
  quote: string;
  start: number;
  end: number;
}

export type ClaimCategory =
  | "red_flag"
  | "airway"
  | "circulation"
  | "mechanism_decon"
  | "wound_thermal"
  | "contraindication"
  | "transfer_rule"
  | "unresolved";

export interface CandidateClaim {
  id: string;
  category: ClaimCategory;
  epistemicKind: EpistemicKind;
  title: string;
  text: string;
  condition?: string;
  refs: number[];
  proposedQuotes?: Array<{ sourceNum: number; quote: string }>;
  origin: "granite" | "gv100_graph" | "extractive" | "rule_engine";
}

export interface VerifiedClaim {
  id: string;
  category: ClaimCategory;
  epistemicKind: EpistemicKind;
  title: string;
  text: string;
  condition?: string;
  refs: number[];
  status: "supported" | "withheld";
  auditMethod: "deterministic_span_only" | "granite_isolated_quote_audit" | "safety_guard_rejected";
  verifiedSpans: VerifiedSpan[];
  withholdReason?: string;
  origin: "granite" | "gv100_graph" | "extractive" | "rule_engine";
}

export interface FocusGraphNode {
  id: string;
  label: string;
  column: 0 | 1 | 2 | 3 | 4;
  kind:
    | "finding"
    | "rule"
    | "concept"
    | "procedure"
    | "contraindication"
    | "capability"
    | "transfer";
  authorityTier?: string;
  sourceNum?: number;
  passageId?: string;
}

export interface FocusGraphEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
  category: "trigger" | "procedure" | "do_not_do" | "transfer" | "other";
  condition?: string;
  authorityTier?: string;
  quote?: string;
  sourceNum?: number;
  passageId?: string;
  docTitle?: string;
}

export interface FocusGraphPayload {
  nodes: FocusGraphNode[];
  edges: FocusGraphEdge[];
}

export interface TransferAuditField {
  field: string;
  status: "grounded" | "missing_before_transfer";
  valueSummary: string;
  requirementSource: string;
  sourceNum?: number;
  quote?: string;
}

export interface TransferAuditResult {
  receivingHospitalName?: string;
  emtalaReady: boolean;
  groundedCount: number;
  missingCount: number;
  fields: TransferAuditField[];
}

export interface VerificationReceipt {
  snapshotId: string;
  corpusSha256: string;
  graphStats: EvidenceSnapshot["graphStats"];
  llmProvider: "ibm-bob-granite" | "ibm-watsonx-granite" | "anthropic-fallback" | "extractive-verified";
  llmModel: string;
  admittedCount: number;
  withheldCount: number;
  spanVerifiedCount: number;
  isolatedQuoteAuditedCount: number;
  admittedClaims: VerifiedClaim[];
  withheldClaims: VerifiedClaim[];
}

export interface AgentStepTelemetry {
  step:
    | "rule_engine"
    | "hybrid_rag_graph"
    | "synthesis_and_math"
    | "flightline_verification_gate";
  label: string;
  status: "done" | "degraded";
  durationMs: number;
  detail: string;
}

export interface ClinicalTriageBundle {
  caseId: string;
  generatedAt: string;
  disclaimer: string;
  abaCriteria: AbaCriteriaVerdict;
  burnDecision: BurnDecision;
  steps: AgentStepTelemetry[];
  snapshot: EvidenceSnapshot;
  fluidReceipt: MathReceipt;
  redFlagPrompts: VerifiedClaim[];
  stabilizationProcedures: VerifiedClaim[];
  contraindications: VerifiedClaim[];
  unresolvedGaps: string[];
  hospitalRationales: Array<{
    hospitalId: string;
    name: string;
    rationale: string;
    refs: number[];
  }>;
  transferAudit: TransferAuditResult;
  focusGraph: FocusGraphPayload;
  verificationReceipt: VerificationReceipt;
  topCandidate?: RankedCandidate;
}

// ---------------------------------------------------------------------------
// Free-form query retrieval
// ---------------------------------------------------------------------------

export interface FreeformQueryFilters {
  collections?: string[];
  authorityTiers?: string[];
  clinicalTags?: string[];
}

// ---------------------------------------------------------------------------
// Multimodal burn photo observation (non-diagnostic)
// ---------------------------------------------------------------------------

export type VisualDepthCue =
  | "superficial"
  | "partial_superficial"
  | "partial_deep"
  | "full_thickness"
  | "mixed"
  | "indeterminate";

export interface BurnVisualObservation {
  observationId: string;
  status: "analyzed" | "vision_unavailable" | "rejected_invalid_image";
  provider?: "ibm-watsonx-vision" | "ibm-bob-vision" | "anthropic-vision";
  model?: string;
  disclaimer: string;
  /** Human-readable status line (e.g. why vision is unavailable). */
  message?: string;
  visualCues: string[];
  suggestedDepthCue: VisualDepthCue;
  visibleRegionSignals: BurnRegion[];
  circumferentialRiskFlag: boolean;
  airwayExposureVisualFlag: boolean;
  imageLimitations: string[];
  ragQueryTerms: string[];
  groundedFollowUpClaims: VerifiedClaim[];
  snapshot?: EvidenceSnapshot;
}

// ---------------------------------------------------------------------------
// RAG voice briefing
// ---------------------------------------------------------------------------

export interface SpokenCitation {
  sentenceIndex: number;
  sentenceText: string;
  sourceNum: number;
  passageId: string;
  docTitle: string;
  pageStart: number;
  quote: string;
}

export interface RagVoiceBriefingResult {
  script: string;
  mode: "full_rag" | "compact_routing";
  wordCount: number;
  estimatedSeconds: number;
  spokenCitations: SpokenCitation[];
  provider: "ibm-bob-granite" | "ibm-watsonx-granite" | "anthropic-fallback" | "deterministic-rag";
  numericAuditPassed: boolean;
  /** Sentence-split script, index-aligned with spokenCitations[].sentenceIndex. */
  sentences: string[];
  /** Snapshot the citations point into (for SourceReaderDrawer lookups). */
  snapshotId?: string;
}

// ---------------------------------------------------------------------------
// Agentic clinical chat
// ---------------------------------------------------------------------------

export type ChatToolName =
  | "search_clinical_corpus"
  | "traverse_knowledge_graph"
  | "compute_fluid_resuscitation"
  | "evaluate_aba_routing_rules"
  | "inspect_active_case_and_hospitals"
  | "inspect_passage_context";

export interface AgentToolTrace {
  step: number;
  tool: ChatToolName;
  args: Record<string, unknown>;
  durationMs: number;
  summary: string;
  plannedBy: "granite_planner" | "deterministic_intent";
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  visualObservation?: BurnVisualObservation;
  claims?: VerifiedClaim[];
  withheldClaims?: VerifiedClaim[];
  mathReceipt?: MathReceipt;
  burnDecision?: BurnDecision;
  snapshot?: EvidenceSnapshot;
  toolTraces?: AgentToolTrace[];
  abstained?: boolean;
  abstentionReason?: string;
  followUpPrompts?: string[];
  llmProvider?: string;
}

export interface AgenticChatRequest {
  message: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  caseInput?: CaseInput;
  triageBundle?: ClinicalTriageBundle;
  candidates?: RankedCandidate[];
  visualObservation?: BurnVisualObservation;
  responseStyle?: "chat" | "voice";
  filters?: FreeformQueryFilters;
}

export interface AgenticChatResponse {
  answer: string;
  spokenText?: string;
  abstained: boolean;
  abstentionReason?: string;
  claims: VerifiedClaim[];
  withheldClaims: VerifiedClaim[];
  mathReceipt?: MathReceipt;
  burnDecision?: BurnDecision;
  snapshot: EvidenceSnapshot;
  querySubgraph: { nodes: ClinicalGraphNode[]; edges: ClinicalGraphEdge[] };
  matchedNodeIds: string[];
  toolTraces: AgentToolTrace[];
  followUpPrompts: string[];
  disclaimer: string;
  verificationReceipt: {
    snapshotId: string;
    corpusSha256: string;
    admittedCount: number;
    withheldCount: number;
    spanVerifiedCount: number;
    isolatedQuoteAuditedCount: number;
    llmProvider: string;
    llmModel: string;
  };
  elapsedMs: number;
}

// ---------------------------------------------------------------------------
// Voice call (hands-free responder consultation)
// ---------------------------------------------------------------------------

export interface VoiceTurnResult {
  spokenText: string;
  abstained: boolean;
  citations: VerifiedSpan[];
  mathReceipt?: MathReceipt;
  snapshot: EvidenceSnapshot;
}

// ---------------------------------------------------------------------------
// Knowledge Explorer
// ---------------------------------------------------------------------------

export interface ManifestDocument {
  doc_id: string;
  title: string;
  publisher?: string;
  collection: string;
  authority_tier: string;
  source_url?: string;
  edition_or_date?: string;
  parser_used: string;
  passage_count: number;
  parent_count?: number;
  word_count?: number;
  /** Derived from the passages of this document (manifest has no per-doc tags). */
  clinical_tags: string[];
}

export interface CollectionMeta {
  docs: number;
  passages: number;
  parents?: number;
  words?: number;
}

export interface GraphOverview {
  corpusVersion: string;
  corpusSha256: string;
  documentCount: number;
  passageCount: number;
  graphStats: EvidenceSnapshot["graphStats"];
  nodeTypeCounts: Record<string, number>;
  relationCounts: Record<string, number>;
  collections: Record<string, CollectionMeta>;
  parsers: Record<string, number>;
  clinicalTagCounts: Record<string, number>;
  authorityTiers: string[];
  topHubs: Array<ClinicalGraphNode & { degree: number }>;
  sampleEdges: ClinicalGraphEdge[];
}

export interface GraphQueryParams {
  q?: string;
  centerNodeId?: string;
  hops?: 1 | 2;
  nodeTypes?: string[];
  relations?: string[];
  authorityTiers?: string[];
  collections?: string[];
  limitNodes?: number;
  limitEdges?: number;
}

export interface GraphQueryResult {
  nodes: ClinicalGraphNode[];
  edges: ClinicalGraphEdge[];
  totalMatchedNodes: number;
  totalMatchedEdges: number;
  truncated: boolean;
  seedNodeIds: string[];
}

export interface ClinicalPath {
  nodeIds: string[];
  /** Verified evidence edges along the path (every edge carries evidence[] quotes). */
  edges: ClinicalGraphEdge[];
  /**
   * Lexical concept-family bridges (e.g. "hydrofluoric acid" ≈ "hydrofluoric
   * acid burn"). These are NOT evidence edges — the extraction graph has no
   * entity resolution, so the UI renders them as dotted "same concept" links.
   */
  aliasBridges: Array<{ from: string; to: string }>;
}

export interface ClinicalPathResult {
  fromNode: ClinicalGraphNode | null;
  toNode: ClinicalGraphNode | null;
  resolution: "direct" | "concept_family" | "none";
  paths: ClinicalPath[];
}

export interface CorpusDocumentsResult {
  total: number;
  documents: ManifestDocument[];
}

export interface PassageDetail {
  passage: CorpusPassage;
  document: ManifestDocument | null;
  siblingPassages: CorpusPassage[];
  semanticNeighbors: Array<{ passage: CorpusPassage; score: number }>;
  connectedEdges: ClinicalGraphEdge[];
}

export interface KnowledgeQueryResult extends AgenticChatResponse {
  querySubgraph: {
    nodes: ClinicalGraphNode[];
    edges: ClinicalGraphEdge[];
    matchedNodeIds: string[];
  };
  visualObservation?: BurnVisualObservation;
}

// Types for GET /api/v2/state and the v2 actions (docs/specs/api-v2.md).

export type Stage = "brief" | "search" | "jobs" | "analysis" | "prepare" | "projects" | "cv" | "interview" | "apply";
export type StepState = "running" | "done" | "error" | "blocked";
export type Band = "Strong apply" | "Apply" | "Maybe" | "Skip";
export type JobType = "internship" | "full-time" | "part-time" | "any";

export interface Step { tool: string; label: string; state: StepState; summary: string; error?: string | null }

export interface Place { label: string; lat?: number | null; lon?: number | null; country?: string }

export interface Skill { key: string; skill: string; evidence: string }

export interface Profile {
  name: string; email: string; phone: string; headline?: string;
  links: { linkedin?: string; github?: string; portfolio?: string };
  location: Place | null; radius_km: number | null; remote_ok: boolean | null; anywhere: boolean | null;
  countries: string[] | null; work_rights: string[] | null; roles: string[] | null;
  job_type: JobType | null; salary_min: number | null; start_date: string | null;
  months_experience: number | null; has_degree: boolean | null;
  skills: Skill[];
}

export interface JobCard {
  id: string; title: string; company: string; logo: string; location: string; country: string;
  lat?: number | null; lon?: number | null; distance_km: number | null; remote: boolean; url: string;
  source: string; posted: string; salary: string; fit: number; have: string[]; missing: string[];
  scam_flags: string[]; chance: number; band: Band; grade: number; stops: string[];
  apply_kind: "form" | "email" | "external";
}

export interface Factor { key: string; label: string; score: number; weight: number; points: number }
export interface Chance { fit: number; grade: number; band: Band; chance: number; range: [number, number]; stops: string[]; factors: Factor[] }
export interface Decision {
  now: Chance; prepared: Chance; gain: number;
  drivers: { label: string; gain: number }[];
  gaps: { skill: string; importance: "critical" | "high" | "preferred" }[];
  prep_days: number;
  /** Strict flag from chance.py: far more experience than asked and core skills proven. */
  overqualified?: boolean;
  /** Always at least one concrete improvement (computed in code). */
  next_step?: string;
}
export interface Analysis {
  /** you / need are 0..1: you = evidence strength, need = importance across the selected jobs. */
  radar: { skill: string; key?: string; you: number; need: number; tier?: number; basis?: string }[];
  summary: { jobs: number; avg_now: number; avg_prepared: number; gaps: number; prep_days: number };
  experience: { months: number; needed_months?: number; entries?: number };
  strengths: string[];
  gap_skills?: string[];
  decisions: Record<string, Decision>;
}

export type Choice = "apply" | "prepare";

/** A generated person (Track 1: classroom cast, interviewers). */
export interface Person { name: string; gender?: "m" | "f"; face?: string; voice?: string; voice_style?: string }
export interface Course {
  people?: Partial<Record<"maya" | "arif" | "lin" | "sam", Person>>; // the course's people by seat id
  job_id?: string; status: "idle" | "queued" | "running" | "succeeded" | "failed"; progress: number;
  message?: string; url?: string; embed_url?: string; scenes?: number; checkpoints: Record<string, number>;
  source?: string; slides?: Slide[];
  /** connect → outline → scenes (OpenMAIC) or slides (Pip fallback) → ready; total = scenes planned. */
  phase?: "connect" | "outline" | "scenes" | "slides" | "ready" | ""; total?: number;
  notice?: string; cast?: Partial<Record<"maya" | "arif" | "lin" | "sam", string>>;
}

export interface Slide { skill: string; title: string; bullets: string[]; narration: string }

export interface Project {
  id: string; title: string; skills: string[]; gap_skills?: string[]; brief: string;
  steps: { title: string; detail: string }[];
  status: "todo" | "building" | "done" | "published";
  repo_url: string; pages_url: string; cv_line: string; for_jobs?: string[]; note?: string;
  kind?: "gap" | "showcase"; error?: string;
}

export interface ResumeItemWork { name: string; position: string; startDate: string; endDate: string; highlights: string[] }
export interface ResumeItemEdu { institution: string; studyType: string; area: string; startDate: string; endDate: string; score: string }
export interface ResumeItemProject { name: string; description: string; url: string; highlights: string[]; keywords: string[] }
export interface ResumeItemSkill { name: string; keywords: string[] }
export interface ResumeItemLang { language: string; fluency: string }
export interface ResumeItemCert { name: string; issuer?: string; date?: string; url?: string }
export type Template = "classic" | "modern" | "compact" | "elegant";
export interface Resume {
  basics: {
    name: string; label: string; email: string; phone: string; url: string; summary: string;
    location: { city: string; countryCode: string };
    profiles: { network: string; url: string }[];
  };
  work: ResumeItemWork[]; education: ResumeItemEdu[]; projects: ResumeItemProject[];
  skills: ResumeItemSkill[]; certificates: ResumeItemCert[]; languages: ResumeItemLang[];
  meta: { template: Template; accent: string; font: string; size: number; spacing: number; sections: string[]; job_id: string; ats?: number };
}

export type AppStatus = "draft" | "filling" | "awaiting_approval" | "submitted" | "failed" | "manual" | "interview" | "offer" | "rejected";
export interface Application {
  job: JobCard; status: AppStatus; cover_letter: string;
  email: { to: string; subject: string; body: string; mailto: string };
  answers: { field: string; value: string }[];
  files: { pdf?: string; docx?: string; letter_pdf?: string };
  screens: string[]; log: string[]; error: string;
  phase?: "launch" | "open" | "find" | "fill" | "approval" | "";
}

export interface PipState {
  stage: Stage; busy: boolean; steps: Step[]; profile: Profile; jobs: JobCard[]; selected: string[];
  analysis: Analysis | null; plan: Record<string, Choice>; course: Course; projects: Project[];
  resume: Resume | null; applications: Record<string, Application>;
  interview: Record<string, { readiness: number; turns: number; mode?: string; rank?: number; q?: number; interviewer?: Person & { started?: boolean } }>;
  spend_usd: number; model: string; fresh?: { at?: number; count?: number }; arena?: Arena | null;
}

export interface Prefs {
  location: Place | null; anywhere: boolean; radius_km: number; remote_ok: boolean;
  countries: string[]; work_rights: string[]; needs_sponsorship?: boolean; roles: string[];
  job_type: JobType; salary_min: number; start_date: string; months_experience: number | ""; has_degree: boolean;
  links: { linkedin?: string; github?: string; portfolio?: string };
}

export interface QuizQuestion { q: string; kind: "mcq" | "short"; options?: string[] }
export interface CheckpointResult { score: number; feedback: { q: string; correct: boolean; note: string; score?: number }[] }
export interface RenderResult { pdf: string; docx: string; ats?: number | { score?: number }; xray?: { issues: string[] } }

// Competitive interview (unlockd/arena.py)
export interface ArenaCandidate { face?: string; voice_style?: string; key: string; name: string; you?: boolean; background?: string; months?: number; skills?: string[]; style?: string; voice?: string; gender?: "m" | "f"; persona?: { vibe: string; traits: string } }
export interface ArenaQuestion { kind: "behavioural" | "technical" | "situational" | "why"; text: string }
export interface ArenaDelivery { spoken: boolean; words: number; fillers: number; wpm: number; pace: string }
export interface ArenaExchange { q: string; a: string }
export interface ArenaRound {
  q: ArenaQuestion; answers: Record<string, string>; delivery?: ArenaDelivery;
  probes?: Record<string, ArenaExchange>; asks?: (ArenaExchange & { to: string })[];
  challenge?: { from: string; q: string; a: string | null; status: "running" | "ready" | "error" };
}
export interface ArenaBoardRow { key: string; name: string; you: boolean; total: number; criteria: { key: string; label: string; score: number }[]; strength: string; weakness: string; notes?: string[]; tips?: string[] }
export interface ArenaResult { winner: string; you_won: boolean; rank: number; market_note: string; board: ArenaBoardRow[]; why: { vs: string; you: boolean; margin: number; edges: string[] }[] }
export interface Arena {
  job_id: string; title: string; company: string; where: string; year: string;
  interviewer: { name: string; title: string; style: string; voice: string; gender?: "m" | "f"; face?: string; voice_style?: string };
  candidates: ArenaCandidate[]; questions: ArenaQuestion[]; turn: number;
  status: "answering" | "judging" | "done"; rounds: ArenaRound[]; result: ArenaResult | null;
  est_minutes?: number; asks_left?: number; probes_left?: number;
}

// "Try with a sample student" (GET /api/v2/sample): a random fictional persona matching the country
export interface SamplePersona { name: string; country: string; city: string; salary: number; experience: string }

// CV rating against cited benchmarks (GET /api/v2/resume/rating), computed in code
export interface RatingSource { name: string; url: string; kind: "industry data" | "survey" | "official" }
export interface RatingMeasure {
  key: string; label: string; value: string; verdict: "ahead" | "typical" | "behind" | "met" | "below" | "info"; peer: boolean;
  note: string; fix: string; you: number | null; mark: number | null; mark_label: string; band: [number, number] | null; source: RatingSource;
}
export interface CvRating {
  overall: { label: "Ahead of most" | "Typical" | "Behind most"; ahead: number; behind: number; of: number; met: number; benchmarks: number; text: string };
  measures: RatingMeasure[]; context: { text: string; source: RatingSource }[]; fixes: string[];
}

// ATS X-ray (GET /api/v2/resume/xray): the original upload vs Pip's CV, parsed alike in code
export type XraySpanKind = "head" | "lost" | "kw" | "contact" | "junk";
export interface XrayLine { t: string; spans: [number, number, XraySpanKind][]; seams: number[]; mixed: boolean }
export interface XraySide {
  file: string; kind: "pdf" | "docx" | "image" | "scanned"; score: number; lost: { points: number; what: string; why: string }[];
  lines: XrayLine[]; more_lines: number; order: "across" | "stream"; sections: { name: string; line: number | null }[];
  contact: { email: number | null; phone: number | null };
  layout: { columns: boolean; merged: number; tables: number; images: number; pages: number };
  keywords: { matched: string[]; missing: string[]; pct: number; names: Record<string, string> } | null; note: string; ocr: string;
}
export interface AtsXray { job: { id: string; title: string; company: string } | null; before: XraySide | null; before_reason: string; after: XraySide; delta: number | null }

// Unlock engine per project (attached as project.unlock on the Projects stage), computed in code over the searched listings
export interface UnlockJob { id: string; title: string; company: string; logo: string; chosen?: boolean }
export interface Unlock {
  total: number; now: number; after: number; gained: number; pct: number | null;
  new_skills: string[]; proves: string[]; examples: UnlockJob[];
  lift: (UnlockJob & { before: number; after: number })[];
}
export type UnlockProject = Project & { unlock?: Unlock };

// "What Pip did" activity log (GET /api/v2/trace)
export interface TraceStep { tool: string; label: string; summary: string; at: number; ms: number | null; status: "running" | "done" | "error" | "blocked"; kind: "ai" | "code"; ai_calls: number }
export interface Trace { steps: TraceStep[]; count: number; ai_calls: number; busy: boolean; spend_usd: number; model: string }

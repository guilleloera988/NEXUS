// Shapes returned by the database RPCs (see supabase/migrations/*_read_rpcs.sql).

export type Role = 'student' | 'company' | 'supervisor' | 'university' | 'admin';
export type ChallengeStatus = 'draft' | 'published' | 'recruiting' | 'active' | 'under_review' | 'completed' | 'archived';
export type EvidenceStatus = 'draft' | 'submitted' | 'reviewed' | 'approved' | 'rejected';
export type EvidenceKind = 'file' | 'image' | 'pdf' | 'document' | 'presentation' | 'link' | 'repository' | 'video';
export type VathStatus = 'draft' | 'submitted' | 'verified' | 'adjusted' | 'rejected';
export type ApplicationStatus = 'submitted' | 'shortlisted' | 'accepted' | 'rejected' | 'withdrawn';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type Outcome = 'approved' | 'partially_approved' | 'changes_requested' | 'rejected';
export type CompetencyCategory = 'technical' | 'digital' | 'business' | 'human';

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  slug: string;
  headline: string;
  bio: string;
  location: string;
  /** Verified university only; a choice the university has not approved is a request (sp_my_university). */
  university_id: string | null;
  /** Absent on databases without migration 20261103000001. */
  university_verified_via?: 'email_domain' | 'university' | 'admin' | 'seed' | 'join_link' | null;
  career: string;
  semester: number | null;
  interests: string[];
  availability: string;
  hours_per_week: number | null;
  onboarding_completed: boolean;
  skillpass_public: boolean;
  open_to_opportunities: boolean;
  public_show_university: boolean;
  public_show_career: boolean;
  /** Whether verified companies may ask them for an interview. Absent on databases without migration 20261225000004. */
  interviews_open?: boolean;
  /** Whether they hear of the challenges that suit them. Absent on databases without migration 20261228000001. */
  challenge_alerts?: boolean;
  is_demo: boolean;
  created_at: string;
}

/** sp_my_university: the student's verified university and pending or refused request. */
export interface MyUniversity {
  university: { id: string; name: string; verified_via: 'email_domain' | 'university' | 'admin' | 'seed' | 'join_link' | null } | null;
  request: { university_id: string; name: string; status: 'pending' | 'rejected' | 'removed'; requested_at: string } | null;
}

export interface OrganizationRef {
  id: string;
  name: string;
  kind: 'company' | 'university' | 'aindev';
  slug: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  is_demo: boolean;
}

export interface Me {
  profile: Profile;
  memberships: { organization_id: string; member_role: string; organization: OrganizationRef }[];
  university: { id: string; name: string; verification_status: string } | null;
  unread_notifications: number;
  pending_validations: number;
  pending_invitations: number;
  mode: 'demo' | 'supabase';
  demoId: string | null;
}

export interface Competency {
  id: string;
  slug: string;
  name_es: string;
  name_en: string;
  category: CompetencyCategory;
  required_level?: number;
}

export interface Lookups {
  competencies: Competency[];
  universities: { id: string; name: string; campus: string; is_demo: boolean }[];
}

export interface MatchCompetency extends Competency {
  competency_id: string;
  source: 'verified' | 'declared' | 'missing';
}

export interface Match {
  score: number;
  skills: number;
  interests: number;
  career: number;
  availability: number;
  weekly_hours: number;
  competencies: MatchCompetency[];
}

export interface Challenge {
  id: string;
  organization_id: string;
  title: string;
  summary: string;
  description: string;
  problem: string;
  objective: string;
  industry: string;
  tags: string[];
  target_careers: string[];
  modality: 'remote' | 'hybrid' | 'onsite';
  location: string;
  duration_weeks: number;
  start_date: string | null;
  end_date: string | null;
  max_participants: number;
  estimated_vath: number;
  supervisor_id: string | null;
  conditions: string;
  compensation_type: 'paid' | 'stipend' | 'prize' | 'in_kind' | 'none';
  compensation_details: string;
  ip_policy: 'student_owns' | 'shared' | 'company_license' | 'company_owns' | 'to_be_agreed';
  ip_details: string;
  confidentiality: 'public' | 'confidential' | 'nda_required';
  publication_policy: 'public_allowed' | 'summary_only' | 'confidential';
  status: ChallengeStatus;
  is_demo: boolean;
  created_at: string;
  organization?: { id: string; name: string; verification_status: string; industry?: string; location?: string; website?: string; description?: string };
  supervisor?: { id: string; full_name: string; headline: string } | null;
}

export interface ChallengeCard extends Pick<Challenge, 'id' | 'title' | 'summary' | 'industry' | 'modality' | 'location' | 'duration_weeks' | 'start_date' | 'end_date' | 'max_participants' | 'estimated_vath' | 'status' | 'compensation_type' | 'tags' | 'created_at' | 'is_demo'> {
  organization: { id: string; name: string; verification_status: string };
  competencies: Competency[];
  counts: { participants: number; applications: number } | null;
  match: Match | null;
  my_application: ApplicationStatus | null;
  my_assignment: 'active' | 'completed' | 'withdrawn' | null;
  pending_validations: number;
  pending_applications: number;
}

export interface Deliverable {
  id: string;
  challenge_id: string;
  title: string;
  description: string;
  due_date: string | null;
  sort_order: number;
  evidence_total?: number;
  evidence_approved?: number;
}

export interface Application {
  id: string;
  challenge_id: string;
  student_id: string;
  status: ApplicationStatus;
  motivation: string;
  availability_note: string;
  match_score: number | null;
  decision_note: string;
  created_at: string;
  decided_at: string | null;
}

export interface Assignment {
  id: string;
  challenge_id: string;
  student_id: string;
  status: 'active' | 'completed' | 'withdrawn';
  team_role: string;
  started_at: string;
  completed_at: string | null;
}

export interface CandidateApplication {
  id: string;
  status: ApplicationStatus;
  motivation: string;
  availability_note: string;
  created_at: string;
  decided_at: string | null;
  decision_note: string;
  score: number | null;
  match: Match | null;
  student: { id: string; full_name: string; headline: string; career: string; semester: number | null; availability: string; hours_per_week: number | null; university: string | null };
}

export interface AuditEntry {
  action: string;
  created_at: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  actor_name: string | null;
  subject_name: string | null;
}

/** What deleting the account would do (sp_account_deletion_preview). */
export interface DeletionPreview {
  blockers: string[];
  active_credentials: number;
  active_participations: number;
  open_applications: number;
  organizations: string[];
  draft_files: string[];
  kept_files: number;
}

/** An organization invitation waiting for the signed-in person's answer (sp_my_invitations). */
export interface PendingInvitation {
  id: string;
  organization_id: string;
  organization_name: string;
  organization_kind: 'company' | 'university';
  member_role: string;
  invited_by: string | null;
  created_at: string;
  /** False while the person already belongs to an organization of that kind. */
  can_accept: boolean;
}

export interface ChallengeDetail {
  challenge: Challenge;
  competencies: Competency[];
  deliverables: Deliverable[];
  counts: { participants: number; applications: number } | null;
  can_manage: boolean;
  can_review: boolean;
  my_application: Application | null;
  my_assignment: Assignment | null;
  match: Match | null;
  participants: { assignment_id: string; student_id: string; status: string; team_role: string; full_name: string; career: string }[];
  applications: CandidateApplication[];
  decision_history: AuditEntry[];
  org_members: { user_id: string; full_name: string; member_role: string; headline: string }[];
}

export type OutcomeScale = 'yes' | 'maybe' | 'no';
export interface OutcomeAnswer {
  useful: 'yes' | 'partly' | 'no'; would_hire: OutcomeScale | null; would_repeat: OutcomeScale | null; change_note: string; quotable: boolean;
}
/** What a company needs to finish a challenge and what it said about it (sp_challenge_outcome; AINDEV reads it too). */
export interface ChallengeOutcome {
  /** Whether whoever asks answers for the company: AINDEV reads and never answers. */
  company: boolean;
  closed: boolean; team: number; can_answer: boolean; pending_validations: number; without_credential: string[]; quote_allowed: boolean;
  /** `mine`: whoever asks gave it. Correcting somebody else's puts one's own name to it. */
  answer: (OutcomeAnswer & { answered_at: string; updated_at: string; answered_by: string | null; mine: boolean }) | null;
}
/** What reaches who took part: only that it was useful. */
export interface GoodOutcome { useful: true; quote: string | null }
export interface AdminOutcomes {
  summary: Record<'finished' | 'answered' | 'useful' | 'partly' | 'hire' | 'hire_maybe' | 'repeat' | 'repeat_maybe' | 'quotable', number>;
  items: (OutcomeAnswer & {
    challenge_id: string; title: string; organization: string; industry: string; confidentiality: string; is_demo: boolean; team: number; verified_hours: number; credentials: number;
    answered_by: string | null; answered_by_role: string | null; answered_at: string; corrected_at: string;
  })[];
  waiting: { challenge_id: string; title: string; organization: string; is_demo: boolean; closed_at: string }[];
}

export type InterviewKind = 'job' | 'internship' | 'project';
/** `waiting`: written by a company that AINDEV has not verified yet; the student hears of it when it is. */
export type InterviewStatus = 'waiting' | 'sent' | 'accepted' | 'declined' | 'withdrawn';
export type InterviewResult = 'hired' | 'not_hired';
/** What the button «Quiero entrevistar a …» needs to say to whoever sees it (sp_public_interview). */
export interface InterviewTarget {
  name: string; is_demo: boolean;
  /** Whether the student takes these requests. */
  open: boolean;
  /** `company`: runs one, and asks for it; `member`: works in one and does not. */
  viewer: 'visitor' | 'self' | 'company' | 'member' | 'other';
  organization: { name: string; status: 'pending' | 'verified' | 'rejected' } | null;
  request: { id: string; status: InterviewStatus; position: string; result: InterviewResult | null } | null;
  can_ask: boolean;
}
interface InterviewBase {
  id: string; status: InterviewStatus; kind: InterviewKind; position: string; message: string;
  /** What the student wrote when answering. */
  note: string;
  result: InterviewResult | null; sent_at: string | null; decided_at: string | null;
}
/** One's own interviews (sp_interviews). The e-mail address of the other side comes only with an accepted one. */
export type ReceivedInterview = InterviewBase & {
  organization: { name: string; industry: string; location: string; website: string; verified: boolean };
  contact: { name: string; role: string; email: string | null };
};
export type AskedInterview = InterviewBase & { created_at: string; asked_by: string; student: { name: string; email: string | null; credential: string | null } };
export type Interviews =
  | { side: 'student'; open: boolean; items: ReceivedInterview[] }
  | { side: 'company'; organization: { name: string; status: 'pending' | 'verified' | 'rejected' } | null; items: AskedInterview[] };
export interface AdminInterviews {
  summary: Record<'asked' | 'waiting' | 'sent' | 'accepted' | 'declined' | 'hired' | 'not_hired', number>;
  items: { id: string; status: InterviewStatus; kind: InterviewKind; position: string; result: InterviewResult | null; result_side: 'student' | 'company' | null;
    organization: string; student: string; asked_by: string; created_at: string; sent_at: string | null; decided_at: string | null; result_at: string | null }[];
  /** Requests that wait for AINDEV to verify their company, by organization. */
  waiting_for: Record<string, number>;
}

/** How many students a call reached when it opened, and how many of them applied (sp_challenge_reach; null for the calls from before). */
export interface ChallengeReach { told: number; applied: number }

/** The same for every call, for AINDEV (sp_admin_reach). */
export interface AdminReach {
  summary: Record<'calls' | 'told' | 'applied' | 'accepted' | 'nobody', number>;
  items: { id: string; title: string; organization: string; status: ChallengeStatus; matched_at: string; is_demo: boolean; told: number; applied: number; accepted: number;
    /** What it asks for, when it is open and suits nobody. */
    asks: { name_es: string; name_en: string }[] | null }[];
}

export interface Task {
  id: string;
  challenge_id: string;
  deliverable_id: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  assignee_id: string | null;
  assignee_name: string | null;
  due_date: string | null;
  created_by: string | null;
}

export interface Evidence {
  id: string;
  challenge_id: string;
  assignment_id: string;
  student_id: string;
  student_name: string;
  deliverable_id: string | null;
  task_id: string | null;
  title: string;
  description: string;
  kind: EvidenceKind;
  url: string | null;
  has_file: boolean;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  version: number;
  previous_id: string | null;
  status: EvidenceStatus;
  is_public: boolean;
  is_mine?: boolean;
  in_request?: boolean;
  deliverable_title?: string | null;
  review_comment: string;
  reviewed_at: string | null;
  /** A teammate's work (security review R-4): the status reads 'submitted' and the review is left out. */
  review_hidden?: boolean;
  submitted_at: string | null;
  created_at: string;
  competency_ids: string[];
}

export interface VathEntry {
  id: string;
  challenge_id: string;
  assignment_id: string;
  student_id: string;
  student_name?: string;
  task_id: string | null;
  task_title?: string | null;
  activity_date: string;
  activity: string;
  description: string;
  submitted_hours: number;
  verified_hours: number | null;
  status: VathStatus;
  validation_comment: string;
  validator_name?: string | null;
  validated_at: string | null;
  evidence_ids: string[];
  is_mine?: boolean;
  created_at: string;
}

export interface ValidationRequest {
  id: string;
  challenge_id: string;
  assignment_id: string;
  student_id: string;
  student_name?: string;
  status: 'pending' | 'completed' | 'cancelled';
  student_note: string;
  outcome: Outcome | null;
  summary_comment: string;
  completed_by_name: string | null;
  completed_at: string | null;
  credential_code: string | null;
  items?: number;
  created_at: string;
}

export interface Assessment {
  id: string;
  competency_id: string;
  level: number;
  comment: string;
  created_at: string;
  student_id: string;
  assessor_name: string | null;
}

export interface Workspace {
  forbidden?: boolean;
  role_view: 'reviewer' | 'participant';
  challenge: Challenge;
  competencies: Competency[];
  deliverables: Deliverable[];
  tasks: Task[];
  team: { assignment_id: string; student_id: string; full_name: string; career: string; team_role: string; status: string; is_me: boolean; verified_hours: number | null; pending_hours: number | null; credential_code: string | null }[];
  my_assignment: Assignment | null;
  evidence: Evidence[];
  vath: VathEntry[];
  requests: ValidationRequest[];
  assessments: Assessment[];
  credential: { id: string; code: string; status: string; issued_at: string } | null;
  activity: { action: string; created_at: string; actor_name: string | null; details: Record<string, string> }[];
}

export interface ValidationDetail {
  request: ValidationRequest;
  can_decide: boolean;
  challenge: { id: string; title: string; summary: string; objective: string; status: string; start_date: string | null; end_date: string | null; estimated_vath: number; organization_name: string; supervisor_name: string | null };
  student: { id: string; full_name: string; career: string; semester: number | null; headline: string; university: string | null };
  assignment: { id: string; status: string; started_at: string; verified_hours: number; assessed_competencies: number; credential_code: string | null };
  competencies: (Competency & { previous_level: number | null; assessed_level: number | null; assessed_comment: string | null })[];
  vath: VathEntry[];
  evidence: Evidence[];
  decisions: { id: string; item_type: string; item_id: string; decision: string; previous_value: Record<string, unknown>; new_value: Record<string, unknown>; comment: string; decided_by_name: string | null; decided_at: string }[];
}

export interface PublicCredential {
  code: string;
  status: 'active' | 'revoked';
  issued_at: string;
  revoked_at: string | null;
  is_demo: boolean;
  confidential: boolean;
  challenge_title: string | null;
  organization_name: string | null;
  industry: string;
  /** null for confidential credentials (as are the dates and the validator). */
  modality: string | null;
  start_date: string | null;
  end_date: string | null;
  verified_hours: number;
  competencies: { competency_id: string; slug: string; name_es: string; name_en: string; category: CompetencyCategory; level: number }[];
  supervisor_name: string | null;
  supervisor_title: string | null;
  evidence_approved: number;
  issuer: string;
  public_evidence: { id: string; title: string; kind: EvidenceKind; url: string | null; has_file: boolean; file_name: string | null }[];
}

export interface OwnCredential extends PublicCredential {
  id: string;
  verification_enabled: boolean;
  challenge_id: string;
  real_challenge_title: string;
  real_organization_name: string;
  publication_policy: string;
}

export interface SkillPassMe {
  profile: Profile & { university: string | null };
  credentials: OwnCredential[];
  verified_competencies: (Competency & { level: number; challenges: number; last_assessed_at: string; credentialed: boolean })[];
  developing: (Competency & { level: number })[];
  in_progress: { challenge_id: string; title: string; organization_name: string; verified_hours: number; pending_hours: number }[];
  declared_skills: Competency[];
  totals: { credentialed_vath: number; verified_vath: number; verified_projects: number; verified_competencies: number };
}

export interface PublicSkillPass {
  profile: { full_name: string; headline: string; bio: string; slug: string; is_demo: boolean; member_since: string; career: string | null; university: string | null };
  credentials: PublicCredential[];
  competencies: { slug: string; name_es: string; name_en: string; category: CompetencyCategory; level: number; projects: number }[];
  summary: { verified_vath: number; verified_projects: number; validators: number };
}

export interface PublicVerification {
  credential: PublicCredential;
  holder: { full_name: string; skillpass_slug: string | null; career: string | null; university: string | null };
  verification: { status: 'valid' | 'revoked'; checked_at: string };
}

/** A credential as frozen in an hours certificate (public verification fields, without evidence or status). */
export type CertificateCredential = Omit<PublicCredential, 'status' | 'revoked_at' | 'is_demo' | 'issuer' | 'public_evidence'>;

export interface CertificateSnapshot {
  student_name: string;
  career: string | null;
  semester: number | null;
  university: string | null;
  hours_goal: number | null;
  total_hours: number;
  credentials: CertificateCredential[];
  issuer: string;
}

/** sp_public_hour_certificate */
export interface PublicCertificate {
  code: string;
  status: 'active' | 'revoked';
  issued_at: string;
  revoked_at: string | null;
  is_demo: boolean;
  /** null once revoked: the holder deleted the account (migration 20261223000001). */
  certificate: CertificateSnapshot | null;
  /** Current state of each listed credential, by code. */
  credentials_now: Record<string, 'valid' | 'revoked' | 'hidden'>;
  verification: { status: 'valid' | 'outdated' | 'revoked'; checked_at: string };
}

/** sp_my_hour_certificates */
export interface MyCertificates {
  preview: CertificateSnapshot;
  certificates: { code: string; status: 'active' | 'revoked'; issued_at: string; revoked_at: string | null; total_hours: number; credentials: number }[];
}

/** sp_university_pilot */
export interface UniversityPilot {
  organization: { id: string; name: string; hours_goal?: number | null; can_manage?: boolean; verified_at?: string | null } | null;
  pending?: boolean;
  funnel?: Record<'linked' | 'onboarded' | 'applied' | 'participating' | 'hours_verified' | 'credentialed' | 'certified', number>;
  goal?: { hours: number; reached: number; in_progress: number; not_started: number } | null;
  weekly?: { week: string; linked: number; applications: number; verified_hours: number; credentials: number }[];
  attention?: { pending_requests: number; hours_waiting: number; validations_waiting: number; oldest_validation_days: number | null; not_applied: number; stalled: number };
  students?: {
    id: string; full_name: string; career: string | null; semester: number | null; is_demo: boolean; verified_hours: number; progress: number | null;
    credentials: number; status: 'not_started' | 'applied' | 'active' | 'completed'; stalled: boolean;
    /** `current`: every credential it lists is still active and public. Absent before migration 20261223000001. */
    certificate: { code: string; issued_at: string; total_hours: number; current?: boolean } | null;
  }[];
}

export interface NotificationItem {
  id: string;
  kind: string;
  params: Record<string, string | number>;
  link: string;
  read_at: string | null;
  created_at: string;
}

/** A university's sign-up link, as its members see it (sp_university_join_link). */
export interface UniversityJoinLink {
  organization_id: string;
  verified: boolean;
  can_manage: boolean;
  joined: number;
  link: { token: string; auto_approve: boolean; expires_at: string; expired: boolean; created_at: string; updated_at: string } | null;
}

/** What anybody with the link reads of a call (sp_public_challenge): once it closed, only its title and its company. */
export type PublicChallenge = Pick<Challenge, 'id' | 'title' | 'is_demo'> & { open: boolean } & (
  | { closed: true; organization: { name: string } }
  | ({
    closed: false; places_left: number; competencies: Competency[];
    organization: { name: string; industry: string; location: string; website: string; description: string };
    deliverables: { title: string; description: string; due_date: string | null }[];
  } & Pick<Challenge, 'summary' | 'description' | 'problem' | 'objective' | 'industry' | 'modality' | 'location' | 'duration_weeks' | 'start_date' | 'end_date'
    | 'estimated_vath' | 'conditions' | 'compensation_type' | 'compensation_details' | 'ip_policy' | 'publication_policy'>)
);

/** What the public join page may show about a valid link (sp_public_join_link). */
export interface PublicJoinLink {
  university: { id: string; name: string; campus: string | null; is_demo: boolean };
  domains: string[];
  auto_approve: boolean;
  expires_at: string;
}

/** The link a new student's account was created from, for the last step of the sign-up (lib/server/signup-link.ts). */
export interface SignupLink {
  token: string;
  university: PublicJoinLink['university'];
  autoApprove: boolean;
}

/** Error log (migration 20261205000002): one group of identical failures, as AINDEV sees it. */
export interface AppErrorGroup {
  id: string;
  source: 'render' | 'route' | 'action' | 'proxy' | 'rpc' | 'client';
  route: string; name: string; message: string; stack: string; digest: string; path: string; release: string; browser: string;
  occurrences: number; hits_24h: number;
  first_seen_at: string; last_seen_at: string; resolved_at: string | null; reopened_at: string | null; resolved_by: string | null;
}

export interface AppErrorLog {
  summary: { open: number; resolved: number; new_7d: number; occurrences_24h: number; last_seen_at: string | null };
  hourly: { hour: string; hits: number }[];
  errors: AppErrorGroup[];
}

// Hand-written replacements for Prisma Client's generated model types, one
// per table in supabase/migrations/20260802000000_init_schema.sql. Field
// names/nullability mirror that migration (and prisma/schema.prisma, kept
// alongside as the historical reference) exactly — supabase-js returns rows
// as plain objects with these same camelCase keys (every Postgres column is
// a quoted identifier for exactly this reason), so no runtime mapping layer
// is needed between the DB and these types.

export type Project = {
  id: string;
  code: string;
  title: string;
  vendor: string;
  meta: string | null;
  createdAt: string;
};

export type Document = {
  id: string;
  drgNo: string;
  title: string;
  vendor: string;
  revision: string | null;
  sheets: number;
  charCount: number;
  status: string;
  statusText: string;
  reviewer: string | null;
  updatedLabel: string | null;
  live: boolean;
  fileMime: string | null;
  srcPath: string | null;
  extractMethod: string | null;
  imagePath: string | null;
  imageW: number | null;
  imageH: number | null;
  projectId: string | null;
  organizationId: string | null;
  sourceApiKeyId: string | null;
  accountId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DocumentPage = {
  id: string;
  documentId: string;
  page: number;
  imagePath: string;
  imageW: number;
  imageH: number;
  widthPt: number | null;
  heightPt: number | null;
  createdAt: string;
};

export type Characteristic = {
  id: string;
  documentId: string;
  n: number;
  sheet: number;
  viewId: string | null;
  viewLocalN: number | null;
  type: string;
  pre: string | null;
  nom: string | null;
  sym: string;
  tp: string | null;
  tm: string | null;
  suf: string | null;
  unit: string;
  conf: number;
  st: string;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  balX: number;
  balY: number;
  zone: string;
  raw: string | null;
  disp: string | null;
  manual: boolean;
};

export type DrawingView = {
  id: string;
  documentId: string;
  sheet: number;
  label: string | null;
  detectionMethod: string;
  confidence: number;
  detectionKey: string;
  manualBbox: boolean;
  bboxX: number;
  bboxY: number;
  bboxW: number;
  bboxH: number;
  order: number;
  anchorX: number;
  anchorY: number;
  createdAt: string;
};

export type Correction = {
  id: string;
  characteristicId: string;
  original: string;
  corrected: string;
  userInitials: string | null;
  createdAt: string;
};

export type OcrCache = {
  documentId: string;
  page: number;
  imagePath: string;
  lines: string;
  createdAt: string;
  updatedAt: string;
};

export type DrawingTable = {
  id: string;
  documentId: string;
  sheet: number;
  title: string;
  headers: string;
  rows: string;
  bbox: string;
  createdAt: string;
};

export type Job = {
  id: string;
  documentId: string | null;
  doc: string;
  vendor: string;
  stage: number;
  pct: number;
  status: string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ExportRecord = {
  id: string;
  documentId: string | null;
  file: string;
  tpl: string;
  doc: string;
  by: string;
  at: string;
  size: string;
  path: string | null;
  createdAt: string;
};

export type TeamMember = {
  id: string;
  initials: string;
  name: string;
  role: string;
  color: string;
  email: string | null;
  passwordHash: string | null;
  forcePasswordReset: boolean;
  supabaseUserId: string | null;
};

export type Setting = { key: string; value: string };

export type ModelVersion = {
  id: string;
  name: string;
  stage: string;
  version: string;
  license: string;
  status: string;
  rollout: number;
  recall: number | null;
  createdAt: string;
};

export type AnalyticsEvent = {
  id: string;
  type: string;
  meta: string | null;
  userInitials: string | null;
  createdAt: string;
};

export type AuditEvent = {
  id: string;
  actor: string;
  action: string;
  target: string | null;
  detail: string | null;
  createdAt: string;
};

export type ReviewExtra = {
  id: string;
  doc: string;
  zone: string;
  type: string;
  val: string;
  conf: number;
  st: string;
};

export type Organization = {
  id: string;
  name: string;
  slug: string;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type ApiKey = {
  id: string;
  organizationId: string;
  name: string;
  env: string;
  prefix: string;
  last4: string;
  keyHash: string;
  scopes: string;
  status: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdBy: string | null;
  createdAt: string;
};

export type CreditBalance = {
  id: string;
  organizationId: string;
  env: string;
  available: number;
  reserved: number;
  lifetimeGranted: number;
  lifetimeSpent: number;
  updatedAt: string;
};

export type CreditTransaction = {
  id: string;
  organizationId: string;
  env: string;
  kind: string;
  amount: number;
  balanceAfter: number;
  reservedAfter: number;
  jobId: string | null;
  documentId: string | null;
  apiKeyId: string | null;
  reason: string | null;
  actor: string | null;
  createdAt: string;
};

export type CreditPack = {
  id: string;
  name: string;
  credits: number;
  priceCents: number;
  currency: string;
  active: boolean;
  stripeProductId: string | null;
  stripePriceId: string | null;
  createdAt: string;
};

export type StripeEvent = { id: string; type: string; processedAt: string };

export type Account = {
  id: string;
  name: string | null;
  email: string;
  supabaseUserId: string | null;
  freeDocsLimit: number;
  freeDocsUsed: number;
  status: string;
  stripeCustomerId: string | null;
  currentSubscriptionId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DeviceClaim = {
  deviceId: string;
  accountId: string;
  ip: string;
  createdAt: string;
};

export type SubscriptionPlan = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  interval: "month" | "year";
  intervalCount: number;
  active: boolean;
  stripeProductId: string | null;
  stripePriceId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SubscriptionStatus = "incomplete" | "incomplete_expired" | "trialing" | "active" | "past_due" | "canceled" | "unpaid" | "paused";

export type Subscription = {
  id: string;
  accountId: string;
  planId: string | null;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  stripePriceId: string;
  status: SubscriptionStatus;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  trialEnd: string | null;
  createdAt: string;
  updatedAt: string;
};

// Hand-written Supabase Database type (no Supabase CLI/access token available
// in this environment to `supabase gen types typescript` — see PLAN.md for
// why). Mirrors supabase/migrations/20260802000000_init_schema.sql +
// 20260802000001_rpc_functions.sql exactly. Row shapes match src/lib/types.ts
// (kept as the app-facing convenience types); Insert/Update narrow which
// columns are optional based on the migration's own `default`/nullable
// declarations, matching real Postgrest insert/update semantics.
//
// `Relationships: []` on every table/view is REQUIRED structurally by
// @supabase/postgrest-js's GenericTable/GenericView types (verified by
// reading node_modules/@supabase/postgrest-js/dist/index.d.cts directly) —
// without it, TS's `Schema extends GenericSchema ? ... : any` conditional
// fails to match and every .from()/.rpc() call resolves to `never` instead
// of the real row type (this caused a codebase-wide false-error wave the
// first time this file was written, before this was root-caused). An empty
// array is honest here — no FK-embedding metadata is modeled (no code path
// in this app uses PostgREST's embedded-resource `table(nested(...))`
// select syntax), so there's nothing real to declare.
//
// Passed as createClient<Database>(...)'s generic in src/lib/supabase/
// admin.ts.

type Timestamped = { createdAt?: string; updatedAt?: string };
type NoRelationships = { Relationships: [] };

export interface Database {
  public: {
    Tables: {
      Project: {
        Row: { id: string; code: string; title: string; vendor: string; meta: string | null; createdAt: string };
        Insert: { id?: string; code: string; title: string; vendor: string; meta?: string | null; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["Project"]["Insert"]>;
      } & NoRelationships;
      Organization: {
        Row: { id: string; name: string; slug: string; status: string; createdAt: string; updatedAt: string };
        Insert: { id?: string; name: string; slug: string; status?: string } & Timestamped;
        Update: Partial<Database["public"]["Tables"]["Organization"]["Insert"]>;
      } & NoRelationships;
      Account: {
        Row: {
          id: string; name: string | null; email: string; supabaseUserId: string | null; freeDocsLimit: number; freeDocsUsed: number; status: string;
          stripeCustomerId: string | null; currentSubscriptionId: string | null; createdAt: string; updatedAt: string;
        };
        Insert: {
          id?: string; name?: string | null; email: string; supabaseUserId?: string | null; freeDocsLimit?: number; freeDocsUsed?: number; status?: string;
          stripeCustomerId?: string | null; currentSubscriptionId?: string | null;
        } & Timestamped;
        Update: Partial<Database["public"]["Tables"]["Account"]["Insert"]>;
      } & NoRelationships;
      DeviceClaim: {
        Row: { deviceId: string; accountId: string; ip: string; createdAt: string };
        Insert: { deviceId: string; accountId: string; ip: string; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["DeviceClaim"]["Insert"]>;
      } & NoRelationships;
      TeamMember: {
        Row: { id: string; initials: string; name: string; role: string; color: string; email: string | null; passwordHash: string | null; forcePasswordReset: boolean; supabaseUserId: string | null };
        Insert: {
          id?: string; initials: string; name: string; role: string; color: string; email?: string | null; passwordHash?: string | null; forcePasswordReset?: boolean; supabaseUserId?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["TeamMember"]["Insert"]>;
      } & NoRelationships;
      Setting: {
        Row: { key: string; value: string };
        Insert: { key: string; value: string };
        Update: Partial<Database["public"]["Tables"]["Setting"]["Insert"]>;
      } & NoRelationships;
      ModelVersion: {
        Row: { id: string; name: string; stage: string; version: string; license: string; status: string; rollout: number; recall: number | null; createdAt: string };
        Insert: { id?: string; name: string; stage: string; version: string; license: string; status?: string; rollout?: number; recall?: number | null; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["ModelVersion"]["Insert"]>;
      } & NoRelationships;
      AnalyticsEvent: {
        Row: { id: string; type: string; meta: string | null; userInitials: string | null; createdAt: string };
        Insert: { id?: string; type: string; meta?: string | null; userInitials?: string | null; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["AnalyticsEvent"]["Insert"]>;
      } & NoRelationships;
      AuditEvent: {
        Row: { id: string; actor: string; action: string; target: string | null; detail: string | null; createdAt: string };
        Insert: { id?: string; actor: string; action: string; target?: string | null; detail?: string | null; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["AuditEvent"]["Insert"]>;
      } & NoRelationships;
      ReviewExtra: {
        Row: { id: string; doc: string; zone: string; type: string; val: string; conf: number; st: string };
        Insert: { id?: string; doc: string; zone: string; type: string; val: string; conf: number; st: string };
        Update: Partial<Database["public"]["Tables"]["ReviewExtra"]["Insert"]>;
      } & NoRelationships;
      StripeEvent: {
        Row: { id: string; type: string; processedAt: string };
        Insert: { id: string; type: string; processedAt?: string };
        Update: Partial<Database["public"]["Tables"]["StripeEvent"]["Insert"]>;
      } & NoRelationships;
      CreditPack: {
        Row: { id: string; name: string; credits: number; priceCents: number; currency: string; active: boolean; stripeProductId: string | null; stripePriceId: string | null; createdAt: string };
        Insert: {
          id?: string; name: string; credits: number; priceCents: number; currency?: string; active?: boolean; stripeProductId?: string | null; stripePriceId?: string | null; createdAt?: string;
        };
        Update: Partial<Database["public"]["Tables"]["CreditPack"]["Insert"]>;
      } & NoRelationships;
      SubscriptionPlan: {
        Row: {
          id: string; name: string; description: string | null; priceCents: number; currency: string; interval: string; intervalCount: number;
          active: boolean; stripeProductId: string | null; stripePriceId: string | null; createdAt: string; updatedAt: string;
        };
        Insert: {
          id?: string; name: string; description?: string | null; priceCents: number; currency?: string; interval: string; intervalCount?: number;
          active?: boolean; stripeProductId?: string | null; stripePriceId?: string | null;
        } & Timestamped;
        Update: Partial<Database["public"]["Tables"]["SubscriptionPlan"]["Insert"]>;
      } & NoRelationships;
      Subscription: {
        Row: {
          id: string; accountId: string; planId: string | null; stripeCustomerId: string; stripeSubscriptionId: string; stripePriceId: string;
          status: string; currentPeriodEnd: string; cancelAtPeriodEnd: boolean; canceledAt: string | null; trialEnd: string | null;
          createdAt: string; updatedAt: string;
        };
        Insert: {
          id?: string; accountId: string; planId?: string | null; stripeCustomerId: string; stripeSubscriptionId: string; stripePriceId: string;
          status: string; currentPeriodEnd: string; cancelAtPeriodEnd?: boolean; canceledAt?: string | null; trialEnd?: string | null;
        } & Timestamped;
        Update: Partial<Database["public"]["Tables"]["Subscription"]["Insert"]>;
        // Real FKs — admin/billing/subscriptions/route.ts embeds
        // `plan:SubscriptionPlan(name)` and `account:Account(email)` off Subscription.
        Relationships: [
          { foreignKeyName: "Subscription_planId_fkey"; columns: ["planId"]; isOneToOne: false; referencedRelation: "SubscriptionPlan"; referencedColumns: ["id"] },
          { foreignKeyName: "Subscription_accountId_fkey"; columns: ["accountId"]; isOneToOne: false; referencedRelation: "Account"; referencedColumns: ["id"] },
        ];
      };
      ApiKey: {
        Row: {
          id: string; organizationId: string; name: string; env: string; prefix: string; last4: string; keyHash: string; scopes: string; status: string;
          expiresAt: string | null; revokedAt: string | null; lastUsedAt: string | null; createdBy: string | null; createdAt: string;
        };
        Insert: {
          id?: string; organizationId: string; name: string; env?: string; prefix: string; last4: string; keyHash: string; scopes: string; status?: string;
          expiresAt?: string | null; revokedAt?: string | null; lastUsedAt?: string | null; createdBy?: string | null; createdAt?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ApiKey"]["Insert"]>;
        // Real FK — admin/orgs/route.ts embeds `ApiKey(count)` off Organization.
        Relationships: [
          { foreignKeyName: "ApiKey_organizationId_fkey"; columns: ["organizationId"]; isOneToOne: false; referencedRelation: "Organization"; referencedColumns: ["id"] },
        ];
      };
      CreditBalance: {
        Row: { id: string; organizationId: string; env: string; available: number; reserved: number; lifetimeGranted: number; lifetimeSpent: number; updatedAt: string };
        Insert: { id?: string; organizationId: string; env: string; available?: number; reserved?: number; lifetimeGranted?: number; lifetimeSpent?: number; updatedAt?: string };
        Update: Partial<Database["public"]["Tables"]["CreditBalance"]["Insert"]>;
        // Real FK — admin/orgs/route.ts embeds `balances:CreditBalance(*)` off Organization.
        Relationships: [
          { foreignKeyName: "CreditBalance_organizationId_fkey"; columns: ["organizationId"]; isOneToOne: false; referencedRelation: "Organization"; referencedColumns: ["id"] },
        ];
      };
      CreditTransaction: {
        Row: {
          id: string; organizationId: string; env: string; kind: string; amount: number; balanceAfter: number; reservedAfter: number;
          jobId: string | null; documentId: string | null; apiKeyId: string | null; reason: string | null; actor: string | null; createdAt: string;
        };
        Insert: {
          id?: string; organizationId: string; env: string; kind: string; amount: number; balanceAfter: number; reservedAfter: number;
          jobId?: string | null; documentId?: string | null; apiKeyId?: string | null; reason?: string | null; actor?: string | null; createdAt?: string;
        };
        Update: Partial<Database["public"]["Tables"]["CreditTransaction"]["Insert"]>;
      } & NoRelationships;
      Document: {
        Row: {
          id: string; drgNo: string; title: string; vendor: string; revision: string | null; sheets: number; charCount: number; status: string; statusText: string;
          reviewer: string | null; updatedLabel: string | null; live: boolean; fileMime: string | null; srcPath: string | null; extractMethod: string | null;
          imagePath: string | null; imageW: number | null; imageH: number | null; projectId: string | null; organizationId: string | null; sourceApiKeyId: string | null;
          accountId: string | null; createdAt: string; updatedAt: string;
        };
        Insert: {
          id?: string; drgNo: string; title: string; vendor: string; revision?: string | null; sheets?: number; charCount?: number; status: string; statusText: string;
          reviewer?: string | null; updatedLabel?: string | null; live?: boolean; fileMime?: string | null; srcPath?: string | null; extractMethod?: string | null;
          imagePath?: string | null; imageW?: number | null; imageH?: number | null; projectId?: string | null; organizationId?: string | null; sourceApiKeyId?: string | null;
          accountId?: string | null;
        } & Timestamped;
        Update: Partial<Database["public"]["Tables"]["Document"]["Insert"]>;
        // Real FK — admin/orgs/route.ts embeds `Document(count)` off Organization.
        Relationships: [
          { foreignKeyName: "Document_organizationId_fkey"; columns: ["organizationId"]; isOneToOne: false; referencedRelation: "Organization"; referencedColumns: ["id"] },
        ];
      };
      DocumentPage: {
        Row: { id: string; documentId: string; page: number; imagePath: string; imageW: number; imageH: number; widthPt: number | null; heightPt: number | null; createdAt: string };
        Insert: { id?: string; documentId: string; page: number; imagePath: string; imageW: number; imageH: number; widthPt?: number | null; heightPt?: number | null; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["DocumentPage"]["Insert"]>;
      } & NoRelationships;
      Characteristic: {
        Row: {
          id: string; documentId: string; n: number; sheet: number; viewId: string | null; viewLocalN: number | null; type: string; pre: string | null; nom: string | null;
          sym: string; tp: string | null; tm: string | null; suf: string | null; unit: string; conf: number; st: string;
          boxX: number; boxY: number; boxW: number; boxH: number; balX: number; balY: number; zone: string; raw: string | null; disp: string | null; manual: boolean;
        };
        Insert: {
          id?: string; documentId: string; n: number; sheet: number; viewId?: string | null; viewLocalN?: number | null; type: string; pre?: string | null; nom?: string | null;
          sym: string; tp?: string | null; tm?: string | null; suf?: string | null; unit: string; conf: number; st: string;
          boxX: number; boxY: number; boxW: number; boxH: number; balX: number; balY: number; zone: string; raw?: string | null; disp?: string | null; manual?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["Characteristic"]["Insert"]>;
        // Real FK (see Characteristic.documentId in the init migration) — declared for
        // real, not `& NoRelationships`, because bootstrap/route.ts and admin/metrics/
        // route.ts both use PostgREST's embedded-resource `Characteristic(count)` select
        // off Document, which postgrest-js can only type-check against a real relationship.
        Relationships: [
          {
            foreignKeyName: "Characteristic_documentId_fkey";
            columns: ["documentId"];
            isOneToOne: false;
            referencedRelation: "Document";
            referencedColumns: ["id"];
          },
        ];
      };
      DrawingView: {
        Row: {
          id: string; documentId: string; sheet: number; label: string | null; detectionMethod: string; confidence: number; detectionKey: string; manualBbox: boolean;
          bboxX: number; bboxY: number; bboxW: number; bboxH: number; order: number; anchorX: number; anchorY: number; createdAt: string;
        };
        Insert: {
          id?: string; documentId: string; sheet?: number; label?: string | null; detectionMethod?: string; confidence?: number; detectionKey: string; manualBbox?: boolean;
          bboxX: number; bboxY: number; bboxW: number; bboxH: number; order?: number; anchorX: number; anchorY: number; createdAt?: string;
        };
        Update: Partial<Database["public"]["Tables"]["DrawingView"]["Insert"]>;
      } & NoRelationships;
      Correction: {
        Row: { id: string; characteristicId: string; original: string; corrected: string; userInitials: string | null; createdAt: string };
        Insert: { id?: string; characteristicId: string; original: string; corrected: string; userInitials?: string | null; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["Correction"]["Insert"]>;
      } & NoRelationships;
      OcrCache: {
        Row: { documentId: string; page: number; imagePath: string; lines: string; createdAt: string; updatedAt: string };
        Insert: { documentId: string; page?: number; imagePath: string; lines: string } & Timestamped;
        Update: Partial<Database["public"]["Tables"]["OcrCache"]["Insert"]>;
      } & NoRelationships;
      DrawingTable: {
        Row: { id: string; documentId: string; sheet: number; title: string; headers: string; rows: string; bbox: string; createdAt: string };
        Insert: { id?: string; documentId: string; sheet?: number; title: string; headers: string; rows: string; bbox: string; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["DrawingTable"]["Insert"]>;
      } & NoRelationships;
      Job: {
        Row: { id: string; documentId: string | null; doc: string; vendor: string; stage: number; pct: number; status: string; error: string | null; createdAt: string; updatedAt: string };
        Insert: { id?: string; documentId?: string | null; doc: string; vendor: string; stage?: number; pct?: number; status?: string; error?: string | null } & Timestamped;
        Update: Partial<Database["public"]["Tables"]["Job"]["Insert"]>;
        // Real FK — admin/jobs/route.ts embeds `Document(drgNo)` off Job.
        Relationships: [
          { foreignKeyName: "Job_documentId_fkey"; columns: ["documentId"]; isOneToOne: false; referencedRelation: "Document"; referencedColumns: ["id"] },
        ];
      };
      ExportRecord: {
        Row: { id: string; documentId: string | null; file: string; tpl: string; doc: string; by: string; at: string; size: string; path: string | null; createdAt: string };
        Insert: { id?: string; documentId?: string | null; file: string; tpl: string; doc: string; by: string; at: string; size: string; path?: string | null; createdAt?: string };
        Update: Partial<Database["public"]["Tables"]["ExportRecord"]["Insert"]>;
      } & NoRelationships;
    };
    Views: {
      needs_review_counts: {
        Row: { documentId: string; count: number };
      } & NoRelationships;
    };
    Functions: {
      claim_free_doc: {
        Args: { p_account_id: string };
        Returns: { ok: boolean; code: string | null; message: string | null; limit: number; used: number }[];
      };
      ensure_account_transactional: {
        Args: { p_email: string; p_supabase_user_id: string; p_device_id: string; p_ip: string };
        Returns: Database["public"]["Tables"]["Account"]["Row"];
      };
      pipeline_commit_characteristics: {
        Args: {
          p_document_id: string; p_characteristics: unknown; p_status: string; p_status_text: string; p_char_count: number;
          p_image_path: string | null; p_image_w: number | null; p_image_h: number | null; p_file_mime: string | null; p_extract_method: string | null;
        };
        Returns: void;
      };
      renumber_characteristics: {
        Args: { p_updates: unknown };
        Returns: void;
      };
      hold_credits: {
        Args: { p_organization_id: string; p_env: string; p_job_id: string | null; p_document_id: string | null; p_api_key_id: string | null; p_amount: number };
        Returns: { ok: boolean; available: number; required: number }[];
      };
      settle_job: {
        Args: { p_job_id: string };
        Returns: void;
      };
      grant_credits: {
        Args: { p_organization_id: string; p_env: string; p_amount: number; p_reason: string | null; p_actor: string };
        Returns: Database["public"]["Tables"]["CreditBalance"]["Row"];
      };
      record_stripe_event_and_grant: {
        Args: { p_event_id: string; p_event_type: string; p_organization_id: string; p_env: string; p_amount: number; p_reason: string | null };
        Returns: boolean;
      };
      update_characteristics_fields: {
        Args: { p_updates: unknown };
        Returns: void;
      };
      upsert_drawing_views: {
        Args: { p_document_id: string; p_sheet: number; p_items: unknown };
        Returns: Database["public"]["Tables"]["DrawingView"]["Row"][];
      };
    };
  };
}

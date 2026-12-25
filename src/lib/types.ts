export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type VendorPlan = 'free' | 'pro';

// The ledger entry kind. 'initial' is the DB-seeded opening balance recorded
// atomically by migration 0018 when a product starts with nonzero on_hand; never
// chosen by the user through the stock-movement form (see schemas.ts). 'sale'
// and 'sale_reversal' are written by migration 0033 from completed QKit orders.
export type StockMovementReason =
  'restock' | 'waste' | 'adjustment' | 'initial' | 'sale' | 'sale_reversal';

export type StockAlertLevel = 'low' | 'out';

type LegalCheckState = {
  email: string;
  checked_at: string;
  is_current: boolean;
};

// Migrations 0017-0019 constrain ownership, retain history and make stock writes atomic.
// RPC argument/return and column shapes are unchanged; 0019 changes grants and function security.
export interface Database {
  stockkit: {
    Tables: {
      vendors: {
        Row: {
          id: string;
          name: string;
          created_at: string;
          tour_seen_at: string | null;
        };
        Insert: {
          id: string;
          name: string;
          created_at?: string;
          tour_seen_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          created_at?: string;
          tour_seen_at?: string | null;
        };
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          vendor_id: string;
          name: string;
          unit: string;
          unit_cost_cents: number;
          on_hand: number;
          low_stock_threshold: number;
          is_active: boolean;
          alerts_muted: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          vendor_id: string;
          name: string;
          unit?: string;
          unit_cost_cents?: number;
          on_hand?: number;
          low_stock_threshold?: number;
          is_active?: boolean;
          alerts_muted?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          vendor_id?: string;
          name?: string;
          unit?: string;
          unit_cost_cents?: number;
          on_hand?: number;
          low_stock_threshold?: number;
          is_active?: boolean;
          alerts_muted?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'products_vendor_id_fkey';
            columns: ['vendor_id'];
            referencedRelation: 'vendors';
            referencedColumns: ['id'];
          },
        ];
      };
      stock_movements: {
        Row: {
          id: string;
          vendor_id: string;
          product_id: string;
          delta: number;
          reason: StockMovementReason;
          note: string | null;
          unit_cost_cents: number | null;
          created_at: string;
          order_id: string | null;
          reverses_movement_id: string | null;
        };
        Insert: {
          id?: string;
          vendor_id: string;
          product_id: string;
          delta: number;
          reason: StockMovementReason;
          note?: string | null;
          unit_cost_cents?: number | null;
          created_at?: string;
          order_id?: string | null;
          reverses_movement_id?: string | null;
        };
        Update: {
          id?: string;
          vendor_id?: string;
          product_id?: string;
          delta?: number;
          reason?: StockMovementReason;
          note?: string | null;
          unit_cost_cents?: number | null;
          created_at?: string;
          order_id?: string | null;
          reverses_movement_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_movements_vendor_id_fkey';
            columns: ['vendor_id'];
            referencedRelation: 'vendors';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_product_id_fkey';
            columns: ['product_id'];
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      product_cost_changes: {
        Row: {
          id: string;
          vendor_id: string;
          product_id: string;
          unit_cost_cents: number;
          source: 'baseline' | 'created' | 'edit' | 'restock';
          changed_at: string;
        };
        // Written only by the database trigger; no client role may write.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: 'product_cost_changes_vendor_id_fkey';
            columns: ['vendor_id'];
            referencedRelation: 'vendors';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_cost_changes_product_id_fkey';
            columns: ['product_id'];
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      feedback: {
        Row: {
          id: number;
          vendor_id: string;
          nps: number;
          message: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          vendor_id: string;
          nps: number;
          message?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          vendor_id?: string;
          nps?: number;
          message?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      admins: {
        Row: {
          user_id: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      admin_audit: {
        Row: {
          id: string;
          admin_id: string;
          action: string;
          target_id: string | null;
          detail: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          admin_id: string;
          action: string;
          target_id?: string | null;
          detail?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          admin_id?: string;
          action?: string;
          target_id?: string | null;
          detail?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      vendor_entitlements: {
        Row: {
          vendor_id: string;
          tier: 'free' | 'paid';
          founder: boolean;
          stats_window: '24h' | '90d';
          valid_until: string | null;
          issued_at: string;
          updated_at: string;
        };
        Insert: {
          vendor_id: string;
          tier: 'free' | 'paid';
          founder?: boolean;
          stats_window?: '24h' | '90d';
          valid_until?: string | null;
          issued_at: string;
          updated_at?: string;
        };
        Update: {
          vendor_id?: string;
          tier?: 'free' | 'paid';
          founder?: boolean;
          stats_window?: '24h' | '90d';
          valid_until?: string | null;
          issued_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      // Migration 0031: read-only to clients; written by its functions.
      vendor_alert_settings: {
        Row: { vendor_id: string; telegram_enabled: boolean; updated_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      stock_alerts: {
        Row: {
          id: string;
          vendor_id: string;
          product_id: string;
          level: StockAlertLevel;
          status: 'pending' | 'sending' | 'sent' | 'skipped' | 'failed';
          attempts: number;
          escalated: boolean;
          claimed_at: string | null;
          sent_at: string | null;
          last_error: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      // Migration 0033: a vendor writes only their own item links; the other
      // three tables are written by its functions.
      qkit_item_links: {
        Row: {
          id: string;
          vendor_id: string;
          booth_id: string;
          menu_item_id: string;
          product_id: string;
          qty_per_sale: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          vendor_id: string;
          booth_id: string;
          menu_item_id: string;
          product_id: string;
          qty_per_sale: number;
          created_at?: string;
        };
        Update: {
          booth_id?: string;
          menu_item_id?: string;
          product_id?: string;
          qty_per_sale?: number;
        };
        Relationships: [];
      };
      qkit_sales_settings: {
        Row: { vendor_id: string; enabled: boolean; enabled_at: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      qkit_sale_events: {
        Row: {
          event_id: string;
          vendor_id: string;
          order_id: string | null;
          kind: 'completed' | 'uncompleted';
          emitted_at: string;
          processed_at: string;
          outcome: 'applied' | 'stale' | 'duplicate' | 'test' | 'no_items' | 'failed';
          unlinked: Json;
          error: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      qkit_sale_shortfalls: {
        Row: {
          event_id: string;
          vendor_id: string;
          product_id: string;
          qty: number;
          reversed_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      legal_check_state: {
        Row: LegalCheckState;
        Insert: {
          email: string;
          checked_at?: string;
          is_current: boolean;
        };
        Update: {
          checked_at?: string;
          is_current?: boolean;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      // Cap-internal (migration 0011). Both are mirrored here to keep this
      // file a faithful schema mirror; neither is callable via .rpc(), and
      // both would fail if tried — 0011 revokes EXECUTE from PUBLIC, granting
      // can_create_product to `authenticated` only because an RLS policy
      // expression runs as the querying role, and active_product_cap to no
      // one at all. The plan cap they enforce is surfaced to vendors by
      // saveProduct's own friendly-error check.
      //
      // Not listed: stockkit.enforce_product_limit(), the statement-level
      // AFTER INSERT trigger backing the same cap — a `RETURNS trigger`
      // function has no callable signature to mirror.
      active_product_cap: {
        Args: { p_vendor: string };
        Returns: number | null;
      };
      _can_create_product_unchecked: {
        Args: { p_vendor: string };
        Returns: boolean;
      };
      can_create_product: {
        Args: { p_vendor: string };
        Returns: boolean;
      };
      // Admin membership predicate (migration 0013), used inside the
      // admins/admin_audit RLS policies. Granted to anon/authenticated/
      // service_role, but the app never calls it via .rpc() — src/lib/admin.ts
      // reads the admins table directly, relying on the same policy.
      is_admin: {
        Args: { p_uid: string };
        Returns: boolean;
      };
      // Merqo entitlement push (migration 0025); service role only. Returns
      // 'stored', 'stale' (issued_at not newer, no-op) or 'unknown_vendor'.
      apply_vendor_entitlement: {
        Args: {
          p_email: string;
          p_tier: string;
          p_founder: boolean;
          p_stats_window: string;
          p_valid_until: string | null;
          p_issued_at: string;
        };
        Returns: string;
      };
      // Fixed-window limiter (migration 0024); service role only.
      check_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      record_stock_movement: {
        Args: {
          p_product_id: string;
          p_delta: number;
          p_reason: string;
          p_note?: string | null;
          p_unit_cost_cents?: number | null;
        };
        Returns: Database['stockkit']['Tables']['products']['Row'];
      };
      // Migration 0031. set_stock_alerts is for the signed-in vendor, the other
      // two for the service role.
      set_stock_alerts: {
        Args: { p_enabled: boolean };
        Returns: undefined;
      };
      claim_stock_alerts: {
        Args: { p_limit: number; p_vendor?: string | null };
        Returns: { vendor: string; items: Json }[];
      };
      finish_stock_alert: {
        Args: { p_id: string; p_status: 'sent' | 'skipped' | 'pending'; p_error?: string | null };
        Returns: undefined;
      };
      // Migration 0032, for the signed-in vendor. The two report functions
      // refuse a Free caller beyond the last 30 days.
      my_plan_is_paid: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      stock_value_series: {
        Args: { p_from: string; p_to: string };
        Returns: {
          day: string;
          value_cents: number;
          estimated: boolean;
          includes_archived: boolean;
          waste_cents: number;
          waste_estimated: boolean;
          restock_cents: number;
          restock_estimated: boolean;
        }[];
      };
      stock_list_as_at: {
        Args: { p_day: string };
        Returns: {
          id: string;
          name: string;
          unit: string;
          quantity: number;
          unit_cost_cents: number;
          value_cents: number;
          estimated: boolean;
        }[];
      };
      // Migration 0033. set_qkit_sales and sync_my_qkit_sales are for the
      // signed-in vendor, the two apply functions for the service role.
      set_qkit_sales: {
        Args: { p_enabled: boolean };
        Returns: undefined;
      };
      sync_my_qkit_sales: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      apply_qkit_sales: {
        Args: { p_vendor: string; p_limit?: number };
        Returns: number;
      };
      apply_all_qkit_sales: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      sync_vendor_profile: {
        Args: { p_stall_name: string };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}

export type Product = Database['stockkit']['Tables']['products']['Row'];
// The sale bookkeeping columns are never selected for the vendor's own screens.
export type StockMovement = Omit<
  Database['stockkit']['Tables']['stock_movements']['Row'],
  'order_id' | 'reverses_movement_id'
>;

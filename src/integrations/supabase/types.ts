export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          created_at: string
          details: Json | null
          id: number
          org_id: string | null
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: never
          org_id?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: never
          org_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          id: string
          invited_by: string | null
          org_id: string
          role: Database["public"]["Enums"]["org_role"]
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          org_id: string
          role?: Database["public"]["Enums"]["org_role"]
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          org_id?: string
          role?: Database["public"]["Enums"]["org_role"]
        }
        Relationships: [
          {
            foreignKeyName: "invitations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          email: string | null
          id: string
          org_id: string
          role: Database["public"]["Enums"]["org_role"]
          source: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          org_id: string
          role?: Database["public"]["Enums"]["org_role"]
          source?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          org_id?: string
          role?: Database["public"]["Enums"]["org_role"]
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      module_configs: {
        Row: {
          config: Json
          module: string
          org_id: string
          updated_at: string
        }
        Insert: {
          config?: Json
          module: string
          org_id: string
          updated_at?: string
        }
        Update: {
          config?: Json
          module?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "module_configs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          api_mode: Database["public"]["Enums"]["api_mode"]
          contact_email: string | null
          created_at: string
          expires_at: string | null
          id: string
          ingest_token: string
          is_demo: boolean
          is_test: boolean
          kind: Database["public"]["Enums"]["org_kind"]
          mfa_required: boolean
          name: string
          parent_id: string | null
          sep_tenant_id: string | null
          status: string
        }
        Insert: {
          api_mode?: Database["public"]["Enums"]["api_mode"]
          contact_email?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          ingest_token?: string
          is_demo?: boolean
          is_test?: boolean
          kind: Database["public"]["Enums"]["org_kind"]
          mfa_required?: boolean
          name: string
          parent_id?: string | null
          sep_tenant_id?: string | null
          status?: string
        }
        Update: {
          api_mode?: Database["public"]["Enums"]["api_mode"]
          contact_email?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          ingest_token?: string
          is_demo?: boolean
          is_test?: boolean
          kind?: Database["public"]["Enums"]["org_kind"]
          mfa_required?: boolean
          name?: string
          parent_id?: string | null
          sep_tenant_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          partner_name: string
          partner_org_id: string | null
          username: string
        }
        Insert: {
          created_at?: string
          id: string
          partner_name?: string
          partner_org_id?: string | null
          username?: string
        }
        Update: {
          created_at?: string
          id?: string
          partner_name?: string
          partner_org_id?: string | null
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_partner_org_id_fkey"
            columns: ["partner_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      sep_keys: {
        Row: {
          algorithm: string
          created_at: string
          display_name: string
          id: string
          key_length: number | null
          module: string
          org_id: string
          rotated_at: string | null
          rotation_days: number | null
          status: string
          updated_at: string
          usages: string[]
          version_count: number
        }
        Insert: {
          algorithm: string
          created_at?: string
          display_name: string
          id?: string
          key_length?: number | null
          module: string
          org_id: string
          rotated_at?: string | null
          rotation_days?: number | null
          status?: string
          updated_at?: string
          usages?: string[]
          version_count?: number
        }
        Update: {
          algorithm?: string
          created_at?: string
          display_name?: string
          id?: string
          key_length?: number | null
          module?: string
          org_id?: string
          rotated_at?: string | null
          rotation_days?: number | null
          status?: string
          updated_at?: string
          usages?: string[]
          version_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "sep_keys_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      siem_destinations: {
        Row: {
          created_at: string
          enabled: boolean
          endpoint: string
          format: string
          id: string
          kind: string
          last_sent_at: string | null
          last_status: string | null
          name: string
          org_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          endpoint: string
          format?: string
          id?: string
          kind: string
          last_sent_at?: string | null
          last_status?: string | null
          name: string
          org_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          endpoint?: string
          format?: string
          id?: string
          kind?: string
          last_sent_at?: string | null
          last_status?: string | null
          name?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "siem_destinations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      sso_connections: {
        Row: {
          created_at: string
          email_domain: string
          enabled: boolean
          id: string
          org_id: string
          provider: string
        }
        Insert: {
          created_at?: string
          email_domain: string
          enabled?: boolean
          id?: string
          org_id: string
          provider: string
        }
        Update: {
          created_at?: string
          email_domain?: string
          enabled?: boolean
          id?: string
          org_id?: string
          provider?: string
        }
        Relationships: [
          {
            foreignKeyName: "sso_connections_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      sso_group_mappings: {
        Row: {
          connection_id: string
          created_at: string
          group_name: string
          id: string
          role: Database["public"]["Enums"]["org_role"]
          target_org_id: string
        }
        Insert: {
          connection_id: string
          created_at?: string
          group_name: string
          id?: string
          role: Database["public"]["Enums"]["org_role"]
          target_org_id: string
        }
        Update: {
          connection_id?: string
          created_at?: string
          group_name?: string
          id?: string
          role?: Database["public"]["Enums"]["org_role"]
          target_org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sso_group_mappings_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "sso_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sso_group_mappings_target_org_id_fkey"
            columns: ["target_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_counters: {
        Row: {
          bucket: string
          count: number
          last_received_at: string
          metric: string
          module: string
          operation: string
          org_id: string
          outcome: string
        }
        Insert: {
          bucket: string
          count?: number
          last_received_at?: string
          metric: string
          module: string
          operation: string
          org_id: string
          outcome: string
        }
        Update: {
          bucket?: string
          count?: number
          last_received_at?: string
          metric?: string
          module?: string
          operation?: string
          org_id?: string
          outcome?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_counters_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_events: {
        Row: {
          id: number
          key_id: string | null
          module: string | null
          occurred_at: string
          operation: string
          org_id: string
          outcome: string
          raw: Json | null
        }
        Insert: {
          id?: never
          key_id?: string | null
          module?: string | null
          occurred_at?: string
          operation: string
          org_id: string
          outcome?: string
          raw?: Json | null
        }
        Update: {
          id?: never
          key_id?: string | null
          module?: string | null
          occurred_at?: string
          operation?: string
          org_id?: string
          outcome?: string
          raw?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "usage_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_receipts: {
        Row: {
          expires_at: string
          fingerprint: string
          org_id: string
        }
        Insert: {
          expires_at: string
          fingerprint: string
          org_id: string
        }
        Update: {
          expires_at?: string
          fingerprint?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_receipts_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_manage_org: {
        Args: { _org: string; _user: string }
        Returns: boolean
      }
      can_view_org: { Args: { _org: string; _user: string }; Returns: boolean }
      expire_test_tenants: { Args: never; Returns: number }
      get_ingest_token: { Args: { _org: string }; Returns: string }
      has_org_role: {
        Args: {
          _org: string
          _roles: Database["public"]["Enums"]["org_role"][]
          _user: string
        }
        Returns: boolean
      }
      is_org_admin: { Args: { _org: string; _user: string }; Returns: boolean }
      org_ancestors: {
        Args: { _org: string }
        Returns: {
          id: string
        }[]
      }
      purge_usage_receipts: { Args: never; Returns: undefined }
      record_usage_counters: {
        Args: { _events: Json; _org: string; _token: string }
        Returns: number
      }
      rotate_ingest_token: { Args: { _org: string }; Returns: string }
    }
    Enums: {
      api_mode: "mock" | "live"
      org_kind: "platform" | "partner" | "customer"
      org_role: "admin" | "operator" | "viewer" | "auditor"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      api_mode: ["mock", "live"],
      org_kind: ["platform", "partner", "customer"],
      org_role: ["admin", "operator", "viewer", "auditor"],
    },
  },
} as const

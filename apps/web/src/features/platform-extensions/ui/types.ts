export interface ExtensionResult {
  message: string;
  secret?: string;
  samples?: readonly { task_id: string; rule_key: string | null; title: string }[];
  bulkResults?: readonly {
    obligation_id: string;
    ok: boolean;
    status?: string | null;
    error?: string | null;
  }[];
}

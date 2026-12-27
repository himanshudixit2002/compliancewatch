"use client";

import { Button } from "@compliancewatch/ui";
import { buildCsv } from "@/shared/lib/csv";

export interface CsvExportButtonProps {
  filename: string;
  headers: readonly string[];
  rows: readonly (readonly unknown[])[];
  label?: string;
  disabled?: boolean;
}

/** Downloads tabular rows as a formula-safe UTF-8 CSV file. */
export function CsvExportButton({
  filename,
  headers,
  rows,
  label = "Export CSV",
  disabled = false,
}: CsvExportButtonProps) {
  function handleDownload() {
    const csv = buildCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={disabled || rows.length === 0}
      onClick={handleDownload}
    >
      {label}
    </Button>
  );
}

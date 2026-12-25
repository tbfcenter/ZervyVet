export type DatePresetKey = "today" | "7d" | "month" | "year";

export function escapeCsvCell(cell: string): string {
  return `"${String(cell ?? "").replace(/"/g, '""')}"`;
}

export function buildCsvUtf8(headers: string[], rows: string[][]): string {
  return [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ].join("\r\n");
}

export function downloadCsvUtf8Bom(
  filename: string,
  headers: string[],
  rows: string[][]
): void {
  const csv = buildCsvUtf8(headers, rows);
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function getPresetDateRange(
  preset: DatePresetKey,
  now: Date = new Date()
): { startDate: string; endDate: string } {
  const end = new Date(now.getTime());
  const start = new Date(now.getTime());
  if (preset === "7d") start.setDate(end.getDate() - 6);
  else if (preset === "month") start.setDate(1);
  else if (preset === "year") {
    start.setMonth(0);
    start.setDate(1);
  }
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

import { normalizeText } from "./normalize";

// Configurable bank-statement CSV parser (CLAUDE.md §6, fase 1).
// Defaults target NetBanco: ';' separator, dd-mm-yyyy dates, comma decimals,
// latin1 or UTF-8. The exact NetBanco layout is still to be confirmed with a
// real file, so columns are found by header name rather than position.

export interface CsvOptions {
  /** 'auto' picks the most frequent of ; , \t in the header line. */
  delimiter: ";" | "," | "\t" | "auto";
  /** Order of day/month/year in dates. ISO (yyyy-mm-dd) is always accepted. */
  dateOrder: "dmy" | "mdy";
  decimal: "," | ".";
}

export const DEFAULT_CSV_OPTIONS: CsvOptions = { delimiter: "auto", dateOrder: "dmy", decimal: "," };

export interface ParsedRow {
  line: number;
  bookedAt: string;
  amountCents: number;
  descriptionRaw: string;
  balanceCents: number | null;
}

export interface RowError {
  line: number;
  message: string;
  raw: string;
}

export interface ColumnMap {
  date: number;
  description: number;
  amount: number | null;
  debit: number | null;
  credit: number | null;
  balance: number | null;
}

export interface ParseResult {
  rows: ParsedRow[];
  errors: RowError[];
  headerLine: number | null;
  columns: ColumnMap | null;
  delimiter: string;
}

const HEADER_SYNONYMS = {
  date: ["DATA OPERACAO", "DATA MOV", "DATA MOVIMENTO", "DATA LANCAMENTO", "DATA"],
  description: ["DESCRICAO", "DESCRITIVO", "MOVIMENTO", "DESIGNACAO", "DESCRIPTION"],
  amount: ["MONTANTE", "VALOR", "IMPORTANCIA", "AMOUNT"],
  debit: ["DEBITO", "DEBITOS", "DEBIT"],
  credit: ["CREDITO", "CREDITOS", "CREDIT"],
  balance: ["SALDO", "SALDO CONTABILISTICO", "SALDO DISPONIVEL", "BALANCE"],
};

/** Decode file bytes: UTF-8 if valid, otherwise Windows-1252 (latin1 superset). */
export function decodeBytes(buf: ArrayBuffer): { text: string; encoding: "utf-8" | "windows-1252" } {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return { text: text.replace(/^﻿/, ""), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(buf), encoding: "windows-1252" };
  }
}

/** Split one CSV line, honouring double quotes ("" = escaped quote). */
export function splitLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delimiter) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function detectDelimiter(line: string): string {
  const counts = [";", ",", "\t"].map((d) => [d, line.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ";";
}

function findColumn(headers: string[], synonyms: string[]): number | null {
  // Exact match first (so "DATA" doesn't steal "DATA VALOR"), then prefix match.
  for (const syn of synonyms) {
    const i = headers.findIndex((h) => h === syn);
    if (i >= 0) return i;
  }
  for (const syn of synonyms) {
    const i = headers.findIndex((h) => h.startsWith(syn) && !h.startsWith("DATA VALOR"));
    if (i >= 0) return i;
  }
  return null;
}

export function detectColumns(cells: string[]): ColumnMap | null {
  const headers = cells.map((h) => normalizeText(h).replace(/[.:]/g, ""));
  const date = findColumn(headers, HEADER_SYNONYMS.date);
  const description = findColumn(headers, HEADER_SYNONYMS.description);
  const amount = findColumn(headers, HEADER_SYNONYMS.amount);
  const debit = findColumn(headers, HEADER_SYNONYMS.debit);
  const credit = findColumn(headers, HEADER_SYNONYMS.credit);
  const balance = findColumn(headers, HEADER_SYNONYMS.balance);
  if (date === null || description === null) return null;
  if (amount === null && (debit === null || credit === null)) return null;
  return { date, description, amount, debit, credit, balance };
}

/** "-1.234,56 €" -> -123456. Returns null when not a number. */
export function parseAmountCents(raw: string, decimal: "," | "."): number | null {
  let s = raw.replace(/[\s €]|EUR/gi, "");
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith("-")) {
    negative = true;
    s = s.slice(0, -1);
  }
  if (s.startsWith("-") || s.startsWith("−")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) s = s.slice(1);
  const thousands = decimal === "," ? "." : ",";
  s = s.split(thousands).join("");
  if (decimal === ",") s = s.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, frac = ""] = s.split(".");
  const cents = Number(int) * 100 + Number(frac.padEnd(2, "0"));
  return negative ? -cents : cents;
}

/** Accepts dd-mm-yyyy, dd/mm/yyyy, dd.mm.yyyy, dd-mm-yy and yyyy-mm-dd. */
export function parseDate(raw: string, order: "dmy" | "mdy"): string | null {
  const s = raw.trim();
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else {
    match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (!match) return null;
    const a = Number(match[1]);
    const b = Number(match[2]);
    y = Number(match[3]);
    if (y < 100) y += 2000;
    [d, m] = order === "dmy" ? [a, b] : [b, a];
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseStatementCsv(text: string, options: Partial<CsvOptions> = {}): ParseResult {
  const opts = { ...DEFAULT_CSV_OPTIONS, ...options };
  const lines = text.split(/\r\n|\n|\r/);
  const rows: ParsedRow[] = [];
  const errors: RowError[] = [];

  // Banks often put account info above the header; scan for the header row.
  let headerLine: number | null = null;
  let columns: ColumnMap | null = null;
  let delimiter: string = opts.delimiter === "auto" ? ";" : opts.delimiter;
  for (let i = 0; i < Math.min(lines.length, 40); i++) {
    if (!lines[i].trim()) continue;
    const d = opts.delimiter === "auto" ? detectDelimiter(lines[i]) : opts.delimiter;
    const cols = detectColumns(splitLine(lines[i], d));
    if (cols) {
      headerLine = i;
      columns = cols;
      delimiter = d;
      break;
    }
  }
  if (headerLine === null || !columns) {
    return { rows, errors: [{ line: 0, message: "header_not_found", raw: "" }], headerLine, columns, delimiter };
  }

  for (let i = headerLine + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim() || raw.split(delimiter).every((c) => !c.trim())) continue;
    const cells = splitLine(raw, delimiter);
    const lineNo = i + 1;

    const bookedAt = parseDate(cells[columns.date] ?? "", opts.dateOrder);
    if (!bookedAt) {
      // Footer lines ("Saldo final", totals) have no date: skip silently if
      // they don't look like data; otherwise report.
      if (/\d/.test(cells[columns.date] ?? "")) errors.push({ line: lineNo, message: "invalid_date", raw });
      continue;
    }

    let amountCents: number | null;
    if (columns.amount !== null) {
      amountCents = parseAmountCents(cells[columns.amount] ?? "", opts.decimal);
    } else {
      const debit = parseAmountCents(cells[columns.debit!] ?? "", opts.decimal);
      const credit = parseAmountCents(cells[columns.credit!] ?? "", opts.decimal);
      amountCents = debit === null && credit === null ? null : (credit ? Math.abs(credit) : 0) - (debit ? Math.abs(debit) : 0);
    }
    if (amountCents === null) {
      errors.push({ line: lineNo, message: "invalid_amount", raw });
      continue;
    }

    const descriptionRaw = (cells[columns.description] ?? "").replace(/\s+/g, " ").trim();
    if (!descriptionRaw) {
      errors.push({ line: lineNo, message: "missing_description", raw });
      continue;
    }

    const balanceCents = columns.balance !== null ? parseAmountCents(cells[columns.balance] ?? "", opts.decimal) : null;
    rows.push({ line: lineNo, bookedAt, amountCents, descriptionRaw, balanceCents });
  }

  return { rows, errors, headerLine, columns, delimiter };
}

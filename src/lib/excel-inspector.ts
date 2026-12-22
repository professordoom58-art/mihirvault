import JSZip from "jszip";
import * as XLSX from "xlsx";
import type { ExcelFeatureSummary } from "./types";

const SPREADSHEET_EXTENSIONS = [".xlsx", ".xlsm", ".xlsb", ".xls", ".csv", ".ods"];

// Cap in-browser parsing so 100MB-500MB workbooks never freeze/crash the browser tab
export const MAX_BROWSER_PARSE_BYTES = 25 * 1024 * 1024; // 25 MB

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx === -1) return "";
  return filename.slice(idx).toLowerCase();
}

export function isSupportedSpreadsheet(filename: string): boolean {
  return SPREADSHEET_EXTENSIONS.includes(getFileExtension(filename));
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Inspects an Excel/CSV File READ-ONLY in the browser before upload.
 * NEVER modifies or re-serializes the binary file, so Pivot Tables,
 * Power Query (M-Code), Data Models, Slicers, and Macros remain 100% intact.
 */
export async function inspectSpreadsheetFile(
  file: File
): Promise<ExcelFeatureSummary> {
  const ext = getFileExtension(file.name);

  if (ext === ".csv") {
    return {
      sheets: [file.name.replace(/\.csv$/i, "") || "Sheet1"],
      pivotTableCount: 0,
      hasPowerQuery: false,
      hasDataModel: false,
      hasMacros: false,
      isCsv: true,
    };
  }

  // OpenXML formats (.xlsx, .xlsm, .xlsb) are ZIP containers.
  // Reading the ZIP central directory is fast and read-only.
  if (ext === ".xlsx" || ext === ".xlsm" || ext === ".xlsb") {
    try {
      const zip = await JSZip.loadAsync(file);
      const entryNames = Object.keys(zip.files);

      const pivotTableCount = entryNames.filter((p) =>
        /^xl\/pivotTables\/pivotTable\d+\.xml$/i.test(p)
      ).length;

      const hasConnections = entryNames.some((p) =>
        /^xl\/(connections\.xml|queryTables\/|externalLinks\/)/i.test(p)
      );

      const hasDataModel = entryNames.some((p) => /^xl\/model\//i.test(p));
      const hasMacros = entryNames.some((p) => /^xl\/vbaProject\.bin$/i.test(p));

      let hasDataMashup = false;
      const customXmlItems = entryNames.filter((p) =>
        /^customXml\/item\d+\.xml$/i.test(p)
      );
      for (const xmlPath of customXmlItems) {
        const entry = zip.file(xmlPath);
        if (!entry) continue;
        try {
          const text = await entry.async("string");
          if (
            text.includes("DataMashup") ||
            text.includes("Microsoft.Mashup") ||
            text.includes("PowerQuery")
          ) {
            hasDataMashup = true;
            break;
          }
        } catch {
          // Skip binary customXml
        }
      }

      let sheets: string[] = [];
      const workbookXmlFile = zip.file("xl/workbook.xml");
      if (workbookXmlFile) {
        const wbXml = await workbookXmlFile.async("string");
        const regex = /<sheet\b[^>]*\bname="([^"]+)"/gi;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(wbXml)) !== null) {
          sheets.push(decodeXmlEntities(match[1]));
        }
      }

      if (sheets.length === 0 && file.size <= MAX_BROWSER_PARSE_BYTES) {
        try {
          const ab = await file.arrayBuffer();
          const wb = XLSX.read(ab, { type: "array", bookSheets: true });
          sheets = wb.SheetNames || [];
        } catch {
          sheets = ["Sheet1"];
        }
      }

      if (sheets.length === 0) sheets = ["Sheet1"];

      return {
        sheets,
        pivotTableCount,
        hasPowerQuery: hasConnections || hasDataMashup || hasDataModel,
        hasDataModel,
        hasMacros,
        isCsv: false,
      };
    } catch {
      // Fallback below
    }
  }

  if (file.size <= MAX_BROWSER_PARSE_BYTES) {
    try {
      const ab = await file.arrayBuffer();
      const wb = XLSX.read(ab, { type: "array", bookSheets: true });
      return {
        sheets: wb.SheetNames.length > 0 ? wb.SheetNames : ["Sheet1"],
        pivotTableCount: 0,
        hasPowerQuery: false,
        hasDataModel: false,
        hasMacros: false,
        isCsv: false,
      };
    } catch {
      // Ignore fallback error
    }
  }

  return {
    sheets: ["Sheet1"],
    pivotTableCount: 0,
    hasPowerQuery: false,
    hasDataModel: false,
    hasMacros: false,
    isCsv: false,
  };
}

export interface SheetPreviewData {
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: string[][];
  totalRows: number;
  truncated: boolean;
}

/**
 * Loads an uploaded workbook READ-ONLY from its download URL for in-browser
 * preview or on-the-fly CSV export (never modifies the stored original file).
 * Pass `previewRowLimit` for Quick Look so large workbooks don't decode every row.
 */
export async function loadWorkbookFromUrl(
  url: string,
  options?: { expectedSize?: number; previewRowLimit?: number }
): Promise<XLSX.WorkBook> {
  if (
    options?.expectedSize &&
    options.expectedSize > MAX_BROWSER_PARSE_BYTES
  ) {
    throw new Error(
      `This workbook is larger than 25 MB. Download the original file directly so your browser tab stays fast and responsive.`
    );
  }

  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to fetch workbook (HTTP ${res.status})`);
  }

  const contentLength = Number(res.headers.get("content-length") || 0);
  if (contentLength > MAX_BROWSER_PARSE_BYTES) {
    throw new Error(
      `This workbook is larger than 25 MB. Download the original file directly instead of parsing it in the browser.`
    );
  }

  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > MAX_BROWSER_PARSE_BYTES) {
    throw new Error(
      `This workbook is larger than 25 MB. Download the original file directly instead of parsing it in the browser.`
    );
  }

  return XLSX.read(buffer, {
    type: "array",
    cellDates: true,
    ...(options?.previewRowLimit
      ? { sheetRows: options.previewRowLimit }
      : {}),
  });
}

export function extractSheetPreview(
  wb: XLSX.WorkBook,
  sheetName?: string,
  maxRows = 100
): SheetPreviewData {
  const sheetNames = wb.SheetNames;
  const activeSheet =
    sheetName && sheetNames.includes(sheetName)
      ? sheetName
      : sheetNames[0] || "";
  const ws = wb.Sheets[activeSheet];

  if (!ws) {
    return {
      sheetNames,
      activeSheet,
      headers: [],
      rows: [],
      totalRows: 0,
      truncated: false,
    };
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: false,
    defval: "",
  });

  if (rawRows.length === 0) {
    return {
      sheetNames,
      activeSheet,
      headers: [],
      rows: [],
      totalRows: 0,
      truncated: false,
    };
  }

  const maxCols = Math.min(
    40,
    Math.max(
      ...rawRows
        .slice(0, maxRows + 1)
        .map((r) => (Array.isArray(r) ? r.length : 0)),
      1
    )
  );

  const normalizeRow = (r: unknown[]): string[] => {
    const out: string[] = [];
    for (let i = 0; i < maxCols; i++) {
      const val = Array.isArray(r) ? r[i] : "";
      out.push(val === null || val === undefined ? "" : String(val));
    }
    return out;
  };

  const headers = normalizeRow(rawRows[0] || []);
  const dataRows = rawRows.slice(1);
  const truncated = dataRows.length > maxRows;
  const rows = dataRows.slice(0, maxRows).map(normalizeRow);

  return {
    sheetNames,
    activeSheet,
    headers,
    rows,
    totalRows: dataRows.length,
    truncated,
  };
}

export function triggerCsvDownloadFromWorkbook(
  wb: XLSX.WorkBook,
  sheetName: string,
  originalFilename: string
): void {
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error("Selected sheet not found");

  const csvContent = XLSX.utils.sheet_to_csv(ws, { FS: ",", RS: "\r\n" });
  // UTF-8 BOM ensures Microsoft Excel preserves currency symbols and special text
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const baseName = originalFilename.replace(/\.[^/.]+$/, "");
  const safeSheet = sheetName.replace(/[\\/:*?"<>|]/g, "_");
  const downloadName =
    wb.SheetNames.length > 1
      ? `${baseName}__${safeSheet}.csv`
      : `${baseName}.csv`;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = downloadName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

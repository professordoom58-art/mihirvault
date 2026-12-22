export type SidebarSection =
  | "recent"
  | "workbooks"
  | "pivots"
  | "queries"
  | "csv"
  | "folders"
  | "starred";

export type ViewMode = "grid" | "list";

export type BlobAccessMode = "public" | "private";

export interface VaultFolder {
  id: string;
  name: string;
  createdAt: string;
}

export interface ExcelFeatureSummary {
  sheets: string[];
  pivotTableCount: number;
  hasPowerQuery: boolean;
  hasDataModel: boolean;
  hasMacros: boolean;
  isCsv: boolean;
}

export interface VaultFile {
  id: string;
  name: string;
  originalExtension: string; // Allowlisted: .xlsx, .xlsm, .xlsb, .xls, .csv, .ods
  size: number;
  folderId: string | null;
  blobUrl: string;
  blobPathname: string;
  storageType: "vercel-blob" | "local";
  uploadedAt: string;
  starred: boolean;
  notes?: string;
  features: ExcelFeatureSummary;
}

export interface VaultManifest {
  version: number;
  revision: number;
  ownerName: string;
  folders: VaultFolder[];
  files: VaultFile[];
  updatedAt: string;
}

export interface VaultApiResponse {
  manifest: VaultManifest;
  storageMode: "vercel-blob" | "local";
  blobAccess: BlobAccessMode;
  passcodeEnabled: boolean;
}

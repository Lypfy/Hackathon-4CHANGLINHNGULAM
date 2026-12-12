export type Risk = "red" | "yellow" | "green";

export interface ScanResult {
  risk: Risk;
  signals: string[];
  action: string;
}

import { browser } from "wxt/browser";

const API_URL = "http://127.0.0.1:8000/api/v1/scans";
const MAX_TEXT_LENGTH = 3000;

export type Risk = "red" | "yellow" | "green";
export type ScanResult = {
  risk: Risk;
  signals: string[];
  action: string;
};

function isScanResult(value: unknown): value is ScanResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Partial<ScanResult>;
  return (result.risk === "red" || result.risk === "yellow" || result.risk === "green")
    && Array.isArray(result.signals)
    && result.signals.every(signal => typeof signal === "string")
    && typeof result.action === "string";
}

async function readSelectedText() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !/^https?:\/\//.test(tab.url ?? "")) {
    throw new Error("Mở một trang web để quét.");
  }

  try {
    const [selection] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: (maxLength: number) => window.getSelection()?.toString().trim().slice(0, maxLength) ?? "",
      args: [MAX_TEXT_LENGTH],
    });
    return selection?.result ?? "";
  } catch {
    throw new Error("Chrome không cho phép quét trang này.");
  }
}

export async function quickScan(): Promise<ScanResult> {
  const text = await readSelectedText();
  if (!text) throw new Error("Hãy bôi đen đoạn văn cần quét.");

  let result: unknown;
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Scan request failed");
    result = await response.json();
  } catch {
    throw new Error("Chưa quét được. Kiểm tra backend ở cổng 8000 và thử lại.");
  }

  if (!isScanResult(result)) throw new Error("Backend trả về kết quả không hợp lệ.");
  return result;
}

export async function scanImage(file: File): Promise<ScanResult> {
  if (!["image/png", "image/jpeg"].includes(file.type)) {
    throw new Error("Chọn ảnh PNG hoặc JPEG.");
  }
  if (!file.size || file.size > 5 * 1024 * 1024) {
    throw new Error("Ảnh phải có dữ liệu và không vượt quá 5 MB.");
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}/image`, {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
      signal: AbortSignal.timeout(45000),
    });
  } catch {
    throw new Error("Chưa quét được ảnh. Kiểm tra backend hoặc thử ảnh nhỏ hơn.");
  }

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (typeof result === "object" && result !== null && "detail" in result && typeof result.detail === "string") {
      throw new Error(result.detail);
    }
    throw new Error("Backend chưa quét được ảnh.");
  }
  if (!isScanResult(result)) throw new Error("Backend trả về kết quả không hợp lệ.");
  return result;
}

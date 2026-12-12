import { useState } from "react";
import { quickScan, scanImage, type Risk, type ScanResult } from "../../features/scanning/quick-scan";

const presentation: Record<Risk, { label: string; color: string }> = {
  red: { label: "Đỏ · Có dấu hiệu rủi ro cao", color: "border-red-200 bg-red-50 text-red-900" },
  yellow: { label: "Vàng · Cần kiểm tra thêm", color: "border-amber-200 bg-amber-50 text-amber-950" },
  green: { label: "Xanh · Chưa thấy dấu hiệu đáng ngờ", color: "border-green-200 bg-green-50 text-green-950" },
};

type ScanState =
  | { status: "idle" | "loading" }
  | { status: "success"; result: ScanResult }
  | { status: "error"; message: string };

export default function App() {
  const [state, setState] = useState<ScanState>({ status: "idle" });

  async function scan(run: () => Promise<ScanResult>) {
    setState({ status: "loading" });
    try {
      setState({ status: "success", result: await run() });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Chưa quét được nội dung.";
      setState({ status: "error", message });
    }
  }

  return (
    <main className="w-80 bg-slate-50 p-5 font-sans text-base text-slate-950">
      <h1 className="text-xl font-bold tracking-tight">Lá chắn gia đình</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-700">
        Bôi đen đoạn văn hoặc đường link trên trang để kiểm tra.
      </p>
      <button
        type="button"
        onClick={() => void scan(quickScan)}
        disabled={state.status === "loading"}
        className="mt-4 w-full rounded-lg bg-slate-900 px-4 py-2.5 font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800 disabled:cursor-wait disabled:opacity-60"
      >
        Quét nhanh
      </button>
      <label htmlFor="scan-image" className="mt-4 block text-sm font-semibold">Quét ảnh hoặc mã QR</label>
      <input
        id="scan-image"
        type="file"
        accept="image/png,image/jpeg"
        disabled={state.status === "loading"}
        className="mt-1 block w-full text-sm file:mr-2 file:rounded-md file:border-0 file:bg-slate-200 file:px-3 file:py-2"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void scan(() => scanImage(file));
        }}
      />
      <div aria-live="polite" aria-atomic="true">
        {state.status === "loading" && <p className="mt-3 text-sm">Đang quét…</p>}
        {state.status === "error" && <p className="mt-3 text-sm text-red-800">{state.message}</p>}
        {state.status === "success" && (
          <section className={`mt-4 rounded-lg border p-3 text-sm ${presentation[state.result.risk].color}`}>
            <h2 className="font-semibold">{presentation[state.result.risk].label}</h2>
            {state.result.signals.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {state.result.signals.map(signal => <li key={signal}>{signal}</li>)}
              </ul>
            )}
            <p className="mt-2">{state.result.action}</p>
          </section>
        )}
      </div>
    </main>
  );
}

const button = document.querySelector("#scan");
const result = document.querySelector("#result");
const labels = {
  red: "Đỏ · Có dấu hiệu rủi ro cao",
  yellow: "Vàng · Cần kiểm tra thêm",
  green: "Xanh · Chưa thấy dấu hiệu đáng ngờ",
};

button.addEventListener("click", async () => {
  button.disabled = true;
  delete result.dataset.risk;
  result.textContent = "Đang quét…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined || !/^https?:\/\//.test(tab.url ?? "")) {
      result.textContent = "Mở một trang web để quét.";
      return;
    }

    let selection;
    try {
      [selection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.getSelection()?.toString().trim().slice(0, 3000) ?? "",
      });
    } catch {
      result.textContent = "Chrome không cho phép quét trang này.";
      return;
    }
    if (!selection?.result) {
      result.textContent = "Hãy bôi đen đoạn văn cần quét.";
      return;
    }

    const response = await fetch("http://127.0.0.1:8000/api/v1/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: selection.result }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("scan failed");
    const { risk, signals, action } = await response.json();
    result.dataset.risk = risk;
    result.textContent = [labels[risk], ...signals.map(signal => "• " + signal), action].join("\n");
  } catch {
    result.textContent = "Chưa quét được. Kiểm tra backend ở cổng 8000 và thử lại.";
  } finally {
    button.disabled = false;
  }
});

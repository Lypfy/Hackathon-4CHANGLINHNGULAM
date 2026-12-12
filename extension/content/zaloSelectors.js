// Tập trung toàn bộ selector DOM của Zalo Web tại đây để dễ cập nhật khi Zalo đổi giao diện.
// Ưu tiên thuộc tính ổn định / cấu trúc thay vì class hash.
window.ZALO_SELECTORS = {
  link: "a[href], a.text-is-link, [data-href]:not(img,video,source), :is(a,button,[role='link'],[role='button'])[data-url], [data-testid='link-preview'], .link-preview",
  receivedText: "[data-id='div_ReceivedMsg_Text']",
  chatContainer: "#messageViewContainer",
  messageItem:
    "[data-id^='div_ReceivedMsg'], [data-id^='div_LastReceivedMsg'], .chat-message:not([data-id^='div_SentMsg']):not(.me), [data-testid='message-item']:not(.me)",
  messageText: "[data-id='div_ReceivedMsg_Text'], .text, [data-testid='message-text']",
};

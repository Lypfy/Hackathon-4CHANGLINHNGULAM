# Zalo Link Protection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bảo vệ từng link trên Zalo Web từ khi nhận tin đến lúc người dùng xác nhận truy cập.

**Architecture:** B tạo quyết định cho từng URL qua một nhánh API riêng của AutoWatch. A kiểm thử popup bằng dữ liệu giả. C nối hai phần qua background và vòng đời tin nhắn, rồi kiểm chứng trên Chrome. Giữ nguyên hợp đồng cũ cho quét thủ công, ảnh và QR.

**Tech Stack:** Chrome MV3, JavaScript, Node.js ≥22.12.0, Express 5, JSDoc, node:test, vm, tldts, Gemini, Safe Browsing v5, TextBee.

**Spec:** [Đặc tả Zalo Link Protection](../specs/2026-12-12-zalo-link-protection-design.md)

## Global Constraints

- Chỉ Zalo Web khi AutoWatch bật. Không thêm quyền, không mở URL để kiểm tra, không theo chuyển hướng.
- 5 tin trước + tin chứa link + 5 tin sau cùng người gửi và hội thoại. Debounce 2 giây, bấm thì bỏ qua thời gian gom.
- GREEN mở ngay, YELLOW xác nhận ngay, RED và UNKNOWN chờ 10 giây. Ghi nhớ tối đa 5 phút, hủy khi có bằng chứng nguy hiểm mới.
- Không ghi log nội dung, URL riêng tư, số điện thoại hay khóa. Chỉ gửi SMS sau khi xác nhận. Test tự động dùng mock, không gọi dịch vụ thật.
- Các đoạn assertion nằm trong test cùng tên tệp. Dựng biến đầu vào bằng fixture hoặc mock trong từng test. Chạy từ gốc repo bằng PowerShell. Từng bước commit chỉ chọn tệp của tác vụ, kiểm tra diff trước khi commit. Hoàn tất B rồi A rồi C.
- Các ngưỡng chưa được chốt trong đặc tả là đề xuất của kế hoạch. Không sửa cấu hình thật để chạy kiểm thử.

## Review Focus

1. Prefix Google trùng nhưng mã băm đầy đủ khác → không kết luận đỏ (B2).
2. URL thứ tư bị bỏ sót hoặc bị áp kết quả của URL khác → mỗi đích có kết quả riêng (B3).
3. Người dùng hủy khi đang đợi, phản hồi đến muộn → không mở trang (A1, C2).
4. DOM tái sử dụng tin nhắn sau khi đổi chat → không lẫn người gửi, nhãn hay ghi nhớ (C1).
5. Bằng chứng mới đến giữa thời gian ghi nhớ → không bỏ qua cảnh báo mới (C2).

---

## B · Thuật toán và hợp đồng dữ liệu

Các kiểu bên dưới dùng JSDoc. Đặt kiểu mới tại `backend/src/types/analysis.js`. Giữ nguyên `Level` và `Coverage` cũ. Đề xuất thêm `POST /api/analyze-links` trên router hiện có để tách luồng chứa link khỏi batch văn bản giới hạn 3 đích. Không đưa tin chứa link qua cả hai đường.

### Task B1 · Quyết định cho một đích

**Files**

- Modify `backend/src/types/analysis.js`
- Create `backend/src/services/linkRisk.js`
- Test `backend/test/linkRisk.test.js`

**Interfaces**

- Consumes `LinkEvidence = {url:string, signals:string[], quotes:string[], missing:string[]}`. Các nguồn là local, google, ai, context. local gồm luật, phân tích URL, thương hiệu và blacklist. Tuổi miền không xác định chỉ là thông tin.
- Produces `decideLink(e:LinkEvidence): LinkDecision` với `LinkDecision = LinkEvidence & {level:Level|'UNKNOWN', waitMs:0|10000}`.

- [ ] Viết test `linkRisk` với dữ liệu giả và các assertion sau.

```js
const decide = (signals, missing = []) => decideLink({url:"https://a.example/", signals, quotes:[], missing})
assert.equal(decide(["GOOGLE_HIT"], ["ai","local"]).level, "RED")
assert.equal(decide(["URL_SHORTENER","OTP_REQUEST"]).level, "RED")
assert.equal(decide(["URL_SHORTENER"]).waitMs, 10000)
assert.equal(decide([], ["google","ai"]).level, "UNKNOWN")
assert.equal(decide([], ["ai"]).level, "YELLOW")
assert.equal(decide(["URL_TYPOSQUAT"]).waitMs, 0)
assert.equal(decide(["URL_NEW_DOMAIN"]).level, "GREEN")
assert.equal(decide(["URL_OFFICIAL","OTP_REQUEST"]).level, "RED")
```

- [ ] Chạy `node --test backend/test/linkRisk.test.js` — FAIL vì chưa có quyết định rủi ro cho từng URL.
- [ ] Khai báo kiểu và tạo hàm thuần theo thứ tự bảng B. RED khi có GOOGLE_HIT, URL_BLACKLIST, yêu cầu tiết lộ OTP/mật khẩu đã xác minh gắn đúng đích (OTP_REQUEST, PASSWORD_REQUEST), hoặc BRAND_MISMATCH kèm LOGIN_REQUEST. Không nhận nhãn AI làm quyết định.
- [ ] UNKNOWN nếu URL_SHORTENER hoặc thiếu từ hai nguồn độc lập. YELLOW nếu thiếu một nguồn, AI_SUSPICION, BRAND_MISMATCH, URL_TYPOSQUAT, URL_BRAND_IN_SUBDOMAIN, URL_PUNYCODE, URL_IP_HOST, URL_USERINFO, URL_RISKY_TLD hoặc URL_NO_HTTPS. Còn lại GREEN. Khử trùng lặp trước khi đếm nguồn. Chỉ RED và UNKNOWN có waitMs=10000.
- [ ] Chạy lại `node --test backend/test/linkRisk.test.js` — PASS, 0 fail.
- [ ] Kiểm tra diff và commit riêng.

```powershell
git add -- backend/src/types/analysis.js backend/src/services/linkRisk.js backend/test/linkRisk.test.js
git commit -m "feat: quyết định rủi ro cho từng URL"
```

### Task B2 · Kiểm tra Google tại backend

**Files**

- Create `backend/src/services/safeBrowsing.js`
- Modify `backend/.env.example`
- Test `backend/test/safeBrowsing.test.js`

**Interfaces**

- Consumes URL HTTP(S), `SAFE_BROWSING_API_KEY` tùy môi trường và fetch giả trong test.
- Produces `urlHashes(url:string): Buffer[]` và `checkGoogle(url:string, signal:AbortSignal): Promise<'hit'|'clear'|'error'>`.

- [ ] Viết test `safeBrowsing` với dữ liệu giả và các assertion sau.

```js
// mock fetch trả fullHash khác 1 byte cuối, sau đó trả đúng hash cho URL khác
assert.equal(await checkGoogle(collisionUrl, signal), "clear")
assert.equal(await checkGoogle(hitUrl, signal), "hit")
assert.equal(requests.every(r => !r.url.includes("private-token")), true)
assert.equal(await checkGoogle(collisionUrl, signal), "clear")
assert.equal(requests.length, 2)
assert.equal(await checkGoogle(timeoutUrl, signal), "error")
```

- [ ] Chạy `node --test backend/test/safeBrowsing.test.js` — FAIL vì chưa có tra cứu Safe Browsing theo mã băm.
- [ ] Thêm tên biến trống vào file mẫu. Tạo fixture theo [vector chuẩn Google](https://developers.google.com/safe-browsing/reference/URLs.and.Hashing) cho escape lặp, path, query, IP và fragment. Kiểm tra SHA-256 của từng biểu thức host/path bằng node:crypto.
- [ ] Triển khai hai hàm theo [hashes.search](https://developers.google.com/safe-browsing/reference/rest/v5/hashes/search). Gửi prefix 4 byte base64 đến endpoint cố định, so đủ hash và loại đe dọa hợp lệ. Cache cả kết quả rỗng theo cacheDuration từng prefix, bỏ mục hết hạn. Không ghi khóa vào log. Thiếu khóa, timeout, HTTP lỗi hoặc payload sai trả error. Kiểm tra hết hạn bằng đồng hồ giả.
- [ ] Chạy lại `node --test backend/test/safeBrowsing.test.js` — PASS, 0 fail.
- [ ] Kiểm tra diff và commit riêng.

```powershell
git add -- backend/src/services/safeBrowsing.js backend/.env.example backend/test/safeBrowsing.test.js
git commit -m "feat: tra cứu Safe Browsing theo mã băm"
```

### Task B3 · Phân tích ngữ cảnh và trả kết quả từng URL

**Files**

- Modify `backend/src/routes/deepAnalysis.js`
- Modify `backend/src/services/aiService.js`
- Modify `backend/src/services/scorer.js`
- Create `backend/src/services/linkAnalysis.js`
- Test `backend/test/linkAnalysis.test.js`

**Interfaces**

- Consumes B1–B2, `analyzeUrl`, `checkBlacklist`, luật văn bản và `LinkInput = {urls:string[], before:string[], text:string, after:string[], senderKnown:boolean}`. Vị trí trong urls là chỉ số URL trong prompt.
- Produces `analyzeLinkContext(input:LinkInput, signal:AbortSignal):Promise<Array<{index:number,signal:string,quote:string}>>` và `analyzeLinks(input:LinkInput, signal:AbortSignal):Promise<LinkDecision[]>`. POST /api/analyze-links trả `{links:Array<LinkDecision & {requestId:string}>}` đúng thứ tự.

- [ ] Viết test `linkAnalysis` với dữ liệu giả và các assertion sau.

```js
// 4 URL, chỉ đích thứ tư có yêu cầu OTP đã đối chiếu
assert.deepEqual(body.links.map(x => x.level), ["GREEN","GREEN","GREEN","RED"])
assert.equal(new Set(body.links.map(x => x.requestId)).size, 4)
assert.equal(aiPrompt.includes("123456"), false)
assert.equal(fakeQuoteResult.quotes.length, 0)
assert.notEqual(denialResult.level, "RED") // “Đừng gửi OTP”
assert.equal(tooManyBefore.status, 400)
assert.equal(noKey.status, 401)
```

- [ ] Chạy `node --test backend/test/linkAnalysis.test.js` — FAIL vì chưa có API đánh giá độc lập từng link Zalo.
- [ ] Dùng origin được phép và khóa sai cho fixture 401. Dùng cơ chế inject của createDeepAnalysisRouter. Đăng ký route với allowExtension, requireApiKey, parseJson và no-store. Kiểm tra 1–6 URL HTTP(S) duy nhất mỗi request, tối đa 5 tin mỗi phía, mỗi tin ≤2000 ký tự, senderKnown boolean. Trả 400 nếu sai. C chia lô khi nhiều hơn 6.
- [ ] Trong scorer.js tái sử dụng activeClauses cho luật yêu cầu nhạy cảm có phủ định. Trong aiService.js chỉ gửi tên miền và chỉ số đích, thay URL, OTP, mật khẩu, điện thoại, số tài khoản và CCCD bằng placeholder trước khi gọi Gemini. Dùng cùng bản đã che để kiểm tra trích dẫn nguyên văn, bỏ chỉ số sai, câu bịa và lệnh nhúng trong tin. Không đưa dữ liệu riêng vào log.
- [ ] Trong linkAnalysis.js chạy song song luật và analyzeUrl từng đích, blacklist theo hostname, Google và một lượt AI cho lô. Khi chia nhiều lô phải che URL ngoài lô trong prompt và không gán yêu cầu mơ hồ cho URL duy nhất còn lại. Tạo BRAND_MISMATCH khi tổ chức tự xưng không khớp danh mục và đích được yêu cầu xác minh. Chỉ chấp nhận tín hiệu mạnh khi có lời yêu cầu cụ thể, đúng đích và luật đối chiếu đồng ý. Mơ hồ giữa nhiều link thì chỉ cảnh báo cấp tin hoặc AI_SUSPICION cho đích có liên quan. Không truyền điểm chung sang mọi URL.
- [ ] Chốt kết quả có sẵn sau tối đa 4500ms để chừa 500ms truyền nhận, hủy I/O hỗ trợ AbortSignal, đánh dấu nguồn thiếu kể cả lỗi danh mục và senderKnown=false. Không coi AI trả lỗi là mảng sạch. Lưu requestId bằng saveRequestMeta cho từng đích, UNKNOWN dùng mức YELLOW trong metadata SMS cũ, scenarioName lấy từ danh mục tin cậy. Kiểm tra mock lỗi từng nguồn và route /alert không gửi thật.
- [ ] Chạy npm.cmd run typecheck và npm.cmd test. Yêu cầu 0 lỗi mới, ghi riêng lỗi nền nếu có.
- [ ] Chạy lại `node --test backend/test/linkAnalysis.test.js` — PASS, 0 fail.
- [ ] Kiểm tra diff và commit riêng.

```powershell
git add -- backend/src/routes/deepAnalysis.js backend/src/services/aiService.js backend/src/services/scorer.js backend/src/services/linkAnalysis.js backend/test/linkAnalysis.test.js
git commit -m "feat: API đánh giá độc lập từng link Zalo"
```

## A · Trải nghiệm bằng dữ liệu giả


### Task A1 · Nhãn và popup

**Files**

- Create `extension/content/linkWarning.js`
- Test `backend/test/linkWarning.test.js`

**Interfaces**

- Consumes `LinkView = {domain:string, level:LinkDecision['level']|'PENDING', signals:string[], quotes:string[], missing:string[], waitMs:number, requestId?:string}`. Sử dụng vm và DOM giả theo backend/test/autowatchImages.test.js.
- Produces `window.linkWarning.badge(anchor:Element, view:LinkView, details:()=>void):void` và `window.linkWarning.show(view:LinkView, actions:{cancel:()=>void, proceed:()=>void, family:()=>void}):()=>void` trả hàm dọn popup.

- [ ] Viết test `linkWarning` với dữ liệu giả và các assertion sau.

```js
assert.equal(green.badges.length, 0)
assert.equal(yellow.continueButton.disabled, false)
for (const dialog of [red, unknown]) {
  dialog.advance(9999)
  assert.equal(dialog.continueButton.disabled, true)
  dialog.advance(1)
  assert.equal(dialog.continueButton.disabled, false)
  assert.equal(dialog.opens, 0)
}
pending.escape()
assert.equal(pending.cancelled, true)
assert.equal(pending.opens, 0)
assert.equal(unsafeQuote.querySelector("img"), null)
```

- [ ] Chạy `node --test backend/test/linkWarning.test.js` — FAIL vì chưa có nhãn và popup bảo vệ link.
- [ ] Tạo badge bằng textContent đặt cạnh link, không lồng nút trong anchor. Một nhãn mỗi URL hiển thị, xanh gỡ nhãn. Dùng chữ và biểu tượng. Nút nhãn gọi details, chặn lan truyền.
- [ ] Tạo dialog trong Shadow DOM, ưu tiên focus Hủy thao tác, giữ focus trong hộp, Esc/đóng gọi cancel, dọn timer và trả focus. PENDING chỉ cho hủy. Khi hiện RED/UNKNOWN tính lại thời gian bằng performance.now, chặn cả Enter và nhấn nhanh hai lần. YELLOW cho phép ngay.
- [ ] Dùng bản đồ tín hiệu sang câu tiếng Việt về nguyên nhân, hậu quả có thể xảy ra, lời khuyên và phần mở rộng bằng chứng. UNKNOWN nói rõ lý do, link rút gọn đề nghị xin URL đầy đủ. GOOGLE_HIT hiển thị “Advisory provided by Google” liên kết theo quy định Google trong đặc tả. Dùng ba nút đúng bản thiết kế, không đưa dữ liệu vào innerHTML.
- [ ] Chạy lại `node --test backend/test/linkWarning.test.js` — PASS, 0 fail.
- [ ] Kiểm tra diff và commit riêng.

```powershell
git add -- extension/content/linkWarning.js backend/test/linkWarning.test.js
git commit -m "feat: nhãn và popup bảo vệ link"
```

### Task A2 · Chi tiết và xác nhận SMS

**Files**

- Modify `extension/background.js`
- Modify `extension/sidepanel/panel.js`
- Modify `extension/sidepanel/panel.html`
- Modify `extension/content/linkWarning.js`
- Test `backend/test/linkFamily.test.js`

**Interfaces**

- Consumes A1 LinkView đã che, không kèm URL gốc. Message `{type:'LINK_PANEL', action:'details'|'family', view:LinkView}`.
- Produces `openLinkPanel(tabId:number, view:LinkView, action:'details'|'family'):Promise<void>` trong background và `consumeLinkView(view:LinkView, action:'details'|'family'):Promise<void>` trong panel.

- [ ] Viết test `linkFamily` với dữ liệu giả và các assertion sau.

```js
assert.equal(unknownPanel.level, "UNKNOWN")
assert.equal(details.smsCalls, 0)
assert.equal(cancelled.smsCalls, 0)
assert.equal(noRecipients.focusedId, "recipient-phones-input")
assert.deepEqual(confirmed.payload, {requestId: "r1", confirmed: true})
assert.equal(expired.smsCalls, 1) // không gửi lại sau lỗi hết hạn
assert.equal(offline.showsCallAdvice, true)
```

- [ ] Chạy `node --test backend/test/linkFamily.test.js` — FAIL vì chưa có hỏi người thân từ cảnh báo link.
- [ ] Gọi chrome.sidePanel.open trong thao tác người dùng. Kiểm tra sender.tab là Zalo, kiểm tra message, lưu tạm pendingLinkView theo tab trong storage.session. Panel đọc khi mở hoặc onChanged, tiêu thụ đúng một lần và xóa. Tránh bộ lọc saveAutowatchResult vốn chỉ nhận RED/YELLOW.
- [ ] Xuất `window.linkWarning.describe(view:LinkView):{headline:string,reasons:string[],advice:string[]}` từ linkWarning.js. Thêm UNKNOWN vào LEVEL_META, chuyển LinkView thành dữ liệu renderResult gồm lý do và lời khuyên giống A1. Dùng chung bản đồ hiển thị bằng cách tải linkWarning.js trong panel.html, bảo đảm không tự gắn listener Zalo khi nạp.
- [ ] Nhánh family chờ loadInitialRecipients, nếu trống focus thêm số, thiếu requestId hoặc offline thì hướng dẫn gọi trực tiếp. Dùng sendManualAlert và confirmAlert hiện có, chỉ gửi sau xác nhận, chặn gửi trùng và không tự gửi lại khi 404. Kiểm tra trạng thái SMS bằng mock.
- [ ] Chạy lại `node --test backend/test/linkFamily.test.js` — PASS, 0 fail.
- [ ] Kiểm tra diff và commit riêng.

```powershell
git add -- extension/sidepanel/panel.html extension/content/linkWarning.js extension/background.js extension/sidepanel/panel.js backend/test/linkFamily.test.js
git commit -m "feat: hỏi người thân từ cảnh báo link"
```

## C · Kết nối và kiểm chứng


### Task C1 · Ngữ cảnh và vòng đời phân tích

**Files**

- Modify `extension/content/zaloSelectors.js`
- Create `extension/content/linkContext.js`
- Modify `extension/content/zaloAutowatch.js`
- Modify `extension/background.js`
- Modify `extension/manifest.json`
- Test `backend/test/linkContext.test.js`

**Interfaces**

- Consumes B3 LinkInput, A1 badge, A2 LINK_PANEL. Nội bộ `Entry = {chat:string,sender:string|null,id:string,text:string,urls:string[]}`, không gửi id Zalo ra backend.
- Produces `window.linkContext.observe(entry:Entry):void`, `resolve(entry:Entry,url:string):Promise<LinkView>`, `reset():void` trên cùng đối tượng. Message `{type:'ANALYZE_LINKS', input:LinkInput}` trả JSON B3. `linkContext.entryFor(node:Element):Entry|null` ánh xạ phần tử tin nhận hoặc preview về Entry.

- [ ] Viết test `linkContext` với dữ liệu giả và các assertion sau.

```js
assert.deepEqual(first.before, ["2","3","4","5","6"])
assert.deepEqual(updated.after, ["7","8","9","10","11"])
assert.equal(callsAt1999ms, 1)
assert.equal(callsAt2000ms, 2)
assert.equal(callsAfterEarlyClick, 2) // kịch bản khác, flush trước 2s
assert.equal(otherSenderIncluded, false)
assert.equal(staleChat.badges.length, 0)
assert.equal(sevenLinks.decisions.length, 7)
assert.equal(unknownSender.before.length, 0)
```

- [ ] Chạy `node --test backend/test/linkContext.test.js` — FAIL vì chưa có ngữ cảnh cùng người gửi và phân tích link tự động.
- [ ] Quan sát mẫu DOM đã ẩn danh của chat riêng, nhóm, tin tự gửi và preview. Ghi selector thật vào zaloSelectors.js. Dùng ID ổn định thay tên hiển thị. Không suy đoán sender khi thiếu ID. Trích href thực của HTTP(S), giữ cả query và fragment cho khóa, phân biệt nhãn hiển thị với đích. Nếu preview không lộ đích thì UNKNOWN và không tự dựng URL.
- [ ] Trong zaloAutowatch.js đưa mọi tin nhận vào cửa sổ trước passesLocalFilter, hashText và bộ lọc trùng. Giữ quét ảnh cũ. Tin chứa link qua observe thay cho batch text. Ghim 5 tin trước và thu 5 tin sau cho từng mốc, loại trùng theo ID, chỉ giữ trong RAM của chat hiện tại. Không dùng kết quả hashText cho link. Hủy timer, dữ liệu và kết quả muộn theo chatEpoch khi reset, tắt hoặc DOM thay tin.
- [ ] Trong linkContext.js gửi ngay lần đầu, debounce 2000ms khi ngữ cảnh đổi, dừng sau tin thứ 5, resolve flush ngay và đợi phiên bản mới nhất. Tách mỗi lô tối đa 6 URL, ghép đúng URL. Kiểm tra lại href trước áp kết quả. Đảm bảo phản hồi thiếu, lỗi hoặc sai cấu trúc tạo UNKNOWN. Hiển thị nhãn từng URL và một dòng tổng nếu có RED. Không nạp chữ từ nhãn vào ngữ cảnh.
- [ ] Trong background.js chuyển yêu cầu hợp lệ từ tab Zalo đến API B3 với cấu hình auth đang dùng và timeout 5000ms. Không lưu hội thoại. Manifest nạp selectors, linkWarning, linkContext trước zaloAutowatch, giữ phạm vi và quyền. Chạy thêm node --test backend/test/autowatchImages.test.js, yêu cầu PASS.
- [ ] Chạy lại `node --test backend/test/linkContext.test.js` — PASS, 0 fail.
- [ ] Kiểm tra diff và commit riêng.

```powershell
git add -- extension/content/zaloSelectors.js extension/content/linkContext.js extension/content/zaloAutowatch.js extension/background.js extension/manifest.json backend/test/linkContext.test.js
git commit -m "feat: ngữ cảnh cùng người gửi và phân tích link tự động"
```

### Task C2 · Giữ thao tác và xác nhận truy cập

**Files**

- Create `extension/content/linkNavigation.js`
- Modify `extension/content/zaloAutowatch.js`
- Modify `extension/content/linkContext.js`
- Modify `extension/background.js`
- Modify `extension/manifest.json`
- Test `backend/test/linkNavigation.test.js`

**Interfaces**

- Consumes C1 resolve và A1 show, A2 LINK_PANEL. Dùng `linkContext.entryFor` lấy tin và đích từ sự kiện. Bổ sung `linkContext.onChange(fn:(entry:Entry,url:string,view:LinkView)=>void):()=>void` để báo cập nhật.
- Produces `window.linkNavigation.start():()=>void` trả hàm stop. Message `{type:'OPEN_ZALO_LINK',url:string,active:boolean}` chỉ dành cho mở tab mới.

- [ ] Viết test `linkNavigation` với dữ liệu giả và các assertion sau.

```js
assert.deepEqual(openCountByGesture, {click:1,preview:1,ctrlClick:1,middle:1,enter:1})
assert.equal(cancelThenGreen.opens, 0)
assert.equal(confirmedAtPlus299999.prompts, 0)
assert.equal(confirmedAtPlus300000.prompts, 1)
assert.equal(newEvidenceAtPlus1000.prompts, 1)
assert.equal(differentSender.prompts, 1)
assert.equal(changedHref.opens, 0)
assert.equal(disabled.prevented, false)
assert.equal(family.opens, 0)
```

- [ ] Chạy `node --test backend/test/linkNavigation.test.js` — FAIL vì chưa có giữ thao tác mở link đến khi có quyết định.
- [ ] Nạp linkNavigation trước zaloAutowatch, gắn listener capture chỉ khi bật, dọn khi tắt. Xử lý click, ctrl/meta, auxclick nút giữa, Enter và preview. Giữ thao tác đồng bộ trước await. Khử sự kiện kép. Giữ đích và cách mở ban đầu. Chỉ dùng sự kiện người dùng trên link tin nhận, bỏ qua UI extension.
- [ ] Hiện PENDING có nút hủy. Kiểm tra lại chat, node, href và phiên bản trước khi mở. GREEN chỉ tự đi tiếp cho yêu cầu còn hiệu lực. Hủy, đóng, hỏi người thân, đổi chat hoặc tắt AutoWatch vô hiệu hóa yêu cầu kể cả phản hồi muộn. Thay popup nếu có bằng chứng tăng rủi ro. Không tự click lại phần tử.
- [ ] Giữ xác nhận trong Map theo bộ chat, sender và URL đầy đủ, hạn 300000ms từ lúc bấm tiếp tục, không gia hạn khi tái sử dụng. Thiếu sender không ghi nhớ. Khi có ngữ cảnh đang chờ phải resolve trước. So tập tín hiệu, trích dẫn và mức rủi ro với bản đã duyệt. Bằng chứng nguy hiểm mới hủy ghi nhớ dù vẫn RED.
- [ ] Trong background chỉ nhận OPEN_ZALO_LINK từ tab Zalo và URL HTTP(S) hợp lệ. Dùng chrome.tabs.create cho tab mới, tôn trọng mở nền, không thêm quyền. Điều hướng cùng tab bằng location.assign khi phù hợp. Kiểm tra trên Chrome để phát hiện trường hợp Zalo xử lý sớm.
- [ ] Chạy lại `node --test backend/test/linkNavigation.test.js` — PASS, 0 fail.
- [ ] Kiểm tra diff và commit riêng.

```powershell
git add -- extension/content/linkNavigation.js extension/content/zaloAutowatch.js extension/content/linkContext.js extension/background.js extension/manifest.json backend/test/linkNavigation.test.js
git commit -m "feat: giữ thao tác mở link đến khi có quyết định"
```

### Task C3 · Kiểm thử xuyên suốt và đo kết quả

**Files**

- Create `tests/zaloLinks.html`
- Create `backend/test/fixtures/zaloLinks.json`
- Create `docs/zalo-link-validation.md`
- Test `backend/test/zaloLinkFlow.test.js`

**Interfaces**

- Consumes B1–C2 qua harness vm, node:test và mẫu DOM vô hại. Fixture JSON `{id:string,group:string,input:LinkInput,expected:string[],truth:('malicious'|'benign'|'unknown')[]}` cho từng tình huống, có mock phản hồi riêng theo id.
- Produces báo cáo trong docs/zalo-link-validation.md, tách test hồi quy giả lập với đánh giá mô hình và kiểm thử Chrome.

- [ ] Viết test `zaloLinkFlow` với dữ liệu giả và các assertion sau.

```js
assert.equal(cases.length, 200)
assert.equal(new Set(cases.map(c => c.id)).size, 200)
assert.deepEqual(actualLevels, scenario.expected)
assert.equal(openedBeforeConfirmation, 0)
assert.equal(realSmsCalls, 0)
```

- [ ] Chạy `node --test backend/test/zaloLinkFlow.test.js` — FAIL vì chưa có hồi quy bảo vệ đường link Zalo.
- [ ] Soạn dữ liệu giả lập và nhãn độc lập trước hiệu chỉnh. 40 hợp lệ, 30 dễ báo nhầm, 20 ngân hàng, 15 cơ quan, 10 giao hàng, 10 nhận thưởng, 15 lạm dụng nền tảng, 15 rút gọn, 20 chia tin, 10 nhiều URL, 15 lỗi. Test dùng mock nguồn, không mock quyết định. Fixture HTML chỉ để dựng DOM trong harness, manifest không chạy trên file cục bộ.
- [ ] Chạy npm.cmd test và npm.cmd run typecheck từ gốc, ghi số pass/fail. Kiểm tra lại quét thủ công, gửi SMS giả, ảnh, QR, đổi chat và tắt AutoWatch. Ghi kết quả thực tế, phần chưa chạy để riêng.
- [ ] Kiểm thử thủ công bằng Chrome và tài khoản thử Zalo với link vô hại nếu có phiên được phép. Đối chiếu từng thao tác C2, đồng hồ 10 giây, focus, nhãn dài, thông báo khi API ngắt và khôi phục. Không gửi SMS thật. Không kết luận thành công trên Zalo chỉ dựa vào DOM giả.
- [ ] Chỉ tính precision, recall, F1, đỏ nhầm trên URL có nhãn thật rõ, RED là dự báo dương. Báo riêng số UNKNOWN, YELLOW và lỗi dịch vụ, P95 tính đến quyết định đầu tiên, không cộng 10 giây. Tách kết quả mock và đo thật, nêu cỡ mẫu, số lần mở sớm và giới hạn. Không công bố độ chính xác AI từ mock.
- [ ] Chạy lại `node --test backend/test/zaloLinkFlow.test.js` — PASS, 0 fail.
- [ ] Kiểm tra diff và commit riêng.

```powershell
git add -- tests/zaloLinks.html backend/test/fixtures/zaloLinks.json docs/zalo-link-validation.md backend/test/zaloLinkFlow.test.js
git commit -m "test: hồi quy bảo vệ đường link Zalo"
```

# 09 — Phân chia công việc Backend & Frontend (FlowGuard Finance)

> **Nguồn gốc:** Tổng hợp từ [00-master_reference_1.md](00-master_reference_1.md) (v1.0 · 2026-12-11) và bộ tài liệu `01`–`08`.  
> **Đối tượng:** 01 Backend Developer (**BE**) và 01 Frontend Developer (**FE**).  
> **Lưu ý phạm vi:** P2S / Security Lab (`G8`) là luồng nghiên cứu độc lập của Security Lead, **không** phải dependency hay cổng nghiệm thu của 2 thành viên BE & FE.

---

## 1. Nguyên tắc phối hợp & Quy ước kỹ thuật chung

Trước khi bắt tay vào từng Gate, cả **BE** và **FE** cần thống nhất 6 quy tắc cốt lõi từ `00-master_reference_1.md`:

1. **Tích hợp thật, không tự chế mock nhà cung cấp:** Dùng **SePay Sandbox chính thức** khi phát triển; chỉ dùng Production API cho các capability đã xác minh hợp lệ trên tài khoản cá nhân của nhóm (`00` §0.5, §0.10). Tính năng chưa có quyền truy cập (ví dụ: *Chi hộ / Payout tổng quát*, *OAuth2*, *SoundBox*) phải đánh dấu **Unavailable / Blocked** thay vì giả lập thành công.
2. **Tách biệt tuyệt đối Live và Sandbox:** Mọi tài nguyên gắn bộ ba bất biến `(workspace_id, environment, connection_id)`. Không bao giờ gộp số dư Live và Sandbox, không tự động fallback từ Live lỗi sang Sandbox (`00` §0.12). UI phải hiển thị rõ đang ở chế độ `SANDBOX` hay `LIVE`.
3. **Định dạng tiền tệ & thời gian:** Tiền VND lưu `BIGINT` (số nguyên đồng), API giao tiếp bằng chuỗi số thập phân (`"250000"`), cấm số thực `float`. Nội bộ lưu UTC; chuỗi ngày giờ từ webhook ngân hàng chuẩn hóa theo giờ Việt Nam (`00` §0.14).
4. **Phân tách 5 khái niệm tài chính:** `Sales order` (đơn hàng) ≠ `Payment intent` (lượt thu) ≠ `Provider observation` (giao dịch/IPN từ SePay) ≠ `Allocation` (đối soát/khớp tiền) ≠ `Journal entry` (bút toán kế toán). Không gộp chung thành 1 trạng thái; không ghi nhận đúp khi nhận cả Gateway IPN lẫn Bank transaction (`00` §0.14).
5. **Thứ tự đọc tài liệu theo vai trò (`00` §0.7, §0.19):**
   - **Cả hai cùng đọc:** `00` (tổng quan), `04` (API endpoints & wire contracts), `06` (enum, DTO, mã lỗi).
   - **BE đọc sâu:** `01` (ER & Prisma), `02` (State machines), `03` (Business rules & phân quyền), `08` (Main flows & delivery gates).
   - **FE đọc sâu:** `05` (Use cases & acceptance criteria), `07` (Scenario paths, màn hình & luồng ngoại lệ).
6. **Bảo mật thông tin nhạy cảm:** Không paste API token, merchant secret, webhook secret hay raw bank payload thật vào Git hoặc khung chat AI.

---

## 2. Phân chia công việc tổng quan (2 người)

| Nhóm công việc | Backend Developer (BE) | Frontend Developer (FE) |
| :--- | :--- | :--- |
| **Nền tảng (Foundation)** | PostgreSQL + Prisma schema (`01`), Auth/RBAC & cô lập workspace (`00` §0.9), `BIGINT` serializer, Outbox/BullMQ, OpenAPI 3 | Design system, App Shell, Auth UI, điều hướng Workspace, hiển thị chế độ Live/Sandbox, Typed API client sinh từ OpenAPI |
| **Bán hàng & Thu tiền** | Modules Catalog/Customer/Sales/Checkout, Adapters (`BankingV2Adapter`, `GatewayAdapter`), xác thực Webhook/IPN, ghi nhận đối soát & kế toán 1 lần | Quản lý khách hàng/sản phẩm, tạo & phát hành Sales Order, trang Checkout công khai (`CUSTOMER`), QR/VA/Hosted checkout & theo dõi tiến độ thanh toán |
| **Ngân hàng & Đối soát** | Đồng bộ tài khoản & biến động giao dịch (`BankHubAdapter` / `BankingV2`), quy tắc khớp lệnh tự động & hàng đợi ngoại lệ (`Allocation`), xử lý lặp webhook | Danh sách tài khoản/VA, Transaction Explorer, màn hình hàng đợi đối soát (Match Queue), thao tác khớp/gỡ khớp có lý do |
| **Nghiệp vụ tài chính mở rộng** | Hoàn tiền (`RefundAdapter`), quy trình duyệt tách bạch nhiệm vụ (`APPROVER` ≠ người tạo), hóa đơn nhà cung cấp (`Suppliers/Bills`), hóa đơn điện tử (`InvoiceAdapter`) | Form đề xuất hoàn tiền / chi nhà cung cấp, Approval Inbox (duyệt/từ chối), màn hình phát hành/tải/điều chỉnh eInvoice |
| **Chất lượng & Phát hành** | Unit/Integration/Supertest E2E, chứng chỉ kiểm thử Sandbox (`provider_capabilities`), khôi phục vận hành | UI/E2E tests (Playwright), accessibility, đầy đủ trạng thái `loading / empty / error / expired / pending-unknown / stale / sandbox` |

---

## 3. Kế hoạch triển khai chi tiết theo từng Gate (G0 → G7)

### Gate G0 — Kiểm tra quyền truy cập & Năng lực SePay (`Provider Access`)
> **Mục tiêu:** Biết chính xác tài khoản nhóm đang dùng được API nào của SePay trên Production và Sandbox trước khi viết code tích hợp.

| Vai trò | Đầu việc chi tiết | Tài liệu nội bộ & Nguồn SePay |
| :--- | :--- | :--- |
| **BE (Chủ trì) + FE (Phối hợp)** | - Đăng nhập SePay Dashboard / Sandbox để kiểm tra quyền thực tế cho từng nhóm: Banking API v2, Order VA theo ngân hàng (Sacombank / BIDV / VCB / VietinBank), Payment Gateway, Bank Hub Sandbox, eInvoice Sandbox.<br>- Tạo bảng/bản ghi `provider_capabilities` lưu kết quả xác minh (account type, bank, feature set, thời điểm verify).<br>- Đánh dấu rõ các tính năng **BLOCKED** (ví dụ: Chi hộ tổng quát, OAuth2, SoundBox nếu chưa được cấp quyền).<br>- Thiết lập biến môi trường tách riêng cho `SANDBOX` và `LIVE` (chỉ giữ reference trong DB `provider_connections`). | - Nội bộ: `00` §0.10, §0.12; `08` §8.2<br>- SePay: **S03** (Test mode), **S04** (API token), **S06** (Khác biệt ngân hàng), **S12** (Bank Hub sandbox) |

---

### Gate G1 — Nền tảng hệ thống (`Foundation`)
> **Mục tiêu:** Nhân viên đăng nhập được, tạo workspace, phân quyền đúng vai trò và đồng bộ OpenAPI contract giữa BE & FE.

| Vai trò | Đầu việc chi tiết | Tài liệu nội bộ & Nguồn SePay |
| :--- | :--- | :--- |
| **Backend (BE)** | - Khởi tạo schema PostgreSQL + Prisma theo `01-er-plan.md` (Workspace, Member, Role, `provider_connections`, `provider_capabilities`, `outbox_events`, `audit_logs`).<br>- Implement Auth + Guard phân quyền (`OWNER`, `CASHIER`, `FINANCE`, `APPROVER`, `AUDITOR`, `CUSTOMER`, `SYSTEM`) với kiểm tra `workspace_id` tại DB.<br>- Cấu hình serializer số nguyên VND (`BIGINT` → decimal string), Swagger/OpenAPI 3 (`/api-json`), Redis/BullMQ queue.<br>- Xuất OpenAPI JSON chuẩn để FE generate typed client. | - Nội bộ: `00` §§0.9, 0.13; `01`; `04`; `06`; `05` (UC001–005); `08` (MF-01) |
| **Frontend (FE)** | - Thiết lập React/Vite + TypeScript + TanStack Query + Design System.<br>- Xây dựng màn hình Sign In / Register, Onboarding tạo Workspace, quản lý thành viên & phân quyền (`OWNER`).<br>- Xây dựng trang **Integrations / Capability Status** hiển thị trạng thái kết nối SePay (`SANDBOX` / `LIVE` / `BLOCKED`).<br>- Generate typed API client từ OpenAPI của BE; thiết lập layout & banner phân biệt rõ môi trường Sandbox vs Live. | - Nội bộ: `00` §0.15; `04`; `06`; `07` (màn hình onboarding, workspace, integrations) |

---

### Gate G2 — Luồng thu tiền cốt lõi: QR / Order VA & Đối soát tự động (`Core Collect`)
> **Mục tiêu:** Hoàn thành 1 lát cắt dọc từ tạo đơn hàng → tạo QR / Order VA qua SePay → nhận Webhook xác thực chữ ký → hạch toán & đối soát đúng 1 lần.

| Vai trò | Đầu việc chi tiết | Tài liệu nội bộ & Nguồn SePay |
| :--- | :--- | :--- |
| **Backend (BE)** | - Implement Catalog, Customers, Sales Orders (`01` §1.3, `03` §3.2).<br>- Implement `BankingV2Adapter`: tạo mã VietQR chuyển khoản trực tiếp (**S02**, **S03**) và tạo/hủy Order VA cho ngân hàng hỗ trợ (**S05**, chú ý quy tắc riêng của Sacombank/BIDV/VCB tại `00` §0.11).<br>- Implement Webhook Receiver (`/webhooks/sepay`): xác thực HMAC / API Key (**S01**), chống trùng bằng DB unique constraint (không dùng in-memory), xử lý ngoài transaction rồi cập nhật trạng thái Payment Intent + Bank Clearing + Journal Entry (`Dr Bank Clearing / Cr AR`) đúng 1 lần.<br>- Viết cơ chế xử lý ngoại lệ: chuyển thiếu, chuyển thừa, chuyển trễ / đơn hết hạn (`Unapplied Receipts`). | - Nội bộ: `02` §2.3; `03` §§3.2–3.4; `04` §4.4; `05` (UC010–024); `08` (MF-02–07)<br>- SePay: **S01**, **S02**, **S03**, **S04**, **S05**, **S06** |
| **Frontend (FE)** | - Xây dựng màn hình Customers, Catalog, Sales Order Editor & Order Detail.<br>- Xây dựng trang tạo Payment Request & **Customer Checkout** công khai (`/checkout/:token`) hiển thị QR / thông tin VA, số tiền chính xác, nội dung chuyển khoản, bộ đếm ngược hết hạn (`expired` state) và polling/SSE cập nhật trạng thái.<br>- Hiển thị đầy đủ trạng thái: `pending`, `paid`, `expired`, `pending_unknown`, `overpaid / underpaid` (không hiện toast "thành công" chung chung cho tác vụ bất đồng bộ). | - Nội bộ: `05` (UC010–024); `06` (enums/error codes); `07` (customer checkout & order screens) |

---

### Gate G3 — Cổng thanh toán Hosted Checkout (`Payment Gateway`)
> **Mục tiêu:** Hỗ trợ thanh toán qua trang SePay Hosted Checkout (`sepay-pg-node` / Gateway v1) trên Sandbox (và Live khi merchant được duyệt).

| Vai trò | Đầu việc chi tiết | Tài liệu nội bộ & Nguồn SePay |
| :--- | :--- | :--- |
| **Backend (BE)** | - Implement `GatewayAdapter` dùng `sepay-pg-node` (**S08**) hoặc REST/form ký số trực tiếp (**S09**).<br>- **Lưu ý kỹ thuật bắt buộc (`00` §0.12):** `src/client.ts` của `sepay-pg-node` dùng biến `static baseApiUrl` và `static baseCheckoutUrl` dùng chung toàn process. **Tuyệt đối không khởi tạo cả Live và Sandbox SDK trong cùng 1 process**; tách worker theo môi trường hoặc dùng HTTP adapter tách instance.<br>- Không chế enum `CARD` nếu SDK `src/types.ts` chỉ khai báo `BANK_TRANSFER` & `NAPAS_BANK_TRANSFER` — đối chiếu trực tiếp hợp đồng form checkout mới nhất (**S09**).<br>- Implement IPN handler + đối chiếu API `retrieve` đơn hàng (**S08**, **S09**), hỗ trợ `cancel` / `voidTransaction` đúng trạng thái hợp lệ (không nhầm `void` với hoàn tiền tổng quát). | - Nội bộ: `00` §§0.10, 0.12; `04` §4.4; `05` (UC016–024); `08` (MF-06–07)<br>- SePay: **S07**, **S08**, **S09** |
| **Frontend (FE)** | - Tích hợp nút mở SePay Hosted Checkout (HTML POST form / redirect) từ màn hình Checkout.<br>- Xây dựng màn hình return URL (`/checkout/result`): luôn gọi API backend kiểm tra trạng thái thực tế sau khi redirect về (**không** coi redirect thành công là đã thanh toán).<br>- Hỗ trợ thao tác hủy/void phiên thanh toán đang chờ theo quyền và trạng thái hợp lệ. | - Nội bộ: `00` §0.3(C); `05` (UC020–024); `07` |

---

### Gate G4 — Kết nối ngân hàng & Đồng bộ giao dịch (`Bank Hub`)
> **Mục tiêu:** Cho phép liên kết tài khoản qua Hosted Link của Bank Hub, đồng bộ lịch sử biến động số dư và mô phỏng giao dịch trên Bank Hub Sandbox.

| Vai trò | Đầu việc chi tiết | Tài liệu nội bộ & Nguồn SePay |
| :--- | :--- | :--- |
| **Backend (BE)** | - Implement `BankHubAdapter`: lấy Bearer token từ Basic `client_id/secret` (`/token`), tạo Link Token (**S12**), xử lý unlink/reactivate tài khoản, đồng bộ danh sách tài khoản & giao dịch (**S11**).<br>- Implement Bank Hub Webhook Receiver (**S14**) để nhận biến động số dư và cập nhật bảng giao dịch ngân hàng.<br>- Tích hợp `OfficialSandboxTools` gọi `/v1/transaction/create` (**S15**, chỉ bật ở môi trường `SANDBOX`, chỉ dành cho operator) để giả lập tiền vào/tiền ra phục vụ test đối soát.<br>- Đảm bảo nếu thiếu partner credentials thì module tự khóa (fail-closed), không trả thành công giả. | - Nội bộ: `00` §§0.10, 0.12, 0.13; `02` §§2.4–2.5; `03` §3.5; `05` (UC025–031); `08` (MF-08–11)<br>- SePay: **S11**, **S12**, **S13**, **S14**, **S15** |
| **Frontend (FE)** | - Tích hợp SePay Bank Hub Browser SDK (**S13**) để người dùng thực hiện link/unlink/reactivate tài khoản ngân hàng.<br>- Xây dựng màn hình **Bank Accounts & VA List** và **Transaction Explorer** (lọc theo môi trường, tài khoản, thời gian, trạng thái khớp lệnh, hiển thị độ mới dữ liệu *data freshness*).<br>- Ở chế độ `SANDBOX`, xây dựng panel **Outbound/Incoming Simulator** gọi API giả lập giao dịch của BE (gắn nhãn `SIMULATED - SANDBOX ONLY` rõ ràng). | - Nội bộ: `00` §0.15; `05` (UC025–031); `07`<br>- SePay: **S13** (Bank Hub browser SDK) |

---

### Gate G5 — Nghiệp vụ tài chính: Đối soát thủ công, Hoàn tiền, Nhà cung cấp & Hóa đơn điện tử
> **Mục tiêu:** Đầy đủ vòng đời tài chính sau thu tiền: xử lý ngoại lệ đối soát, duyệt tách bạch nhiệm vụ, hoàn tiền hợp lệ, hóa đơn nhà cung cấp và eInvoice Sandbox.

| Vai trò | Đầu việc chi tiết | Tài liệu nội bộ & Nguồn SePay |
| :--- | :--- | :--- |
| **Backend (BE)** | - **Reconciliation:** API cho phép nhân viên `FINANCE` khớp thủ công hoặc đảo ngược phân bổ (`Unapplied Receipts` ↔ `Sales Order`) có lưu lịch sử bất biến (`02` §2.5, `03` §3.4).<br>- **Refunds & Approvals:** Implement luồng đề xuất hoàn tiền & phê duyệt tách bạch nhiệm vụ (`APPROVER` không thể tự duyệt đề xuất của mình; sửa request làm mất hiệu lực duyệt cũ). Implement `RefundAdapter` gọi Banking v2 Refund API (**S10**, có chống trùng & đối soát) **cùng môi trường** với giao dịch gốc (không dùng sandbox refund cho giao dịch live).<br>- **Suppliers & Bills:** Quản lý nhà cung cấp, hóa đơn phải trả, đề xuất chi & duyệt, đối chiếu với giao dịch chi quan sát được (lưu ý: *Chi hộ tổng quát* giữ trạng thái **BLOCKED**).<br>- **eInvoice:** Implement `InvoiceAdapter` kết nối eInvoice API v1 (**S16**): tạo nháp, phát hành, tra cứu trạng thái, tải file hóa đơn, điều chỉnh/thay thế hóa đơn. | - Nội bộ: `01` §§1.4–1.5; `02` §§2.5–2.7; `03` §§3.4, 3.6; `05` (UC032–051); `08` (MF-12–17)<br>- SePay: **S10**, **S16** |
| **Frontend (FE)** | - **Match Queue (Hàng đợi đối soát):** Giao diện xem giao dịch chưa khớp / lệch tiền, chọn đơn hàng để khớp hoặc ghi nhận hoàn trả/ngoại lệ.<br>- **Approval Inbox & Forms:** Form tạo yêu cầu hoàn tiền (chỉ mở với giao dịch đủ điều kiện), form ghi nhận Supplier Bill & đề xuất thanh toán; hộp thư duyệt (`APPROVER`) hiển thị đầy đủ chứng từ & nút Approve/Reject.<br>- **Electronic Invoices:** Giao diện chuẩn bị hóa đơn từ Sales Order, gửi phát hành qua eInvoice Sandbox, theo dõi trạng thái, tải PDF/XML và thực hiện điều chỉnh/thay thế. | - Nội bộ: `00` §0.15; `05` (UC032–051); `07` |

---

### Gate G6 & G7 — Báo cáo, Kiểm toán, QA & Live Smoke Test
> **Mục tiêu:** Hoàn thiện báo cáo dòng tiền, nhật ký kế toán, kiểm thử E2E toàn hệ thống và chạy thử 1 giao dịch Live nhỏ trên tài khoản chính chủ của nhóm.

| Vai trò | Đầu việc chi tiết | Tài liệu nội bộ & Nguồn SePay |
| :--- | :--- | :--- |
| **Backend (BE)** | - API báo cáo dòng tiền, công nợ phải thu/phải trả, sổ cái (`Journal Drilldown`), và nhật ký kiểm toán (`Audit History` đã redact dữ liệu nhạy cảm).<br>- Bộ test Integration + Supertest E2E cho toàn bộ Main Flows `08`, kiểm thử lặp webhook/IPN và chứng chỉ vận hành Sandbox.<br>- Hỗ trợ Gate G7: chạy smoke test Live với tài khoản được `OWNER` phê duyệt, xác minh webhook + hạch toán + UX khóa nút refund nếu tài khoản không hỗ trợ live refund. | - Nội bộ: `01` §§1.4, 1.6; `03` §3.7; `05` (UC052–055); `08` (MF-18–19, §§8.7–8.8)<br>- SePay: **S01**, **S04**, **S19** (CLI/MCP hỗ trợ dev đọc log/test sandbox) |
| **Frontend (FE)** | - Màn hình Dashboard & Reports (phân biệt số tiền đã xác nhận vs đang chờ, hiển thị thời điểm đồng bộ gần nhất và badge `LIVE` / `SANDBOX`).<br>- Màn hình Journal Drilldown & Audit Logs cho `AUDITOR` / `OWNER` (chỉ đọc).<br>- Bộ test UI E2E bằng **Playwright**, kiểm tra accessibility, responsive, và toàn bộ edge states (`loading`, `empty`, `error`, `expired`, `permission denied`, `sandbox`). | - Nội bộ: `00` §0.15; `05` (UC052–055); `07`; `08` §§8.7–8.8 |

---

## 4. Bảng tra cứu nguồn tài liệu chi tiết SePay (từ `docs/00` §0.12 & §0.20)

| Mã | Nhóm tính năng | Base URL (Prod / Sandbox) & Auth | Link tài liệu SePay chi tiết | Phụ trách chính |
| :--- | :--- | :--- | :--- | :--- |
| **S01** | Bank Webhook & Xác thực | Server nhận POST từ SePay; HMAC / API Key | - [Bank webhook integration](https://developer.sepay.vn/en/sepay-webhooks/tich-hop-webhook)<br>- [Authentication](https://developer.sepay.vn/en/sepay-webhooks/xac-thuc)<br>- [Security](https://developer.sepay.vn/en/sepay-webhooks/bao-mat) | **BE** |
| **S02** | Tạo mã VietQR | Utility tạo URL/QR chuyển khoản | - [QR utility](https://developer.sepay.vn/en/tien-ich-khac/tao-qr-code) | **BE** (sinh dữ liệu) + **FE** (hiển thị) |
| **S03** | Test Mode & Sandbox VietQR | Sandbox / Test Mode | - [Test mode](https://developer.sepay.vn/en/tien-ich-khac/test-mode)<br>- [Limits](https://developer.sepay.vn/vi/tien-ich-khac/test-mode/han-muc)<br>- [Sandbox QR simulator](https://developer.sepay.vn/en/tien-ich-khac/test-mode/mo-phong-tao-ma-vietqr) | **BE + FE** |
| **S04** | Banking API v2 (Giao dịch & Token) | Prod: `https://userapi.sepay.vn/v2`<br>Sandbox: `https://userapi-sandbox.sepay.vn/v2`<br>Auth: `Bearer <token>` | - [Banking API v2](https://developer.sepay.vn/en/sepay-api/v2/gioi-thieu)<br>- [Migration from v1](https://developer.sepay.vn/en/sepay-api/v2/nang-cap-tu-v1)<br>- [Transaction list](https://developer.sepay.vn/en/sepay-api/v2/giao-dich/danh-sach)<br>- [API token](https://developer.sepay.vn/en/sepay-api/v2/tao-api-token) | **BE** |
| **S05** | Order VA (Tài khoản ảo theo đơn) | Banking API v2 (`Bearer <token>`) | - [Order VA quickstart](https://developer.sepay.vn/vi/sepay-api/v2/don-hang/bat-dau-nhanh)<br>- [Create order](https://developer.sepay.vn/en/sepay-api/v2/don-hang/tao-don-hang)<br>- [Additional VA](https://developer.sepay.vn/en/sepay-api/v2/don-hang/tao-va)<br>- [Cancel order](https://developer.sepay.vn/en/sepay-api/v2/don-hang/huy-don-hang)<br>- [Cancel VA](https://developer.sepay.vn/en/sepay-api/v2/don-hang/huy-va) | **BE** |
| **S06** | Danh sách VA & Khác biệt ngân hàng | Banking API v2 + Dashboard | - [VA list](https://developer.sepay.vn/en/sepay-api/v2/tai-khoan-ao/danh-sach)<br>- [Bank feature differences](https://developer.sepay.vn/vi/sepay-webhooks/tai-khoan-ngan-hang) | **BE** |
| **S07** | Payment Gateway (Tổng quan & Sandbox) | Prod: `https://pgapi.sepay.vn/v1`<br>Sandbox: `https://pgapi-sandbox.sepay.vn/v1` | - [Gateway overview](https://developer.sepay.vn/en/cong-thanh-toan/gioi-thieu)<br>- [Quickstart](https://developer.sepay.vn/en/cong-thanh-toan/bat-dau)<br>- [Sandbox](https://developer.sepay.vn/vi/cong-thanh-toan/sandbox) | **BE + FE** |
| **S08** | Node.js SDK (`sepay-pg-node`) | Merchant ID + Secret (Basic). **Cảnh báo:** `static baseApiUrl` dùng chung process! | - [Node SDK docs](https://developer.sepay.vn/en/cong-thanh-toan/sdk/nodejs)<br>- [client.ts](https://github.com/sepayvn/sepay-pg-node/blob/main/src/client.ts)<br>- [checkout.ts](https://github.com/sepayvn/sepay-pg-node/blob/main/src/checkout.ts)<br>- [order.ts](https://github.com/sepayvn/sepay-pg-node/blob/main/src/order.ts)<br>- [api-resource.ts](https://github.com/sepayvn/sepay-pg-node/blob/main/src/api-resource.ts)<br>- [types.ts](https://github.com/sepayvn/sepay-pg-node/blob/main/src/types.ts) | **BE** |
| **S09** | Gateway API, IPN & Form Checkout | Prod: `https://pay.sepay.vn/v1/checkout/init`<br>Sandbox: `https://pay-sandbox.sepay.vn/v1/checkout/init` | - [Gateway API](https://developer.sepay.vn/en/cong-thanh-toan/API/tong-quan)<br>- [IPN](https://developer.sepay.vn/en/cong-thanh-toan/IPN)<br>- [Checkout form fields](https://developer.sepay.vn/vi/cong-thanh-toan/API/don-hang/form-thanh-toan) | **BE** (ký form & IPN) + **FE** (redirect/POST form) |
| **S10** | Hoàn tiền (Banking v2 Refund) | Banking API v2 (Sandbox; Prod giới hạn VietinBank enterprise) | - [Refund overview](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien)<br>- [By order](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien/hoan-tien-don-hang)<br>- [By transaction](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien/hoan-tien-giao-dich)<br>- [Detail](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien/chi-tiet)<br>- [Idempotency & reconciliation](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien/chong-trung-va-doi-soat) | **BE** |
| **S11** | Bank Hub Overview & REST API | Prod: `https://bankhub-api.sepay.vn/v1`<br>Sandbox: `https://bankhub-api-sandbox.sepay.vn/v1` | - [Bank Hub overview](https://developer.sepay.vn/en/bankhub/tong-quan)<br>- [Bank Hub API](https://developer.sepay.vn/en/bankhub/api/tong-quan-api) | **BE** |
| **S12** | Bank Hub Sandbox & Link Token | Basic client ID/secret → `/token` Bearer | - [Bank Hub sandbox](https://developer.sepay.vn/en/bankhub/thong-tin-sandbox)<br>- [Link Token](https://developer.sepay.vn/en/bankhub/api/link-token/tao-link-token) | **BE** |
| **S13** | Bank Hub Browser SDK | Browser Hosted Link | - [Bank Hub browser SDK](https://developer.sepay.vn/en/bankhub/sdk) | **FE** |
| **S14** | Bank Hub Events & Webhook | Webhook / Balance IPN | - [Webhook event](https://developer.sepay.vn/en/bankhub/webhook-event)<br>- [Balance IPN](https://developer.sepay.vn/en/bankhub/thong-bao-bien-dong-so-du)<br>- [Update webhook](https://developer.sepay.vn/vi/bankhub/api/api-webhook/cap-nhat-webhook) | **BE** |
| **S15** | Bank Hub Sandbox Simulator | Sandbox Only (`/v1/transaction/create`) | - [Transaction simulator](https://developer.sepay.vn/en/bankhub/api/api-giao-dich/gia-lap-giao-dich) | **BE** (API) + **FE** (UI Sandbox) |
| **S16** | Hóa đơn điện tử (eInvoice API v1) | Prod: `https://einvoice-api.sepay.vn/v1`<br>Sandbox: `https://einvoice-api-sandbox.sepay.vn/v1` | - [eInvoice overview](https://developer.sepay.vn/en/einvoice-api/v1/tong-quan)<br>- [Quickstart](https://developer.sepay.vn/en/einvoice-api/v1/bat-dau-nhanh)<br>- [Adjust](https://developer.sepay.vn/en/einvoice-api/v1/xuat-hoa-don-dieu-chinh)<br>- [Replace](https://developer.sepay.vn/en/einvoice-api/v1/xuat-hoa-don-thay-the) | **BE** + **FE** |
| **S17** | SePay OAuth2 *(Tùy chọn, Blocked)* | Prod: `https://my.sepay.vn` (chưa có sandbox tương đương) | - [OAuth2 overview](https://developer.sepay.vn/en/sepay-oauth2/tong-quan)<br>- [Quickstart](https://developer.sepay.vn/en/sepay-oauth2/bat-dau-nhanh) | **BE + FE** *(sau khi được duyệt app)* |
| **S18** | SoundBox *(Tùy chọn, Blocked)* | Speaker API (cần thiết bị & partner access) | - [SoundBox overview](https://developer.sepay.vn/en/speaker-api/tong-quan) | **BE** *(khi có thiết bị)* |
| **S19** | SePay CLI, MCP & Changelog | Công cụ hỗ trợ dev / sandbox | - [SePay CLI](https://developer.sepay.vn/en/agents/cli)<br>- [Command list](https://developer.sepay.vn/en/agents/cli/danh-sach-lenh)<br>- [MCP](https://developer.sepay.vn/en/agents/mcp)<br>- [Changelog](https://developer.sepay.vn/en/changelog) | **BE + FE** *(dev tool)* |

---

## 5. Checklist ngày đầu tiên (First-Day Checklist)

1. **Cả BE & FE:** Đọc `00-master_reference_1.md` và `08` §8.2, chốt phạm vi workspace, các vai trò người dùng và kiểm tra quyền truy cập SePay Sandbox/Live thực tế (**Gate G0**).
2. **BE:** Đọc kỹ `01-er-plan.md`, `02-state-machines.md`, `03-business-rules.md`; dựng DB schema + Auth + OpenAPI baseline.
3. **FE:** Đọc kỹ `05-use-cases.md`, `07-scenario-paths.md`; dựng shell, auth flow, và chuẩn bị typed client từ OpenAPI.
4. **Cả hai cùng rà soát:** `04-endpoints.md` và `06-enum-domains.md` để khóa DTO, enum và mã lỗi trước khi code từng lát cắt dọc (vertical slice).
5. **Quy tắc mỗi PR:** Đính kèm test tương ứng (BE: unit/Supertest; FE: UI/Playwright) và đối chiếu đúng Use Case (`UC`) / Main Flow (`MF`) trong tài liệu.

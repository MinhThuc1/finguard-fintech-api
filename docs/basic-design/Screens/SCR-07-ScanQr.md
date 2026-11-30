# SCR-07: Web Scan-to-Pay QR

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: [ApiContracts.md §2.4](../ApiContracts.md#24-p2p-transfers-module-srctransfers--schema-ready--new-be-proposed)
> **SRS Traceability**: `UC-09`, `UC-12` · `FR-QR-03`–`05`, `FR-TRF-01` · `ADR-007`

---

## 1. Route & Access Guards
- **Route**: `/qr/scan`
- **Entry Guards**:
  - `AuthGuard`
  - `ActiveWalletGuard` — if `wallet.status === 'FROZEN'`, display Frozen Wallet Lock View instead of scanner.
- **Exit Behavior**: Unmounting `SCR-07` or switching away from the **Camera** tab MUST immediately stop all active `MediaStreamTrack` tracks (`track.stop()`) to release the user's webcam/camera indicator cleanly.

---

## 2. Layout & UI Components

Centered scanner workspace (`max-width: 560px`) designed for both desktop and mobile browsers:

| Component | Description |
| :--- | :--- |
| **Unified QR Hub Header** | Back button (`← Home`) + MoMo-style 1-tap segmented hub switcher (**`Scan QR`** `/qr/scan` ↔ `My Receive QR` `/qr/receive`) (`ADR-014`). |
| **Input Mode Segmented Tabs** | Three accessible tabs: **Camera** (live `getUserMedia`), **Upload Image** (PNG/JPG/WebP file picker + drag-and-drop), and **Paste Code** (text input for `finguard://pay?...` string or direct link to email transfer). |
| **Camera Viewfinder** *(`Camera` tab)* | Responsive square viewfinder with gold corner reticles, camera switch button (front/rear when multiple cameras exist), permission-request prompt, and graceful fallback notice when no camera / permission denied. |
| **Image Dropzone** *(`Upload Image` tab)* | File input (`accept="image/png,image/jpeg,image/webp"`, max `5 MB`) decoding QR client-side (e.g., `jsQR` / `html5-qrcode`) without uploading the image to the server. |
| **Manual Payload Input** *(`Paste Code` tab)* | Input box accepting a `finguard://pay?v=1&...` string + **Continue** button, plus a secondary link **Or transfer by recipient email →** (`/transfer`). |
| **Verification Overlay / Toast** | Brief *"Verifying recipient…"* spinner while calling `GET /transfers/recipient-lookup`. |
| **Inline Error Card** | `role="alert"` box with targeted guidance and **Scan Again** / **Try Another Image** reset button. |

---

## 3. Strict QR Payload Parsing & Validation Rules

When any mode decodes raw text `raw`:
1. **Protocol Check**: Must parse as URI with scheme `finguard:` and host/path `//pay` and `v=1`.
   - If payload looks like EMVCo / VietQR (`000201...`): show *"External bank VietQR codes cannot be scanned here. To add money from your bank, use Top Up."* + **Go to Top Up** link.
   - Any other non-FinGuard URL/text: show *"This QR code is not a valid FinGuard wallet QR."*
2. **Single-Identifier Check (`ADR-007`)**: Must include a valid UUID `walletId`. Ignore any extraneous `email` or `name` parameters if present (never display or trust unverified QR identity strings).
3. **Self-QR Check**: If `walletId === user.wallet.id`: show *"You cannot transfer to your own wallet."*
4. **Optional Amount & Note Sanitization**:
   - If `amount` present: must match `/^\d+$/` and `BigInt(amount) > 0n` (otherwise reject QR as malformed). Note: per-tx limit & balance checks run interactively on `SCR-05` Step 2 where `amount` is pre-filled as editable.
   - If `note` present: decode UTF-8 plain text, reject if `> 140` chars.
5. **Mandatory Server Verification (`FR-QR-05`)**: Call `GET /transfers/recipient-lookup?walletId=<uuid>`. Only on `200 OK` navigate to `SCR-05` (`/transfer`) with the **server-returned** `{ prefilledRecipient: { walletId, fullName, email }, prefilledAmount, prefilledNote }` in router state.

---

## 4. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Camera Initializing** | Centered spinner inside viewfinder (*"Requesting camera access…"*) |
| **Camera Denied / Unavailable** | Non-fatal info message inside the viewfinder guiding the user to switch to the **Upload Image** or **Paste Code** tabs directly above (no duplicate mode buttons inside the frame) |
| **Scanning (Active)** | Live video preview with gold scan frame; pauses immediately on first decode to avoid duplicate API calls |
| **Verifying Recipient (Loading)** | Spinner overlay (*"Verifying FinGuard recipient…"*) while `recipient-lookup` is in flight |
| **Error (Invalid QR / Lookup Error / `429`)** | Targeted error banner (`404` recipient not found, `422` recipient frozen, `429` rate-limited) + **Scan Again** button resuming stream |
| **Success** | Releases camera tracks immediately and navigates to `SCR-05` Step 2 (pre-filled) |

---

## 5. Backend API Contract Bindings

| Call | Endpoint | Tag | Request | Expected Responses |
| :--- | :--- | :--- | :--- | :--- |
| Verify Scanned Recipient | `GET /transfers/recipient-lookup?walletId=...` | `[NEW-BE-PROPOSED]` | Bearer JWT | `200 { recipient }`; `400 SELF_TRANSFER_NOT_ALLOWED`; `404 RECIPIENT_NOT_FOUND`; `422 RECIPIENT_UNAVAILABLE`; `429 RATE_LIMIT_EXCEEDED` |

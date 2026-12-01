# SCR-06: Personal Receive QR (My QR)

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: Uses `GET /wallet` & `GET /auth/me` (client-side QR generation)
> **SRS Traceability**: `UC-08`, `UC-12` · `FR-QR-01`, `FR-QR-02` · `NFR-UX-04` · `ADR-007`

---

## 1. Route & Access Guards
- **Route**: `/qr/receive`
- **Entry Guard**: `AuthGuard` (accessible even when `wallet.status === 'FROZEN'`, but displays a receive-blocked warning).

---

## 2. FinGuard P2P QR Payload Specification (`ADR-007`)

Generated purely client-side using a standard QR encoder (e.g., `qrcode`). Encodes **only `walletId`** as the recipient identifier (never embedding redundant unverified `email` or `fullName`, eliminating dual-identifier QR spoofing):
- **Static QR**:
  ```text
  finguard://pay?v=1&walletId=<wallet.id>
  ```
- **Dynamic Request QR (optional preset amount/note)**:
  ```text
  finguard://pay?v=1&walletId=<wallet.id>&amount=<integerVnd>&note=<encodeURIComponent(note)>
  ```
- **Security Note**: `SCR-07` (Scan-to-Pay) always resolves the authoritative `fullName`, `email`, and active status via `GET /transfers/recipient-lookup?walletId=<uuid>` and pre-fills any QR `amount`/`note` in `SCR-05` Step 2 as editable.

---

## 3. Layout & UI Components

Centered high-focus receive card (`max-width: 480px`):

| Component | Description |
| :--- | :--- |
| **Unified QR Hub Header** | Back button (`← Home`) + MoMo-style 1-tap segmented hub switcher (`Scan QR` `/qr/scan` ↔ **`My Receive QR`** `/qr/receive`) (`ADR-014`). |
| **Frozen Wallet Warning** *(conditional)* | Shown when `wallet.status === 'FROZEN'`: *"Your wallet is frozen. Other FinGuard users cannot send transfers to this QR until your wallet is unfrozen."* |
| **Receive QR Card** | Elevated dark card containing: user's **`fullName`**, `email`, FinGuard badge, and the QR code rendered inside a **solid `#ffffff` white quiet-zone box (`padding >= 20px`)** (`NFR-UX-04`). When dynamic amount is set, displays a gold pill above the QR (`Requested: 150,000 VND` + optional memo). |
| **Preset Amount Controls** | Button **Set Amount** (opens inline/sheet form with integer VND amount + optional 140-char memo + **Apply to QR**). When active, shows **Edit Amount** and **Clear Amount** buttons. |
| **Share & Save Action Bar** | **Download PNG** (exports branded canvas/QR image `finguard-qr-{email}.png`) + **Copy Payment Link** (copies shareable web URL `<origin>/transfer?walletId=<id>[&amount=...][&note=...]` per `ADR-013`) + **Copy Payment Code** (copies `finguard://pay?...` payload for manual paste in `SCR-07`) + **Copy Email** (copies raw email). |
| **Wallet Identifier Footer** | Compact copyable `Wallet ID` in `DM Mono` for support/direct lookup. |

---

## 4. User Actions & Validation Rules

| Action | Trigger | Validation / Result |
| :--- | :--- | :--- |
| **Set / Edit Request Amount** | Open sheet → enter `amount` & optional `note` → click **Apply** | `amount` must be integer VND within `transferMin..transferMaxPerTx` (from `GET /wallet` limits); `note <= 140` chars. Immediately regenerates QR canvas. |
| **Clear Amount** | Click **Clear Amount** | Removes `amount` & `note` query params and restores static QR |
| **Download PNG** | Click **Download PNG** | Triggers client-side PNG download with white quiet-zone border intact |
| **Copy Payment Code / Email** | Click copy action | Writes to clipboard + inline *"Copied"* confirmation toast |

---

## 5. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Loading** | Compact skeleton if wallet/limits not yet in memory |
| **Default (Static QR)** | Static QR immediately rendered; **Set Amount** button visible |
| **Dynamic QR Active** | Gold amount badge + memo preview above QR; **Clear Amount** visible |
| **Error (Clipboard / Download Unavailable)** | Shows selectable read-only text field containing the `finguard://pay?...` payload for manual copy |
| **Special (`FROZEN`)** | Prominent warning banner at top of card; QR remains viewable for reference |

---

## 6. Backend API Contract Bindings

| Call | Endpoint | Tag | Notes |
| :--- | :--- | :--- | :--- |
| User & Wallet Identity + Transfer Bounds | `GET /wallet` (and hydrated `GET /auth/me`) | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | No dedicated backend QR generation endpoint needed (`[FE-ONLY]`) |

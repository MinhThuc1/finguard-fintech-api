# SCR-01: Authentication (Sign In & Create Account)

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: [ApiContracts.md §2.1](../ApiContracts.md#21-auth-module-srcauth--exists-be)
> **SRS Traceability**: `UC-01`, `UC-02`, `UC-03` · `FR-AUTH-01`–`07` · `ADR-008`

---

## 1. Route & Access Guards
- **Route**: `/auth` (optional aliases `/login` → `mode=login`, `/register` → `mode=register`)
- **Query Params**: `?reason=session_expired` (displays expired/suspended notice banner), `?returnUrl=<relativePath>` (validated internal path starting with `/` and not `//`)
- **Entry Guard**: `PublicOnlyGuard` — if already authenticated with a valid hydrated session, redirect immediately to `returnUrl` or `/`.
- **Exit Conditions**: Successful `POST /auth/login` or `POST /auth/register` followed by `GET /auth/me` hydration → navigate to `returnUrl` or `SCR-02` (`/`).

---

## 2. Layout & UI Components

Preserves FinGuard's 7/5 desktop split (`>= 860px`) and form-first single column (`< 860px`) from [frontend/DESIGN_PLAN.md](../../../frontend/DESIGN_PLAN.md), updated to **English UI copy** (`ADR-008`):

| Component | Description |
| :--- | :--- |
| **Brand & Product Panel** *(desktop left 7 cols)* | FinGuard shield mark + wordmark, eyebrow (`JWT-protected fintech wallet`), concise headline (`Account and VND wallet for real fintech flows.`), and live-style preview card highlighting Bearer JWT (`1h`), atomic VND wallet creation, and active-user auth guard. |
| **Session Notice Banner** *(conditional)* | Shown above the form when `?reason=session_expired` is present (*"Your session expired or your account is no longer active. Please sign in again."*). |
| **Mode Segmented Switch** | Toggle between **Sign In** (`login`) and **Create Account** (`register`). Switching clears `password` and form error while preserving typed `email`. |
| **Full Name Input** *(`register` only)* | Text input (`autoComplete="name"`, `minLength=2`, `maxLength=80`). |
| **Email Input** | Email input (`type="email"`, `autoComplete="email"`, `maxLength=254`). |
| **Password Input + Reveal Toggle** | Password input (`autoComplete="current-password"` / `"new-password"`) with accessible Show/Hide eye button (`aria-label`). In `register` mode, shows helper text & live checklist (8+ chars, uppercase, lowercase, number, special char). |
| **Inline Form Error Alert** | `role="alert"` container displaying API or validation error. |
| **Primary Submit Button** | Gold tonal CTA (**Sign In** / **Create Account**) with loading spinner state (`Processing…`) and disabled double-submit lock. |
| **Security Footnote** | Subtle line with `ShieldCheck` icon: *"Passwords are hashed with bcrypt before storage."* |

---

## 3. Displayed Data & Formatting
- Static English copy and user-entered form inputs only.
- On `register` mode, live password-strength requirements indicators update cleanly without blocking typing.

---

## 4. User Actions & Navigation

| Action | Trigger | Result |
| :--- | :--- | :--- |
| **Switch Mode** | Click **Sign In** or **Create Account** tab | Switches form fields, resets password & errors, preserves email |
| **Toggle Password Visibility** | Click eye icon button | Toggles `type="password"` ↔ `type="text"` |
| **Submit Sign In** | Submit form in `login` mode | Calls `POST /auth/login` → stores token → calls `GET /auth/me` → navigates to `returnUrl` or `/` |
| **Submit Registration** | Submit form in `register` mode | Calls `POST /auth/register` → stores token → calls `GET /auth/me` → navigates to `/` |

---

## 5. Validation Rules

| Field | Client Validation | Backend Validation (`[EXISTS-BE]`) |
| :--- | :--- | :--- |
| `fullName` *(register)* | Required; trimmed length `2..80`; collapse internal whitespace | `@Length(2, 80)`, whitespace trimmed/collapsed |
| `email` | Required; valid email syntax; max `254` chars | `@IsEmail()`, `@MaxLength(254)`, trimmed lowercase |
| `password` *(login)* | Required; max `72` chars | `@IsString()`, `@MaxLength(72)` |
| `password` *(register)* | Required; `8..72` chars; regex `^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$` | Identical regex in `RegisterDto` |

---

## 6. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Boot / Checking Session** | Full-viewport centered FinGuard mark + *"Checking session…"* before showing form or redirecting |
| **Default (Ready)** | Sign In tab active by default; inputs enabled; focus starts on Email (or Full Name on Register) |
| **Submitting (Loading)** | Submit CTA disabled with spinner; mode switch disabled to prevent mid-flight state race |
| **Error (`400` / `401` / `409` / Network)** | Inline `role="alert"` banner with mapped message (`409` → *"An account with this email already exists. Try signing in."* + quick link to switch to Sign In; `401` → backend message; network error → *"Unable to reach FinGuard API. Please try again."*) |
| **Success** | Token + hydrated user saved in `useAuthStore`; immediate navigation to `SCR-02` (or `returnUrl`) |

---

## 7. Backend API Contract Bindings

| Call | Endpoint | Tag | Request | Expected Responses |
| :--- | :--- | :--- | :--- | :--- |
| Login | `POST /auth/login` | `[EXISTS-BE]` | `{ email, password }` | `200 { accessToken, tokenType, user }`; `400`; `401` |
| Register | `POST /auth/register` | `[EXISTS-BE]` | `{ fullName, email, password }` | `201 { accessToken, tokenType, user }`; `400`; `409` |
| Hydrate Profile | `GET /auth/me` | `[EXISTS-BE]` | `Authorization: Bearer <jwt>` | `200 { user: { ..., wallet } }`; `401` |

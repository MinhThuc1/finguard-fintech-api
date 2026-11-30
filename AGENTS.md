# Project Workflow & Design Rules

## Active Work Pipeline: Matt Pocock Skills (Research & UI Development)

Use **Matt Pocock's skill suite** (`.agents/skills/`) as the primary pipeline for research, planning, and UI/feature development:

1. **Research**: `research` — investigate questions against high-trust primary sources and capture findings as Markdown in the repo.
2. **Design & Spec**: `grill-me` (or `grill-with-docs`) → `prototype` (sanity-check UI/state quickly) → `to-spec` → `to-tickets`.
3. **Implementation**: `implement` / `implement-spec` (paired with `tdd` and `codebase-design` as needed).
4. **Review & Debugging**: `code-review` (Standards + Spec review) for changes; `diagnosing-bugs` for bugs and regressions.
5. **Routing**: Use `ask-matt` when unsure which skill fits the current step.

## Design Skill: Taste (`design-taste-frontend`)

Use **`design-taste-frontend`** (`.agents/skills/design-taste-frontend/SKILL.md`) as the default design skill for all frontend, UI, prototyping, layout, styling, redesign, and visual polish tasks.

- Matt Pocock's pipeline governs the research, spec, ticketing, and implementation flow; `design-taste-frontend` governs all UI/UX design decisions, component aesthetics, and visual verification during `prototype` and `implement`.
- **Icon Styling Rule**: Never wrap icons in a rounded/bordered background box or pill container (no icon-in-a-box medallions). Always render icons directly as bare icons with crisp sizing and semantic color.
- **Plain End-User Copy Rule**: Use only clear, friendly, end-user wording in all UI copy, labels, banners, tooltips, and empty states. Avoid technical/developer jargon (no `JWT`, `bcrypt`, `Swagger`, `OpenAPI`, `BigInt`, `ADR-XXX`, `URI`, `GET/POST/PATCH` endpoints, `src/*` module paths, or `BE Pending` labels) in user-facing text.

## Diagram Skill: Diagram Design (`diagram-design`)

Use **`diagram-design`** (`.agents/skills/diagram-design/SKILL.md`) as the default skill for creating visual diagrams (HTML/SVG/PNG) across SRS, Basic Design, architecture, and technical documentation — including architecture diagrams, screenflows/flowcharts, sequence diagrams, state machines, ER/data models, swimlanes, and requirement traceability maps.

- Align diagrams with the project's FinGuard visual tokens (`frontend/src/styles.css` / `frontend/DESIGN_PLAN.md`) when customizing the style guide on first use.

## Paused Pipeline: Superpowers (On Hold)

- The **Superpowers** skills remain installed in `.agents/skills/` but are **temporarily paused**.
- Do **not** invoke Superpowers process skills (`using-superpowers`, `brainstorming`, `writing-plans`, `executing-plans`, etc.) by default unless the user explicitly asks to re-enable or run a specific Superpowers skill.

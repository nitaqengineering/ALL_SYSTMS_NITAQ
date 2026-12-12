# Workspace UI audit — 12 December 2026

The five requested improvements are implemented: daily versus advanced tools, optional metadata columns, quick workflow phase filters, collapsed mobile stages, and account/project-scoped local view preferences (visibility, order, density). Compact English headings and the existing row/column crosshair are preserved.

## Verification

- Real headless Edge, synthetic authenticated fixtures, desktop 1440×900 and mobile 390×844: no page errors or horizontal page overflow.
- Daily filters move the table start from about 606px to 443.7px at 1440×900. Advanced tools remain separately expandable.
- Visibility, base column order, stage group order and density survive reload; a different actor/project gets separate defaults.
- Project number and owner identity remain fixed. Printed metadata respects visibility/order, including expanded municipal detail columns.
- Mobile stages start collapsed, expand on demand and retain expansion across rerenders. Density now changes card spacing too.
- Settings leave the shared project JSON unchanged. No schema, permissions or production data changes are needed.
- Independent Claude read-only review completed with readOnlyViolation=false. No critical blocker was reported.

## Review findings and disposition

1. Settings reorder/reset lost focus and scroll: fixed; browser assertions cover retained focus and scroll when moving a stage group.
2. Anonymous local preview settings are session-only: retained intentionally; authenticated per-account storage prevents inherited preferences from another browser user. No claim of cross-device synchronization.
3. Density had no mobile effect: fixed and verified by comparing mobile computed card padding.

Impeccable deterministic scan of the touched engineering files returned no findings before the final small review fixes. This is a scoped UI audit, not a WCAG certification or live team-account acceptance test. Studio, showcase and deferred production backups are outside this change.

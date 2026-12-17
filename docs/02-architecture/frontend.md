# React and Inertia interface contracts

Laravel serves authenticated Inertia pages. TypeScript describes page props and command payloads. Tailwind tokens define typography, spacing, focus states and contrast. Use accessible primitives for menus, selection and dialogs. Queue and cost state come from durable server records.

| Future location | Responsibility | Example |
|---|---|---|
| resources/js/layouts | Workspace context and navigation | Account selector and pause indicator |
| resources/js/pages | Route-level orchestration | Project review |
| resources/js/features | Domain interactions | Scene replacement and comparison |
| resources/js/components | Stateless controls | Metric with source and age |
| resources/js/hooks | Request and refresh lifecycle | Refresh active run while visible |
| resources/js/types | Versioned shared transport types | Money, approval target and metric availability |

## Review interaction

Show the exact export beside the caption, account, local time, rights status, disclosure and estimated remaining cost. In mobile view put the destination and unresolved blockers immediately above the approval action. Pause playback while a confirmation dialog is open. Provide captions, keyboard controls and a text scene summary. Retain focus on return.

A command carries the revision visible at confirmation. Disable repeat submission locally and reuse the same request key for transport retries. On conflict, preserve the local draft, show changed fields and require explicit reconfirmation. Never optimistically mark a charge, publication or approval complete.

## Freshness and failure

Refresh an active job every five seconds initially, slow after one minute, stop on terminal state or hidden tab and refresh on return. Disconnect shows the last successful timestamp. A refused query clears restricted data. Missing measurements display the cause alongside a gap in the chart. Render currency in the selected display unit while preserving original billed currency.

**Acceptance.** Use keyboard alone to switch brands, inspect a render, reject a scene and approve its replacement. Test narrow width, reduced motion, stale data, expired session, double click and a second tab editing a caption. No hidden fields or cached props may expose OAuth tokens.

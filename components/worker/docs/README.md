# Workers

**Audience:** administrators and component developers. **Update when:** what this switch hides changes.

A first step towards a removable worker component. Off, or with this directory
removed, it hides the worker pages, menu entries, settings page and options lists,
and refuses "Go" links to worker records. Most worker data, APIs and background
jobs remain in core and keep running.

Page and menu gating is by path (`shared/route-component-gates.ts`).

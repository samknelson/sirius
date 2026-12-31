# Employers

**Audience:** administrators and component developers. **Update when:** what this switch hides changes.

A first step towards a removable employer component. Off, or with this directory
removed, it hides the employer pages, menu entries, settings page and options lists,
and refuses "Go" links to employer records. Most employer data, APIs and background
jobs remain in core and keep running.

Page and menu gating is by path (`shared/route-component-gates.ts`).

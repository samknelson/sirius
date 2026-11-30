# HTA customization

This directory owns the Union/Apprentice import, its wizard views and inactivity
scan, home-employer dispatch eligibility and derived facts, and the Home
Employment Statuses configuration page.

The existing component, wizard, plugin, fact-category, variable, URL and test
IDs are unchanged. No database migration or data deletion is part of extraction.

## Dependencies and shared behavior

Dispatch and Employer Companies are explicit dependencies: the existing
home-employer calculation writes dispatch eligibility facts and reads company
membership. HTA enablement therefore requires both components.

Two synchronous alteration implementations use existing framework machinery:

- Dispatch notifications receive the existing `HTA Connect:` SMS/email prefix
  only while this component is enabled. Core notifications have neutral text.
  Recipient selection, consent, channels and authorization are unchanged.
- The default menu retains the existing HTA staff visibility for the worker
  import and dues allocation links. Their BTU destinations and route authority
  remain with the existing owner; menu visibility grants no new API access.

## Source removal

Remove this directory while the application is stopped, regenerate discovery
with `npm run components:discover`, then check/build/restart. The generated
discovery files are the only outside source files that name this component;
those entries disappear on regeneration.

Keep stored component settings, wizard runs, plugin configurations and derived
facts. Removing source is not permission to delete business data. Reinstalling
the component must retain those stable identifiers and saved settings.

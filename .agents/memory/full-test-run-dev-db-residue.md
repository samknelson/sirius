---
name: Full test run leaves dev component switches on
description: Running the whole suite against the dev database can leave site-specific components enabled and block the next app start.
---

Some database-backed component tests switch components on in the development
database and do not restore them when they fail on this instance. The next boot
then fails component migrations with "depends on other components that are not ready".

**Why:** the failure looks like a fault in the change being made, and only shows
on the next restart.

**How to apply:** prefer focused test runs. After a full run, compare the saved
`components` variable with its value from before and restore it, then restart.

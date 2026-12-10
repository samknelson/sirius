---
name: Freeman production time zone
description: Owner-confirmed local time basis for Freeman production operations.
---

Freeman production operates in Pacific local time. The owner described the
system as being on PST when checking December sheet logs.

**Why:** The owner explicitly confirmed the site's local time basis while
investigating incremental sheet exports. Comparing local log readings directly
with UTC timestamps can obscure a real discrepancy.

**How to apply:** Interpret owner-reported sheet log times in the site's
Pacific zone. Confirm the actual configured IANA zone before changing timestamp
handling; the December PST description does not establish a year-round fixed
UTC-08:00 setting. Do not change the site's zone merely to compensate for a
storage or export conversion issue.

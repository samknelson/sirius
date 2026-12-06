---
name: Where inbound web-service requests hide
description: Why an inbound web-service request can appear to be missing from the logs, and the owner's decision not to build a special-purpose probe for it.
---

# Start by asking whether the caller called

The first explanation to check for "the inbound requests stopped" is that
the caller stopped calling. Partner-driven integrations follow the
partner's working day, and an overnight gap looks identical to an outage
until the pattern is read across several days. Elapsed time ("about 10
hours ago") is zone-free and settles it immediately; an absolute timestamp
does not, because a reader in another zone subtracts the wrong offset.

**How to apply:** before investigating anything, look for the LAST
successful call and its status. A run of HTTP 200s ending at the end of a
working day is not a failure, and no amount of routing or authentication
analysis will explain it.

# Two real ways a request can be missing

**A refusal before the application.** The service-role ownership guard, the
not-ready boot gate and the maintenance gate all refuse ahead of
authentication and ahead of the database — two of them before the
application has loaded. Those refusals write nothing: no log row, no
counter. The ownership refusal body names both the role the address
requires and the roles the answering container holds, so read the whole
JSON body rather than the message. The role split is infrastructure-owned
(load-balancer rules, task definitions), so an environment can lose inbound
traffic with no application change at all.

**A refusal that is logged but not where you are looking.** The request log
row carries the client only when authentication worked out WHO was calling.
Failures that identify the caller — bad token, provider unavailable,
inactive client, blocked address, revoked grant, disabled configuration —
attach the client and appear on its own log page. Missing credentials, an
unknown credential key, a wrong secret and an unexpected authentication
exception do not, so they sit in the global system log while the per-client
page looks empty. "Not even denials for this client" can therefore mean
"nothing arrived that we recognized as this client".

# No special-purpose early-request probe

**The rule:** do not add a pre-authentication request recorder, an
environment-variable-gated diagnostic surface, or any other web-service-specific
logging tool to the framework.

**Why:** the owner rejected exactly that in December 2026, after the
investigation above turned out to have no fault in it. A permanent
special-purpose tool has to be documented and maintained forever, and
earlier request logging is a whole-system question, not a web-service one.

**How to apply:** if early request visibility is genuinely needed, solve it
holistically — the owner's own sketch was an alter hook early in request
processing, with the debug component or a one-off plugin listening and
logging — rather than wiring a bespoke recorder into the entry points.

# Timestamps in all of this

Naive timestamp columns and daily counters are written in the PROCESS zone,
and the admin log renders them in the site's display zone. A reader in
another zone sees every time shifted and nothing marking it as shifted,
which is enough on its own to make a healthy log look wrong.

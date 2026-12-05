# Deep software security review

**Status: IN PROGRESS — not a security clearance.**

Review date: 2026-12-05 (UTC).
Reviewed source: `1fee327877ec22238945f018540f6d4ac02eb7b6`.

All five active source prerequisites are ancestors of this revision: file-inline
trust, Docker centralization, migration baseline removal, sandbox removal, and
Trust extraction. This is a new assessment, not recovery of the lost report.

## Scope

Dependency/static/privacy scanning and manual source review of identity, account
authority, authorization and optional-component boundaries, public protocols,
sensitive data, files/content/parsers, injection, outbound destinations, resource
limits and source-visible deployment controls. No production access, credential
inspection, real-user data, paid calls or application remediation.

## Findings

Manual review identified an unfiltered CSV path that returns full SSNs to staff
and an anonymous pre-authentication global-body parsing boundary. Small synthetic
handler probes are being prepared; final severity and evidence are pending.

## Scanner checkpoint

- Dependency scanner: 187 advisory/version records; npm-lockfile reconciliation
  and runtime-versus-dev triage in progress. Raw count is not exploit count.
- Static scanner: incomplete, zero returned results. This is NOT a clean scan.
- Privacy scanner: 51 leads, predominantly operator scripts and synthetic
  fixtures; four runtime IP-logging leads. Source triage is in progress.
- An initial combined scanner result exceeded session memory; the repeated
  results are saved directly as ordinary files, not left in session memory.

## Retention

This starter is committed before expensive scanning. Actual report and evidence
files must transfer through Git. Final assessment requires complete committed
read-back, a fresh extraction and automatic main-workspace verification after
integration. See the coverage and command records for progress and limitations.

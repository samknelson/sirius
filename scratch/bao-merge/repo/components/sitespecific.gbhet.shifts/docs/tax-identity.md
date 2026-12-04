# Local 26 worker matching

Local 26 hourly imports retain Person Number matching through the shared payroll
and tax-identity resolver. A supplied placeholder tax identity must be corrected;
it must not silently fall back to a payroll match. Keep this rule aligned between
preview and processing.

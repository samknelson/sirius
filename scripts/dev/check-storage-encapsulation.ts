#!/usr/bin/env tsx
/**
 * Check Storage Encapsulation
 * 
 * This script detects violations of the database access architecture rule:
 * All database access must go through the storage layer.
 * 
 * Allowed patterns:
 * - server/storage/*.ts can import from './db' (relative within storage)
 * - server/db.ts can re-export from './storage/db'
 * 
 * Forbidden patterns:
 * - Any file outside server/storage/ importing from '../db', '../../db', etc.
 * - Direct imports from 'server/db' in route handlers or modules
 * - Dynamic imports: await import('../../db') or similar
 * 
 * Usage: npx tsx scripts/dev/check-storage-encapsulation.ts
 */

import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative, dirname } from 'path';

interface Violation {
  file: string;
  line: number;
  importPath: string;
  suggestion: string;
  isDynamic?: boolean;
}

// Static import patterns: from '../db', from '../../db', etc.
const FORBIDDEN_STATIC_IMPORT_PATTERNS = [
  /from\s+['"]\.\.\/db['"]/,
  /from\s+['"]\.\.\/\.\.\/db['"]/,
  /from\s+['"]\.\.\/\.\.\/\.\.\/db['"]/,
  /from\s+['"]server\/db['"]/,
];

// Dynamic import patterns: await import('../db'), import('../../db.js'), etc.
const FORBIDDEN_DYNAMIC_IMPORT_PATTERNS = [
  /import\s*\(\s*['"]\.\.\/db(?:\.js)?['"]\s*\)/,
  /import\s*\(\s*['"]\.\.\/\.\.\/db(?:\.js)?['"]\s*\)/,
  /import\s*\(\s*['"]\.\.\/\.\.\/\.\.\/db(?:\.js)?['"]\s*\)/,
  /import\s*\(\s*['"]server\/db(?:\.js)?['"]\s*\)/,
];

const ALLOWED_DIRECTORIES = [
  'server/storage',
];

const ALLOWED_FILES = [
  'server/db.ts',
];

// Files under server/plugins/ that call storage.readOnly.query(...) but are
// shared plugin-kind infrastructure rather than an individual plugin carrying
// its own `needsReadOnlyDb` metadata flag. These are exempt from the
// needsReadOnlyDb declaration requirement below.
const READONLY_FLAG_EXEMPT_FILES = [
  // Trust-eligibility executor: shared infra that loads exemptions across all
  // eligibility plugins; it is not itself a plugin with a metadata flag.
  'server/plugins/trust/eligibility/executor.ts',
  // Wizard engine internals. A wizard's direct read query lives in its
  // engine/types/*.ts implementation, while the `needsReadOnlyDb: true`
  // opt-in flag is declared on the thin plugins/*.ts wrapper's metadata (and
  // surfaced by the wizard registry). These engine files are that wizard's
  // implementation, not a separate plugin carrying its own flag, so they are
  // exempt from the per-file flag requirement. Each entry corresponds to a
  // plugin wrapper that declares `needsReadOnlyDb: true`.
  // Trust-provider EDI shared infrastructure and file-type plugins: their read
  // queries live here while the `needsReadOnlyDb: true` flag is declared on
  // the single trust_provider_edi wizard wrapper that drives them.
  'server/plugins/trust/provider-edi/base.ts',
  // Bounded feed evidence (report month, lifecycle-event start dates, event
  // readiness for the run's population); the EDI wizard owns the read-only opt-in.
  'server/plugins/trust/provider-edi/coverage-evidence.ts',
  // Maintained coverage helper inherits the EDI wizard's needsReadOnlyDb capability.
  'server/plugins/trust/provider-edi/maintained-coverage.ts',
  'server/plugins/trust/provider-edi/coverage-starts.ts',
  'server/plugins/trust/provider-edi/coverage-readiness.ts',
  'server/plugins/trust/provider-edi/termination-population.ts',
  'server/plugins/trust/provider-edi/plugins/sitespecific-bao-healthnet.ts',
  'server/plugins/trust/provider-edi/plugins/sitespecific-bao-kaiser.ts',
  // Shared SMF helper module (medical-plan group lookup) used by the SMF
  // provider plugins; not itself a plugin. The plugins that call it
  // (sitespecific-smf-carelon.ts, sitespecific-smf-local11.ts) declare
  // `needsReadOnlyDb: true` in their own metadata.
  'server/plugins/trust/provider-edi/plugins/sitespecific-smf-shared.ts',
  'server/plugins/wizards/engine/types/report_workers_missing_ssn.ts',
  'server/plugins/wizards/engine/types/report_workers_invalid_ssn.ts',
  'server/plugins/wizards/engine/types/report_workers_duplicate_ssn.ts',
  'server/plugins/wizards/engine/types/report_workers_duplicate_calibration.ts',
  'server/plugins/wizards/engine/types/report_gbhet_legal_compliance.ts',
  'server/plugins/wizards/engine/types/report_employer_users.ts',
  'server/plugins/wizards/engine/types/report_btu_workers_invalid_cardcheck.ts',
  'server/plugins/wizards/engine/types/report_edls_scheduled_too_soon.ts',
  'server/plugins/wizards/engine/types/btu_dues_allocation.ts',
  'server/plugins/wizards/engine/types/btu_cardcheck_import.ts',
];

function isInAllowedDirectory(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/');
  return ALLOWED_DIRECTORIES.some(dir => normalized.startsWith(dir + '/'));
}

function isAllowedFile(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/');
  return ALLOWED_FILES.includes(normalized);
}

function findTsFiles(dir: string, files: string[] = []): string[] {
  const entries = readdirSync(dir);
  
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    
    if (stat.isDirectory()) {
      if (entry !== 'node_modules' && entry !== '.git' && entry !== 'dist') {
        findTsFiles(fullPath, files);
      }
    } else if (entry.endsWith('.ts') && !entry.endsWith('.d.ts')) {
      files.push(fullPath);
    }
  }
  
  return files;
}

function checkFile(filePath: string): Violation[] {
  const violations: Violation[] = [];
  const relativePath = relative(process.cwd(), filePath).replace(/\\/g, '/');
  
  if (isInAllowedDirectory(relativePath) || isAllowedFile(relativePath)) {
    return violations;
  }
  
  const content = readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  
  lines.forEach((line, index) => {
    // Check static imports
    for (const pattern of FORBIDDEN_STATIC_IMPORT_PATTERNS) {
      if (pattern.test(line)) {
        const match = line.match(/from\s+['"]([^'"]+)['"]/);
        const importPath = match ? match[1] : 'unknown';
        
        violations.push({
          file: relativePath,
          line: index + 1,
          importPath,
          suggestion: 'Use storage methods from "server/storage" instead of direct db access.',
        });
      }
    }
    
    // Check dynamic imports
    for (const pattern of FORBIDDEN_DYNAMIC_IMPORT_PATTERNS) {
      if (pattern.test(line)) {
        const match = line.match(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/);
        const importPath = match ? match[1] : 'unknown';
        
        violations.push({
          file: relativePath,
          line: index + 1,
          importPath,
          suggestion: 'Use storage.readOnly.query() for read-only access, or storage methods for writes.',
          isDynamic: true,
        });
      }
    }
  });

  // Plugins that reach for direct read-only DB access via
  // storage.readOnly.query(...) must opt in explicitly by declaring
  // `needsReadOnlyDb: true` in their metadata. This keeps the escape hatch
  // visible and auditable. Shared plugin-kind infrastructure is exempt via
  // READONLY_FLAG_EXEMPT_FILES.
  const normalized = relativePath.replace(/\\/g, '/');
  if (
    normalized.startsWith('server/plugins/') &&
    /readOnly\.query\s*\(/.test(content) &&
    !content.includes('needsReadOnlyDb') &&
    !READONLY_FLAG_EXEMPT_FILES.includes(normalized)
  ) {
    const lineIndex = lines.findIndex((l) => /readOnly\.query\s*\(/.test(l));
    violations.push({
      file: relativePath,
      line: lineIndex >= 0 ? lineIndex + 1 : 1,
      importPath: 'storage.readOnly.query',
      suggestion:
        'A plugin using storage.readOnly.query(...) must declare `needsReadOnlyDb: true` in its metadata.',
    });
  }

  return violations;
}

function main() {
  console.log('Checking storage encapsulation...\n');
  
  const serverDir = join(process.cwd(), 'server');
  const files = findTsFiles(serverDir);
  
  const allViolations: Violation[] = [];
  
  for (const file of files) {
    const violations = checkFile(file);
    allViolations.push(...violations);
  }
  
  if (allViolations.length === 0) {
    console.log('✓ No storage encapsulation violations found.\n');
    console.log('All database access properly goes through the storage layer.');
    process.exit(0);
  }
  
  console.log(`✗ Found ${allViolations.length} storage encapsulation violation(s):\n`);
  
  for (const violation of allViolations) {
    const importType = violation.isDynamic ? '[dynamic]' : '[static]';
    console.log(`  ${violation.file}:${violation.line} ${importType}`);
    console.log(`    Import: ${violation.importPath}`);
    console.log(`    Fix: ${violation.suggestion}`);
    console.log('');
  }
  
  console.log('ARCHITECTURE RULE: All database access must go through the storage layer.');
  console.log('');
  console.log('To fix these violations:');
  console.log('1. Create storage methods for the database operations you need');
  console.log('2. Import and use storage from "server/storage" in your code');
  console.log('3. See replit.md "Database Access Architecture" for details');
  console.log('');
  
  process.exit(1);
}

main();

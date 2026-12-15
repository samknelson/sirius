import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { personalExpression, personalField, transformPersonalDisplays } from "../../scripts/build/personal-displays";

describe("semantic JSX integration (same compiler in dev and production)", () => {
  it("keeps surrounding prose, branch-specific field rules and canonical filter predicates", () => {
    expect(personalExpression('`Email for ${worker.contactName}`', "example.tsx"))
      .toContain('`Email for ${mask(worker.contactName, "name")}`');
    expect(personalExpression('worker.email || worker.contactName', "example.tsx"))
      .toContain('mask(worker.email, "email") || mask(worker.contactName, "name")');
    expect(personalExpression('workers.filter(w => w.siriusId).map(w => w.contactName).join(", ")', "example.tsx"))
      .toContain('workers.filter(w => w.siriusId).map((w) => mask(w.contactName, "name"))');
    expect(personalExpression('dependents.map(d => `${d.name} (${d.genderCalc || "Gender not specified"})`).join(", ")', "example.tsx"))
      .toContain('${mask(d.name, "name")} (${d.genderCalc || "Gender not specified"})');
  });
  it("changes only personal text slots, presentation metadata and input hosts; matching/navigation/writes stay raw", () => {
    const source = `export const View = ({worker}:any) => <a href={"/workers/"+worker.id} onClick={() => save(worker)}>
      <span>{worker.contactName}</span><span>{worker.email}</span><span>{worker.hours}</span>
      <input id="ssn" value={worker.ssn} onChange={e => save(e.target.value)} />
      <span title={worker.contactName}>{worker.contactName}</span>
    </a>`;
    const result = transformPersonalDisplays(source, "/client/src/example.tsx").code;
    expect(result).toContain('mask(worker.contactName, "name")');
    expect(result).toContain('mask(worker.email, "email")');
    expect(result).toContain('personalFields={{"title": mask => (mask(worker.contactName, "name"))}}');
    expect(result).toContain('data-personal="ssn"');
    for (const raw of ['href={"/workers/"+worker.id}', 'onClick={() => save(worker)}',
      'value={worker.ssn}', 'onChange={e => save(e.target.value)}', "<span>{worker.hours}</span>"]) expect(result).toContain(raw);
  });
  it("uses identifiers, never user content or incidental English words", () => {
    for (const expression of ['"email"', '"family"', 'record.emailDetails.body', 'record.postalDetails.body',
      'record.emailDetails.subject', 'note.text', 'file.fileName', 'template.html', 'employer.name',
      'contact.contactType.name', 'steward.bargainingUnit.name', 'benefit.name', 'formatYmd(coverage.startDate)',
      'definition.displayName', 'wizardType?.displayName']) expect(personalField(expression, "/client/src/example.tsx")).toBeUndefined();
    expect(personalField("formatYmd(contact.birthDate)", "worker-view.tsx")).toBe("dob");
    expect(personalField("record.medium === 'email' ? record.emailDetails.subject : record.smsDetails.body", "CommList.tsx")).toBeUndefined();
  });
  it("leaves generic props and polymorphic labels to explicit display boundaries", () => {
    const source = `<><Field value={c.coveredPersonName} /><span>{item.entityName ?? item.entityId}</span><p>{transaction.memo}</p><p>{note.body}</p></>`;
    const result = transformPersonalDisplays(source, "/client/src/example.tsx").code;
    expect(result).toBe(source);
    for (const file of [
      "client/src/pages/account-participants.tsx",
      "client/src/components/ledger/LedgerTransactionsView.tsx",
    ]) {
      const code = readFileSync(file, "utf8");
      expect(code).toContain("useWorkerEntityDisplay");
      const transformed = transformPersonalDisplays(code, file).code;
      // Never infer personhood from generic name/value props or the entity formatter.
      expect(transformed).not.toMatch(/mask\(entityDisplay/);
      expect(transformed).not.toMatch(/mask\([^)]*\.(?:memo|body|subject)\b/);
    }
  });
  it("covers representative production surfaces, including labels handed through shared hosts", () => {
    const surfaces: Record<string, string> = {
      "client/src/components/workers/workers-table.tsx": "worker.contactName",
      "client/src/pages/worker-view.tsx": "formatYmd(contact.birthDate)",
      "client/src/components/worker/NameManagement.tsx": 'contact?.displayName || "No name set"',
      "client/src/components/worker/IDsManagement.tsx": "id.value",
      "client/src/pages/employer-contact-view.tsx": "employerContact.contact.displayName",
      "client/src/components/layout/QuickMasquerade.tsx": 'target.email || "No email"',
    };
    for (const [file, expression] of Object.entries(surfaces)) {
      const result = transformPersonalDisplays(readFileSync(file, "utf8"), file);
      expect(result.sites.some(site => site.expression === expression), `${file}: ${expression}`).toBe(true);
    }
    for (const file of ["client/src/components/worker/CommList.tsx", "client/src/components/comm/CommDetailContent.tsx"]) {
      const sites = transformPersonalDisplays(readFileSync(file, "utf8"), file).sites;
      expect(sites.filter(site => !site.expression.includes("<")).some(site => /\.(?:body|subject|notes)\b/.test(site.expression))).toBe(false);
    }
  });
});

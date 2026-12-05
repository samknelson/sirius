/** Fragments retain their host guide's stable ID and matching paths. */
export const benefitHostGuidance: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "system:eligibility-plugin-configuration": {
    "<!-- eligibility-domain-purpose -->": " for benefits or dispatch",
    "<!-- eligibility-domain-scope -->": " Benefit eligibility is not dispatch eligibility; use the correct kind and policy or job-type scope.",
    "<!-- eligibility-domain-review -->": " Review start or continuation conditions where offered.",
    "<!-- eligibility-domain-results -->": " Nor is it an election or coverage grant.",
  },
  "system:worker-directory": {
    "<!-- worker-directory-extensions -->": " Benefits includes current benefit filters and, where offered, Subscriber and Dependent history controls. Their optional month ranges concern the earliest retained role coverage, not just current coverage.",
  },
  "system:worker-comms-compliance": {
    "<!-- population-prerequisites -->": " Benefit filters require Benefits.",
    "<!-- population-instructions -->": " Choices within benefits are alternatives. Benefit membership uses monthly facts: current month (the default), ever through the current month, the current month plus the preceding N minus one months, or any month overlapping an inclusive date range. One qualifying month suffices; continuous coverage is not required. Future-only facts do not qualify for ever.",
    "<!-- population-calendar -->": " Communication sent dates do not change benefit membership; a monthly fact cannot establish an exact day of coverage.",
  },
};

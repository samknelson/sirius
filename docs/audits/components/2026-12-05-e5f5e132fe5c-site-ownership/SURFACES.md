# Complete literal-surface review inventory

Snapshot: `e5f5e132fe5cbc4253f59193530d7cfea09120d0`. See [report](REPORT.md), [semantic decisions](inventory.json) and [per-surface evidence](surface-review.json).

Every row maps to a reviewed semantic group. `unresolved` is not an unused-code finding. Component assembly evidence is not proof of a leaf method implementation. All-source literal references include tests, tools, declarations and property occurrences, with labels in JSON; only manually resolved chains in inventory.json establish framework reachability.

| Exact surface | Classification | Group | Logical owner | Site references | All-source literal/verified-alias references |
| --- | --- | --- | --- | ---: | ---: |
| `storage.advisoryLock.tryAcquireSession` | core_primitive | C5 | core shared domain | 5 | 9 |
| `storage.advisoryLock.withTransactionLock` | core_primitive | C5 | core shared domain | 5 | 16 |
| `storage.authIdentities.create` | core_primitive | C4 | core shared domain | 6 | 14 |
| `storage.authIdentities.getByProviderAndExternalId` | core_primitive | C4 | core shared domain | 13 | 30 |
| `storage.authIdentities.getByUserId` | core_primitive | C4 | core shared domain | 3 | 5 |
| `storage.authIdentities.update` | core_primitive | C4 | core shared domain | 1 | 15 |
| `storage.baoBeneficiaries.get` | component_owned | A7 | sitespecific.bao | 11 | 11 |
| `storage.baoBeneficiaries.set` | component_owned | A7 | sitespecific.bao | 9 | 9 |
| `storage.baoCases.addNote` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCases.attachCaseDocument` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCases.countByResolution` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCases.countByStatus` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCases.create` | component_owned | A7 | sitespecific.bao | 16 | 16 |
| `storage.baoCases.get` | component_owned | A7 | sitespecific.bao | 26 | 26 |
| `storage.baoCases.getAppeal` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoCases.getByNoteId` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCases.getByNoteIds` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCases.hasMailingAddress` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCases.linkComm` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCases.list` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoCases.listCaseDocuments` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoCases.listLapsedOpenCases` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCases.listLetters` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCases.promoteAppealAfterConfirmedMailing` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoCases.reconcileAppealNoticeComm` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCases.recordAppealOutcome` | component_owned | A7 | sitespecific.bao | 5 | 5 |
| `storage.baoCases.recordMemberLetter` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCases.tableExists` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCases.updateLifecycle` | component_owned | A7 | sitespecific.bao | 24 | 24 |
| `storage.baoCobraCases.classifyMedicalDentalBenefit` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoCobraCases.createEnforcingInvariants` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoCobraCases.getForUpdate` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCobraCases.getRaw` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoCobraCases.hasActiveCaseForCoveredPerson` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoCobraCases.hasActiveMedicalOrDentalBenefits` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCobraCases.listActiveUnelectedCasesForCoveredPerson` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoCobraCases.listElectedActiveCases` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCobraCases.listElectedActiveCasesForCoveredPerson` | component_owned | A7 | sitespecific.bao | 5 | 5 |
| `storage.baoCobraCases.listForCoveredPersonEffective` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCobraCases.listLifecycleCandidates` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCobraCases.search` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCobraCases.tableExists` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCobraCases.update` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoCobraCases.updateEnforcingInvariants` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCobraRates.create` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCobraRates.getEffectiveRate` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoCobraRates.list` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoCobraRates.tableExists` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoCobraRates.update` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.addDocument` | component_owned | A7 | sitespecific.bao | 9 | 9 |
| `storage.baoDisabilityCredit.applyMonthGrantTransition` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoDisabilityCredit.attachCaseDocumentWithFile` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.countApplicableMonthsForWorkerYear` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoDisabilityCredit.createDenialLetter` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.ensureDcFundIdentities` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoDisabilityCredit.getApplicableMonthForWorkerMonth` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoDisabilityCredit.getCase` | component_owned | A7 | sitespecific.bao | 21 | 21 |
| `storage.baoDisabilityCredit.getCaseDocument` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.getCaseDocumentByFileId` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.getFmlaMonthsForWorker` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.getHoursRowsForWorkerEmployerMonth` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.getMonthById` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoDisabilityCredit.getQualifyingHoursForWorkerMonth` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoDisabilityCredit.getWorkerRefs` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.listCaseDocumentsWithFiles` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoDisabilityCredit.listCaseMonths` | component_owned | A7 | sitespecific.bao | 5 | 5 |
| `storage.baoDisabilityCredit.listCasesByStatus` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoDisabilityCredit.listCasesForWorker` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.listDocumentsForCase` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoDisabilityCredit.listEventsForCase` | component_owned | A7 | sitespecific.bao | 5 | 5 |
| `storage.baoDisabilityCredit.listEventsForWorker` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoDisabilityCredit.listMonthsForWorkerMonth` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.listNonVoidedDenialLettersForWorker` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.listOpenCasesForWorker` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.listQueuedMonths` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.listRecentlyDeniedCases` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.openCase` | component_owned | A7 | sitespecific.bao | 22 | 22 |
| `storage.baoDisabilityCredit.openCaseExtension` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoDisabilityCredit.replaceCaseMonths` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.supersedeDocument` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoDisabilityCredit.tableExists` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDisabilityCredit.transitionCase` | component_owned | A7 | sitespecific.bao | 21 | 21 |
| `storage.baoDisabilityCredit.updateCaseAttestations` | component_owned | A7 | sitespecific.bao | 10 | 10 |
| `storage.baoDisabilityCredit.updateCaseDocument` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoDisabilityCredit.voidDenialLetter` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoDisabilityCredit.withCaseSerialization` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoDisabilityCredit.withWorkerSerialization` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoDistanceCache.getByCoords` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDistanceCache.upsert` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDpRates.create` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDpRates.getEffectiveRate` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoDpRates.getEffectiveRatesForMonth` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoDpRates.list` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoDpRates.update` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoEeContributionRates.getEffectiveRate` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoEmployerRates.bulkUpsert` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoEmployerRates.delete` | component_owned | A7 | sitespecific.bao | 5 | 5 |
| `storage.baoEmployerRates.getEffectiveRate` | component_owned | A7 | sitespecific.bao | 5 | 5 |
| `storage.baoEmployerRates.list` | component_owned | A7 | sitespecific.bao | 8 | 8 |
| `storage.baoImmediateEligibility.create` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoImmediateEligibility.getByEmployerId` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoImmediateEligibility.update` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoLedger.getBaoEeAccountIdsByWorker` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoLedger.getCobraLifecycleEvidence` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoLedger.getCobraStatementMonthEvidence` | component_owned | A7 | sitespecific.bao | 12 | 12 |
| `storage.baoLedger.getCobraStatementMonthEvidence.mock.calls.map` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoLedger.getEeContributionCoverage` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoLedger.getMonthlyAccountHistoryByEntityAndAccount` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoLedger.getPremiumCoverage` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoLedger.listEeContributionCoverage` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoNoteTags.listByNote` | component_owned | A7 | sitespecific.bao | 6 | 6 |
| `storage.baoNoteTags.listByNotes` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoNoteTags.setForNote` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoNoteTags.tableExists` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoPremiumFiles.isMonthSwept` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoPremiumRates.getEffectiveRate` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoPremiumRates.tableExists` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoRateSources.create` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoRateSources.delete` | component_owned | A7 | sitespecific.bao | 3 | 3 |
| `storage.baoRateSources.list` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoRateSources.missingEmployerAssociations` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoWithholdingAllocations.consume` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoWithholdingAllocations.getByWizard` | component_owned | A7 | sitespecific.bao | 4 | 4 |
| `storage.baoWithholdingAllocations.listEligibleUploads` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoWithholdingAllocations.release` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.baoWithholdingAllocations.removeForWizardWorker` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoWithholdingAllocations.tableExists` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.baoWithholdingAllocations.upsert` | component_owned | A7 | sitespecific.bao | 1 | 1 |
| `storage.bargainingUnits.getAllBargainingUnits` | core_primitive | C4 | bargainingunits | 4 | 5 |
| `storage.bargainingUnits.getBargainingUnitById` | core_primitive | C4 | bargainingunits | 4 | 16 |
| `storage.btuCsg.create` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuCsg.delete` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuCsg.get` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuCsg.getAll` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuCsg.tableExists` | component_owned | A1 | sitespecific.btu | 5 | 5 |
| `storage.btuCsg.update` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuEmployerMap.create` | component_owned | A1 | sitespecific.btu | 2 | 2 |
| `storage.btuEmployerMap.delete` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuEmployerMap.deleteAll` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuEmployerMap.get` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuEmployerMap.getAll` | component_owned | A1 | sitespecific.btu | 2 | 2 |
| `storage.btuEmployerMap.getUniqueDepartments` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuEmployerMap.getUniqueEmployerNames` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuEmployerMap.getUniqueLocations` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuEmployerMap.tableExists` | component_owned | A1 | sitespecific.btu | 9 | 9 |
| `storage.btuEmployerMap.update` | component_owned | A1 | sitespecific.btu | 2 | 2 |
| `storage.btuPolitical.getOfficial` | component_owned | A1 | sitespecific.btu.political | 1 | 1 |
| `storage.btuPolitical.getOfficials` | component_owned | A1 | sitespecific.btu.political | 3 | 3 |
| `storage.btuPolitical.getWorkerReps` | component_owned | A1 | sitespecific.btu.political | 3 | 3 |
| `storage.btuPolitical.getWorkersByOfficialId` | component_owned | A1 | sitespecific.btu.political | 1 | 1 |
| `storage.btuPolitical.getWorkersWithDetailsByOfficialId` | component_owned | A1 | sitespecific.btu.political | 2 | 2 |
| `storage.btuPolitical.setDistrictCache` | component_owned | A1 | sitespecific.btu.political | 1 | 1 |
| `storage.btuPolitical.setWorkerReps` | component_owned | A1 | sitespecific.btu.political | 2 | 2 |
| `storage.btuPolitical.upsertOfficial` | component_owned | A1 | sitespecific.btu.political | 1 | 1 |
| `storage.btuRegions.create` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuRegions.delete` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuRegions.get` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuRegions.getAll` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuRegions.tableExists` | component_owned | A1 | sitespecific.btu | 5 | 5 |
| `storage.btuRegions.update` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolAttributes.create` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolAttributes.delete` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolAttributes.get` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolAttributes.getAll` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolAttributes.getByEmployerId` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolAttributes.tableExists` | component_owned | A1 | sitespecific.btu | 6 | 6 |
| `storage.btuSchoolAttributes.update` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolTypes.create` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolTypes.delete` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolTypes.get` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolTypes.getAll` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuSchoolTypes.tableExists` | component_owned | A1 | sitespecific.btu | 5 | 5 |
| `storage.btuSchoolTypes.update` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuTerritories.create` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuTerritories.delete` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuTerritories.get` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuTerritories.getAll` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuTerritories.getFieldRepOptions` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.btuTerritories.tableExists` | component_owned | A1 | sitespecific.btu | 5 | 5 |
| `storage.btuTerritories.update` | component_owned | A1 | sitespecific.btu | 1 | 1 |
| `storage.cardcheckDefinitions.createCardcheckDefinition` | core_primitive | C4 | cardcheck | 1 | 2 |
| `storage.cardcheckDefinitions.getCardcheckDefinitionBySiriusId` | core_primitive | C4 | cardcheck | 2 | 2 |
| `storage.cardcheckDefinitions.updateCardcheckDefinition` | core_primitive | C4 | cardcheck | 1 | 2 |
| `storage.cardchecks.createCardcheck` | core_primitive | C4 | cardcheck | 4 | 5 |
| `storage.cardchecks.deleteCardcheck` | core_primitive | C4 | cardcheck | 1 | 2 |
| `storage.cardchecks.getCardcheckById` | core_primitive | C4 | cardcheck | 3 | 9 |
| `storage.cardchecks.getCardchecksByWorkerId` | core_primitive | C4 | cardcheck | 4 | 5 |
| `storage.cardchecks.getCardchecksWithExternalIdMissingEsig` | core_primitive | C4 | cardcheck | 4 | 4 |
| `storage.cardchecks.getSignedWorkerIds` | core_primitive | C4 | cardcheck | 2 | 3 |
| `storage.cardchecks.updateCardcheck` | core_primitive | C4 | cardcheck | 7 | 9 |
| `storage.contacts.addresses` | unresolved | U3 | core shared domain | 1 | 1 |
| `storage.contacts.addresses.createContactPostal` | core_primitive | C4 | core shared domain | 6 | 9 |
| `storage.contacts.addresses.createOrMatchAddress` | core_primitive | C4 | core shared domain | 4 | 6 |
| `storage.contacts.addresses.deleteContactPostal` | core_primitive | C4 | core shared domain | 2 | 3 |
| `storage.contacts.addresses.getContactPostalByContact` | core_primitive | C4 | core shared domain | 12 | 16 |
| `storage.contacts.createContact` | core_primitive | C4 | core shared domain | 9 | 15 |
| `storage.contacts.getContact` | core_primitive | C4 | core shared domain | 28 | 66 |
| `storage.contacts.getContactByEmail` | core_primitive | C4 | core shared domain | 6 | 27 |
| `storage.contacts.phoneNumbers.createPhoneNumber` | core_primitive | C4 | core shared domain | 9 | 15 |
| `storage.contacts.phoneNumbers.deletePhoneNumber` | core_primitive | C4 | core shared domain | 4 | 5 |
| `storage.contacts.phoneNumbers.getPhoneNumbersByContact` | core_primitive | C4 | core shared domain | 12 | 21 |
| `storage.contacts.phoneNumbers.updatePhoneNumber` | core_primitive | C4 | core shared domain | 4 | 6 |
| `storage.contacts.updateBirthDate` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.contacts.updateEmail` | core_primitive | C4 | core shared domain | 6 | 10 |
| `storage.contacts.updateGender` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.contacts.updateName` | core_primitive | C4 | core shared domain | 2 | 2 |
| `storage.contacts.updateNameComponents` | core_primitive | C4 | core shared domain | 1 | 2 |
| `storage.denorm.insertStaleBatch` | core_primitive | C4 | core shared domain | 1 | 14 |
| `storage.dispatchJobEmployerContacts.create` | core_primitive | C4 | core shared domain | 2 | 3 |
| `storage.dispatchJobEmployerContacts.delete` | core_primitive | C4 | core shared domain | 3 | 4 |
| `storage.dispatchJobEmployerContacts.listByJob` | core_primitive | C4 | core shared domain | 1 | 2 |
| `storage.dispatchJobFacility.getByJob` | core_primitive | C4 | dispatch.facility | 1 | 2 |
| `storage.dispatchJobGroups.create` | core_primitive | C4 | dispatch.job_group | 1 | 2 |
| `storage.dispatchJobGroups.getByName` | core_primitive | C4 | dispatch.job_group | 1 | 1 |
| `storage.dispatchJobGroups.getBySiriusId` | core_primitive | C4 | dispatch.job_group | 1 | 1 |
| `storage.dispatchJobGroups.update` | core_primitive | C4 | dispatch.job_group | 1 | 2 |
| `storage.dispatchJobs.get` | core_primitive | C4 | dispatch | 4 | 21 |
| `storage.dispatchJobs.getWithRelations` | core_primitive | C4 | dispatch | 4 | 9 |
| `storage.edlsAssignments.getByCrewId` | component_owned | C4 | edls | 1 | 1 |
| `storage.edlsCrews.getBySheetId` | component_owned | C4 | edls | 1 | 11 |
| `storage.edlsSheets.replaceFromImport` | component_owned | C4 | edls | 2 | 2 |
| `storage.employerContacts.create` | core_primitive | C4 | core shared domain | 12 | 18 |
| `storage.employerContacts.delete` | core_primitive | C4 | core shared domain | 2 | 4 |
| `storage.employerContacts.listByContactId` | core_primitive | C4 | core shared domain | 3 | 12 |
| `storage.employerContacts.listByEmployer` | core_primitive | C4 | core shared domain | 3 | 13 |
| `storage.employerContacts.update` | core_primitive | C4 | core shared domain | 4 | 8 |
| `storage.employerPolicyHistory.createEmployerPolicyHistory` | core_primitive | C4 | core shared domain | 2 | 3 |
| `storage.employerPolicyHistory.deleteEmployerPolicyHistory` | core_primitive | C4 | core shared domain | 2 | 3 |
| `storage.employerPolicyHistory.getEmployerPolicyHistory` | core_primitive | C4 | core shared domain | 4 | 8 |
| `storage.employers.createEmployer` | core_primitive | C4 | core shared domain | 11 | 17 |
| `storage.employers.deleteEmployer` | core_primitive | C4 | core shared domain | 4 | 8 |
| `storage.employers.getAllEmployers` | core_primitive | C4 | core shared domain | 7 | 15 |
| `storage.employers.getBySiriusId` | core_primitive | C4 | core shared domain | 8 | 8 |
| `storage.employers.getEmployer` | core_primitive | C4 | core shared domain | 11 | 56 |
| `storage.employers.searchEmployers` | unresolved | U3 | core shared domain | 1 | 1 |
| `storage.employers.updateEmployer` | core_primitive | C4 | core shared domain | 2 | 3 |
| `storage.employers.updateEmployerPolicy` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.entityFiles.createWithFile` | core_primitive | C4 | core shared domain | 1 | 9 |
| `storage.entityFiles.deleteWithFile` | core_primitive | C4 | core shared domain | 1 | 17 |
| `storage.entityFiles.get` | core_primitive | C4 | core shared domain | 2 | 2 |
| `storage.entityFiles.getByFileId` | core_primitive | C4 | core shared domain | 2 | 13 |
| `storage.entityFiles.update` | core_primitive | C4 | core shared domain | 2 | 3 |
| `storage.entityNotes.create` | core_primitive | C4 | core shared domain | 5 | 7 |
| `storage.entityNotes.delete` | core_primitive | C4 | core shared domain | 5 | 8 |
| `storage.entityNotes.get` | core_primitive | C4 | core shared domain | 4 | 7 |
| `storage.entityNotes.listByEntity` | core_primitive | C4 | core shared domain | 1 | 3 |
| `storage.esigs.createEsig` | core_primitive | C4 | core shared domain | 4 | 5 |
| `storage.eventParticipants.get` | core_primitive | C4 | event | 1 | 3 |
| `storage.events.get` | core_primitive | C4 | event | 1 | 14 |
| `storage.facilities.create` | core_primitive | C4 | facility | 2 | 3 |
| `storage.facilities.get` | core_primitive | C4 | facility | 4 | 7 |
| `storage.facilities.getAll` | core_primitive | C4 | facility | 1 | 2 |
| `storage.facilities.getBySiriusId` | core_primitive | C4 | facility | 1 | 1 |
| `storage.facilities.updateContactName` | core_primitive | C4 | facility | 1 | 2 |
| `storage.files.create` | core_primitive | C4 | core shared domain | 5 | 11 |
| `storage.files.delete` | core_primitive | C4 | core shared domain | 4 | 14 |
| `storage.files.getById` | core_primitive | C4 | core shared domain | 13 | 26 |
| `storage.files.list` | core_primitive | C4 | core shared domain | 4 | 19 |
| `storage.files.update` | core_primitive | C4 | core shared domain | 3 | 8 |
| `storage.freemanCrewleads.create` | component_owned | A6 | sitespecific.freeman | 1 | 1 |
| `storage.freemanCrewleads.getAll` | component_owned | A6 | sitespecific.freeman | 1 | 1 |
| `storage.freemanEdlsMigrateStaging.deleteAll` | component_owned | A7 | sitespecific.freeman.edls_migrate | 1 | 1 |
| `storage.freemanEdlsMigrateStaging.deleteNidsNotIn` | component_owned | A7 | sitespecific.freeman.edls_migrate | 1 | 1 |
| `storage.freemanEdlsMigrateStaging.getByNid` | component_owned | A7 | sitespecific.freeman.edls_migrate | 1 | 1 |
| `storage.freemanEdlsMigrateStaging.listAll` | component_owned | A7 | sitespecific.freeman.edls_migrate | 1 | 1 |
| `storage.freemanEdlsMigrateStaging.listNids` | component_owned | A7 | sitespecific.freeman.edls_migrate | 1 | 1 |
| `storage.freemanEdlsMigrateStaging.setFieldRows` | component_owned | A7 | sitespecific.freeman.edls_migrate | 1 | 1 |
| `storage.freemanEdlsMigrateStaging.setTargetSheetId` | component_owned | A7 | sitespecific.freeman.edls_migrate | 1 | 1 |
| `storage.freemanEdlsMigrateStaging.upsertNodes` | component_owned | A7 | sitespecific.freeman.edls_migrate | 1 | 1 |
| `storage.freemanWorkerIdentities.reconcileWorkerId` | component_owned | A6 | sitespecific.freeman | 1 | 1 |
| `storage.freemanWorkerIdentities.resolveT631Identity` | component_owned | A6 | sitespecific.freeman | 1 | 1 |
| `storage.gbhetPension.accrualTiers.getEffectiveTiersForYear` | component_owned | A7 | sitespecific.gbhet.pension | 1 | 1 |
| `storage.gbhetPension.aiFactors.getAll` | component_owned | A7 | sitespecific.gbhet.pension | 1 | 1 |
| `storage.gbhetPension.annualSummary.getByWorker` | component_owned | A7 | sitespecific.gbhet.pension | 1 | 1 |
| `storage.gbhetPension.annualSummary.getByWorkerAndYear` | component_owned | A7 | sitespecific.gbhet.pension | 1 | 1 |
| `storage.gbhetPension.benefitSchedules.getByYearAndPlan` | component_owned | A7 | sitespecific.gbhet.pension | 1 | 1 |
| `storage.gbhetPension.earlyRetirementFactors.getAll` | component_owned | A7 | sitespecific.gbhet.pension | 1 | 1 |
| `storage.gbhetPension.earlyRetirementFactors.getByReason` | component_owned | A7 | sitespecific.gbhet.pension | 2 | 2 |
| `storage.gbhetPension.employerPlans.getByEmployerId` | component_owned | A7 | sitespecific.gbhet.pension | 1 | 1 |
| `storage.gbhetPension.interestRates.getByYear` | component_owned | A7 | sitespecific.gbhet.pension | 1 | 1 |
| `storage.gbhetPension.payoutFactors.lookup` | component_owned | A7 | sitespecific.gbhet.pension | 2 | 2 |
| `storage.gbhetPension.planYears.getAll` | component_owned | A7 | sitespecific.gbhet.pension | 6 | 6 |
| `storage.gbhetPension.shareValues.getCurrentValue` | component_owned | A7 | sitespecific.gbhet.pension | 3 | 3 |
| `storage.gbhetShifts.tableExists` | component_owned | A7 | sitespecific.gbhet.shifts | 1 | 1 |
| `storage.gbhetShifts.upsert` | component_owned | A7 | sitespecific.gbhet.shifts | 1 | 1 |
| `storage.jobRuns.create` | core_primitive | C4 | core shared domain | 2 | 6 |
| `storage.jobRuns.update` | core_primitive | C4 | core shared domain | 2 | 6 |
| `storage.ledger.accounts.create` | core_primitive | C3 | ledger | 3 | 6 |
| `storage.ledger.accounts.get` | core_primitive | C3 | ledger | 13 | 52 |
| `storage.ledger.accounts.getAll` | core_primitive | C3 | ledger | 8 | 9 |
| `storage.ledger.ea` | unresolved | U3 | ledger | 10 | 10 |
| `storage.ledger.ea.delete` | core_primitive | C3 | ledger | 1 | 2 |
| `storage.ledger.ea.get` | core_primitive | C3 | ledger | 2 | 48 |
| `storage.ledger.ea.getBalance` | core_primitive | C3 | ledger | 7 | 32 |
| `storage.ledger.ea.getByEntity` | core_primitive | C3 | ledger | 5 | 14 |
| `storage.ledger.ea.getByEntityAndAccount` | core_primitive | C3 | ledger | 13 | 14 |
| `storage.ledger.ea.getByEntityWithBalance` | core_primitive | C3 | ledger | 1 | 5 |
| `storage.ledger.ea.getOrCreate` | core_primitive | C3 | ledger | 30 | 35 |
| `storage.ledger.ea.update` | core_primitive | C3 | ledger | 1 | 7 |
| `storage.ledger.entries` | unresolved | U3 | ledger | 19 | 19 |
| `storage.ledger.entries.create` | core_primitive | C3 | ledger | 12 | 21 |
| `storage.ledger.entries.delete` | core_primitive | C3 | ledger | 8 | 15 |
| `storage.ledger.entries.deleteByChargePluginKey` | core_primitive | C3 | ledger | 10 | 10 |
| `storage.ledger.entries.deleteOrphansByChargePluginAndKnownKeys` | core_primitive | C3 | ledger | 3 | 3 |
| `storage.ledger.entries.findByAccountEntityDatePlugin` | core_primitive | C3 | ledger | 1 | 1 |
| `storage.ledger.entries.getBalancesByEntityAndAccount` | core_primitive | C3 | ledger | 3 | 5 |
| `storage.ledger.entries.getByChargePluginKey` | core_primitive | C3 | ledger | 19 | 19 |
| `storage.ledger.entries.getByEaId` | core_primitive | C3 | ledger | 5 | 7 |
| `storage.ledger.entries.getByReference` | core_primitive | C3 | ledger | 7 | 12 |
| `storage.ledger.entries.getByReferenceAndConfig` | core_primitive | C3 | ledger | 15 | 17 |
| `storage.ledger.entries.getByReferenceIds` | core_primitive | C3 | ledger | 2 | 2 |
| `storage.ledger.entries.getByReferencesAndConfig` | core_primitive | C3 | ledger | 2 | 2 |
| `storage.ledger.entries.getCobraStatementMonthEvidence` | unresolved | U2 | ledger | 1 | 1 |
| `storage.ledger.entries.getOutstandingStatementMonths` | core_primitive | C3 | ledger | 1 | 1 |
| `storage.ledger.entries.getRawByAccountId` | core_primitive | C3 | ledger | 2 | 2 |
| `storage.ledger.entries.hasNonzeroBalanceHistory` | core_primitive | C3 | ledger | 3 | 3 |
| `storage.ledger.entries.listByChargePluginAndConfig` | core_primitive | C3 | ledger | 2 | 2 |
| `storage.ledger.entries.listReferenceIdsByConfigAndType` | core_primitive | C3 | ledger | 2 | 2 |
| `storage.ledger.entries.update` | core_primitive | C3 | ledger | 13 | 17 |
| `storage.ledger.invoices.getDetails` | core_primitive | C3 | ledger | 1 | 3 |
| `storage.ledger.payments.create` | core_primitive | C3 | ledger | 1 | 9 |
| `storage.ledger.payments.createForUpload` | core_primitive | C3 | ledger | 1 | 1 |
| `storage.ledger.payments.delete` | core_primitive | C3 | ledger | 2 | 5 |
| `storage.ledger.payments.get` | core_primitive | C3 | ledger | 2 | 28 |
| `storage.ledger.payments.getByIds` | core_primitive | C3 | ledger | 1 | 2 |
| `storage.ledger.payments.getByUpload` | core_primitive | C3 | ledger | 3 | 3 |
| `storage.ledger.payments.updateEmployerSubmission` | core_primitive | C3 | ledger | 1 | 1 |
| `storage.memberStatusScan.getActiveWorkers` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getCurrentStatus` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getCurrentStatuses` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getHistoryOnDate` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getIndustryId` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getLatestPayment` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getLatestPayments` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getSignedCardWorkerIds` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getStatusDefinitions` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getWorker` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.getWorkerLedgerAccounts` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.memberStatusScan.hasSignedCard` | relocate | R1 | sitespecific.btu | 1 | 1 |
| `storage.openEnrollmentWindows.getActiveWindow` | component_owned | A7 | sitespecific.bao | 2 | 2 |
| `storage.pluginConfigs.bulkCreateWithSubsidiary` | core_primitive | C4 | core shared domain | 1 | 2 |
| `storage.pluginConfigs.create` | core_primitive | C4 | core shared domain | 4 | 20 |
| `storage.pluginConfigs.delete` | core_primitive | C4 | core shared domain | 4 | 16 |
| `storage.pluginConfigs.get` | core_primitive | C4 | core shared domain | 1 | 24 |
| `storage.pluginConfigs.getByKind` | core_primitive | C4 | core shared domain | 3 | 26 |
| `storage.pluginConfigs.getByKindAndPlugin` | core_primitive | C4 | core shared domain | 11 | 56 |
| `storage.pluginConfigs.getWithSubsidiary` | core_primitive | C4 | core shared domain | 3 | 21 |
| `storage.pluginConfigs.search` | core_primitive | C4 | core shared domain | 47 | 79 |
| `storage.pluginConfigs.update` | core_primitive | C4 | core shared domain | 6 | 25 |
| `storage.pluginConfigs.upsertSubsidiary` | core_primitive | C4 | core shared domain | 5 | 24 |
| `storage.policies.createPolicy` | core_primitive | C4 | core shared domain | 4 | 5 |
| `storage.policies.deletePolicy` | core_primitive | C4 | core shared domain | 1 | 2 |
| `storage.policies.getAllPolicies` | core_primitive | C4 | core shared domain | 6 | 9 |
| `storage.policies.getPolicyById` | core_primitive | C4 | core shared domain | 3 | 17 |
| `storage.policies.getPolicyBySiriusId` | core_primitive | C4 | core shared domain | 3 | 5 |
| `storage.policies.updatePolicy` | core_primitive | C4 | core shared domain | 2 | 3 |
| `storage.readOnly.query` | core_primitive | C5 | core shared domain | 10 | 71 |
| `storage.snapshots.getLatestIdsByEntity` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.t631Interviews.create` | component_owned | A7 | sitespecific.t631.interviews | 6 | 6 |
| `storage.t631Interviews.delete` | component_owned | A7 | sitespecific.t631.interviews | 4 | 4 |
| `storage.t631Interviews.get` | component_owned | A7 | sitespecific.t631.interviews | 4 | 4 |
| `storage.t631Interviews.getByJob` | component_owned | A7 | sitespecific.t631.interviews | 2 | 2 |
| `storage.t631Interviews.getByWorker` | component_owned | A7 | sitespecific.t631.interviews | 5 | 5 |
| `storage.t631Interviews.getForUpdate` | component_owned | A7 | sitespecific.t631.interviews | 1 | 1 |
| `storage.t631Interviews.tableExists` | component_owned | A7 | sitespecific.t631.interviews | 1 | 1 |
| `storage.t631Interviews.update` | component_owned | A7 | sitespecific.t631.interviews | 5 | 5 |
| `storage.tokenEntities.getWorkerRowById` | core_primitive | C4 | core shared domain | 1 | 4 |
| `storage.trust.wmb.createWorkerBenefit` | component_owned | C4 | trust.benefits | 13 | 32 |
| `storage.trust.wmb.deleteWorkerBenefit` | component_owned | C4 | trust.benefits | 4 | 7 |
| `storage.trust.wmb.getSubscriberDependentHistory` | component_owned | C4 | trust.benefits | 1 | 1 |
| `storage.trust.wmb.getSubscriberDependentHistoryStart` | component_owned | C4 | trust.benefits | 1 | 1 |
| `storage.trust.wmb.getWorkerBenefitPresence` | component_owned | C4 | trust.benefits | 7 | 8 |
| `storage.trust.wmb.getWorkerBenefits` | component_owned | C4 | trust.benefits | 8 | 11 |
| `storage.trust.wmb.getWorkersBenefitPresenceForMonth` | component_owned | C4 | trust.benefits | 3 | 3 |
| `storage.trust.wmb.listByEmployerPeriod` | component_owned | C4 | trust.benefits | 2 | 2 |
| `storage.trust.wmb.workerBenefitExists` | component_owned | C4 | trust.benefits | 7 | 11 |
| `storage.trustBenefitEligibilityExemptions.grant` | component_owned | C4 | trust.benefits.eligibility.exemptions | 1 | 1 |
| `storage.trustBenefitEligibilityExemptions.grantOpenEnded` | component_owned | C4 | trust.benefits.eligibility.exemptions | 1 | 1 |
| `storage.trustBenefitEligibilityExemptions.listBySource` | component_owned | C4 | trust.benefits.eligibility.exemptions | 1 | 1 |
| `storage.trustBenefitEligibilityExemptions.resolveWorkerIdentifier` | component_owned | C4 | trust.benefits.eligibility.exemptions | 2 | 2 |
| `storage.trustBenefits.createTrustBenefit` | component_owned | C4 | trust.benefits | 6 | 8 |
| `storage.trustBenefits.deleteTrustBenefit` | component_owned | C4 | trust.benefits | 4 | 8 |
| `storage.trustBenefits.getActiveTrustBenefitOptions` | component_owned | C4 | trust.benefits | 3 | 4 |
| `storage.trustBenefits.getAllTrustBenefits` | component_owned | C4 | trust.benefits | 6 | 12 |
| `storage.trustBenefits.getTrustBenefit` | component_owned | C4 | trust.benefits | 6 | 11 |
| `storage.trustProviders.createTrustProvider` | component_owned | C4 | trust.providers | 1 | 2 |
| `storage.trustProviders.getAllTrustProviders` | component_owned | C4 | trust.providers | 1 | 3 |
| `storage.trustProviders.getTrustProvider` | component_owned | C4 | trust.providers | 1 | 5 |
| `storage.trustWmbEvents.listAllByType` | component_owned | C4 | trust.benefits | 1 | 1 |
| `storage.trustWmbEvents.listByWorkerAndType` | component_owned | C4 | trust.benefits | 7 | 16 |
| `storage.trustWmbEvents.replaceForWorkerAndType` | component_owned | C4 | trust.benefits | 2 | 5 |
| `storage.users.assignPermissionToRole` | core_primitive | C4 | core shared domain | 1 | 4 |
| `storage.users.assignRoleToUser` | core_primitive | C4 | core shared domain | 9 | 28 |
| `storage.users.createRole` | core_primitive | C4 | core shared domain | 8 | 12 |
| `storage.users.createUser` | core_primitive | C4 | core shared domain | 6 | 20 |
| `storage.users.getAllPermissions` | core_primitive | C4 | core shared domain | 1 | 4 |
| `storage.users.getAllUsers` | core_primitive | C4 | core shared domain | 1 | 11 |
| `storage.users.getRoleByName` | core_primitive | C4 | core shared domain | 13 | 21 |
| `storage.users.getRolesWithPermission` | core_primitive | C4 | core shared domain | 1 | 3 |
| `storage.users.getUser` | core_primitive | C4 | core shared domain | 28 | 83 |
| `storage.users.getUserByEmail` | core_primitive | C4 | core shared domain | 10 | 45 |
| `storage.users.getUserPermissions` | core_primitive | C4 | core shared domain | 2 | 17 |
| `storage.users.getUserRoles` | core_primitive | C4 | core shared domain | 10 | 35 |
| `storage.users.getUsersByIds` | core_primitive | C4 | core shared domain | 2 | 3 |
| `storage.users.getUsersWithAnyPermission` | core_primitive | C4 | core shared domain | 6 | 10 |
| `storage.users.getUsersWithAnyPermissionInRole` | core_primitive | C4 | core shared domain | 3 | 4 |
| `storage.users.unassignRoleFromUser` | core_primitive | C4 | core shared domain | 2 | 9 |
| `storage.users.updateUser` | core_primitive | C4 | core shared domain | 4 | 21 |
| `storage.users.updateUserData` | core_primitive | C4 | core shared domain | 3 | 4 |
| `storage.users.userHasPermission` | core_primitive | C4 | core shared domain | 14 | 61 |
| `storage.variables.create` | core_primitive | C4 | core shared domain | 13 | 40 |
| `storage.variables.getByName` | core_primitive | C4 | core shared domain | 42 | 142 |
| `storage.variables.update` | core_primitive | C4 | core shared domain | 13 | 35 |
| `storage.wizardEmployerMonthly.getByWizardId` | core_primitive | C5 | core shared domain | 1 | 1 |
| `storage.wizardEmploymentStatusMappings.getByEmployer` | core_primitive | C5 | core shared domain | 6 | 7 |
| `storage.wizardEmploymentStatusMappings.upsert` | core_primitive | C5 | core shared domain | 1 | 2 |
| `storage.wizardWorkLocationMappings.getByEmployer` | component_owned | A7 | sitespecific.gbhet.shifts | 3 | 3 |
| `storage.wizardWorkLocationMappings.upsertBatch` | component_owned | A7 | sitespecific.gbhet.shifts | 1 | 1 |
| `storage.wizards.create` | core_primitive | C5 | core shared domain | 9 | 26 |
| `storage.wizards.createMonthlyWizard` | core_primitive | C5 | core shared domain | 5 | 5 |
| `storage.wizards.delete` | core_primitive | C5 | core shared domain | 5 | 17 |
| `storage.wizards.deleteReportData` | core_primitive | C5 | core shared domain | 1 | 7 |
| `storage.wizards.findCompletedMonthlyWizardForPeriod` | core_primitive | C5 | core shared domain | 1 | 1 |
| `storage.wizards.findMonthlyWizardsForPeriod` | core_primitive | C5 | core shared domain | 2 | 2 |
| `storage.wizards.getById` | core_primitive | C5 | core shared domain | 55 | 125 |
| `storage.wizards.getReportData` | core_primitive | C5 | core shared domain | 6 | 11 |
| `storage.wizards.list` | core_primitive | C5 | core shared domain | 2 | 5 |
| `storage.wizards.mergeData` | core_primitive | C5 | core shared domain | 1 | 8 |
| `storage.wizards.saveReportData` | core_primitive | C5 | core shared domain | 9 | 17 |
| `storage.wizards.update` | core_primitive | C5 | core shared domain | 35 | 60 |
| `storage.wizards.withLocked` | core_primitive | C5 | core shared domain | 1 | 2 |
| `storage.wizards.withOwnedRun` | core_primitive | C5 | core shared domain | 7 | 7 |
| `storage.wizards.writeStepProgress` | core_primitive | C5 | core shared domain | 15 | 61 |
| `storage.wmbScanQueue.getWorkerCoverageHistoryScans` | component_owned | C4 | trust.benefits.scan | 1 | 1 |
| `storage.wmbScanQueue.getWorkerQueueEntry` | component_owned | C4 | trust.benefits.scan | 2 | 9 |
| `storage.workerAat.ensureAccessUuid` | component_owned | C4 | worker.aat | 1 | 7 |
| `storage.workerEdls.ensure` | component_owned | C4 | edls | 1 | 1 |
| `storage.workerEdls.getActiveWorkersWithCurrentMs` | component_owned | C4 | edls | 1 | 1 |
| `storage.workerEdls.getByWorker` | component_owned | C4 | edls | 4 | 7 |
| `storage.workerEdls.hasEdlsPresence` | component_owned | C4 | edls | 4 | 5 |
| `storage.workerEdls.setActive` | component_owned | C4 | edls | 4 | 7 |
| `storage.workerEmploymentDenorm.getByWorker` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workerHours.deleteWorkerHours` | core_primitive | C4 | core shared domain | 5 | 5 |
| `storage.workerHours.getCurrentEmployment` | core_primitive | C4 | core shared domain | 1 | 3 |
| `storage.workerHours.getWorkerHours` | core_primitive | C4 | core shared domain | 4 | 7 |
| `storage.workerHours.getWorkerHoursById` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workerHours.getWorkerHoursCurrent` | core_primitive | C4 | core shared domain | 8 | 9 |
| `storage.workerHours.getWorkerHoursForEmployerMonth` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workerHours.getWorkerHoursForMonth` | core_primitive | C4 | core shared domain | 3 | 3 |
| `storage.workerHours.getWorkerHoursMonthly` | core_primitive | C4 | core shared domain | 5 | 5 |
| `storage.workerHours.getWorkerYearlyHoursTotal` | core_primitive | C4 | core shared domain | 3 | 3 |
| `storage.workerHours.listByEmployerPeriod` | core_primitive | C4 | core shared domain | 2 | 2 |
| `storage.workerHours.updateWorkerHours` | core_primitive | C4 | core shared domain | 3 | 5 |
| `storage.workerHours.upsertWorkerHours` | core_primitive | C4 | core shared domain | 35 | 36 |
| `storage.workerIds.createWorkerId` | core_primitive | C2 | core shared domain | 10 | 14 |
| `storage.workerIds.deleteWorkerId` | core_primitive | C2 | core shared domain | 6 | 10 |
| `storage.workerIds.getByTypeAndValues` | core_primitive | C2 | core shared domain | 1 | 2 |
| `storage.workerIds.getTypeIdBySiriusId` | core_primitive | C2 | core shared domain | 14 | 14 |
| `storage.workerIds.getWorkerId` | core_primitive | C2 | core shared domain | 2 | 6 |
| `storage.workerIds.getWorkerIdByTypeAndValue` | core_primitive | C2 | core shared domain | 17 | 17 |
| `storage.workerIds.getWorkerIdsByTypeAndDigits` | core_primitive | C2 | core shared domain | 1 | 1 |
| `storage.workerIds.getWorkerIdsByTypeAndLeadingNonNumericPrefix` | core_primitive | C2 | core shared domain | 4 | 4 |
| `storage.workerIds.getWorkerIdsByTypeAndValueWithOptionalPrefix` | core_primitive | C2 | core shared domain | 2 | 3 |
| `storage.workerIds.getWorkerIdsByTypeForWorkerIds` | core_primitive | C2 | core shared domain | 1 | 2 |
| `storage.workerIds.getWorkerIdsByWorkerId` | core_primitive | C2 | core shared domain | 7 | 8 |
| `storage.workerIds.updateWorkerId` | core_primitive | C2 | core shared domain | 1 | 3 |
| `storage.workerIds.withLockedIdentityReads` | core_primitive | C2 | core shared domain | 1 | 1 |
| `storage.workerMsh.createWorkerMsh` | core_primitive | C4 | core shared domain | 13 | 14 |
| `storage.workerMsh.deleteWorkerMsh` | core_primitive | C4 | core shared domain | 3 | 3 |
| `storage.workerMsh.getCurrentMemberStatusIds` | core_primitive | C4 | core shared domain | 4 | 5 |
| `storage.workerMsh.getWorkerIdsWithCurrentMs` | core_primitive | C4 | core shared domain | 2 | 2 |
| `storage.workerMsh.getWorkerMsh` | core_primitive | C4 | core shared domain | 11 | 11 |
| `storage.workerMsh.updateWorkerMsh` | core_primitive | C4 | core shared domain | 3 | 3 |
| `storage.workerRelations.create` | component_owned | C4 | worker.relations | 5 | 29 |
| `storage.workerRelations.delete` | component_owned | C4 | worker.relations | 2 | 10 |
| `storage.workerRelations.findActiveBetween` | component_owned | C4 | worker.relations | 1 | 4 |
| `storage.workerRelations.get` | component_owned | C4 | worker.relations | 4 | 9 |
| `storage.workerRelations.listByIdsWithType` | component_owned | C4 | worker.relations | 10 | 11 |
| `storage.workerRelations.searchWorkerRelations` | component_owned | C4 | worker.relations | 8 | 16 |
| `storage.workerRelations.update` | component_owned | C4 | worker.relations | 1 | 4 |
| `storage.workerStewardAssignments.createAssignment` | component_owned | C4 | worker.steward | 2 | 3 |
| `storage.workerStewardAssignments.findExistingAssignment` | component_owned | C4 | worker.steward | 4 | 5 |
| `storage.workerStewardAssignments.isWorkerSteward` | component_owned | C4 | worker.steward | 1 | 2 |
| `storage.workerTos.create` | component_owned | C4 | worker.tos | 1 | 4 |
| `storage.workerTos.getActiveForWorker` | component_owned | C4 | worker.tos | 3 | 4 |
| `storage.workerTos.getBySiriusId` | component_owned | C4 | worker.tos | 1 | 1 |
| `storage.workerTos.listActive` | component_owned | C4 | worker.tos | 1 | 3 |
| `storage.workerTos.update` | component_owned | C4 | worker.tos | 3 | 6 |
| `storage.workerTrustElections.create` | component_owned | C4 | trust.elections | 11 | 20 |
| `storage.workerTrustElections.delete` | component_owned | C4 | trust.elections | 3 | 4 |
| `storage.workerTrustElections.getActiveByWorker` | component_owned | C4 | trust.elections | 4 | 6 |
| `storage.workerTrustElections.getActiveByWorkerAsOf` | component_owned | C4 | trust.elections | 5 | 9 |
| `storage.workerTrustElections.getActiveByWorkersAsOf` | component_owned | C4 | trust.elections | 2 | 2 |
| `storage.workerTrustElections.getActiveViewByWorker` | component_owned | C4 | trust.elections | 1 | 3 |
| `storage.workerTrustElections.getById` | component_owned | C4 | trust.elections | 8 | 8 |
| `storage.workerTrustElections.listByWorker` | component_owned | C4 | trust.elections | 15 | 16 |
| `storage.workerTrustElections.search` | component_owned | C4 | trust.elections | 3 | 6 |
| `storage.workerTrustElections.update` | component_owned | C4 | trust.elections | 3 | 7 |
| `storage.workerWsh.createWorkerWsh` | core_primitive | C4 | core shared domain | 4 | 4 |
| `storage.workerWsh.getWorkerWsh` | core_primitive | C4 | core shared domain | 1 | 2 |
| `storage.workers.createWorker` | core_primitive | C4 | core shared domain | 42 | 57 |
| `storage.workers.createWorkerWithNameParts` | core_primitive | C4 | core shared domain | 5 | 7 |
| `storage.workers.deleteWorker` | core_primitive | C4 | core shared domain | 7 | 16 |
| `storage.workers.findPotentialSsnMatches` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workers.getAllWorkers` | core_primitive | C4 | core shared domain | 10 | 24 |
| `storage.workers.getData` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workers.getWorker` | core_primitive | C4 | core shared domain | 50 | 110 |
| `storage.workers.getWorkerByContactId` | core_primitive | C4 | core shared domain | 1 | 10 |
| `storage.workers.getWorkerBySSN` | core_primitive | C4 | core shared domain | 2 | 6 |
| `storage.workers.getWorkerContactId` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workers.getWorkerDisplayName` | core_primitive | C4 | core shared domain | 4 | 55 |
| `storage.workers.getWorkerDisplayNames` | core_primitive | C4 | core shared domain | 3 | 3 |
| `storage.workers.getWorkerIdsByExactName` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workers.getWorkerIdsBySiriusId` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workers.getWorkersBySSNs` | core_primitive | C4 | core shared domain | 3 | 3 |
| `storage.workers.searchWorkers` | core_primitive | C4 | core shared domain | 11 | 16 |
| `storage.workers.setData` | core_primitive | C4 | core shared domain | 1 | 1 |
| `storage.workers.updateWorkerBargainingUnit` | core_primitive | C4 | core shared domain | 1 | 2 |
| `storage.workers.updateWorkerContactBirthDate` | core_primitive | C4 | core shared domain | 1 | 7 |
| `storage.workers.updateWorkerContactEmail` | core_primitive | C4 | core shared domain | 4 | 6 |
| `storage.workers.updateWorkerContactGender` | core_primitive | C4 | core shared domain | 4 | 18 |
| `storage.workers.updateWorkerContactNameComponents` | core_primitive | C4 | core shared domain | 4 | 7 |
| `storage.workers.updateWorkerSSN` | core_primitive | C4 | core shared domain | 4 | 6 |
| `storage.wsClients.getAll` | core_primitive | C4 | core shared domain | 1 | 5 |
| `storage.wsClients.updateAuthenticationSelection` | core_primitive | C4 | core shared domain | 1 | 1 |

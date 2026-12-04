import type { Express } from "express";
import { storage } from "../../../storage";
import { requireComponent } from "../../components";
import {
  createBtuOrganizingQueries,
  ORGANIZING_STATUS_GROUPS_VAR,
  ORGANIZING_NEW_MEMBER_DAYS_VAR,
  ORGANIZING_DUES_BU_IDS_VAR,
  type StatusGroup,
} from "../../../storage/sitespecific/btu/organizing";

export function registerBtuOrganizingRoutes(app: Express, requireAuth: any, requirePermission: any, requireAccess: any) {
  const btuComponent = requireComponent("sitespecific.btu");
  const cardcheckComponent = requireComponent("cardcheck");
  const organizing = createBtuOrganizingQueries(storage);
  const { getOrganizingStatusGroups, getNewMemberDays, getDuesBuIds } = organizing;

  app.get("/api/organizing/status-groups", requireAuth, btuComponent, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const groups = await getOrganizingStatusGroups();
      res.json(groups);
    } catch (error) {
      console.error("Failed to fetch organizing status groups:", error);
      res.status(500).json({ message: "Failed to fetch organizing status groups" });
    }
  });

  app.put("/api/organizing/status-groups", requireAuth, btuComponent, cardcheckComponent, requireAccess('admin'), async (req, res) => {
    try {
      const groups = req.body.groups as StatusGroup[];
      if (!Array.isArray(groups)) {
        return res.status(400).json({ message: "Groups must be an array" });
      }
      const primaryCount = groups.filter(g => g.isPrimary).length;
      if (primaryCount > 1) {
        return res.status(400).json({ message: "Only one group can be marked as primary" });
      }
      for (const group of groups) {
        if (!group.id || !group.name || !Array.isArray(group.statusIds)) {
          return res.status(400).json({ message: "Each group must have id, name, and statusIds" });
        }
      }

      const existing = await storage.variables.getByName(ORGANIZING_STATUS_GROUPS_VAR);
      if (existing) {
        await storage.variables.update(existing.id, {
          name: ORGANIZING_STATUS_GROUPS_VAR,
          value: groups
        });
      } else {
        await storage.variables.create({
          name: ORGANIZING_STATUS_GROUPS_VAR,
          value: groups
        });
      }
      res.json(groups);
    } catch (error) {
      console.error("Failed to update organizing status groups:", error);
      res.status(500).json({ message: "Failed to update organizing status groups" });
    }
  });

  // GET/PUT /api/organizing/new-member-days - Configure new member window
  app.get("/api/organizing/new-member-days", requireAuth, btuComponent, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const days = await getNewMemberDays();
      res.json({ days });
    } catch (error) {
      console.error("Failed to fetch new member days:", error);
      res.status(500).json({ message: "Failed to fetch new member days" });
    }
  });

  app.put("/api/organizing/new-member-days", requireAuth, btuComponent, cardcheckComponent, requireAccess('admin'), async (req, res) => {
    try {
      const { days } = req.body;
      if (typeof days !== 'number' || days < 1 || days > 365) {
        return res.status(400).json({ message: "Days must be a number between 1 and 365" });
      }

      const existing = await storage.variables.getByName(ORGANIZING_NEW_MEMBER_DAYS_VAR);
      if (existing) {
        await storage.variables.update(existing.id, {
          name: ORGANIZING_NEW_MEMBER_DAYS_VAR,
          value: days
        });
      } else {
        await storage.variables.create({
          name: ORGANIZING_NEW_MEMBER_DAYS_VAR,
          value: days
        });
      }
      res.json({ days });
    } catch (error) {
      console.error("Failed to update new member days:", error);
      res.status(500).json({ message: "Failed to update new member days" });
    }
  });

  app.get("/api/organizing/dues-bu-ids", requireAuth, btuComponent, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const buIds = await getDuesBuIds();
      res.json({ buIds });
    } catch (error) {
      console.error("Failed to fetch dues BU IDs:", error);
      res.status(500).json({ message: "Failed to fetch dues BU IDs" });
    }
  });

  app.put("/api/organizing/dues-bu-ids", requireAuth, btuComponent, cardcheckComponent, requireAccess('admin'), async (req, res) => {
    try {
      const { buIds } = req.body;
      if (!Array.isArray(buIds) || !buIds.every((id: unknown) => typeof id === 'string')) {
        return res.status(400).json({ message: "buIds must be an array of strings" });
      }

      const existing = await storage.variables.getByName(ORGANIZING_DUES_BU_IDS_VAR);
      if (existing) {
        await storage.variables.update(existing.id, {
          name: ORGANIZING_DUES_BU_IDS_VAR,
          value: buIds
        });
      } else {
        await storage.variables.create({
          name: ORGANIZING_DUES_BU_IDS_VAR,
          value: buIds
        });
      }
      res.json({ buIds });
    } catch (error) {
      console.error("Failed to update dues BU IDs:", error);
      res.status(500).json({ message: "Failed to update dues BU IDs" });
    }
  });

  // GET /api/employers/organizing - Get organizing employer list with card check stats
  app.get("/api/employers/organizing", requireAuth, btuComponent, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const statusGroups = await getOrganizingStatusGroups();
      const primaryGroup = statusGroups.find(g => g.isPrimary);
      const secondaryGroups = statusGroups.filter(g => !g.isPrimary && g.statusIds.length > 0);
      const primaryStatusIds = primaryGroup?.statusIds || [];

      // Get all active employers with their type info, school types, and region
      const employers = await organizing.getOrganizingEmployerList();

      // Get all school types for mapping IDs to names/icons
      const schoolTypesList = await organizing.getOrganizingSchoolTypes();
      const schoolTypesMap = new Map<string, { id: string; name: string; icon: string | null }>();
      for (const st of schoolTypesList) {
        schoolTypesMap.set(st.id, st);
      }

      // Build stats for primary group status IDs
      const stats = await organizing.getOrganizingEmployerStats(primaryStatusIds);

      // Get workers for each secondary status group (e.g., On Leave)
      const secondaryGroupsData: any[] = [];
      for (const group of secondaryGroups) {
        if (group.statusIds.length === 0) continue;
        const groupWorkers = await organizing.getOrganizingSecondaryGroupWorkers(group.statusIds);
        secondaryGroupsData.push({
          id: group.id,
          name: group.name,
          workers: groupWorkers,
        });
      }

      // Get stewards for each employer (table may not exist in all installations)
      const stewards = await organizing.getOrganizingStewards();

      // Get principal contacts for each employer
      const principals = await organizing.getOrganizingPrincipals();

      // Build response with aggregated data
      const employerMap = new Map<string, any>();

      for (const emp of employers) {
        const schoolTypeIds = emp.schoolTypeIds || [];
        const schoolTypes = schoolTypeIds
          .map((id: string) => schoolTypesMap.get(id))
          .filter((st: any) => st !== undefined);

        employerMap.set(emp.id, {
          id: emp.id,
          name: emp.name,
          typeId: emp.typeId,
          typeName: emp.typeName,
          typeIcon: emp.typeIcon || null,
          schoolTypeIds: schoolTypeIds,
          schoolTypes: schoolTypes,
          regionId: emp.regionId || null,
          regionName: emp.regionName || null,
          gradeStart: emp.gradeStart || null,
          gradeEnd: emp.gradeEnd || null,
          totalWorkers: 0,
          signedWorkers: 0,
          bargainingUnits: [],
          stewards: [],
          principals: []
        });
      }

      // Build a map of lowest dues rate per bargaining unit from their data.accountRates
      const allBargainingUnits = await organizing.getBargainingUnits();
      const buMinRateMap = new Map<string, number>();
      for (const bu of allBargainingUnits) {
        const buData = bu.data as { accountRates?: Record<string, unknown> } | null;
        if (!buData?.accountRates) continue;
        let minRate: number | null = null;
        for (const value of Object.values(buData.accountRates)) {
          if (typeof value === 'number' && value > 0) {
            if (minRate === null || value < minRate) minRate = value;
          } else if (Array.isArray(value)) {
            for (const entry of value) {
              const r = typeof entry === 'object' && entry !== null && 'rate' in entry
                ? (entry as { rate: number }).rate : null;
              if (typeof r === 'number' && r > 0 && (minRate === null || r < minRate)) minRate = r;
            }
          }
        }
        if (minRate !== null) {
          buMinRateMap.set(bu.id, minRate);
        }
      }

      // Aggregate stats by employer
      for (const stat of stats) {
        const emp = employerMap.get(stat.employerId);
        if (emp) {
          emp.totalWorkers += Number(stat.totalWorkers) || 0;
          emp.signedWorkers += Number(stat.signedWorkers) || 0;
          if (stat.bargainingUnitId) {
            emp.bargainingUnits.push({
              id: stat.bargainingUnitId,
              name: stat.bargainingUnitName || 'Unknown',
              totalWorkers: Number(stat.totalWorkers) || 0,
              signedWorkers: Number(stat.signedWorkers) || 0,
              duesRate: buMinRateMap.get(stat.bargainingUnitId) || null
            });
          }
        }
      }

      // Add stewards to employers
      for (const steward of stewards) {
        const emp = employerMap.get(steward.employerId);
        if (emp) {
          emp.stewards.push({
            workerId: steward.workerId,
            displayName: steward.displayName,
            bargainingUnitId: steward.bargainingUnitId,
            bargainingUnitName: steward.bargainingUnitName,
            email: steward.email || null,
            phone: steward.phone || null
          });
        }
      }

      // Add principals to employers
      for (const principal of principals) {
        const emp = employerMap.get(principal.employerId);
        if (emp) {
          emp.principals.push({
            contactId: principal.contactId,
            displayName: principal.displayName,
            email: principal.email || null,
            phone: principal.phone || null
          });
        }
      }

      // Compute distinct worker totals per BU (using same filter as primary group)
      const distinctRows = await organizing.getOrganizingDistinctStats(primaryStatusIds);
      const duesBuIds = await getDuesBuIds();
      const duesBuIdSet = duesBuIds.length > 0 ? new Set(duesBuIds) : null;

      let grandTotalWorkers = 0;
      let grandSignedWorkers = 0;
      let distinctMissingDuesRevenue = 0;
      for (const row of distinctRows) {
        const total = Number(row.totalDistinctWorkers) || 0;
        const signed = Number(row.signedDistinctWorkers) || 0;
        grandTotalWorkers += total;
        grandSignedWorkers += signed;
        const missing = total - signed;
        if (missing > 0 && row.bargainingUnitId) {
          if (duesBuIdSet && !duesBuIdSet.has(row.bargainingUnitId)) continue;
          const rate = buMinRateMap.get(row.bargainingUnitId);
          if (rate && rate > 0) {
            distinctMissingDuesRevenue += missing * rate;
          }
        }
      }

      const result = Array.from(employerMap.values())
        .sort((a, b) => a.name.localeCompare(b.name));

      // Query new members: workers whose earliest signed card check is within the last X days
      const newMemberDays = await getNewMemberDays();
      const newMembersRaw = await organizing.getOrganizingNewMembers(newMemberDays);
      const newMembers = newMembersRaw.map(row => ({
        ...row,
        bargainingUnitName: row.bargainingUnitName || 'Unknown',
      }));

      res.json({
        employers: result,
        distinctTotalWorkers: grandTotalWorkers,
        distinctSignedWorkers: grandSignedWorkers,
        distinctMissingDuesRevenue,
        secondaryGroups: secondaryGroupsData,
        statusGroups: statusGroups,
        newMembers,
        newMemberDays,
      });
    } catch (error: any) {
      console.error("Failed to fetch organizing employer list:", error);
      res.status(500).json({ message: "Failed to fetch organizing employer list" });
    }
  });

  // GET /api/employers/:employerId/missing-cardchecks - Get workers at employer without signed cardchecks
  app.get("/api/employers/:employerId/missing-cardchecks", requireAuth, btuComponent, cardcheckComponent, requirePermission("staff"), async (req, res) => {
    try {
      const { employerId } = req.params;

      const statusGroups = await getOrganizingStatusGroups();
      const primaryGroup = statusGroups.find(g => g.isPrimary);
      const primaryStatusIds = primaryGroup?.statusIds || [];

      // Get employer info
      const employer = await organizing.getEmployer(employerId);

      if (!employer) {
        return res.status(404).json({ message: "Employer not found" });
      }

      const workerRows = await organizing.getMissingCardchecksForEmployer(employerId, primaryStatusIds);

      const workers = workerRows.map(row => ({
        workerId: row.workerId,
        displayName: row.displayName,
        email: row.email || null,
        phone: row.phone || null,
        bargainingUnitId: row.bargainingUnitId,
        bargainingUnitName: row.bargainingUnitName || 'Unknown',
        invalidReason: row.invalidReason || null,
        employmentStatus: row.employmentStatus || null
      }));

      res.json({
        employer: {
          id: employer.id,
          name: employer.name
        },
        workers,
        totalCount: workers.length
      });
    } catch (error: any) {
      console.error("Failed to fetch missing cardchecks:", error);
      res.status(500).json({ message: "Failed to fetch workers missing cardchecks" });
    }
  });
}

import type { Express, Request, Response, NextFunction } from "express";
import { isUserEmailConflict } from "@shared/utils/user-email";
import { storage } from "../../../../../../server/storage";
import { requireAccess } from "../../../../../../server/services/access-policy-evaluator";
import { requireComponent } from "../../../../../../server/modules/components";
import { z } from "zod";
import { storageLogger } from "../../../../../../server/logger";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<any>;

export function registerTrustProviderContactUserRoutes(app: Express, requireAuth: AuthMiddleware) {
  app.get("/api/trust-provider-contacts/:contactId/user", requireComponent("trust.providers"), requireComponent("trust.providers.login"), requireAuth, requireAccess('trust.provider.manage'), async (req, res) => {
    try {
      const { contactId } = req.params;
      const providerContact = await storage.trustProviderContacts.get(contactId);
      if (!providerContact) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      if (!providerContact.contact.email) {
        return res.status(400).json({
          message: "Contact must have an email address to link a user account",
          hasEmail: false
        });
      }
      const requiredVariable = await storage.variables.getByName('trust_provider_user_roles_required');
      const optionalVariable = await storage.variables.getByName('trust_provider_user_roles_optional');
      const requiredRoleIds: string[] = (Array.isArray(requiredVariable?.value) ? requiredVariable.value : []) as string[];
      const optionalRoleIds: string[] = (Array.isArray(optionalVariable?.value) ? optionalVariable.value : []) as string[];
      const user = await storage.users.getUserByEmail(providerContact.contact.email);
      if (user) {
        const userRoles = await storage.users.getUserRoles(user.id);
        const userRoleIds = userRoles.map(r => r.id);
        return res.json({
          hasUser: true,
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            isActive: user.isActive,
            accountStatus: user.accountStatus,
          },
          userRoleIds,
          requiredRoleIds,
          optionalRoleIds,
          contactEmail: providerContact.contact.email,
        });
      } else {
        return res.json({
          hasUser: false,
          user: null,
          userRoleIds: [],
          requiredRoleIds,
          optionalRoleIds,
          contactEmail: providerContact.contact.email,
        });
      }
    } catch (error) {
      console.error("Error fetching provider contact user:", error);
      res.status(500).json({ message: "Failed to fetch provider contact user" });
    }
  });

  app.post("/api/trust-provider-contacts/:contactId/user", requireComponent("trust.providers"), requireComponent("trust.providers.login"), requireAuth, requireAccess('trust.provider.manage'), async (req, res) => {
    try {
      const { contactId } = req.params;
      const requestSchema = z.object({
        firstName: z.string().optional().nullable(),
        lastName: z.string().optional().nullable(),
        isActive: z.boolean().optional(),
        optionalRoleIds: z.array(z.string()),
      });
      const validationResult = requestSchema.safeParse(req.body);
      if (!validationResult.success) {
        return res.status(400).json({
          message: "Invalid request body",
          errors: validationResult.error.errors
        });
      }
      const { firstName, lastName, isActive, optionalRoleIds } = validationResult.data;
      const providerContact = await storage.trustProviderContacts.get(contactId);
      if (!providerContact) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      if (!providerContact.contact.email) {
        return res.status(400).json({ message: "Contact must have an email address" });
      }
      const requiredVariable = await storage.variables.getByName('trust_provider_user_roles_required');
      const optionalVariable = await storage.variables.getByName('trust_provider_user_roles_optional');
      const requiredRoleIds: string[] = (Array.isArray(requiredVariable?.value) ? requiredVariable.value : []) as string[];
      const optionalRoleIdsFromSettings: string[] = (Array.isArray(optionalVariable?.value) ? optionalVariable.value : []) as string[];
      for (const roleId of optionalRoleIds) {
        if (!optionalRoleIdsFromSettings.includes(roleId)) {
          return res.status(400).json({
            message: `Invalid optional role ID: ${roleId}. Role is not configured as an optional role.`
          });
        }
      }
      let user = await storage.users.getUserByEmail(providerContact.contact.email);
      const isNewUser = !user;
      if (!user) {
        user = await storage.users.createUser({
          email: providerContact.contact.email,
          firstName: firstName || null,
          lastName: lastName || null,
          isActive: isActive !== undefined ? isActive : true,
          accountStatus: 'active',
        });
        storageLogger.info('Storage operation: trust-provider-user.create', {
          module: 'trust-provider-contacts',
          operation: 'createUser',
          entity_id: user.email,
          host_entity_id: providerContact.providerId,
          description: `Created user account "${user.email}" for trust provider contact "${providerContact.contact.displayName}"`,
          meta: {
            userId: user.id,
            contactId: providerContact.id,
            providerId: providerContact.providerId,
            after: {
              email: user.email,
              firstName: user.firstName,
              lastName: user.lastName,
              isActive: user.isActive,
              accountStatus: user.accountStatus,
            }
          }
        });
      } else {
        const beforeState = {
          firstName: user.firstName,
          lastName: user.lastName,
          isActive: user.isActive,
        };
        await storage.users.updateUser(user.id, {
          firstName: firstName !== undefined ? firstName : user.firstName,
          lastName: lastName !== undefined ? lastName : user.lastName,
          isActive: isActive !== undefined ? isActive : user.isActive,
        });
        const changes: Record<string, { from: any; to: any }> = {};
        if (firstName !== undefined && firstName !== beforeState.firstName) {
          changes.firstName = { from: beforeState.firstName, to: firstName };
        }
        if (lastName !== undefined && lastName !== beforeState.lastName) {
          changes.lastName = { from: beforeState.lastName, to: lastName };
        }
        if (isActive !== undefined && isActive !== beforeState.isActive) {
          changes.isActive = { from: beforeState.isActive, to: isActive };
        }
        if (Object.keys(changes).length > 0) {
          const changedFields = Object.keys(changes).join(', ');
          storageLogger.info('Storage operation: trust-provider-user.update', {
            module: 'trust-provider-contacts',
            operation: 'updateUser',
            entity_id: user.email,
            host_entity_id: providerContact.providerId,
            description: `Updated user account "${user.email}" for trust provider contact "${providerContact.contact.displayName}" (changed: ${changedFields})`,
            meta: {
              userId: user.id,
              contactId: providerContact.id,
              providerId: providerContact.providerId,
              before: beforeState,
              changes,
            }
          });
        }
      }
      const currentRoles = await storage.users.getUserRoles(user.id);
      const currentRoleIds = currentRoles.map(r => r.id);
      const rolesAssigned: string[] = [];
      const rolesRemoved: string[] = [];
      for (const roleId of requiredRoleIds) {
        if (!currentRoleIds.includes(roleId)) {
          await storage.users.assignRoleToUser({ userId: user.id, roleId });
          const role = await storage.users.getRole(roleId);
          if (role) {
            rolesAssigned.push(role.name);
          }
        }
      }
      for (const roleId of optionalRoleIds) {
        if (!currentRoleIds.includes(roleId) && !requiredRoleIds.includes(roleId)) {
          await storage.users.assignRoleToUser({ userId: user.id, roleId });
          const role = await storage.users.getRole(roleId);
          if (role) {
            rolesAssigned.push(role.name);
          }
        }
      }
      for (const currentRoleId of currentRoleIds) {
        const isOptional = optionalRoleIdsFromSettings.includes(currentRoleId);
        const isRequired = requiredRoleIds.includes(currentRoleId);
        const isStillSelected = optionalRoleIds.includes(currentRoleId);
        if (isOptional && !isRequired && !isStillSelected) {
          await storage.users.unassignRoleFromUser(user.id, currentRoleId);
          const role = await storage.users.getRole(currentRoleId);
          if (role) {
            rolesRemoved.push(role.name);
          }
        }
      }
      if (rolesAssigned.length > 0) {
        storageLogger.info('Storage operation: trust-provider-user.assignRoles', {
          module: 'trust-provider-contacts',
          operation: 'assignRoles',
          entity_id: user.email,
          host_entity_id: providerContact.providerId,
          description: `Assigned role(s) to "${user.email}" for trust provider contact "${providerContact.contact.displayName}": ${rolesAssigned.join(', ')}`,
          meta: {
            userId: user.id,
            contactId: providerContact.id,
            providerId: providerContact.providerId,
            rolesAssigned,
          }
        });
      }
      if (rolesRemoved.length > 0) {
        storageLogger.info('Storage operation: trust-provider-user.removeRoles', {
          module: 'trust-provider-contacts',
          operation: 'removeRoles',
          entity_id: user.email,
          host_entity_id: providerContact.providerId,
          description: `Removed role(s) from "${user.email}" for trust provider contact "${providerContact.contact.displayName}": ${rolesRemoved.join(', ')}`,
          meta: {
            userId: user.id,
            contactId: providerContact.id,
            providerId: providerContact.providerId,
            rolesRemoved,
          }
        });
      }
      res.json({ message: "User account saved successfully", userId: user.id });
    } catch (error) {
      console.error("Error saving provider contact user:", error);
      if (isUserEmailConflict(error)) {
        return res.status(409).json({ message: "User with this email already exists. Reload before retrying." });
      }
      res.status(500).json({ message: "Failed to save user account" });
    }
  });
}

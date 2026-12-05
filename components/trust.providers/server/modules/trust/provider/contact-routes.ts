import { getDatabaseError } from "@shared/utils/database-error";
import type { Express, Request, Response, NextFunction } from "express";
import { storage } from "../../../../../../server/storage";
import { insertContactSchema } from "@shared/schema";
import { requireAccess } from "../../../../../../server/services/access-policy-evaluator";
import { requireComponent } from "../../../../../../server/modules/components";
import { z } from "zod";
import { contactEmailInput } from "@shared/utils/contact-email";
import { respondContactEmailError } from "../../../../../../server/services/contact-email-access";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<any>;
type PermissionMiddleware = (permissionKey: string) => (req: Request, res: Response, next: NextFunction) => void | Promise<any>;

export function registerTrustProviderContactRoutes(app: Express, requireAuth: AuthMiddleware, requirePermission: PermissionMiddleware) {
  app.get("/api/trust-provider-contacts", requireComponent("trust.providers"), requireAuth, requireAccess('staff'), async (req, res) => {
    try {
      const { providerId, contactName, contactTypeId } = req.query;
      const filters: { providerId?: string; contactName?: string; contactTypeId?: string } = {};
      if (providerId && typeof providerId === 'string') {
        filters.providerId = providerId;
      }
      if (contactName && typeof contactName === 'string') {
        filters.contactName = contactName;
      }
      if (contactTypeId && typeof contactTypeId === 'string') {
        filters.contactTypeId = contactTypeId;
      }
      const providerContacts = await storage.trustProviderContacts.getAll(filters);
      res.json(providerContacts);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch provider contacts" });
    }
  });

  app.get("/api/trust-providers/:providerId/contacts", requireComponent("trust.providers"), requireAuth, requireAccess('staff'), async (req, res) => {
    try {
      const { providerId } = req.params;
      const contacts = await storage.trustProviderContacts.listByProvider(providerId);
      res.json(contacts);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch provider contacts" });
    }
  });

  app.post("/api/trust-providers/:providerId/contacts", requireComponent("trust.providers"), requireAuth, requireAccess('admin'), async (req, res) => {
    try {
      const { providerId } = req.params;
      const parsed = insertContactSchema.extend({
        email: z.string().trim().email("Valid email is required"),
        contactTypeId: z.string().optional().nullable(),
        position: z.string().optional().nullable()
      }).safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid contact data", errors: parsed.error.errors });
      }
      const { contactTypeId, position, email, ...contactFields } = parsed.data;
      const trimmedEmail = email?.trim() || null;
      if (!trimmedEmail) {
        return res.status(400).json({ message: "Email is required for provider contacts" });
      }
      let contact;
      let linked = false;
      const existingContact = await storage.contacts.getContactByEmail(trimmedEmail);
      if (existingContact) {
        contact = existingContact;
        linked = true;
      } else {
        contact = await storage.contacts.createContact({ ...contactFields, email: trimmedEmail });
      }
      const providerContact = await storage.trustProviderContacts.create({
        contactId: contact.id,
        providerId,
        contactTypeId: contactTypeId || null,
        position: position ?? null,
      });
      res.status(201).json({ providerContact, contact, ...(linked ? { linked: true } : {}) });
    } catch (error: any) {
      if (respondContactEmailError(res, error)) return;
      if (error.message === "This contact is already linked to this provider") {
        return res.status(409).json({ message: error.message });
      }
      if (getDatabaseError(error)?.code === '23505' && getDatabaseError(error)?.constraint === 'contacts_email_unique') {
        return res.status(409).json({ message: "A contact with this email already exists." });
      }
      res.status(500).json({ message: "Failed to create provider contact" });
    }
  });

  app.get("/api/trust-provider-contacts/:id", requireComponent("trust.providers"), requireAuth, requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const providerContact = await storage.trustProviderContacts.get(id);
      if (!providerContact) {
        res.status(404).json({ message: "Provider contact not found" });
        return;
      }
      res.json(providerContact);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch provider contact" });
    }
  });

  app.patch("/api/trust-provider-contacts/:id", requireComponent("trust.providers"), requireAuth, requireAccess('admin'), async (req, res) => {
    try {
      const { id } = req.params;
      const updateSchema = z.object({
        contactTypeId: z.string().nullable().optional(),
        position: z.string().nullable().optional(),
      });
      const parsed = updateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid data", errors: parsed.error.errors });
      }
      const updateData: { contactTypeId?: string | null; position?: string | null } = {};
      if ("contactTypeId" in req.body) updateData.contactTypeId = parsed.data.contactTypeId ?? null;
      if ("position" in req.body) updateData.position = parsed.data.position ?? null;
      const result = await storage.trustProviderContacts.update(id, updateData);
      if (!result) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ message: "Failed to update provider contact" });
    }
  });

  app.patch("/api/trust-provider-contacts/:id/contact/email", requireComponent("trust.providers"), requireAuth, requireAccess('admin'), async (req, res) => {
    try {
      const { id } = req.params;
      const emailSchema = z.object({ email: contactEmailInput });
      const parsed = emailSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid email", errors: parsed.error.errors });
      }
      const { email } = parsed.data;
      const result = await storage.trustProviderContacts.updateContactEmail(id, email);
      if (!result) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      res.json(result);
    } catch (error) {
      if (respondContactEmailError(res, error)) return;
      res.status(500).json({ message: "Failed to update contact email" });
    }
  });

  app.patch("/api/trust-provider-contacts/:id/contact/name", requireComponent("trust.providers"), requireAuth, requireAccess('admin'), async (req, res) => {
    try {
      const { id } = req.params;
      const nameSchema = z.object({
        title: z.string().optional(),
        given: z.string().optional(),
        middle: z.string().optional(),
        family: z.string().optional(),
        generational: z.string().optional(),
        credentials: z.string().optional(),
      });
      const parsed = nameSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid name data", errors: parsed.error.errors });
      }
      const result = await storage.trustProviderContacts.updateContactName(id, parsed.data);
      if (!result) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ message: "Failed to update contact name" });
    }
  });

  app.get("/api/trust-provider-contacts/:id/providers", requireComponent("trust.providers"), requireAuth, requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const providerContact = await storage.trustProviderContacts.get(id);
      if (!providerContact) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      const links = await storage.trustProviderContacts.listByContactId(providerContact.contactId);
      res.json(links);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch provider links" });
    }
  });

  app.post("/api/trust-provider-contacts/:id/providers", requireComponent("trust.providers"), requireAuth, requireAccess('staff'), async (req, res) => {
    try {
      const { id } = req.params;
      const parsed = z.object({
        providerId: z.string().uuid(),
        contactTypeId: z.string().uuid().nullable().optional(),
        position: z.string().nullable().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid data", errors: parsed.error.errors });
      }
      const providerContact = await storage.trustProviderContacts.get(id);
      if (!providerContact) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      const result = await storage.trustProviderContacts.create({
        contactId: providerContact.contactId,
        providerId: parsed.data.providerId,
        contactTypeId: parsed.data.contactTypeId || null,
        position: parsed.data.position ?? null,
      });
      res.status(201).json(result);
    } catch (error: any) {
      if (error.message === "This contact is already linked to this provider") {
        return res.status(409).json({ message: error.message });
      }
      res.status(500).json({ message: "Failed to link contact to provider" });
    }
  });

  app.delete("/api/trust-provider-contacts/:pcId/providers/:linkId", requireComponent("trust.providers"), requireAuth, requireAccess('staff'), async (req, res) => {
    try {
      const { pcId, linkId } = req.params;
      const sourceContact = await storage.trustProviderContacts.get(pcId);
      if (!sourceContact) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      const allLinks = await storage.trustProviderContacts.listByContactId(sourceContact.contactId);
      const linkToDelete = allLinks.find(l => l.id === linkId);
      if (!linkToDelete) {
        return res.status(404).json({ message: "Provider link not found for this contact" });
      }
      if (allLinks.length <= 1) {
        return res.status(400).json({ message: "Cannot remove the last provider association. A contact must be linked to at least one provider." });
      }
      if (linkId === pcId) {
        return res.status(400).json({ message: "Cannot remove the current provider-contact link. Navigate to a different provider's view of this contact to remove this association." });
      }
      const deleted = await storage.trustProviderContacts.delete(linkId);
      if (!deleted) {
        return res.status(404).json({ message: "Provider link not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to remove provider link" });
    }
  });

  app.delete("/api/trust-provider-contacts/:id", requireComponent("trust.providers"), requireAuth, requireAccess('admin'), async (req, res) => {
    try {
      const { id } = req.params;
      const deleted = await storage.trustProviderContacts.delete(id);
      if (!deleted) {
        return res.status(404).json({ message: "Provider contact not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete provider contact" });
    }
  });
}

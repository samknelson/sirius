import { associatedDocumentPolicy } from "@shared/document-access-policy";
import type { Express, Request, Response, NextFunction } from "express";
import { storage } from "../storage";
import { insertFileSchema } from "@shared/schema";
import { requireAccess, checkAccess, buildContext } from "../services/access-policy-evaluator";
import {
  fileSystemService,
  isFileSystemConfigured,
  getFileSystemConfig,
  FileSystemNotConfiguredError,
  FilePathTraversalError,
} from "../services/files";
import { createBoundedUpload } from "../middleware/bounded-upload";
import { logger } from "../logger";
import { sendFileResponse, fileDeliveryUrl } from "../services/files/serving-policy";
import { updateFileInlineApproval } from "../services/files/inline-approval";
import { getEntityFileContext } from "../services/entity-files/registry";
import { isTemplateAsset, AttachmentError } from "../services/entity-files/template-assets";

/**
 * For files owned by the entity-files framework (entityType
 * `entity-files:<context>`), the user-editable display name lives on the
 * context's join row, not on the files row. Falls back to the original
 * filename on any miss.
 */
async function resolveDownloadName(file: {
  fileName: string;
  entityType: string | null;
  entityId: string | null;
  id: string;
}): Promise<string> {
  const prefix = "entity-files:";
  if (!file.entityType?.startsWith(prefix) || !file.entityId) {
    return file.fileName;
  }
  try {
    const context = getEntityFileContext(file.entityType.slice(prefix.length));
    if (!context) return file.fileName;
    const record = context.adapter
      ? await context.adapter.getByFileId(file.entityId, file.id)
      : await storage.entityFiles.getByFileId(context.id, file.entityId, file.id);
    return record?.name || file.fileName;
  } catch (error) {
    logger.warn("Failed to resolve attachment display name; using original filename", {
      service: "files",
      fileId: file.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return file.fileName;
  }
}

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<any>;
type PermissionMiddleware = (permissionKey: string) => (req: Request, res: Response, next: NextFunction) => void | Promise<any>;

const upload = createBoundedUpload(50 * 1024 * 1024);

export function registerFileRoutes(
  app: Express, 
  requireAuth: AuthMiddleware, 
  requirePermission: PermissionMiddleware
) {
  app.post("/api/files", 
    requireAuth,
    upload.single('file'),
    async (req, res) => {
      try {
        if (!req.file) {
          return res.status(400).json({ message: "No file provided" });
        }

        const { entityType, entityId, fileSystemId, metadata } = req.body;
        if (!fileSystemId || typeof fileSystemId !== 'string') {
          return res.status(400).json({
            message: "fileSystemId is required — specify which configured filesystem the file belongs to.",
          });
        }
        
        if (!req.user) {
          return res.status(401).json({ message: "Authentication required" });
        }

        const context = await buildContext(req);
        
        // Check access based on entity type and id if provided
        // This allows users to upload files to entities they can edit
        if (entityType && entityId) {
          // Map entity types to their edit policies
          const entityPolicyMap: Record<string, string> = {
            'esig': 'esig.edit',
            'worker': 'worker.edit',
            'employer': 'employer.view',
            // Add more entity types as needed
          };
          
          const policyToCheck = associatedDocumentPolicy(entityType, "edit", "file", entityPolicyMap[entityType]);
          
          if (!policyToCheck) {
            // Unknown entity type - deny access to prevent bypass
            logger.warn('File upload denied - unrecognized entity type', {
              service: 'files',
              userId: (req.user as any).id,
              entityType,
              entityId,
            });
            return res.status(400).json({ message: "Unrecognized entity type" });
          }
          
          const accessResult = await checkAccess(policyToCheck, context.user, entityId);
          if (!accessResult.granted) {
            logger.warn('File upload denied - insufficient entity access', {
              service: 'files',
              userId: (req.user as any).id,
              entityType,
              entityId,
              policy: policyToCheck,
            });
            return res.status(403).json({ message: "Insufficient permissions to upload to this entity" });
          }

        } else if (entityType || entityId) {
          // Partial entity context provided - require both
          return res.status(400).json({ message: "Both entityType and entityId are required for entity-scoped uploads" });
        } else {
          // No entity context - fall back to files.upload permission check
          const hasUploadPermission = await checkAccess('files.upload', context.user);
          if (!hasUploadPermission.granted) {
            return res.status(403).json({ message: "Insufficient permissions to upload files" });
          }
        }

        if (!isFileSystemConfigured(fileSystemId)) {
          return res.status(503).json({
            message: `Filesystem "${fileSystemId}" is not configured. An operator must define it in the FILESYSTEMS environment variable.`,
          });
        }

        // Create ordering: upload the object FIRST, insert the row second.
        // A failed insert leaves an orphan object (sweepable), never a row
        // pointing at nothing.
        const uploadResult = await fileSystemService.upload({
          fileSystemId,
          fileName: req.file.originalname,
          fileContent: req.file.buffer,
          mimeType: req.file.mimetype,
        });

        const fileData = {
          fileName: req.file.originalname,
          storagePath: uploadResult.storagePath,
          mimeType: req.file.mimetype,
          size: uploadResult.size,
          uploadedBy: context.user?.id,
          entityType: entityType || null,
          entityId: entityId || null,
          fileSystemId,
          metadata: metadata ? JSON.parse(metadata) : null,
        };

        const validatedData = insertFileSchema.parse(fileData);
        const file = await storage.files.create(validatedData);
        
        res.status(201).json(file);
      } catch (error) {
        console.error('File upload error:', error);
        if (error instanceof Error && error.name === "ZodError") {
          res.status(400).json({ message: "Invalid file data", error });
        } else if (error instanceof FileSystemNotConfiguredError) {
          res.status(503).json({ message: error.message });
        } else {
          res.status(500).json({ message: "Failed to upload file" });
        }
      }
    }
  );

  app.get("/api/files", requireAuth, async (req, res) => {
    try {
      const { entityType, entityId, uploadedBy } = req.query;
      
      const filters: { entityType?: string; entityId?: string; uploadedBy?: string } = {};
      if (entityType) filters.entityType = entityType as string;
      if (entityId) filters.entityId = entityId as string;
      if (uploadedBy) filters.uploadedBy = uploadedBy as string;

      const files = await storage.files.list(filters);
      
      const filteredFiles = [];
      const context = await buildContext(req);
      for (const file of files) {
        try {
          const result = await checkAccess('file.read', context.user, file.id);
          if (result.granted) {
            filteredFiles.push(file);
          }
        } catch (e) {
        }
      }
      
      res.json(filteredFiles);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch files" });
    }
  });

  app.get("/api/files/:id", requireAccess('file.read', (req) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const file = await storage.files.getById(id);
      
      if (!file) {
        return res.status(404).json({ message: "File not found" });
      }

      res.json(file);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch file" });
    }
  });

  app.get("/api/files/:id/download", requireAccess('file.read', (req) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      const file = await storage.files.getById(id);
      
      if (!file) {
        return res.status(404).json({ message: "File not found" });
      }

      const fileContent = await fileSystemService.download(file.fileSystemId, file.storagePath);
      
      await sendFileResponse(res, file, fileContent, await resolveDownloadName(file), req.query.download === '1');
    } catch (error) {
      console.error('File download error:', error);
      if (error instanceof FileSystemNotConfiguredError) {
        return res.status(503).json({ message: error.message });
      }
      res.status(500).json({ message: "Failed to download file" });
    }
  });

  app.get("/api/files/:id/url", requireAccess('file.read', (req) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      
      const file = await storage.files.getById(id);
      
      if (!file) {
        return res.status(404).json({ message: "File not found" });
      }

      res.setHeader("Cache-Control", "no-store");
      res.json({ url: fileDeliveryUrl(file.id, req.query.download === "1"), expiresIn: 0 });
    } catch (error) {
      console.error('Generate signed URL error:', error);
      if (error instanceof FileSystemNotConfiguredError) {
        return res.status(503).json({ message: error.message });
      }
      res.status(500).json({ message: "Failed to generate signed URL" });
    }
  });

  // Separate from file.update: ordinary upload/edit rights cannot self-approve.
  app.put("/api/files/:id/inline-approval",
    requireAuth,
    requireAccess("file.read", (req) => req.params.id),
    requireAccess("admin"),
    async (req, res) => {
      if (!req.body || Object.keys(req.body).length !== 1 || typeof req.body.trusted !== "boolean") {
        return res.status(400).json({ message: "Provide only trusted as a boolean." });
      }
      try {
        const result = await updateFileInlineApproval(req.params.id, req.body.trusted);
        res.setHeader("Cache-Control", "no-store");
        return res.json(result);
      } catch (error) {
        if (error instanceof AttachmentError) return res.status(error.status).json({ message: error.message });
        if (error instanceof FileSystemNotConfiguredError) return res.status(503).json({ message: error.message });
        logger.error("File inline approval failed", { service: "files", error });
        return res.status(500).json({ message: "Failed to change file inline approval" });
      }
    });

  app.patch("/api/files/:id", requireAccess('file.update', (req) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      
      const existing = await storage.files.getById(id);
      if (!existing) {
        return res.status(404).json({ message: "File not found" });
      }
      if (isTemplateAsset(existing)) return res.status(409).json({ message: "Published template images are retained and immutable." });
      if (existing.entityType === "entity-files:wizard" || existing.entityType === "wizard") {
        const { wizardAttachmentMutationRefusal, s1WizardAttachmentRefusal } = await import("../plugins/wizards/attachments");
        const refusal = s1WizardAttachmentRefusal(existing) ?? await wizardAttachmentMutationRefusal(existing.entityId);
        if (refusal) return res.status(409).json({ message: refusal });
      }

      // Only metadata is client-editable; fileSystemId/storagePath/status are
      // managed by the service layer and the consistency sweep.
      const allowedUpdates = ['metadata'];
      const updates: any = {};
      for (const key of allowedUpdates) {
        if (req.body[key] !== undefined) {
          updates[key] = req.body[key];
        }
      }

      const validatedData = insertFileSchema.partial().parse(updates);
      const file = await storage.files.update(id, validatedData);
      
      if (!file) {
        return res.status(404).json({ message: "File not found" });
      }

      res.json(file);
    } catch (error) {
      if (error instanceof Error && error.name === "ZodError") {
        res.status(400).json({ message: "Invalid file data", error });
      } else {
        res.status(500).json({ message: "Failed to update file" });
      }
    }
  });

  app.delete("/api/files/:id", requireAccess('file.delete', (req) => req.params.id), async (req, res) => {
    try {
      const { id } = req.params;
      
      const existing = await storage.files.getById(id);
      if (!existing) {
        return res.status(404).json({ message: "File not found" });
      }
      if (isTemplateAsset(existing)) return res.status(409).json({ message: "Published template images are retained and immutable." });
      if (existing.entityType === "entity-files:wizard" || existing.entityType === "wizard") {
        const { wizardAttachmentMutationRefusal, s1WizardAttachmentRefusal } = await import("../plugins/wizards/attachments");
        const refusal = s1WizardAttachmentRefusal(existing) ?? await wizardAttachmentMutationRefusal(existing.entityId);
        if (refusal) return res.status(409).json({ message: refusal });
      }

      // Delete ordering: remove the row FIRST, then the object. A failed
      // object delete leaves an orphan object (sweepable), never a row
      // pointing at nothing.
      const deleted = await storage.files.delete(id);
      if (!deleted) {
        return res.status(404).json({ message: "File not found" });
      }

      try {
        await fileSystemService.remove(existing.fileSystemId, existing.storagePath);
      } catch (error) {
        logger.warn('File row deleted but object removal failed - orphan object left for sweep', {
          service: 'files',
          fileId: id,
          fileSystemId: existing.fileSystemId,
          storagePath: existing.storagePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      res.json({ message: "File deleted successfully" });
    } catch (error) {
      console.error('File deletion error:', error);
      res.status(500).json({ message: "Failed to delete file" });
    }
  });

  // Public serving route: files on a PUBLIC filesystem are readable without
  // auth at a stable app URL. ALL providers use the same controlled response;
  // remote redirects would bypass content verification and isolation headers.
  app.get(/^\/public-files\/([^/]+)\/(.+)$/, async (req, res) => {
    const fileSystemId = req.params[0];
    const storagePath = req.params[1];
    try {
      if (!isFileSystemConfigured(fileSystemId)) {
        return res.status(404).json({ message: "Not found" });
      }
      const config = getFileSystemConfig(fileSystemId);
      if (config.access !== 'public') {
        // Private filesystems are never exposed here — indistinguishable
        // from a missing file to avoid leaking configuration.
        return res.status(404).json({ message: "Not found" });
      }

      // Only serve objects that a live files row points at, so this route
      // cannot be used to probe arbitrary paths.
      const fileRow = await storage.files.getByStoragePath(storagePath, fileSystemId);
      if (!fileRow || fileRow.status !== 'live') {
        return res.status(404).json({ message: "Not found" });
      }

      const content = await fileSystemService.download(fileSystemId, storagePath);
      return await sendFileResponse(res, fileRow, content, fileRow.fileName, req.query.download === '1');
    } catch (error) {
      if (error instanceof FilePathTraversalError) {
        return res.status(400).json({ message: "Invalid path" });
      }
      logger.error('Public file serving error', {
        service: 'files',
        fileSystemId,
        error: error instanceof Error ? error.message : String(error),
      });
      return res.status(500).json({ message: "Failed to serve file" });
    }
  });
}

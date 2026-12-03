import { registerFloodPlugin } from "../registry";
import { POSTAL_PDF_PREVIEW_FLOOD_EVENT } from "../../../../flood/constants";

// Each accepted preview launches Chromium. Bucket by the effective user so
// masquerading follows the account whose permissions are in effect.
registerFloodPlugin({
  id: POSTAL_PDF_PREVIEW_FLOOD_EVENT, name: "Postal PDF preview", singleton: true,
  description: "Limits staff postal PDF previews per user; each preview launches a browser renderer.",
  defaults: { threshold: 20, windowSeconds: 60 },
  getIdentifier(context) {
    if (!context.userId) throw new Error("userId is required for postal-pdf-preview flood event");
    return context.userId;
  },
  async resolveIdentifierName(identifier) {
    const { storage } = await import("../../../../storage");
    const user = await storage.users.getUser(identifier);
    return user ? (user.firstName && user.lastName
      ? `${user.firstName} ${user.lastName}`.trim() : user.email || null) : null;
  },
});

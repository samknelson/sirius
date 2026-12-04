// shared/system-service-roles.ts
var SYSTEM_SERVICE_ROLE_ENTRIES = [
  {
    id: "static",
    name: "Static application",
    description: "Serves the built single-page application and every non-API static asset.",
    detail: {
      routeScope: "Every request outside /api."
    }
  },
  {
    id: "api-ws",
    name: "Web services API",
    description: "Serves credential-authenticated web service operations under /api/ws.",
    detail: {
      routeScope: "/api/ws and its descendants only."
    }
  },
  {
    id: "api-user",
    name: "User API",
    description: "Serves the application API outside the web service mount, including catalogs.",
    detail: {
      routeScope: "Every /api request other than /api/ws and its descendants."
    }
  }
];
function getSystemServiceRoleEntries() {
  return SYSTEM_SERVICE_ROLE_ENTRIES;
}
function classifySystemServicePath(path) {
  if (path === "/api/ws" || path.startsWith("/api/ws/")) return "api-ws";
  if (path === "/api" || path.startsWith("/api/")) return "api-user";
  return "static";
}

export {
  getSystemServiceRoleEntries,
  classifySystemServicePath
};

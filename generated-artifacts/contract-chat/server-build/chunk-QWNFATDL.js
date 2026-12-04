import {
  getPlatformEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";

// server/services/container-facts.ts
init_env_registry();
import { existsSync, readFileSync } from "node:fs";
import { hostname, platform as osPlatform, release as osRelease } from "node:os";
var ECS_METADATA_TIMEOUT_MS = 1500;
var ECS_METADATA_ALLOWED_HOSTS = /* @__PURE__ */ new Set([
  "169.254.170.2",
  "169.254.170.23",
  "[fd00:ec2::23]"
]);
var PLATFORM_LABELS = {
  ecs: "Amazon ECS",
  kubernetes: "Kubernetes",
  replit: "Replit Deployment",
  docker: "Container (no orchestrator identified)",
  host: "Directly on a host (not containerised)",
  unknown: "Could not be determined"
};
function readTextFile(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return void 0;
  }
}
function detectRuntimeFromCgroup(cgroup) {
  if (!cgroup) return null;
  if (cgroup.includes("kubepods")) return "kubernetes";
  if (cgroup.includes("/ecs/")) return "ecs";
  if (cgroup.includes("docker")) return "docker";
  if (cgroup.includes("containerd")) return "containerd";
  if (cgroup.includes("libpod") || cgroup.includes("podman")) return "podman";
  return null;
}
async function fetchEcsMetadata(uri) {
  let target;
  try {
    target = new URL(`${uri.replace(/\/+$/, "")}/task`);
  } catch {
    return {
      reachable: false,
      reason: "The task metadata endpoint address is not a valid URL."
    };
  }
  if (target.protocol !== "http:" || !ECS_METADATA_ALLOWED_HOSTS.has(target.host.replace(/:\d+$/, "")) || target.username !== "" || target.password !== "") {
    return {
      reachable: false,
      reason: "The task metadata endpoint address is not the link-local address AWS injects, so it was not contacted."
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ECS_METADATA_TIMEOUT_MS);
  try {
    const response = await fetch(target, {
      signal: controller.signal,
      // A redirect would move the request off the address just validated, so
      // it is a refusal rather than something to follow.
      redirect: "manual"
    });
    if (response.type === "opaqueredirect" || response.status >= 300 && response.status < 400) {
      return {
        reachable: false,
        reason: "The task metadata service redirected the request, which is not followed."
      };
    }
    if (!response.ok) {
      return {
        reachable: false,
        reason: `The task metadata service answered with HTTP ${response.status}.`
      };
    }
    const body = await response.json();
    const str = (key) => {
      const value = body[key];
      return typeof value === "string" && value !== "" ? value : void 0;
    };
    return {
      reachable: true,
      metadata: {
        cluster: str("Cluster"),
        family: str("Family"),
        revision: str("Revision"),
        taskArn: str("TaskARN"),
        desiredStatus: str("DesiredStatus"),
        knownStatus: str("KnownStatus"),
        launchType: str("LaunchType"),
        availabilityZone: str("AvailabilityZone"),
        serviceName: str("ServiceName")
      }
    };
  } catch (error) {
    const message = error instanceof Error && error.name === "AbortError" ? `The task metadata service did not answer within ${ECS_METADATA_TIMEOUT_MS}ms.` : `The task metadata service could not be reached \u2014 ${error instanceof Error ? error.message : String(error)}`;
    return { reachable: false, reason: message };
  } finally {
    clearTimeout(timer);
  }
}
function deriveSupervision(input) {
  const { platform, isPid1, pid, ecs } = input;
  let supervised;
  let supervisionReason;
  switch (platform) {
    case "ecs":
      if (ecs?.reachable && ecs.metadata?.serviceName) {
        supervised = true;
        supervisionReason = `This task belongs to the ECS service "${ecs.metadata.serviceName}", and a service starts a replacement task when one stops.`;
      } else if (ecs?.reachable) {
        supervised = null;
        supervisionReason = "The ECS task metadata does not name a service, so this may be a one-off task started by hand. ECS replaces a stopped task only when it belongs to a service; a one-off task is not replaced.";
      } else {
        supervised = null;
        supervisionReason = "The ECS task metadata could not be read, so whether this task belongs to a service is unknown. Only a service task is replaced when it stops.";
      }
      break;
    case "kubernetes":
      supervised = null;
      supervisionReason = "The pod's restart policy is set in the pod specification and is not visible from inside the container. It is commonly Always, but a pod set to Never is legal and this container cannot tell which applies to it.";
      break;
    case "replit":
      supervised = true;
      supervisionReason = "The Replit deployment supervisor starts a fresh process when this one exits. That is a property of the platform rather than a per-deployment setting.";
      break;
    case "docker":
      supervised = null;
      supervisionReason = "A container's restart policy is set outside the container and cannot be read from inside it. Whether anything starts a replacement is not knowable here.";
      break;
    case "host":
      supervised = null;
      supervisionReason = "This process is not running in a container, so there is no container supervisor. Whether a service manager would start it again cannot be determined from inside the process.";
      break;
    default:
      supervised = null;
      supervisionReason = "The environment could not be identified, so nothing can be said about whether a replacement process would be started.";
      break;
  }
  let supervisionPid1Downgraded = false;
  if (supervised === true && !isPid1) {
    supervised = null;
    supervisionPid1Downgraded = true;
    supervisionReason = `${supervisionReason} However, this process is not the container's entry process (it is process ${pid}), so ending it may not end the container \u2014 in which case the supervisor never sees a stop and starts nothing.`;
  }
  return { supervised, supervisionReason, supervisionPid1Downgraded };
}
async function getContainerFacts() {
  const evidence = [];
  const dockerEnvPresent = existsSync("/.dockerenv");
  const podmanEnvPresent = existsSync("/run/.containerenv");
  const cgroup = readTextFile("/proc/1/cgroup") ?? readTextFile("/proc/self/cgroup");
  const runtimeHint = detectRuntimeFromCgroup(cgroup);
  if (dockerEnvPresent) {
    evidence.push({
      id: "dockerenv",
      label: "Docker marker file (/.dockerenv)",
      finding: "present",
      supports: "This process is running inside a container."
    });
  }
  if (podmanEnvPresent) {
    evidence.push({
      id: "containerenv",
      label: "Podman marker file (/run/.containerenv)",
      finding: "present",
      supports: "This process is running inside a container."
    });
  }
  if (runtimeHint) {
    evidence.push({
      id: "cgroup",
      label: "Control group membership",
      finding: `names "${runtimeHint}"`,
      supports: `The container runtime appears to be ${runtimeHint}.`
    });
  } else if (cgroup !== void 0) {
    evidence.push({
      id: "cgroup",
      label: "Control group membership",
      finding: "no container runtime named",
      supports: "No container runtime could be identified from control groups."
    });
  } else {
    evidence.push({
      id: "cgroup",
      label: "Control group membership",
      finding: "not readable",
      supports: "This system exposes no control-group file to inspect."
    });
  }
  const inContainer = dockerEnvPresent || podmanEnvPresent || runtimeHint !== null ? true : cgroup !== void 0 ? false : null;
  const pid = process.pid;
  const isPid1 = pid === 1;
  evidence.push({
    id: "pid",
    label: "Process id",
    finding: String(pid),
    supports: isPid1 ? "This process is the container's entry process; ending it ends the container." : "This process is not the entry process, so ending it may not end the container."
  });
  const ecsMetadataUri = getPlatformEnvironmentVariable("ECS_CONTAINER_METADATA_URI_V4") || getPlatformEnvironmentVariable("ECS_CONTAINER_METADATA_URI");
  const kubernetesHost = getPlatformEnvironmentVariable("KUBERNETES_SERVICE_HOST");
  const awsExecutionEnv = getPlatformEnvironmentVariable("AWS_EXECUTION_ENV");
  const replitDeployment = getPlatformEnvironmentVariable("REPLIT_DEPLOYMENT") === "1";
  if (ecsMetadataUri) {
    evidence.push({
      id: "ecs-metadata-uri",
      label: "ECS task metadata endpoint",
      finding: "injected into the environment",
      supports: "Amazon ECS is running this task."
    });
  }
  if (awsExecutionEnv) {
    evidence.push({
      id: "aws-execution-env",
      label: "AWS execution environment",
      finding: awsExecutionEnv,
      supports: "The AWS runtime identifies itself in the environment."
    });
  }
  if (kubernetesHost) {
    evidence.push({
      id: "kubernetes",
      label: "Kubernetes API service address",
      finding: "injected into the environment",
      supports: "A Kubernetes kubelet is running this container."
    });
  }
  if (replitDeployment) {
    evidence.push({
      id: "replit",
      label: "Replit deployment marker",
      finding: "set",
      supports: "This process is running inside a Replit deployment."
    });
  }
  let platform;
  let confidence;
  if (ecsMetadataUri) {
    platform = "ecs";
    confidence = "high";
  } else if (kubernetesHost) {
    platform = "kubernetes";
    confidence = "high";
  } else if (replitDeployment) {
    platform = "replit";
    confidence = "high";
  } else if (inContainer === true) {
    platform = "docker";
    confidence = "medium";
  } else if (inContainer === false) {
    platform = "host";
    confidence = "medium";
  } else {
    platform = "unknown";
    confidence = "unknown";
  }
  const ecs = ecsMetadataUri ? await fetchEcsMetadata(ecsMetadataUri) : null;
  if (ecs && !ecs.reachable) {
    evidence.push({
      id: "ecs-metadata",
      label: "ECS task metadata document",
      finding: "not retrieved",
      supports: ecs.reason ?? "The task metadata could not be read."
    });
  } else if (ecs?.metadata) {
    evidence.push({
      id: "ecs-metadata",
      label: "ECS task metadata document",
      finding: "retrieved",
      supports: "Cluster, family and revision are known for this task."
    });
  }
  const { supervised, supervisionReason, supervisionPid1Downgraded } = deriveSupervision({
    platform,
    isPid1,
    pid,
    ecs
  });
  let siblingInstancesPossible;
  let siblingReason;
  switch (platform) {
    case "ecs":
      siblingInstancesPossible = true;
      siblingReason = "An ECS service can run several tasks behind the same load balancer. This process can only end itself \u2014 the other tasks keep running the old configuration.";
      break;
    case "kubernetes":
      siblingInstancesPossible = true;
      siblingReason = "A Kubernetes deployment can run several replicas. This process can only end itself \u2014 the other replicas keep running the old configuration.";
      break;
    case "replit":
      siblingInstancesPossible = false;
      siblingReason = "A Replit deployment serves this application from a single process.";
      break;
    default:
      siblingInstancesPossible = null;
      siblingReason = "Whether other instances of this application are serving alongside this one cannot be determined from inside the process.";
      break;
  }
  return {
    platform,
    platformLabel: PLATFORM_LABELS[platform],
    confidence,
    inContainer,
    pid,
    isPid1,
    containerRuntimeHint: runtimeHint,
    supervised,
    supervisionReason,
    supervisionPid1Downgraded,
    siblingInstancesPossible,
    siblingReason,
    evidence,
    ecs,
    nodeVersion: process.version,
    osPlatform: osPlatform(),
    osRelease: osRelease(),
    hostname: hostname(),
    gatheredAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

export {
  getContainerFacts
};

import { SCHEMA_VERSION } from "./contracts.js";
import { CloudError, type PortName } from "./errors.js";
import { createUnconfiguredPorts } from "./ports.js";

export interface CandidateStatus {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly service: "jadera-agent-server";
  readonly profile: "candidate";
  readonly state: "created" | "running" | "stopped";
  readonly live: boolean;
  readonly ready: boolean;
  readonly unavailable: readonly PortName[];
  readonly scheduler: "disabled";
}

/** Process lifecycle only. The composition root deliberately has no real adapters. */
export function createCandidate() {
  const ports = createUnconfiguredPorts();
  let state: CandidateStatus["state"] = "created";
  const status = (): CandidateStatus => {
    const unavailable = (Object.keys(ports) as PortName[]).filter(name => !ports[name].configured);
    return Object.freeze({
      schemaVersion: SCHEMA_VERSION, service: "jadera-agent-server", profile: "candidate", state,
      live: state === "running", ready: state === "running" && unavailable.length === 0,
      unavailable: Object.freeze(unavailable), scheduler: "disabled",
    });
  };
  return Object.freeze({
    status,
    start(): CandidateStatus {
      if (state === "stopped") throw new CloudError("LIFECYCLE_INVALID");
      state = "running";
      return status();
    },
    stop(): CandidateStatus { state = "stopped"; return status(); },
    assertReady(): void { if (!status().ready) throw new CloudError("NOT_READY"); },
  });
}

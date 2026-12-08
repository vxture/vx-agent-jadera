import type { CommandEnvelope, ScopeBinding } from "./contracts.js";
import { CloudError, type PortName } from "./errors.js";
import { assertResourceScope, assertScope, type IdentityPort, type Scope } from "./scope.js";

export interface ResourceRef extends ScopeBinding {
  readonly resourceId: string;
  readonly versionId: string;
  readonly sha256: string;
}
export interface TransactionContext { readonly scope: Scope }
export interface PersistencePort {
  readonly configured: boolean;
  transaction<T>(scope: Scope, action: string, work: (transaction: TransactionContext) => Promise<T>): Promise<T>;
}
export interface ObjectPort {
  readonly configured: boolean;
  read(scope: Scope, resource: ResourceRef): Promise<AsyncIterable<Uint8Array>>;
  write(scope: Scope, resource: ResourceRef, content: AsyncIterable<Uint8Array>): Promise<void>;
}
export interface CapabilityPort {
  readonly configured: boolean;
  execute(scope: Scope, command: CommandEnvelope): Promise<unknown>;
}
export interface DocumentPort {
  readonly configured: boolean;
  execute(scope: Scope, operation: "view" | "edit" | "convert", resource: ResourceRef): Promise<unknown>;
}
export interface ServicePorts {
  readonly identity: IdentityPort;
  readonly persistence: PersistencePort;
  readonly objects: ObjectPort;
  readonly capabilities: CapabilityPort;
  readonly documents: DocumentPort;
}
const unavailable = (port: PortName): never => { throw new CloudError("DEPENDENCY_UNAVAILABLE", port); };

/** No adapters are installed by R1.1. None of these methods performs a side effect. */
export function createUnconfiguredPorts(): ServicePorts {
  return Object.freeze({
    identity: Object.freeze<IdentityPort>({
      configured: false,
      async authenticate() { return unavailable("identity"); },
    }),
    persistence: Object.freeze<PersistencePort>({
      configured: false,
      async transaction(scope, action, _work) {
        assertScope(scope, action);
        return unavailable("persistence");
      },
    }),
    objects: Object.freeze<ObjectPort>({
      configured: false,
      async read(scope, resource) {
        assertResourceScope(scope, "file.read", resource);
        return unavailable("objects");
      },
      async write(scope, resource, _content) {
        assertResourceScope(scope, "file.write", resource);
        return unavailable("objects");
      },
    }),
    capabilities: Object.freeze<CapabilityPort>({
      configured: false,
      async execute(scope, _command) {
        assertScope(scope, "capability.invoke");
        return unavailable("capabilities");
      },
    }),
    documents: Object.freeze<DocumentPort>({
      configured: false,
      async execute(scope, operation, resource) {
        if (!["view", "edit", "convert"].includes(operation)) throw new CloudError("CONTRACT_INVALID");
        assertResourceScope(scope, `document.${operation}`, resource);
        return unavailable("documents");
      },
    }),
  });
}

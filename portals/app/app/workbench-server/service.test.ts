import {defaultPageFurniture,normalizePageFurniture} from "@bidproposal/shared/page-furniture";
/**
 * @package @bidproposal/app
 * @layer Application
 * @category Tests
 * @author AI-Generated
 * @date 2026-11-25
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { serverKeys } from "./keys";
import {
  namespaceFor,
  samePrincipal,
  type Principal,
  type WorkbenchAccess,
} from "./identity";
import { BidRuntime } from "./service";
import { dispatch } from "./dispatch";
import { runtimeContract } from "./contract";
import { EMPTY_ENTITLEMENT } from "../entitlement/types";
import type { StorageObservation } from "../usage/lib/gauge";
import { DEFAULT_REQUIREMENTS } from "@bidproposal/shared/compilations";
import { EMPTY_PROPOSAL, firstVersion, proposalCreationIssues, versionBidIdentity } from "@bidproposal/shared/proposal-configuration";
import { validateVersion, normalizeProposalDraft } from "./proposal-configuration";
import { importResource, managedResource, updateResource, createOfficeGrant, bindOfficeGrant, readOfficeGrant, officeFile, officeSaveReceipt, saveOfficeResource } from "./resource-management";
import { sealOfficeTicket, openOfficeTicket } from "./office-session";

const principal: Principal = {
  sessionId: "opaque-own-product-session",
  sub: "user-a",
  orgId: "org-a",
  workspaceId: "workspace-a",
};
function access(p = principal): WorkbenchAccess {
  return {
    principal: p,
    caller: {
      sub: p.sub,
      orgId: p.orgId,
      workspaceId: p.workspaceId,
      mint: { subjectToken: "test-only" },
    },
    entitlement: {
      ...EMPTY_ENTITLEMENT,
      limits: {},
      quota_pools: [],
      workspace_id: p.workspaceId,
      product: "bidproposal",
      tier: "starter",
      status: "active",
    },
  };
}
function make(
  root: string,
  p = principal,
  masterHex = "ab".repeat(32),
  layout?: ConstructorParameters<typeof BidRuntime>[0]["layout"],
  ports: Partial<
    Pick<
      ConstructorParameters<typeof BidRuntime>[0],
      "storageAccess" | "reportStorage" | "layoutCacheVersion"
    >
  > = {},
) {
  return new BidRuntime({
    root,
    masterHex,
    principal: p,
    layoutCacheVersion: ports.layoutCacheVersion ?? "cd".repeat(32),
    storageAccess: ports.storageAccess ?? (async () => access(p).entitlement),
    reportStorage:
      ports.reportStorage ??
      (async (observation) => ({ ...observation, applied: true })),
    contract: runtimeContract(),
    reader: async (bytes, _format, start, unit) => {
      start({ engine: { name: "test-reader" }, total: 1 });
      unit({
        index: 0,
        markdown: bytes.toString(),
        text: bytes.toString(),
        location: { page: 1 },
        tables: [],
        images: [],
        flags: [],
      });
    },
    layout:
      layout ??
      (async () => {
        throw Error("Test does not provide a layout engine");
      }),
    gateway: {
      turn: async () => ({ kind: "content", content: '{"chapters":[]}' }),
    },
  });
}
async function call(
  service: BidRuntime,
  path: string[],
  method = "GET",
  body?: unknown,
  a = access(),
) {
  const request = new Request(
    "https://bid.test/api/workbench/" + path.join("/"),
    {
      method,
      ...(body
        ? {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    },
  );
  return service.run(a, () => dispatch(service, a, path, request));
}

test("resource metadata and new versions persist without changing original file records", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-resource-management-"));
  let service = make(root);
  try {
    let id = "";
    await service.run(access(), async () => {
      const item = await importResource(service, { name: "source.md", category: "template_other", base64: Buffer.from("# First").toString("base64") }, principal.sub, "Creator", { source: "local_import", avatarSrc: "https://images.invalid/person.png" });
      id = item.id;
      const first = item.versions[0]!;
      assert.equal(item.createdBy?.name, "Creator"); assert.equal(item.createdVia, "local_import"); assert.equal(item.versions[0]!.source, "local_import");
      assert.match(item.resourceNumber!, /^TPL-\d{8}-\d{4,}$/);
      const renamed = updateResource(service, id, { revision: item.revision, name: "Business template", resourceNumber: "TPL-BUSINESS-001", shortName: "Business", category: "template_business", description: "Technical delivery", usageNotes: "Review before reuse", tags: ["Delivery", "Delivery"] }, principal.sub, "Resource owner");
      assert.equal(renamed.name, "Business template");
      assert.equal(renamed.resourceNumber, "TPL-BUSINESS-001"); assert.equal(renamed.shortName, "Business");
      assert.throws(() => updateResource(service, id, { revision: renamed.revision, name: renamed.name, category: renamed.category, resourceNumber: item.id }, principal.sub));
      assert.equal(renamed.description, "Technical delivery");
      assert.deepEqual(renamed.tags, ["Delivery"]);
      assert.equal(renamed.updatedBy?.name, "Resource owner"); assert.equal(renamed.updatedVia, "metadata");
      assert.throws(() => updateResource(service, id, { revision: renamed.revision, name: renamed.name, category: renamed.category, description: "x".repeat(1001) }, principal.sub));
      assert.throws(() => updateResource(service, id, { revision: renamed.revision, name: renamed.name, category: renamed.category, tags: ["x".repeat(25)] }, principal.sub));
      assert.equal(renamed.versions[0]!.name, "source.md");
      assert.equal(renamed.versions[0]!.hash, first.hash);
      assert.throws(() => updateResource(service, id, { revision: item.revision, name: "Stale", category: "template_other" }, principal.sub));
      assert.throws(() => updateResource(service, id, { revision: renamed.revision, name: "Move", category: "case" }, principal.sub));
      const next = await importResource(service, { id, revision: renamed.revision, expectedVersion: 1, name: "replacement.md", category: renamed.category, base64: Buffer.from("# Second").toString("base64") }, principal.sub, "Editor", { source: "office" });
      assert.equal(next.name, "Business template");
      assert.equal(next.resourceNumber, "TPL-BUSINESS-001"); assert.equal(next.shortName, "Business");
      assert.equal(next.description, "Technical delivery");
      assert.equal(next.usageNotes, "Review before reuse");
      assert.deepEqual(next.tags, ["Delivery"]);
      assert.equal(next.versions.length, 2);
      assert.equal(next.createdBy?.name, "Creator"); assert.equal(next.updatedBy?.name, "Editor"); assert.equal(next.updatedVia, "office"); assert.equal(next.versions[1]!.source, "office");
      const another = await importResource(service, { name: "other.md", category: "template_other", base64: Buffer.from("# Other").toString("base64") }, principal.sub);
      assert.notEqual(another.resourceNumber, next.resourceNumber);
      assert.throws(() => updateResource(service, another.id, { revision: another.revision, name: another.name, category: another.category, resourceNumber: "tpl-business-001" }, principal.sub));
      assert.equal(next.versions[0]!.hash, first.hash);
      assert.equal(next.versions[1]!.name, "replacement.md");
      await assert.rejects(importResource(service, { id, revision: renamed.revision, expectedVersion: 1, name: "stale.md", category: renamed.category, base64: Buffer.from("Stale").toString("base64") }, principal.sub));
    });
    service.close(); service = make(root);
    await service.run(access(), async () => {
      const item = managedResource(service, id);
      assert.equal(item.name, "Business template"); assert.equal(item.versions.length, 2);
      assert.equal(item.description, "Technical delivery"); assert.equal(item.usageNotes, "Review before reuse"); assert.deepEqual(item.tags, ["Delivery"]);
      assert.equal(item.createdBy?.id, principal.sub);
      assert.equal(item.resourceNumber, "TPL-BUSINESS-001"); assert.equal(item.shortName, "Business");
    });
  } finally { service.close(); rmSync(root, { recursive: true, force: true }); }
});

test("creator is durable default owner and legacy assignment never overwrites ownership", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-owner-"));
  let service = make(root);
  try {
    const project = await service.run(access(), () => service.create("Owned bid", access().entitlement, "Stone Smoker"));
    assert.equal(project.owner.id, principal.sub);
    assert.equal(project.owner.name, "Stone Smoker");
    service.close();
    service = make(root);
    await service.run(access(), async () => {
      await service.claimLegacyProjects([project.id], "Another name");
      assert.equal((await service.listProjects())[0]!.owner?.name, "Stone Smoker");
    });
  } finally { service.close(); rmSync(root, { recursive: true, force: true }); }
});

test("project activity excludes waiting and terminal states and includes each execution source", async () => {
  const states = { task: "waiting_human", job: "paused", render: "queued", reading: "completed" };
  const host = {
    runtime: { listTaskInstances: async () => [{ state: states.task }] },
    jobs: { list: () => [{ state: states.job }] },
    renders: { list: () => [{ state: states.render }] },
    readings: { list: () => [{ state: states.reading }] },
  } as unknown as BidRuntime;
  const running = () => BidRuntime.prototype.backgroundTaskRunning.call(host, "project-a");
  assert.equal(await running(), false);
  for (const task of ["created", "waiting_human", "suspended", "completed", "failed", "cancelled"]) {
    states.task = task;
    assert.equal(await running(), false, task);
  }
  for (const task of ["selecting", "executing", "verifying", "finalizing"]) {
    states.task = task;
    assert.equal(await running(), true, task);
  }
  states.task = "completed";
  for (const source of ["job", "render", "reading"] as const) {
    const previous = states[source];
    states[source] = "running";
    assert.equal(await running(), true, source);
    states[source] = previous;
  }
});

test("compilation versions preserve V01, isolate plans and documents, and count one logical proposal after reopen", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-versions-"));
  let service = make(root);
  const a = access();
  a.entitlement.limits["proposal.max"] = 1;
  try {
    const project = await service.run(a, () =>
      service.create("Original bid", a.entitlement),
    );
    const pid = project.id;
    await call(service, ["projects", pid, "documents", "bid_draft"], "PUT", {
      markdown: "Original approved text",
      revision: 0,
    });
    const before = service.documents.list(pid, "bidproposal", "");
    const original = await (
      await call(service, ["projects", pid, "compilations"])
    ).json();
    assert.equal(original.items[0].label, "V01");
    assert.equal(original.revision, 0);
    assert.deepEqual(
      service.documents.list(pid, "bidproposal", ""),
      before,
      "reading historic projects writes nothing",
    );
    const input = {
      requestId: "11111111-1111-4111-8111-111111111111",
      label: "Technical option",
      revision: 0,
      reuseLibrary: false,
      requirements: {
        ...DEFAULT_REQUIREMENTS,
        pages: 120,
        volume: "technical",
        brief: "Measurable acceptance",
      },
    };
    const created = await (
      await call(service, ["projects", pid, "compilations"], "POST", input, a)
    ).json();
    const child = created.selectedId;
    assert.notEqual(child, pid);
    assert.equal(created.items.length, 2);
    assert.equal((await service.runtime.listProjects()).length, 2);
    assert.equal(
      (await (await call(service, ["host", "projects"])).json()).items.length,
      1,
    );
    assert.deepEqual(service.documents.list(pid, "bidproposal", ""), before);
    assert.equal(
      service.documents.get(child, "bidproposal", "bid_draft"),
      undefined,
    );
    const brief = await (
      await call(service, ["projects", child, "compilation-brief"])
    ).json();
    assert.equal(brief.value.pages, 120);
    assert.equal(brief.value.volume, "technical");
    assert.equal(brief.value.brief, "Measurable acceptance");
    await call(service, ["projects", child, "documents", "bid_draft"], "PUT", {
      markdown: "Separate technical draft",
      revision: 0,
    });
    assert.equal(
      service.documents.get(pid, "bidproposal", "bid_draft")?.markdown,
      "Original approved text",
    );
    const retry = await (
      await call(service, ["projects", pid, "compilations"], "POST", input, a)
    ).json();
    assert.equal(retry.selectedId, child);
    await assert.rejects(
      call(
        service,
        ["projects", pid, "compilations"],
        "POST",
        { ...input, requestId: "22222222-2222-4222-8222-222222222222" },
        a,
      ),
      /Versions changed/,
    );
    await assert.rejects(
      service.run(a, () => service.create("Another bid", a.entitlement)),
      /proposal limit/,
    );
    service.close();
    service = make(root);
    const reopened = await (
      await call(service, ["projects", child, "compilations"])
    ).json();
    assert.equal(reopened.rootId, pid);
    assert.equal(reopened.items.length, 2);
    assert.equal(
      service.documents.get(child, "bidproposal", "bid_draft")?.markdown,
      "Separate technical draft",
    );
    await call(service, ["projects", child, "archive"], "POST");
    await assert.rejects(
      call(service, ["projects", child, "documents", "bid_draft"], "PUT", {
        markdown: "Must fail",
        revision: 1,
      }),
      /archived/,
    );
    await assert.rejects(
      call(service, ["projects", pid, "compilations"], "POST", {
        ...input,
        revision: reopened.revision,
        requestId: "33333333-3333-4333-8333-333333333333",
      }),
      /archived/,
    );
    const bundle = await (
      await call(service, ["host", "projects", child, "export"])
    ).json();
    assert.equal(bundle.compilations.selectedId, child);
    assert.equal(bundle.compilations.rootId, pid);
    await call(service, ["projects", child, "restore"], "POST");
    await call(service, ["projects", child, "documents", "bid_draft"], "PUT", {
      markdown: "Restored edit",
      revision: 1,
    });
    const retryById = await (
      await call(service, ["projects", pid, "compilations"], "POST", {
        retryId: child,
      })
    ).json();
    assert.equal(retryById.selectedId, child);
    await call(
      service,
      ["projects", child, "documents", "bid_plan_context"],
      "PUT",
      {
        markdown: JSON.stringify({ configuration: {}, requirements: [] }),
        revision: 0,
      },
    );
    await call(service, ["projects", child, "tasks"], "POST", {
      taskId: "plan_outline",
    });
    await assert.rejects(
      call(service, ["projects", child, "compilation-brief"], "PUT", {
        value: { ...brief.value, pages: 121 },
        revision: brief.revision,
      }),
      /active tasks/,
    );
    await assert.rejects(
      call(service, ["projects", pid, "archive"], "POST"),
      /all compilation tasks/,
    );
    await call(service, ["projects", pid, "compilation-brief"], "PUT", {
      value: { ...DEFAULT_REQUIREMENTS, brief: "Independent original version" },
      revision: 0,
    });
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("display names are durable, revision-checked and leave original documents and runtime identities intact", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-names-"));
  let service = make(root);
  try {
    const a = access(),
      project = await service.run(a, () =>
        service.create("Original project", a.entitlement),
      );
    await call(
      service,
      ["projects", project.id, "documents", "bid_draft"],
      "PUT",
      { revision: 0, markdown: "Retained original output" },
    );
    const before = service.documents.list(project.id, "bidproposal", "");
    const renamed = await (
      await call(service, ["projects", project.id, "compilations"], "PATCH", {
        projectName: "Park operations proposal",
        label: "Combined proposal",
        revision: 0,
      })
    ).json();
    assert.equal(renamed.projectName, "Park operations proposal");
    assert.equal(renamed.items[0].label, "Combined proposal");
    assert.equal(renamed.namingHistory, undefined);
    assert.equal(
      (await (await call(service, ["host", "projects"])).json()).items[0].name,
      "Park operations proposal",
    );
    assert.equal(
      (await service.runtime.openProject(project.id)).meta.name,
      "Original project",
    );
    const child = await (
      await call(service, ["projects", project.id, "compilations"], "POST", {
        label: "V02",
        revision: renamed.revision,
        requestId: "66666666-6666-4666-8666-666666666666",
        requirements: DEFAULT_REQUIREMENTS,
      })
    ).json();
    const second = await (
      await call(
        service,
        ["projects", child.selectedId, "compilations"],
        "PATCH",
        { label: "Implementation detail", revision: child.revision },
      )
    ).json();
    assert.equal(second.items[1].label, "Implementation detail");
    assert.equal(
      (await service.checkProject(child.selectedId)).meta.name,
      "Park operations proposal",
    );
    await assert.rejects(
      call(service, ["projects", project.id, "compilations"], "PATCH", {
        projectName: "Stale name",
        revision: renamed.revision,
      }),
      /changed/,
    );
    await assert.rejects(
      call(service, ["projects", project.id, "compilations"], "PATCH", {
        label: "\n",
        revision: second.revision,
      }),
      /Invalid/,
    );
    await assert.rejects(
      call(
        service,
        ["projects", project.id, "compilations"],
        "PATCH",
        { label: "Foreign edit", revision: second.revision },
        access({ ...principal, workspaceId: "other" }),
      ),
      /unavailable/,
    );
    assert.deepEqual(
      service.documents.list(project.id, "bidproposal", ""),
      before,
    );
    service.close();
    service = make(root);
    const reopened = await (
      await call(service, ["projects", child.selectedId, "compilations"])
    ).json();
    assert.equal(reopened.projectName, "Park operations proposal");
    assert.equal(reopened.items[1].label, "Implementation detail");
    assert.equal((await service.checkProject(project.id)).meta.id, project.id);
    await call(service, ["projects", project.id, "archive"], "POST");
    await assert.rejects(
      call(service, ["projects", child.selectedId, "compilations"], "PATCH", {
        label: "Archived edit",
        revision: reopened.revision,
      }),
      /archived/,
    );
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("version requirements change the actual plan with revision checks while retaining the original outline", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-version-brief-")),
    service = make(root);
  try {
    const a = access(),
      project = await service.run(a, () =>
        service.create("Brief", a.entitlement),
      ),
      pid = project.id;
    const plan = {
      ...DEFAULT_REQUIREMENTS,
      outline: [{ id: "chapter-a", title: "Response", requirementIds: ["r1"] }],
      approved: true,
      requirementsRevision: 3,
      template: null,
    };
    await call(service, ["projects", pid, "documents", "bid_plan"], "PUT", {
      markdown:
        "# Bid writing plan\n\n```json\n" + JSON.stringify(plan) + "\n```\n",
      revision: 0,
    });
    const saved = await (
      await call(service, ["projects", pid, "compilation-brief"], "PUT", {
        value: {
          ...DEFAULT_REQUIREMENTS,
          pages: 160,
          brief: "Focus on delivery",
        },
        revision: 1,
      })
    ).json();
    assert.equal(saved.revision, 2);
    const next = service.documents.get(pid, "bidproposal", "bid_plan")!;
    const value = JSON.parse(
      next.markdown.slice("# Bid writing plan\n\n```json\n".length, -5),
    );
    assert.equal(value.pages, 160);
    assert.equal(value.brief, "Focus on delivery");
    assert.equal(value.approved, false);
    assert.deepEqual(value.outline, plan.outline);
    await assert.rejects(
      call(service, ["projects", pid, "compilation-brief"], "PUT", {
        value: DEFAULT_REQUIREMENTS,
        revision: 1,
      }),
      /Requirements changed/,
    );
    await assert.rejects(
      call(service, ["projects", pid, "compilation-brief"], "PUT", {
        value: { ...DEFAULT_REQUIREMENTS, pages: 0 },
        revision: 2,
      }),
      /Invalid compilation/,
    );
    assert.equal(
      service.documents.get(pid, "bidproposal", "bid_plan")?.revision,
      2,
    );
    await assert.rejects(
      call(
        service,
        ["projects", pid, "compilation-brief"],
        "GET",
        undefined,
        access({ ...principal, workspaceId: "other" }),
      ),
      /unavailable/,
    );
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("reserved compilation IDs recover a container interrupted before its contract was written", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-version-partial-"));
  let service = make(root);
  try {
    const a = access(),
      project = await service.run(a, () =>
        service.create("Partial initialization", a.entitlement),
      );
    service.runtime.createProject = async () => {
      const id = service.compilations.group(project.id)!.items[1]!.id;
      const store = await service.storage.createProjectStore(id);
      await store.putMeta({ ...project, id });
      throw Error("Interrupted before contract");
    };
    await assert.rejects(
      call(service, ["projects", project.id, "compilations"], "POST", {
        label: "V02",
        requestId: "55555555-5555-4555-8555-555555555555",
        revision: 0,
        requirements: DEFAULT_REQUIREMENTS,
      }),
      /before contract/,
    );
    const child = service.compilations.group(project.id)!.items[1]!.id;
    service.close();
    service = make(root);
    const recovered = await (
      await call(service, ["projects", project.id, "compilations"])
    ).json();
    assert.equal(recovered.items[1].state, "ready");
    const view = await service.checkProject(child);
    assert.equal(view.meta.id, child);
    assert.equal(view.contract.product.id, "bidproposal");
    assert.ok((await service.runtime.listAuditEvents(child)).length);
    assert.equal((await service.runtime.listProjects()).length, 2);
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("interrupted compilation initialization recovers pinned library versions without copying tasks or approvals", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-version-recovery-"));
  let service = make(root);
  try {
    const a = access(),
      project = await service.run(a, () =>
        service.create("Pinned sources", a.entitlement),
      ),
      pid = project.id;
    const item = await (
      await call(service, ["library"], "POST", {
        name: "source.md",
        category: "qualification",
        base64: Buffer.from("Immutable evidence").toString("base64"),
      })
    ).json();
    for (
      let i = 0;
      i < 100 &&
      service.library.get(service.scope(), item.id)?.versions[0]?.reading
        ?.state !== "completed";
      i++
    )
      await new Promise((done) => setTimeout(done, 10));
    await call(service, ["projects", pid, "library-selection"], "POST", {
      id: item.id,
      version: 1,
      revision: 0,
    });
    const oldPin = service.library.pin;
    service.library.pin = async () => {
      throw Error("Synthetic interrupted initialization");
    };
    const input = {
      requestId: "44444444-4444-4444-8444-444444444444",
      label: "Alternative",
      revision: 0,
      reuseLibrary: true,
      requirements: DEFAULT_REQUIREMENTS,
    };
    await assert.rejects(
      call(service, ["projects", pid, "compilations"], "POST", input),
      /interrupted/,
    );
    service.library.pin = oldPin;
    const pending = await (
      await call(service, ["projects", pid, "compilations"])
    ).json();
    const child = pending.items[1].id;
    await assert.rejects(
      call(service, ["projects", child, "documents", "bid_plan"]),
      /pending/,
    );
    service.close();
    service = make(root);
    const reopened = await (
      await call(service, ["projects", pid, "compilations"])
    ).json();
    assert.equal(reopened.items[1].state, "ready");
    const pinned = service.library.selections(child, "bidproposal");
    assert.equal(pinned.items[0].version, 1);
    assert.equal(pinned.items[0].hash, item.versions[0].hash);
    assert.equal(
      await service.storageBytes(),
      Buffer.byteLength("Immutable evidence"),
    );
    assert.deepEqual(await service.runtime.listTaskInstances(child), []);
    assert.deepEqual(service.jobs.list(child, "bidproposal"), []);
    assert.deepEqual(service.renders.list(child, "bidproposal"), []);
    const retried = await (
      await call(service, ["projects", pid, "compilations"], "POST", input)
    ).json();
    assert.equal(retried.selectedId, child);
    assert.equal(retried.items.length, 2);
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Identity and encryption boundaries ----------------------------------
test("workspace namespace and encryption keys include organization and container scope", () => {
  assert.notEqual(
    namespaceFor(principal),
    namespaceFor({ ...principal, orgId: "org-b" }),
  );
  assert.notEqual(
    namespaceFor(principal),
    namespaceFor({ ...principal, workspaceId: "workspace-b" }),
  );
  assert.equal(
    samePrincipal(principal, { ...principal, sessionId: "new-session" }),
    true,
  );
  assert.equal(
    samePrincipal(principal, { ...principal, sub: "user-b" }),
    false,
  );
  const root = join(tmpdir(), "bid-key-boundary"),
    key = randomBytes(32).toString("hex"),
    provider = serverKeys(root, namespaceFor(principal), key);
  assert.notEqual(
    provider.workspaceKeyHex(join(root, "projects/p1")),
    provider.workspaceKeyHex(join(root, "projects/p2")),
  );
  assert.throws(
    () => provider.workspaceKeyHex(join(root, "../escape")),
    /invalid/,
  );
  assert.throws(
    () => serverKeys(root, namespaceFor(principal), ""),
    /required/,
  );
});
test("project documents preserve original revisions, opaque identity and durable reopen", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-runtime-test-"));
  let service = make(root);
  try {
    const created = await call(service, ["host", "projects"], "POST", {
      product: "bidproposal",
      name: "Synthetic bid",
    });
    const project = await created.json();
    assert.match(project.id, /^prj_[a-f0-9]{32}$/);
    assert.equal(
      (
        await call(
          service,
          ["projects", project.id, "documents", "bid_draft"],
          "PUT",
          { markdown: "Original chapter", revision: 0 },
        )
      ).status,
      200,
    );
    await assert.rejects(
      call(service, ["projects", project.id, "documents", "bid_draft"], "PUT", {
        markdown: "Stale replacement",
        revision: 0,
      }),
      /changed/,
    );
    service.storage
      .openHostStore(project.id)!
      .putProductDocument(
        "bidproposal",
        "runtime_auth_test",
        principal.sessionId,
        0,
      );
    await assert.rejects(
      call(service, ["projects", project.id, "documents", "runtime_auth_test"]),
      /unavailable/,
    );
    await assert.rejects(
      call(
        service,
        ["projects", project.id],
        "GET",
        undefined,
        access({ ...principal, workspaceId: "other" }),
      ),
      /unavailable/,
    );
    const view = await (
      await call(service, ["host", "projects", project.id])
    ).json();
    assert.equal(view.product.id, "bidproposal");
    assert.ok(
      view.tasks.some((task: { id: string }) => task.id === "plan_outline"),
    );
    const emptyCatalog = await (
      await call(service, ["host", "projects"])
    ).json();
    assert.equal(emptyCatalog.items[0].record, undefined);
    const recordedAt = "2026-11-25T02:10:00.000Z";
    await call(
      service,
      ["projects", project.id, "documents", "bid_workflow"],
      "PUT",
      {
        revision: 0,
        markdown:
          "# Bid workflow\n\n" +
          JSON.stringify({
            analysis: {
              startedAt: recordedAt,
              completedAt: "2026-11-25T02:18:00.000Z",
            },
          }),
      },
    );
    service.close();
    service = make(root);
    const document = await (
      await call(service, ["projects", project.id, "documents", "bid_draft"])
    ).json();
    assert.equal(document.markdown, "Original chapter");
    assert.equal(document.revision, 1);
    const reopenedCatalog = await (
      await call(service, ["host", "projects"])
    ).json();
    assert.deepEqual(reopenedCatalog.items[0].record, {
      stage: "\u62db\u6807\u89e3\u8bfb",
      stageIndex: 0,
      completed: 0,
      completedStages: [],
      recordedAt: "2026-11-25T02:18:00.000Z",
      complete: false,
    });
    assert.equal(
      JSON.stringify(reopenedCatalog).includes(principal.sessionId),
      false,
    );
    const foreign = make(root, { ...principal, orgId: "org-b" });
    try {
      await assert.rejects(
        call(
          foreign,
          ["projects", project.id],
          "GET",
          undefined,
          access({ ...principal, orgId: "org-b" }),
        ),
        /not found|does not exist|No project|unavailable/i,
      );
    } finally {
      foreign.close();
    }
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});
test("proposal and retained-file limits serialize concurrent requests and respect explicit zero", async () => {
  let limit = 0;
  const root = mkdtempSync(join(tmpdir(), "bid-runtime-quota-")),
    service = make(root, principal, "ab".repeat(32), undefined, {
      storageAccess: async () => ({
        ...access().entitlement,
        limits: { "storage.bytes.max": limit },
      }),
    });
  try {
    const a = access();
    a.entitlement.limits["proposal.max"] = 1;
    const results = await Promise.allSettled([
      service.run(a, () => service.create("One", a.entitlement)),
      service.run(a, () => service.create("Two", a.entitlement)),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const pid = (await service.runtime.listProjects())[0]!.id;
    await assert.rejects(
      service.upload(pid, "source.md", Buffer.from("abc"), principal),
      /storage limit/,
    );
    limit = 3;
    const file = await service.upload(
      pid,
      "source.md",
      Buffer.from("abc"),
      principal,
    );
    await service.upload(pid, "same.md", Buffer.from("abc"), principal);
    assert.equal(await service.storageBytes(), 3);
    await assert.rejects(
      service.upload(pid, "new.md", Buffer.from("d"), principal),
      /storage limit/,
    );
    const response = await call(service, [
      "host",
      "projects",
      pid,
      "files",
      file.id,
    ]);
    assert.equal(await response.text(), "abc");
    await assert.rejects(
      service.upload(pid, "../../escape.md", Buffer.from("x"), principal),
      /Select a/,
    );
    await assert.rejects(
      call(service, ["host", "system", "data-dir"], "POST", { target: "/etc" }),
      /unavailable/,
    );
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("runtime retains real consent, human verification and durable original task results", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-runtime-consent-")),
    service = make(root);
  try {
    const a = access(),
      project = await service.run(a, () =>
        service.create("Consent test", a.entitlement),
      ),
      pid = project.id;
    await call(
      service,
      ["projects", pid, "documents", "bid_plan_context"],
      "PUT",
      {
        markdown: JSON.stringify({
          requirementsRevision: 1,
          configuration: {},
          requirements: [],
        }),
        revision: 0,
      },
    );
    const started = await (
      await call(service, ["projects", pid, "tasks"], "POST", {
        taskId: "plan_outline",
      })
    ).json();
    const wait = async (state: string) => {
      for (let i = 0; i < 100; i++) {
        const task = (await service.runtime.listTaskInstances(pid)).find(
          (t) => t.id === started.id,
        )!;
        if (task.state === state) return task;
        await new Promise((done) => setTimeout(done, 10));
      }
      throw Error("Task did not reach " + state);
    };
    const consent = await wait("waiting_human");
    assert.equal(
      consent.checkpoints.find((c) => !c.decision)!.kind,
      "context_confirm",
    );
    assert.equal(
      service.storage
        .openHostStore(pid)!
        .getProductDocument("bidproposal", "runtime_auth_task_" + started.id)!
        .markdown.includes(principal.sessionId),
      true,
    );
    await assert.rejects(
      call(service, ["projects", pid, "tasks", started.id, "result"]),
      /Review the task/,
    );
    assert.throws(
      () =>
        service.reauthorizeTask(pid, started.id, {
          ...principal,
          sub: "other-member",
        }),
      /original member/,
    );
    const freshSession = { ...principal, sessionId: "new-own-product-session" };
    service.reauthorizeTask(pid, started.id, freshSession);
    assert.match(
      service.documents.get(
        pid,
        "bidproposal",
        "runtime_auth_task_" + started.id,
      )!.markdown,
      /new-own-product-session/,
    );
    await call(
      service,
      ["host", "projects", pid, "tasks", started.id, "decision"],
      "POST",
      { approve: true },
    );
    let review;
    for (let i = 0; i < 100; i++) {
      const candidate = (await service.runtime.listTaskInstances(pid)).find(
        (t) => t.id === started.id,
      )!;
      if (
        candidate.checkpoints.some(
          (c) => !c.decision && c.kind !== "context_confirm",
        )
      ) {
        review = candidate;
        break;
      }
      await new Promise((done) => setTimeout(done, 10));
    }
    assert.ok(review);
    assert.equal(review.state, "waiting_human");
    await call(
      service,
      ["host", "projects", pid, "tasks", started.id, "decision"],
      "POST",
      { approve: true },
    );
    await wait("completed");
    const result = await (
      await call(service, ["projects", pid, "tasks", started.id, "result"])
    ).json();
    assert.equal(result.content.proposal_generation, '{"chapters":[]}');
    assert.doesNotMatch(
      JSON.stringify(result),
      /opaque-own-product-session|server-token/,
    );
    const exported = await (
      await call(service, ["host", "projects", pid, "export"])
    ).text();
    assert.doesNotMatch(
      exported,
      /opaque-own-product-session|new-own-product-session|runtime_auth_/,
    );
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("saved export bytes count toward storage once and download tickets stay scoped and single use", async () => {
  let limit = 1;
  const root = mkdtempSync(join(tmpdir(), "bid-runtime-render-")),
    service = make(
      root,
      principal,
      "ab".repeat(32),
      async (bytes) => ({
        docx: Buffer.from(bytes),
        pdf: Buffer.from("%PDF-synthetic-quota-test"),
        pages: 1,
        engine: "Synthetic test engine",
      }),
      {
        storageAccess: async () => ({
          ...access().entitlement,
          limits: { "storage.bytes.max": limit },
        }),
      },
    );
  try {
    const a = access(),
      project = await service.run(a, () =>
        service.create("Export limit", a.entitlement),
      ),
      pid = project.id;
    await service.document(pid, "bid_manuscript", {
      markdown: "# Synthetic manuscript",
      revision: 0,
    });
    const request = {
      id: "11111111-1111-4111-8111-111111111111",
      title: "Synthetic",
      source: { id: "bid_manuscript", revision: 1 },
    };
    await service.createRender(pid, request, principal);
    for (
      let i = 0;
      i < 100 &&
      service.renders.get(pid, "bidproposal", request.id)?.state !== "failed";
      i++
    )
      await new Promise((done) => setTimeout(done, 10));
    assert.equal(
      service.renders.get(pid, "bidproposal", request.id)!.state,
      "failed",
    );
    assert.equal(
      service.storage
        .openHostStore(pid)!
        .getProductDocument("bidproposal", "runtime_output_" + request.id),
      undefined,
    );
    assert.equal(await service.storageBytes(), 0);
    const accepted = { ...request, id: "22222222-2222-4222-8222-222222222222" };
    limit = 1000000;
    await service.createRender(pid, accepted, principal);
    for (
      let i = 0;
      i < 100 &&
      service.renders.get(pid, "bidproposal", accepted.id)?.state !==
        "completed";
      i++
    )
      await new Promise((done) => setTimeout(done, 10));
    assert.equal(
      service.renders.get(pid, "bidproposal", accepted.id)!.state,
      "completed",
    );
    assert.ok((await service.storageBytes()) > 0);
    const ticket = await (
      await call(
        service,
        ["projects", pid, "renders", accepted.id, "downloads", "pdf"],
        "POST",
      )
    ).json();
    const token = ticket.path.split("/").at(-1);
    await assert.rejects(
      call(
        service,
        ["downloads", token],
        "GET",
        undefined,
        access({ ...principal, sub: "other" }),
      ),
      /unavailable/,
    );
    assert.equal(
      (await call(service, ["downloads", token])).headers.get("content-type"),
      "application/pdf",
    );
    await assert.rejects(call(service, ["downloads", token]), /unavailable/);
    const free = access();
    free.entitlement.tier = "free";
    await assert.rejects(
      call(
        service,
        ["projects", pid, "renders", accepted.id, "downloads", "pdf"],
        "POST",
        undefined,
        free,
      ),
      /paid plan/,
    );
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Shared capacity and actual durable inventory -------------------------
test("fresh shared gauge capacity includes other products; deletion and retry survive encrypted reopen", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-runtime-gauge-"));
  const observations: StorageObservation[] = [];
  let reported = 0,
    external = 7,
    offline = false;
  const ports = {
    storageAccess: async (pinned: Principal) => {
      assert.equal(pinned.sessionId, principal.sessionId);
      assert.equal(observations.at(-1)?.value, String(reported));
      return {
        ...access().entitlement,
        quota_pools: [
          {
            metric: "storage.bytes",
            limit: 10,
            remaining: 10 - reported - external,
            priority: 1,
          },
        ],
      };
    },
    reportStorage: async (value: StorageObservation) => {
      if (offline) throw Error("offline");
      observations.push(value);
      reported = Number(value.value);
      return { ...value, applied: true };
    },
  };
  let service = make(root, principal, "ab".repeat(32), undefined, ports);
  try {
    const project = await call(service, ["host", "projects"], "POST", {
      name: "Shared gauge",
    });
    const pid = (await project.json()).id;
    const file = await service.upload(
      pid,
      "one.md",
      Buffer.from("abc"),
      principal,
    );
    await service.flushStorage();
    assert.equal(reported, 3);
    await assert.rejects(
      service.upload(pid, "two.md", Buffer.from("d"), principal),
      /storage limit/,
    );
    assert.equal(service.storage.openHostStore(pid)!.listFiles().length, 1);
    external = 20;
    const duplicate = await service.upload(
      pid,
      "duplicate.md",
      Buffer.from("abc"),
      principal,
    );
    assert.equal(await service.storageBytes(), 3);
    await service.removeFile(pid, file.id);
    await service.flushStorage();
    assert.equal(reported, 3);
    offline = true;
    await service.removeFile(pid, duplicate.id);
    assert.equal(await service.storageBytes(), 0);
    await assert.rejects(service.flushStorage(), /temporarily unavailable/);
    service.close();
    offline = false;
    service = make(root, principal, "ab".repeat(32), undefined, ports);
    await service.flushStorage();
    assert.equal(reported, 0);
    assert.ok(observations.at(-1)!.observed_at > observations[0]!.observed_at);
    const exported = await (
      await call(service, ["host", "projects", pid, "export"])
    ).text();
    assert.doesNotMatch(
      exported,
      /runtime_auth_storage_accounting|opaque-own-product-session/,
    );
    await assert.rejects(
      call(service, [
        "projects",
        pid,
        "documents",
        "runtime_auth_storage_accounting",
      ]),
      /unavailable/,
    );
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});
test("source/library duplicates count once and temporary parsing content is excluded", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-runtime-library-gauge-")),
    service = make(root);
  try {
    const project = await call(service, ["host", "projects"], "POST", {
      name: "Dedup library",
    });
    const pid = (await project.json()).id;
    await service.upload(pid, "source.md", Buffer.from("abc"), principal);
    await call(service, ["host", "library"], "POST", {
      name: "reference.md",
      category: "reference",
      base64: Buffer.from("abc").toString("base64"),
    });
    assert.equal(await service.storageBytes(), 3);
    await service.flushStorage();
    const files = service.storage.openHostStore(pid)!.listFiles();
    await service.removeFile(pid, files[0]!.id);
    assert.equal(await service.storageBytes(), 3);
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});
test("export finalization rechecks the pinned session and refuses a plan revoked during layout", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-runtime-render-reauth-"));
  let release!: () => void,
    started!: () => void,
    paidPlan = true,
    checked = 0;
  const ready = new Promise<void>((done) => {
    started = done;
  });
  const held = new Promise<void>((done) => {
    release = done;
  });
  const service = make(
    root,
    principal,
    "ab".repeat(32),
    async () => {
      started();
      await held;
      return {
        docx: Buffer.from("docx"),
        pdf: Buffer.from("pdf"),
        pages: 1,
        engine: "test",
      };
    },
    {
      storageAccess: async (pinned) => {
        assert.deepEqual(pinned, principal);
        checked++;
        return { ...access().entitlement, tier: paidPlan ? "starter" : "free" };
      },
    },
  );
  try {
    const project = await call(service, ["host", "projects"], "POST", {
      name: "Pinned export",
    });
    const pid = (await project.json()).id,
      id = "33333333-3333-4333-8333-333333333333";
    await service.document(pid, "bid_manuscript", {
      markdown: "# Synthetic",
      revision: 0,
    });
    await service.createRender(
      pid,
      {
        id,
        title: "Synthetic",
        source: { id: "bid_manuscript", revision: 1 },
      } as { id: string },
      principal,
    );
    await ready;
    paidPlan = false;
    release();
    for (
      let n = 0;
      n < 100 &&
      service.renders.get(pid, "bidproposal", id)?.state !== "failed";
      n++
    )
      await new Promise((done) => setTimeout(done, 10));
    assert.equal(checked, 1);
    assert.equal(service.renders.get(pid, "bidproposal", id)!.state, "failed");
    assert.equal(
      service.documents.get(pid, "bidproposal", "runtime_output_" + id),
      undefined,
    );
    assert.equal(await service.storageBytes(), 0);
  } finally {
    release();
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("identical completed exports reuse verified bytes across new source IDs and reopen without growing storage", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-runtime-export-dedup-"));
  let layouts = 0,
    limit = -1,
    paidPlan = true;
  const engine = async () => {
    layouts++;
    return {
      docx: Buffer.from("docx-version-" + layouts),
      pdf: Buffer.from("pdf-version-" + layouts),
      pages: 1,
      engine: "synthetic engine",
    };
  };
  const ports = {
    storageAccess: async () => ({
      ...access().entitlement,
      tier: paidPlan ? ("starter" as const) : ("free" as const),
      limits: { "storage.bytes.max": limit },
    }),
  };
  let service = make(root, principal, "ab".repeat(32), engine, ports);
  const completed = async (
    pid: string,
    id: string,
    source: string,
    fields = {
      projectName: "Project",
      documentName: "Bid",
      documentNumber: "001",
    },
    template?: { fileId: string; hash: string },
  ) => {
    await service.createRender(
      pid,
      {
        id,
        title: "Same export",
        source: { id: source, revision: 1 },
        fields,
        ...(template ? { template } : {}),
      } as { id: string },
      principal,
    );
    for (
      let n = 0;
      n < 100 &&
      service.renders.get(pid, "bidproposal", id)?.state !== "completed";
      n++
    )
      await new Promise((done) => setTimeout(done, 10));
    assert.equal(
      service.renders.get(pid, "bidproposal", id)!.state,
      "completed",
    );
    await service.flushStorage();
    return service.renders.file(pid, "bidproposal", id, "pdf").sha256;
  };
  try {
    const project = await call(service, ["host", "projects"], "POST", {
      name: "Repeated export",
    });
    const pid = (await project.json()).id;
    await service.document(pid, "original", {
      markdown: "# Same manuscript",
      revision: 0,
    });
    const first = await completed(
      pid,
      "44444444-4444-4444-8444-444444444444",
      "original",
    );
    const bytes = await service.storageBytes();
    limit = bytes;
    await service.document(pid, "same_content_new_source", {
      markdown: "# Same manuscript",
      revision: 0,
    });
    const second = await completed(
      pid,
      "55555555-5555-4555-8555-555555555555",
      "same_content_new_source",
    );
    assert.equal(second, first);
    assert.equal(layouts, 1);
    assert.equal(await service.storageBytes(), bytes);
    paidPlan = false;
    const refusedId = "99999999-9999-4999-8999-999999999999";
    await service.createRender(
      pid,
      {
        id: refusedId,
        title: "Same export",
        source: { id: "original", revision: 1 },
        fields: {
          projectName: "Project",
          documentName: "Bid",
          documentNumber: "001",
        },
      } as { id: string },
      principal,
    );
    for (
      let n = 0;
      n < 100 &&
      service.renders.get(pid, "bidproposal", refusedId)?.state !== "failed";
      n++
    )
      await new Promise((done) => setTimeout(done, 10));
    assert.equal(
      service.renders.get(pid, "bidproposal", refusedId)!.state,
      "failed",
    );
    assert.equal(
      service.documents.get(pid, "bidproposal", "runtime_output_" + refusedId),
      undefined,
    );
    assert.equal(layouts, 1);
    assert.equal(await service.storageBytes(), bytes);
    paidPlan = true;
    service.close();
    service = make(root, principal, "ab".repeat(32), engine, ports);
    await call(service, ["host", "projects", pid]);
    const third = await completed(
      pid,
      "66666666-6666-4666-8666-666666666666",
      "original",
    );
    assert.equal(third, first);
    assert.equal(layouts, 1);
    assert.equal(await service.storageBytes(), bytes);
    limit = -1;
    await completed(pid, "77777777-7777-4777-8777-777777777777", "original", {
      projectName: "Changed project",
      documentName: "Bid",
      documentNumber: "001",
    });
    assert.equal(layouts, 2);
    assert.ok((await service.storageBytes()) > bytes);
    service.close();
    service = make(root, principal, "ab".repeat(32), engine, {
      ...ports,
      layoutCacheVersion: "ef".repeat(32),
    });
    await call(service, ["host", "projects", pid]);
    await completed(pid, "88888888-8888-4888-8888-888888888888", "original");
    assert.equal(layouts, 3);
    const templateA = await service.upload(
      pid,
      "template.docx",
      Buffer.from("synthetic template A"),
      principal,
    );
    const templateB = await service.upload(
      pid,
      "template.docx",
      Buffer.from("synthetic template B"),
      principal,
    );
    await completed(
      pid,
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "original",
      undefined,
      { fileId: templateA.id, hash: templateA.hash },
    );
    const templateResult = await completed(
      pid,
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      "original",
      undefined,
      { fileId: templateB.id, hash: templateB.hash },
    );
    assert.equal(layouts, 5);
    const repeatedTemplate = await completed(
      pid,
      "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      "original",
      undefined,
      { fileId: templateB.id, hash: templateB.hash },
    );
    assert.equal(repeatedTemplate, templateResult);
    assert.equal(layouts, 5);
    await service.document(pid, "changed_content", {
      markdown: "# Changed manuscript",
      revision: 0,
    });
    await completed(
      pid,
      "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      "changed_content",
    );
    assert.equal(layouts, 6);
    assert.equal(
      service.renders.file(
        pid,
        "bidproposal",
        "44444444-4444-4444-8444-444444444444",
        "pdf",
      ).sha256,
      first,
    );
    assert.equal(service.renders.list(pid, "bidproposal").length, 10);
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("resource references reflect pinned versions, responsible people and unpinning", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-resource-references-"));
  const service = make(root);
  try {
    const a = access();
    const project = await service.run(a, () => service.create("Referenced proposal", a.entitlement, "Project owner"));
    const item = await (await call(service, ["library"], "POST", { name: "evidence.md", category: "qualification", base64: Buffer.from("# Evidence").toString("base64") })).json();
    for (let attempt = 0; attempt < 100 && service.library.get(service.scope(), item.id)?.versions[0]?.reading?.state !== "completed"; attempt++)
      await new Promise(resolve => setTimeout(resolve, 10));
    await call(service, ["projects", project.id, "library-selection"], "POST", { id: item.id, version: 1, revision: 0 });
    const references = await (await call(service, ["library", item.id, "references"])).json();
    assert.equal(references.items.length, 1);
    assert.equal(references.items[0].projectName, "Referenced proposal");
    assert.equal(references.items[0].owner.id, principal.sub);
    assert.equal(references.items[0].owner.name, "Project owner");
    assert.equal(references.items[0].version, 1);
    assert.ok(Date.parse(references.items[0].referencedAt));
    const latest = await (await call(service, ["library", item.id])).json();
    await call(service, ["library"], "POST", { id: item.id, revision: latest.revision, expectedVersion: 1, name: "evidence-v2.md", category: "qualification", base64: Buffer.from("# Updated evidence").toString("base64") });
    assert.equal((await (await call(service, ["library", item.id, "references"])).json()).items[0].version, 1);
    const pin = service.library.selections(project.id, "bidproposal");
    await call(service, ["projects", project.id, "library-selection", item.id], "DELETE", { revision: pin.revision });
    assert.equal((await (await call(service, ["library", item.id, "references"])).json()).items.length, 0);
  } finally { service.close(); rmSync(root, { recursive: true, force: true }); }
});


test("configured resource types enforce governance, revision and in-use deletion across reopen", async()=>{
 const root=mkdtempSync(join(tmpdir(),"bid-types-"));let service=make(root);const manager=access({...principal,canManage:true,displayName:"Manager"});
 try{
  const initial=await(await call(service,["library","types"])).json();
  await assert.rejects(call(service,["library","types"],"POST",{revision:0,label:"Custom",collection:"knowledge"}),/permission|\u7ba1\u7406\u6743\u9650/);
  let data=await(await call(service,["library","types"],"POST",{revision:0,label:"Custom",collection:"knowledge",coverStyle:"document"},manager)).json();
  const type=data.items.find((item:{label:string})=>item.label==="Custom");assert.match(type.id,/^resource_/);assert.equal(data.canManage,true);
  await assert.rejects(call(service,["library","types"],"POST",{revision:0,label:"Stale",collection:"knowledge"},manager));
  await assert.rejects(call(service,["library","types"],"POST",{revision:data.revision,label:"Custom",collection:"knowledge"},manager));
  const item=await(await call(service,["library"],"POST",{name:"custom.md",category:type.id,base64:Buffer.from("# Immutable custom content").toString("base64")},manager)).json();
  assert.equal(item.categoryLabel,"Custom");assert.equal(item.coverStyle,"document");
  data=await(await call(service,["library","types",type.id],"PATCH",{revision:data.revision,label:"Renamed",coverStyle:"certificate"},manager)).json();
  const resources=await(await call(service,["library"])).json();assert.equal(resources.items[0].categoryLabel,"Renamed");assert.equal(resources.items[0].coverStyle,"certificate");
  await assert.rejects(call(service,["library","types",type.id],"DELETE",{revision:data.revision},manager),/\u4f7f\u7528/);
  assert.equal(initial.items.find((row:{id:string})=>row.id==="qualification").coverStyle,"document");
  assert.equal(initial.items.find((row:{id:string})=>row.id==="certificate").coverStyle,"certificate");
  await service.run(manager,async()=>{const current=managedResource(service,item.id);updateResource(service,item.id,{revision:current.revision,name:current.name,category:"case"},principal.sub);});
  data=await(await call(service,["library","types",type.id],"DELETE",{revision:data.revision},manager)).json();assert.ok(!data.items.some((row:{id:string})=>row.id===type.id));
  service.close();service=make(root);const restored=await(await call(service,["library","types"])).json();assert.equal(restored.revision,data.revision);
 }finally{service.close();rmSync(root,{recursive:true,force:true});}
});

test("missing creator selects another known workspace actor once and never accepts forged updater",async()=>{
 const root=mkdtempSync(join(tmpdir(),"bid-creator-"));let service=make(root);const coworker=access({...principal,sub:"user-colleague",displayName:"Colleague"}),editor=access({...principal,displayName:"Editor"});
 try{
  await call(service,["library","members"],"GET",undefined,coworker);
  const item=await(await call(service,["library"],"POST",{name:"legacy.md",category:"case",base64:Buffer.from("# Kept original").toString("base64")},editor)).json();
  await service.run(editor,async()=>{const scope=service.scope(),store=service.storage.openLibraryStore(scope.workspaceId,scope.productId).store;const row=store.getProductDocument(scope.productId,"library_item_"+item.id)!;const value=JSON.parse(row.markdown);delete value.createdBy;store.putProductDocument(scope.productId,row.id,JSON.stringify(value),row.revision);const current=managedResource(service,item.id),input={revision:current.revision,name:current.name,category:current.category};
   assert.throws(()=>updateResource(service,item.id,{...input,createdById:"unknown-member"},principal.sub));
   assert.throws(()=>updateResource(service,item.id,{...input,updatedBy:{id:"forged"}},principal.sub));
   const saved=updateResource(service,item.id,{...input,createdById:"user-colleague"},principal.sub,"Editor");assert.equal(saved.createdBy?.name,"Colleague");assert.equal(saved.updatedBy?.id,principal.sub);assert.deepEqual(saved.versions,current.versions);
   assert.throws(()=>updateResource(service,item.id,{...input,revision:saved.revision,createdById:principal.sub},principal.sub),/already recorded/);
  });
  service.close();service=make(root);await service.run(editor,async()=>assert.equal(managedResource(service,item.id).createdBy?.id,"user-colleague"));
  const outsider=make(root,{...principal,workspaceId:"other-workspace"});try{const members=await(await call(outsider,["library","members"],"GET",undefined,access({...principal,workspaceId:"other-workspace"}))).json();assert.equal(members.items.length,0);}finally{outsider.close();}
 }finally{service.close();rmSync(root,{recursive:true,force:true});}
});

test("stage branches freeze preceding results, preserve revision bindings and originals, isolate edits and retry after reopen",async()=>{
 const root=mkdtempSync(join(tmpdir(),"bid-branch-"));let service=make(root);
 try{
  const project=await(await call(service,["projects"],"POST",{name:"Independent branches"})).json(),pid=project.id;
  const file=await service.upload(pid,"source.md",Buffer.from("# Original tender"),principal);
  const resource=await(await call(service,["library"],"POST",{name:"evidence.md",category:"case",base64:Buffer.from("# Enterprise evidence").toString("base64")})).json();
  for(let n=0;n<50&&service.library.get(service.scope(),resource.id)?.versions[0]?.reading?.state!=="completed";n++)await new Promise(done=>setTimeout(done,10));
  await call(service,["projects",pid,"library-selection"],"POST",{id:resource.id,version:1,revision:0});
  const sourcePin=service.library.selections(pid,"bidproposal").items[0];
  service.documents.put(pid,"bidproposal","bid_source_review_saved",JSON.stringify({spec:{id:"88888888-8888-4888-8888-888888888888"}}),0);
  service.documents.put(pid,"bidproposal","runtime_job_88888888-8888-4888-8888-888888888888",JSON.stringify({id:"88888888-8888-4888-8888-888888888888",state:"completed",steps:[],sources:[]}),0);
  service.documents.put(pid,"bidproposal","bid_plan_request",JSON.stringify({spec:{id:"99999999-9999-4999-8999-999999999999"}}),0);
  service.documents.put(pid,"bidproposal","runtime_job_99999999-9999-4999-8999-999999999999",JSON.stringify({id:"99999999-9999-4999-8999-999999999999",state:"cancelled",steps:[],sources:[]}),0);
  const matrix="# Bid requirements\n\n| ID | Category | Requirement | Source quote | Location | Origin | Confirmed |\n| --- | --- | --- | --- | --- | --- | --- |\n| R1 | technical | Deliver service | Exact tender | Section 1 | manual | yes |\n";
  await service.document(pid,"bid_requirements",{markdown:matrix,revision:0});await service.document(pid,"bid_requirements",{markdown:matrix,revision:1});
  const plan="# Bid writing plan\n\n\x60\x60\x60json\n"+JSON.stringify({...DEFAULT_REQUIREMENTS,quality:"low",outline:[{id:"chapter-a",title:"Service delivery",requirementIds:["R1"]}],approved:true,requirementsRevision:2,template:null})+"\n\x60\x60\x60\n";
  await service.document(pid,"bid_plan",{markdown:plan,revision:0});await service.document(pid,"bid_plan",{markdown:plan,revision:1});await service.document(pid,"bid_plan",{markdown:plan,revision:2});
  await service.document(pid,"bid_draft",{markdown:"Downstream must be excluded",revision:0});
  const versions=await(await call(service,["projects",pid,"compilations"])).json();assert.ok(versions.items[0].startStages.includes("chapters"));
  const input={requestId:"55555555-5555-4555-8555-555555555555",label:"From approved plan",revision:0,sourceId:pid,startStage:"chapters",reuseLibrary:false,requirements:DEFAULT_REQUIREMENTS};
  const created=await(await call(service,["projects",pid,"compilations"],"POST",input)).json(),child=created.selectedId;
  assert.equal(service.documents.get(child,"bidproposal","bid_plan_request"),undefined,"cancelled source requests cannot restart on branch reopen");
  assert.equal(service.documents.get(child,"bidproposal","bid_plan")!.revision,3);assert.equal(service.documents.get(child,"bidproposal","bid_requirements")!.revision,2);assert.equal(service.documents.get(child,"bidproposal","bid_plan")!.markdown,plan);assert.equal(service.documents.get(child,"bidproposal","bid_draft"),undefined);
  assert.equal(service.storage.openHostStore(child)!.getFile(file.id)!.hash,file.hash);assert.equal((await service.storage.openFileStore(child)!.read(file.hash)).toString(),"# Original tender");
  assert.deepEqual(service.library.selections(child,"bidproposal").items[0],sourcePin,"pin identities stay unchanged in an independent store");
  assert.equal(service.readings.get(child,"bidproposal",sourcePin.readingId)?.state,"completed");
  assert.equal(service.jobs.get(child,"bidproposal","88888888-8888-4888-8888-888888888888")?.state,"completed");
  await assert.rejects(call(service,["projects",child,"jobs","88888888-8888-4888-8888-888888888888","control"],"POST",{action:"retry"}),/\u53ea\u8bfb/);
  assert.deepEqual(await service.runtime.listTaskInstances(child),[]);assert.deepEqual(service.renders.list(child,"bidproposal"),[]);
  await service.document(child,"bid_plan",{markdown:plan.replace('"pages":80','"pages":100'),revision:3});assert.equal(service.documents.get(child,"bidproposal","bid_plan")!.revision,4);assert.equal(service.documents.get(pid,"bidproposal","bid_plan")!.markdown,plan);
  await assert.rejects(service.document(child,"bid_plan",{markdown:plan,revision:3}));
  const retry=await(await call(service,["projects",pid,"compilations"],"POST",input)).json();assert.equal(retry.selectedId,child);assert.equal(retry.items.length,2);
  await assert.rejects(call(service,["projects",pid,"compilations"],"POST",{...input,requestId:"66666666-6666-4666-8666-666666666666",revision:retry.revision,sourceId:"outside-project"}));
  const originalPin=service.library.pin;service.library.pin=async()=>{throw Error("Interrupted branch initialization");};
  await assert.rejects(call(service,["projects",pid,"compilations"],"POST",{...input,label:"From matrix",startStage:"planning",requestId:"77777777-7777-4777-8777-777777777777",revision:retry.revision}),/Interrupted/);service.library.pin=originalPin;
  const pending=(await service.compilations.list(pid)).items.find(item=>item.state==="creating")!;
  await service.document(pid,"bid_requirements",{markdown:matrix.replace("Deliver service","Changed source requirement"),revision:2});
  service.close();service=make(root);await service.run(access(),async()=>{});
  assert.equal(service.documents.get(pending.id,"bidproposal","bid_requirements")!.markdown,matrix,"restart uses reserved snapshot, not later source edits");
  assert.equal((await service.compilations.list(pid)).items.find(item=>item.id===pending.id)?.state,"ready");assert.equal(service.documents.get(child,"bidproposal","bid_plan")!.revision,4);assert.equal((await service.compilations.list(pid)).items[1].origin?.stage,"chapters");
 }finally{service.close();rmSync(root,{recursive:true,force:true});}
});

test("final creation collects issues across steps and accepts corrected configuration",()=>{
 const input={requestId:"12121212-1212-4212-8212-121212121212",project:{...EMPTY_PROPOSAL},version:{...firstVersion(),label:"",scopeMode:"lots" as const,requirements:{...DEFAULT_REQUIREMENTS,pages:0}},inputs:{files:[],selections:[]}};
 const issues=proposalCreationIssues(input);
 for(const field of ["project.name","project.ownerId","inputs.tender","version.label","version.ownerId","version.lot","version.requirements.pages"])assert.ok(issues.some(issue=>issue.field===field),field);
 assert.ok(issues.every(issue=>issue.step===1||issue.step===2));
 const corrected={...input,project:{...input.project,name:"Complete bid",ownerId:principal.sub},version:{...firstVersion(principal.sub),scopeMode:"lots" as const,lot:"Lot A"},inputs:{files:[{name:"tender.md",role:"tender" as const,base64:Buffer.from("# Tender").toString("base64")}],selections:[]}};
 assert.deepEqual(proposalCreationIssues(corrected),[]);
 const invalid={...corrected,project:{...corrected.project,number:"invalid number",deadline:"invalid date"},version:{...corrected.version,title:"x".repeat(121),documentName:"x".repeat(81),requirements:{...DEFAULT_REQUIREMENTS,pages:1.5,brief:"x".repeat(4001)}}};
 const fields=proposalCreationIssues(invalid).map(issue=>issue.field);
 for(const field of ["project.number","project.deadline","version.requirements.pages","version.requirements.brief","version.title","version.documentName"])assert.ok(fields.includes(field),field);
 assert.deepEqual(proposalCreationIssues({...corrected,inputs:{...corrected.inputs,files:[...corrected.inputs.files,{name:"template.md",role:"template",base64:"eA=="}]}}).map(issue=>issue.step),[3]);
 assert.equal(proposalCreationIssues({...corrected,version:{...corrected.version,requirements:{...DEFAULT_REQUIREMENTS,pages:3000}},inputs:{...corrected.inputs,selections:[{id:"resource",version:1},{id:"resource",version:2}]}})[0].field,"inputs.selections");
});

test("draft schema normalizes legacy and partial values without allowing malformed structures",()=>{
 const draft={requestId:"90909090-9090-4090-8090-909090909090",step:4,project:{name:"",bidder:"Legacy company"},version:{label:"",requirements:{...DEFAULT_REQUIREMENTS,pages:0}},inputs:{files:[],selections:[]},unexpected:"ignored"};
 const value=normalizeProposalDraft(draft);assert.equal(value.schemaVersion,1);assert.equal(value.step,4);assert.equal(value.project.name,"");assert.equal(value.version.label,"");assert.equal(value.version.requirements.pages,0);assert.equal(value.version.bidder,"Legacy company");assert.equal("bidder" in value.project,false);assert.equal("unexpected" in value,false);assert.equal(value.startStage,"overview");assert.deepEqual(normalizeProposalDraft(value),value);
 for(const patch of [{schemaVersion:2},{step:6},{requestId:"bad"},{project:[]},{version:{requirements:[]}},{inputs:{files:"bad",selections:[]}},{version:{label:42}},{startStage:"bad"},{reuseLibrary:"true"}])assert.throws(()=>normalizeProposalDraft({...draft,...patch}));
 assert.throws(()=>normalizeProposalDraft({...draft,inputs:{files:[{name:"tender.md",role:"tender",base64:"bad"}],selections:[]}}));
 assert.throws(()=>normalizeProposalDraft({...draft,inputs:{files:[],selections:[{id:"resource",version:0}]}}));
});

test("collections and version overview share current validity instead of six historical completions",async()=>{
 const root=mkdtempSync(join(tmpdir(),"bid-current-workflow-")),service=make(root),a=access();
 try{
  const input={requestId:"56565656-5656-4656-8656-565656565656",project:{...EMPTY_PROPOSAL,name:"Current workflow",ownerId:principal.sub},version:firstVersion(principal.sub),inputs:{files:[{name:"tender.md",role:"tender",base64:Buffer.from("Tender source").toString("base64")}],selections:[]}};
  const pid=(await(await call(service,["projects"],"POST",input,a)).json()).id;
  const matrix=(confirmed:boolean)=>"# Bid requirements\n\n| ID | Category | Requirement | Source quote | Location | Origin | Confirmed |\n| --- | --- | --- | --- | --- | --- | --- |\n| r1 | technical | Response | Source | Page 1 | ai | "+(confirmed?"yes":"no")+" |\n";
  await call(service,["projects",pid,"documents","bid_requirements"],"PUT",{revision:0,markdown:matrix(true)},a);
  await call(service,["projects",pid,"documents","bid_workflow"],"PUT",{revision:0,markdown:"# Bid workflow\n\n"+JSON.stringify(Object.fromEntries(["analysis","requirements","planning","chapters","review","export"].map(id=>[id,{startedAt:"2026-11-28T01:00:00Z",completedAt:"2026-11-28T02:00:00Z"}])) )},a);
  const records=async()=>{
   const list=await(await call(service,["host","projects"],"GET",undefined,a)).json();
   const overview=await(await call(service,["projects",pid,"proposal-overview"],"GET",undefined,a)).json();
   const one=list.items.find((item:any)=>item.id===pid).record,two=overview.summaries.find((item:any)=>item.id===pid).record;
   assert.deepEqual(one,two);return one;
  };
  assert.deepEqual((await records()).completedStages,[0,1]);
  const history=await service.run(a,async()=>service.documents.get(pid,"bidproposal","bid_workflow"));
  await call(service,["projects",pid,"documents","bid_requirements"],"PUT",{revision:1,markdown:matrix(false)},a);
  const changed=await records();assert.deepEqual(changed.completedStages,[0]);assert.equal(changed.complete,false);assert.equal(changed.stageIndex,1);
  assert.deepEqual(await service.run(a,async()=>service.documents.get(pid,"bidproposal","bid_workflow")),history);
 }finally{service.close();rmSync(root,{recursive:true,force:true});}
});

test("project overview aggregates real per-version records without writes or invented update times",async()=>{
 const root=mkdtempSync(join(tmpdir(),"bid-overview-")),service=make(root),a=access({...principal,displayName:"Overview owner"});
 try{
  const input={requestId:"42424242-4242-4242-8242-424242424242",project:{...EMPTY_PROPOSAL,name:"Overview project",ownerId:principal.sub},version:{...firstVersion(principal.sub),bidder:"Bidder one",lot:"Lot A"},inputs:{files:[{name:"tender.md",role:"tender",base64:Buffer.from("# Tender").toString("base64")}],selections:[]}};
  const pid=(await(await call(service,["projects"],"POST",input,a)).json()).id;
  const group=(await(await call(service,["projects",pid,"compilations"],"GET",undefined,a)).json());
  const child=(await(await call(service,["projects",pid,"compilations"],"POST",{revision:group.revision,requestId:"43434343-4343-4343-8343-434343434343",sourceId:pid,startStage:"overview",version:{...firstVersion(principal.sub),label:"Alternative",bidder:"Bidder two",requirements:{...DEFAULT_REQUIREMENTS,pages:200,quality:"low"}},inputs:{files:[],selections:[]}},a)).json()).selectedId;
  service.documents.put(pid,"bidproposal","bid_workflow","# Bid workflow\n\n"+JSON.stringify({analysis:{startedAt:"2040-01-01T01:00:00Z",completedAt:"2040-01-01T02:00:00Z"},requirements:{startedAt:"2040-01-01T03:00:00Z"}}),0);
  for(const [index,state]of ["completed","failed"] .entries()) service.documents.put(pid,"bidproposal","runtime_render_result-"+index,JSON.stringify({id:"result-"+index,title:"Rendered response",state,createdAt:"2040-01-01T03:30:00Z",updatedAt:"2040-01-01T04:00:00Z",formats:["md","pdf"]}),0);
  const capture=()=>({first:service.documents.list(pid,"bidproposal",""),second:service.documents.list(child,"bidproposal",""),library:service.storage.openLibraryStore(service.scope().workspaceId,"bidproposal").store.listProductDocuments("bidproposal","")});
  const before=await service.run(a,async()=>capture());
  const overview=(await(await call(service,["projects",pid,"proposal-overview"],"GET",undefined,a)).json());
  assert.equal(overview.project.value.name,"Overview project");assert.equal(overview.versions.items.length,2);assert.equal(overview.summaries.length,2);
  const first=overview.summaries.find((item:any)=>item.id===pid),second=overview.summaries.find((item:any)=>item.id===child);
  assert.equal(first.record.stageIndex,0);assert.equal(first.record.completed,0);assert.equal(first.resultCount,1);assert.equal(first.results.length,1);assert.equal(first.materialCount,1);assert.equal(first.updatedAt,"2040-01-01T04:00:00.000Z");assert.equal(first.quality,DEFAULT_REQUIREMENTS.quality);assert.equal(first.bidder,"Bidder one");assert.equal(first.scope,"Lot A");assert.equal(first.owner.name,"Overview owner");
  assert.equal(second.record,undefined);assert.equal(second.updatedAt,undefined,"creation time is not presented as last activity");assert.equal(second.bidder,"Bidder two");assert.equal(second.pages,200);assert.equal(second.quality,"low");assert.equal(second.resultCount,0);assert.equal(second.materialCount,1,"the project main original is shared by new versions");assert.equal(second.activity,"idle");
  assert.deepEqual(await service.run(a,async()=>capture()),before,"overview must not initialize or mutate configuration/history");assert.deepEqual(await service.runtime.listTaskInstances(pid),[]);
  const renamed=await(await call(service,["projects",child,"compilations"],"PATCH",{revision:overview.versions.revision,label:"Alternative renamed"},a)).json();
  const renameTime=await service.run(a,async()=>service.compilations.group(pid)!.namingHistory!.at(-1)!.at);
  const renamedOverview=await(await call(service,["projects",pid,"proposal-overview"],"GET",undefined,a)).json();
  assert.equal(renamedOverview.summaries.find((item:any)=>item.id===child).updatedAt,renameTime,"renaming is actual version activity");assert.equal(renamedOverview.summaries.find((item:any)=>item.id===pid).updatedAt,first.updatedAt,"one version's rename must not update another");
  for(const [index,state]of ["running","waiting","paused"].entries()){
   service.documents.put(child,"bidproposal","runtime_job_overview-activity",JSON.stringify({id:"overview-activity",state,steps:[],sources:[],updatedAt:"2041-01-01T00:00:00Z"}),index);
   const active=await(await call(service,["projects",pid,"proposal-overview"],"GET",undefined,a)).json();
   assert.equal(active.summaries.find((item:any)=>item.id===child).activity,state);assert.equal(active.summaries.find((item:any)=>item.id===child).updatedAt,"2041-01-01T00:00:00.000Z");
  }
  await assert.rejects(service.run(a,()=>service.compilations.create(pid,{revision:renamed.revision,label:"Interrupted",requestId:"45454545-4545-4545-8545-454545454545",requirements:DEFAULT_REQUIREMENTS,selections:[{id:"unavailable-resource",version:1}]})));
  const pending=await service.run(a,async()=>(await service.compilations.list(pid)).items.find(item=>item.state==="creating")!);
  assert.ok(pending);const pendingBefore=await service.run(a,async()=>service.documents.list(pending.id,"bidproposal",""));
  const withPending=await(await call(service,["projects",pid,"proposal-overview"],"GET",undefined,a)).json();
  const neutral=withPending.summaries.find((item:any)=>item.id===pending.id);assert.equal(withPending.versions.items.length,3);assert.equal(neutral.record,undefined);assert.equal(neutral.updatedAt,undefined);assert.equal(neutral.resultCount,0);
  assert.deepEqual(await service.run(a,async()=>service.documents.list(pending.id,"bidproposal","")),pendingBefore,"overview must not retry an interrupted initialization");assert.equal((await service.run(a,()=>service.compilations.list(pid))).items.find(item=>item.id===pending.id)!.state,"creating");
  await assert.rejects(call(service,["projects",pid,"proposal-overview"],"PUT",{},a));
  const other=make(root,{...principal,workspaceId:"foreign-workspace"});try{await assert.rejects(call(other,["projects",pid,"proposal-overview"],"GET",undefined,access({...principal,workspaceId:"foreign-workspace"})));}finally{other.close();}
 }finally{service.close();rmSync(root,{recursive:true,force:true});}
});

test("overview separates knowledge and template pins without counting originals as knowledge", async () => {
 const root = mkdtempSync(join(tmpdir(), "bid-overview-materials-")), service = make(root), a = access();
 try {
  const { parseDocument, renderDocx } = await import("@vxture/ruyin-document");
  const templateBytes = await renderDocx(parseDocument("# Counted template"), { title: "Counted template" });
  const input = { requestId: "61616161-6161-4161-8161-616161616161", project: { ...EMPTY_PROPOSAL, name: "Counted materials", ownerId: principal.sub }, version: firstVersion(principal.sub), inputs: { files: [{ name: "tender.md", role: "tender", base64: Buffer.from("# Tender original").toString("base64") }], selections: [] } };
  input.inputs.files.push({ name: "layout.docx", role: "template", base64: Buffer.from(templateBytes).toString("base64") });
  const pid = (await (await call(service, ["projects"], "POST", input, a)).json()).id;
  const resources = [];
  for (const [name, category] of [["knowledge.md", "case"], ["template.md", "template_other"]]) {
   const resource = await (await call(service, ["library"], "POST", { name, category, base64: Buffer.from("# " + name).toString("base64") }, a)).json();
   for (let attempt = 0; attempt < 100 && service.library.get(service.scope(), resource.id)?.versions[0]?.reading?.state !== "completed"; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
   const pins = await service.run(a, async () => service.library.selections(pid, "bidproposal"));
   await call(service, ["projects", pid, "library-selection"], "POST", { id: resource.id, version: 1, revision: pins.revision }, a);
   resources.push(resource);
  }
  const summarize = async () => (await (await call(service, ["projects", pid, "proposal-overview"], "GET", undefined, a)).json()).summaries[0];
  const first = await summarize();
  assert.deepEqual([first.materialCount, first.knowledgeCount, first.templateCount], [4, 1, 2]);
  const latest = await (await call(service, ["library", resources[0].id], "GET", undefined, a)).json();
  await assert.rejects(service.run(a, async () => updateResource(service, latest.id, { revision: latest.revision, name: latest.name, category: "template_other" }, principal.sub)), /same collection/);
  const frozen = await summarize();
  assert.deepEqual([frozen.knowledgeCount, frozen.templateCount], [1, 2], "rejected collection changes leave pinned classification intact");
  await service.run(a, async () => {
   const row = service.documents.get(pid, "bidproposal", "runtime_auth_version_configuration")!;
   const legacy = JSON.parse(row.markdown); delete legacy.fileRoles;
   service.documents.put(pid, "bidproposal", row.id, JSON.stringify(legacy), row.revision);
  });
  assert.equal((await summarize()).templateCount, 2, "legacy selected template ID counts once when explicit roles are absent");
  const pins = await service.run(a, async () => service.library.selections(pid, "bidproposal"));
  await call(service, ["projects", pid, "library-selection", resources[1].id], "DELETE", { revision: pins.revision }, a);
  const removed = await summarize();
  assert.deepEqual([removed.knowledgeCount, removed.templateCount], [1, 1]);
 } finally { service.close(); rmSync(root, { recursive: true, force: true }); }
});

test("bid identity belongs to each version, preserves frozen legacy values and survives editing/branch/reopen",async()=>{
 const root=mkdtempSync(join(tmpdir(),"bid-version-identity-"));let service=make(root);const a=access({...principal,displayName:"Author"});
 const input={requestId:"56565656-5656-4656-8656-565656565656",project:{...EMPTY_PROPOSAL,name:"Identity bid",ownerId:principal.sub,bidder:"Wrong shared bidder"},version:{...firstVersion(principal.sub),bidder:"Bidder A",authorizedRepresentative:"Person A"},inputs:{files:[{name:"tender.md",role:"tender" as const,base64:Buffer.from("# Tender").toString("base64")}],selections:[]}};
 const get=async(id:string)=>(await(await call(service,["projects",id,"version-configuration"],"GET",undefined,a)).json());
 const save=async(id:string,current:any,value:any)=>(await(await call(service,["projects",id,"version-configuration"],"PUT",{revision:current.revision,planRevision:current.planRevision,deliveryRevision:current.deliveryRevision,value},a)).json());
 const plan=(id:string)=>JSON.parse(service.documents.get(id,"bidproposal","bid_plan")!.markdown.slice("# Bid writing plan\n\n```json\n".length,-5));
 try{
  const created=await(await call(service,["projects"],"POST",input,a)).json(),pid=created.id;
  let first=await get(pid);assert.equal(first.value.bidder,"Bidder A");assert.equal(first.value.authorizedRepresentative,"Person A");
  const info=await(await call(service,["projects",pid,"project-configuration"],"GET",undefined,a)).json();assert.equal("bidder" in info.value,false,"new identity is not stored as shared project data");
  assert.deepEqual(plan(pid).versionInformation,{bidder:"Bidder A",authorizedRepresentative:"Person A"});assert.equal("bidder" in plan(pid).projectInformation,false);
  const group=await(await call(service,["projects",pid,"compilations"],"GET",undefined,a)).json();
  const child=(await(await call(service,["projects",pid,"compilations"],"POST",{revision:group.revision,requestId:"78787878-7878-4878-8878-787878787878",sourceId:pid,startStage:"analysis",version:{...first.value,label:"V02",bidder:"Bidder B",authorizedRepresentative:"Person B"},inputs:{files:[],selections:[]}},a)).json()).selectedId;
  let second=await get(child);assert.equal(second.value.bidder,"Bidder B");assert.equal(second.value.authorizedRepresentative,"Person B");assert.equal((await get(pid)).value.bidder,"Bidder A");assert.deepEqual(plan(child).versionInformation,{bidder:"Bidder B",authorizedRepresentative:"Person B"});
  second=await save(child,second,{...second.value,bidder:"Bidder C",authorizedRepresentative:"Person C"});assert.equal(second.value.bidder,"Bidder C");assert.equal((await get(pid)).value.authorizedRepresentative,"Person A");assert.deepEqual(plan(child).versionInformation,{bidder:"Bidder C",authorizedRepresentative:"Person C"});
  second=await save(child,second,{...second.value,bidder:"",authorizedRepresentative:""});assert.equal(second.value.bidder,"");assert.equal(second.value.authorizedRepresentative,"");
  await assert.rejects(save(child,second,{...second.value,authorizedRepresentative:"x".repeat(81)}));assert.equal((await get(child)).revision,second.revision);
  const row=service.documents.get(pid,"bidproposal","runtime_auth_version_configuration")!,legacy=JSON.parse(row.markdown);delete legacy.value.bidder;delete legacy.value.authorizedRepresentative;legacy.projectSnapshot.bidder="Frozen bidder";service.documents.put(pid,"bidproposal","runtime_auth_version_configuration",JSON.stringify(legacy),row.revision);
  const planRow=service.documents.get(pid,"bidproposal","bid_plan")!,legacyPlan=plan(pid);delete legacyPlan.versionInformation;legacyPlan.projectInformation.bidder="Plan legacy bidder";service.documents.put(pid,"bidproposal","bid_plan","# Bid writing plan\n\n```json\n"+JSON.stringify(legacyPlan)+"\n```\n",planRow.revision);
  first=await get(pid);assert.equal(first.value.bidder,"Frozen bidder","frozen version snapshot takes priority over other legacy fallbacks");first=await save(pid,first,{...first.value,bidder:"",authorizedRepresentative:""});assert.equal(first.value.bidder,"");
  service.close();service=make(root);assert.equal((await get(child)).value.bidder,"");assert.equal((await get(pid)).value.bidder,"");assert.equal((await get(pid)).projectSnapshot.bidder,"Frozen bidder","legacy source data remains intact");
  assert.deepEqual(versionBidIdentity({}, {bidder:"Legacy"}),{bidder:"Legacy",authorizedRepresentative:""});assert.equal(versionBidIdentity({bidder:""},{bidder:"Legacy"}).bidder,"");
  const issues=proposalCreationIssues({...input,version:{...input.version,bidder:"x".repeat(161),authorizedRepresentative:"x".repeat(81)}});assert.deepEqual(issues.map(issue=>[issue.step,issue.field]),[[2,"version.bidder"],[2,"version.authorizedRepresentative"]]);
 }finally{service.close();rmSync(root,{recursive:true,force:true});}
});

test("two-step proposal creation keeps drafts private and atomically exposes a project and first version",async()=>{
 const root=mkdtempSync(join(tmpdir(),"bid-proposal-create-"));let service=make(root);const a=access({...principal,displayName:"Author"});
 const project={number:"",name:"New bid",shortName:"Bid short",tenderNumber:"TN-2026-01",customer:"Customer",agency:"Tender Agency",bidder:"Bidder",ownerId:principal.sub,deadline:"2026-12-10T09:00:00+08:00",description:"Common project information"};
 const input={requestId:"12121212-1212-4212-8212-121212121212",project,version:{label:"V01 Technical",ownerId:principal.sub,lot:"Lot A",title:"Technical response",documentName:"Technical bid",requirements:{...DEFAULT_REQUIREMENTS,pages:150,volume:"technical",brief:"Version-specific intent"}},inputs:{files:[{name:"tender.md",role:"tender",base64:Buffer.from("# Tender original").toString("base64")}],selections:[]}};
 try{
  const draft=await(await call(service,["proposal-draft"],"PUT",{revision:0,value:input},a)).json();assert.equal(draft.revision,1);assert.equal((await(await call(service,["projects"],"GET",undefined,a)).json()).items.length,0);
  const other=access({...principal,sub:"another-member"});assert.equal((await(await call(service,["proposal-draft"],"GET",undefined,other)).json()).value,null);
  const noTender={...input,inputs:{files:[],selections:[]}};
  await assert.rejects(call(service,["projects"],"POST",noTender,a),/\u62db\u6807\u6587\u4ef6/);
  assert.equal((await service.runtime.listProjects()).length,0,"invalid final configuration cannot create a hidden container");
  assert.equal(service.storage.openLibraryStore(service.scope().workspaceId,"bidproposal").store.listProductDocuments("bidproposal","runtime_auth_creation_").length,0,"invalid final configuration cannot reserve a creation");
  const incompleteDraft=await(await call(service,["proposal-draft"],"PUT",{revision:1,value:{...noTender,project:{...project,name:""}}},a)).json();
  assert.equal(incompleteDraft.revision,2,"incomplete configurations can still be drafted");
  await call(service,["proposal-draft"],"PUT",{revision:2,value:input},a);
  await assert.rejects(call(service,["projects"],"POST",{...input,version:{...input.version,requirements:{...input.version.requirements,pages:0}}},a));assert.equal((await(await call(service,["projects"])).json()).items.length,0);
  const reference=await(await call(service,["library"],"POST",{name:"case.md",category:"case",base64:Buffer.from("# Fixed evidence").toString("base64")},a)).json();
  for(let attempt=0;attempt<100&&service.library.get(service.scope(),reference.id)?.versions[0]?.reading?.state!=="completed";attempt++)await new Promise(done=>setTimeout(done,10));
  input.inputs.selections.push({id:reference.id,version:1} as never);
  const created=await(await call(service,["projects"],"POST",input,a)).json(),pid=created.id;
  const list=(await(await call(service,["projects"])).json()).items;assert.equal(list.length,1);assert.equal(list[0].shortName,"Bid short");const firstInfo=await(await call(service,["projects",pid,"project-configuration"])).json();assert.equal(firstInfo.value.agency,"Tender Agency");assert.match(list[0].number,/^BID-\d{8}-\d{4}$/);
  const first=await(await call(service,["projects",pid,"version-configuration"])).json();assert.equal(first.value.label,"V01 Technical");assert.equal(first.value.requirements.pages,150);assert.equal(first.files.length,1);assert.equal(first.files[0].role,"tender");assert.equal(first.selections[0].version,1);assert.equal(first.projectSnapshot.tenderNumber,"TN-2026-01");assert.equal(service.documents.get(pid,"bidproposal","bid_delivery_settings")!.markdown.includes("Technical response"),true);
  const duplicate=await(await call(service,["projects"],"POST",input,a)).json();assert.equal(duplicate.id,pid);assert.equal((await service.runtime.listProjects()).length,1);
  const info=await(await call(service,["projects",pid,"project-configuration"])).json();await call(service,["projects",pid,"project-configuration"],"PUT",{revision:info.revision,value:{...info.value,name:"Renamed common project",tenderNumber:"TN-CHANGED"}},a);
  const after=await(await call(service,["projects",pid,"version-configuration"])).json();assert.equal(after.projectSnapshot.tenderNumber,"TN-2026-01");assert.equal(after.value.requirements.pages,150);await assert.rejects(call(service,["projects",pid,"project-configuration"],"PUT",{revision:info.revision,value:info.value},a));
  const versions=await(await call(service,["projects",pid,"compilations"])).json();const newInput={requestId:"23232323-2323-4232-8232-232323232323",revision:versions.revision,sourceId:pid,startStage:"overview",reuseLibrary:false,version:{...input.version,label:"V02 Commercial",requirements:{...DEFAULT_REQUIREMENTS,pages:60,volume:"commercial"}},inputs:{files:[],selections:[]}};
  const child=(await(await call(service,["projects",pid,"compilations"],"POST",newInput,a)).json()).selectedId;assert.notEqual(child,pid);
  let second=await(await call(service,["projects",child,"version-configuration"])).json();assert.equal(second.value.requirements.pages,60);assert.equal(second.projectSnapshot.tenderNumber,"TN-CHANGED");assert.equal(second.files.length,1,"new versions inherit the project main original");
  const changed=await(await call(service,["projects",child,"version-configuration"],"PUT",{revision:second.revision,planRevision:second.planRevision,deliveryRevision:second.deliveryRevision,value:{...second.value,requirements:{...second.value.requirements,pages:75}}},a)).json();assert.equal(changed.value.requirements.pages,75);assert.equal((await(await call(service,["projects",pid,"version-configuration"])).json()).value.requirements.pages,150);
  await assert.rejects(call(service,["projects",child,"version-configuration"],"PUT",{revision:second.revision,planRevision:second.planRevision,deliveryRevision:second.deliveryRevision,value:second.value},a));
  service.close();service=make(root);second=await(await call(service,["projects",child,"version-configuration"])).json();assert.equal(second.value.requirements.pages,75);assert.equal((await(await call(service,["proposal-draft"],"GET",undefined,a)).json()).value.project.name,"New bid");
 }finally{service.close();rmSync(root,{recursive:true,force:true});}
});

test("interrupted initial proposal is hidden and retries the same reserved container after reopen",async()=>{
 const root=mkdtempSync(join(tmpdir(),"bid-proposal-retry-"));let service=make(root);const a=access({...principal,displayName:"Author"});
 const input={requestId:"34343434-3434-4434-8434-343434343434",project:{name:"Interrupted bid",ownerId:principal.sub},version:{label:"V01",ownerId:principal.sub,requirements:DEFAULT_REQUIREMENTS},inputs:{files:[{name:"tender.md",role:"tender",base64:Buffer.from("# Keep original").toString("base64")}],selections:[]}};
 try{const ensure=service.ensureCompilationContainer.bind(service);service.ensureCompilationContainer=async(id,name)=>{await ensure(id,name);throw Error("Injected interruption");};await assert.rejects(call(service,["projects"],"POST",input,a),/Injected/);assert.equal((await(await call(service,["projects"])).json()).items.length,0);assert.equal((await service.runtime.listProjects()).length,1);service.close();service=make(root);const created=await(await call(service,["projects"],"POST",input,a)).json();assert.equal((await(await call(service,["projects"])).json()).items.length,1);assert.equal((await service.runtime.listProjects()).length,1);assert.equal((await(await call(service,["projects",created.id,"version-configuration"])).json()).files.length,1);}finally{service.close();rmSync(root,{recursive:true,force:true});}
});
test("tender metadata retrieval bounds model context and excludes long technical content",async()=>{
 const {ProposalSnippets,readProposalSource}=await import('./proposal-source');
 const snippets=new ProposalSnippets();snippets.add('Project name: Tender A\nTender number: TN-01\nPurchaser: Customer\n'+('Technical requirements only\n'.repeat(5000)));snippets.add('Bid submission deadline: 2026-12-10 09:30\nProcurement agency: Agency');
 const selected=snippets.result();assert.ok(selected.length<=6000);assert.match(selected,/Tender A/);assert.match(selected,/2026-12-10/);assert.match(selected,/Agency/);assert.ok(!selected.includes('Technical requirements only\n'.repeat(20)));assert.ok(snippets.characters>100000);
 await assert.rejects(readProposalSource(async(_bytes,_format,start,unit)=>{start({engine:{name:'test'},total:1});unit({index:0,text:'',markdown:'',location:{page:1},tables:[],images:[],flags:[]});},{name:'scan.pdf',role:'tender',base64:Buffer.from('scan').toString('base64')}),/\u6587\u5b57/);
});

test("tender-first extraction sends only bounded snippets, reuses the same file result and creates no project",async()=>{
 const root=mkdtempSync(join(tmpdir(),'bid-proposal-extract-')),service=make(root);let calls=0,sent='';
 const original=service.assistant.extractProposal.bind(service.assistant);service.assistant.extractProposal=async(_principal,source)=>{calls++;sent=source;return {suggestions:[{field:'name',value:'Sample bid',quote:'Project name: Sample bid'}],source:'ai'};};
 try{const file={name:'tender.md',role:'tender',base64:Buffer.from('Project name: Sample bid\nTender number: TN-01\n'+('Technical details\n'.repeat(10000))+'\nBid submission: 2026-12-10 09:30').toString('base64')};const first=await(await call(service,['host','proposal-extract-file'],'POST',{file})).json();assert.equal(first.suggestions[0].value,'Sample bid');assert.ok(first.document.excerptCharacters<=6000);assert.ok(first.document.characters>150000);assert.ok(sent.length<=6000);await call(service,['host','proposal-extract-file'],'POST',{file});assert.equal(calls,1);assert.equal((await service.runtime.listProjects()).length,0);assert.equal((await(await call(service,['proposal-draft'])).json()).value,null);
 const numberA=(await(await call(service,['host','proposal-number'],'POST',{})).json()).number,numberB=(await(await call(service,['host','proposal-number'],'POST',{})).json()).number;assert.notEqual(numberA,numberB);assert.match(numberA,/^BID-\d{8}-\d{4}$/);
 }finally{service.assistant.extractProposal=original;service.close();rmSync(root,{recursive:true,force:true});}
});

test("supplier presentation persists per version and anonymous mode clears supplier names", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-supplier-presentation-")), service = make(root);
  try {
    const a = access(), project = await service.run(a, () => service.create("Presentation", a.entitlement));
    let revision = 0;
    for (const mode of ["on-demand", "named", "anonymous", "metrics", "providers"] as const) {
      const response = await (await call(service, ["projects", project.id, "compilation-brief"], "PUT", {
        revision, value: { ...DEFAULT_REQUIREMENTS, mode, providers: "Vendor A", brief: "Scoped writing" },
      })).json();
      revision = response.revision;
      const saved = await (await call(service, ["projects", project.id, "compilation-brief"])).json();
      assert.equal(saved.value.mode, mode);
      assert.equal(saved.value.providers, ["anonymous", "metrics"].includes(mode) ? "" : "Vendor A");
    }
    await assert.rejects(call(service, ["projects", project.id, "compilation-brief"], "PUT", {
      revision, value: { ...DEFAULT_REQUIREMENTS, mode: "unknown" },
    }), /Invalid compilation/);
    assert.equal((await (await call(service, ["projects", project.id, "compilation-brief"])).json()).revision, revision);
  } finally { service.close(); rmSync(root, { recursive: true, force: true }); }
});

test("version response scope choices preserve legacy scope and reject incomplete selection", () => {
  const base = { label: "V01", ownerId: principal.sub, requirements: DEFAULT_REQUIREMENTS };
  assert.equal(validateVersion({ ...base, scopeMode: "all", lot: "Stale scope" }).lot, "");
  assert.equal(validateVersion({ ...base, scopeMode: "lots", lot: "Lot 2" }).lot, "Lot 2");
  assert.equal(validateVersion({ ...base, lot: "Legacy response" }).scopeMode, "custom");
  assert.equal(validateVersion({ ...base, scopeMode: "custom", lot: "Delivery only" }).lot, "Delivery only");
  assert.throws(() => validateVersion({ ...base, scopeMode: "lots", lot: "" }));
  assert.throws(() => validateVersion({ ...base, scopeMode: "other", lot: "" }));
});

test("page furniture persists per version and draft, pins render inputs and invalidates layout reuse", async () => {
  const boundary = defaultPageFurniture();
  assert.equal(
    validateVersion({
      ...firstVersion("owner"),
      pageFurniture: { ...boundary, startAt: 32768 },
    }).pageFurniture!.startAt,
    32768,
  );
  for (const startAt of [0, 32769, 1.5])
    assert.throws(() =>
      validateVersion({
        ...firstVersion("owner"),
        pageFurniture: { ...boundary, startAt },
      }),
    );
  const root = mkdtempSync(join(tmpdir(), "bid-furniture-"));
  let layouts = 0;
  const received: any[] = [];
  const service = make(
    root,
    principal,
    "ab".repeat(32),
    async (_doc, _template, fields) => {
      received.push(structuredClone(fields));
      layouts++;
      return {
        docx: Buffer.from("docx-" + layouts),
        pdf: Buffer.from("pdf-" + layouts),
        pages: 4,
        engine: "test-layout",
      };
    },
  );
  const a = access({ ...principal, displayName: "Author" }),
    furniture = defaultPageFurniture();
  furniture.header.left = { type: "text", text: "Private <&> header" };
  furniture.footer.right = { type: "pageNumber", text: "" };
  furniture.startAt = 5;
  furniture.headerLine = true;
  try {
    const input = {
      requestId: "71717171-7171-4171-8171-717171717171",
      project: {
        ...EMPTY_PROPOSAL,
        name: "Page furniture",
        ownerId: principal.sub,
      },
      version: { ...firstVersion(principal.sub), pageFurniture: furniture },
      inputs: {
        files: [
          {
            name: "tender.md",
            role: "tender",
            base64: Buffer.from("# Tender").toString("base64"),
          },
        ],
        selections: [],
      },
    };
    const draft = normalizeProposalDraft({
      ...input,
      step: 4,
      sourceId: "",
      startStage: "overview",
      reuseLibrary: false,
    });
    assert.deepEqual(draft.version.pageFurniture, furniture);
    assert.equal(
      normalizeProposalDraft({
        ...draft,
        version: {
          ...draft.version,
          pageFurniture: { ...furniture, startAt: 0 },
        },
      }).version.pageFurniture!.startAt,
      0,
    );
    assert.throws(() =>
      validateVersion({
        ...input.version,
        pageFurniture: { ...furniture, startAt: 0 },
      }),
    );
    assert.throws(() =>
      normalizePageFurniture({
        ...furniture,
        header: { ...furniture.header, left: { type: "unknown", text: "" } },
      }),
    );
    const pid = (
      await (await call(service, ["projects"], "POST", input, a)).json()
    ).id;
    let current = await (
      await call(
        service,
        ["projects", pid, "version-configuration"],
        "GET",
        undefined,
        a,
      )
    ).json();
    assert.deepEqual(current.value.pageFurniture, furniture);
    assert.deepEqual(
      JSON.parse(
        service.documents.get(pid, "bidproposal", "bid_delivery_settings")!
          .markdown,
      ).pageFurniture,
      furniture,
    );
    const group = await (
      await call(
        service,
        ["projects", pid, "compilations"],
        "GET",
        undefined,
        a,
      )
    ).json();
    const child = (
      await (
        await call(
          service,
          ["projects", pid, "compilations"],
          "POST",
          {
            revision: group.revision,
            requestId: "72727272-7272-4272-8272-727272727272",
            sourceId: pid,
            startStage: "overview",
            version: {
              ...input.version,
              label: "Other",
              pageFurniture: { ...furniture, showOnCover: true },
            },
            inputs: { files: [], selections: [] },
          },
          a,
        )
      ).json()
    ).selectedId;
    assert.equal(
      (
        await (
          await call(
            service,
            ["projects", child, "version-configuration"],
            "GET",
            undefined,
            a,
          )
        ).json()
      ).value.pageFurniture.showOnCover,
      true,
    );
    assert.equal(
      (
        await (
          await call(
            service,
            ["projects", pid, "version-configuration"],
            "GET",
            undefined,
            a,
          )
        ).json()
      ).value.pageFurniture.showOnCover,
      false,
    );
    const source = await service.document(pid, "bid_furniture_source", {
      revision: 0,
      markdown: "# Same source",
    });
    const render = async (id: string, config: any) => {
      await service.run(a, () =>
        service.createRender(
          pid,
          {
            id,
            title: "Same",
            source: { id: "bid_furniture_source", revision: source.revision },
            fields: {
              projectName: "Project",
              documentName: "Response",
              documentNumber: "001",
            },
            pageFurniture: config,
          } as any,
          principal,
        ),
      );
      for (
        let n = 0;
        n < 100 &&
        service.renders.get(pid, "bidproposal", id)?.state !== "completed";
        n++
      )
        await new Promise((done) => setTimeout(done, 10));
      assert.equal(
        service.renders.get(pid, "bidproposal", id)!.state,
        "completed",
      );
    };
    await render("73737373-7373-4373-8373-737373737373", furniture);
    assert.deepEqual(received[0].pageFurniture, furniture);
    await render("74747474-7474-4474-8474-747474747474", furniture);
    assert.equal(layouts, 1, "identical page furniture can reuse bytes");
    const changed = { ...furniture, pageNumberFormat: "page" };
    await render("75757575-7575-4575-8575-757575757575", changed);
    assert.equal(layouts, 2, "furniture change must change cache identity");
    assert.equal(received[1].pageFurniture.pageNumberFormat, "page");
    await assert.rejects(
      render("73737373-7373-4373-8373-737373737373", changed),
      /changed/,
    );
    current = await (
      await call(
        service,
        ["projects", pid, "version-configuration"],
        "GET",
        undefined,
        a,
      )
    ).json();
    await call(
      service,
      ["projects", pid, "version-configuration"],
      "PUT",
      {
        revision: current.revision,
        planRevision: current.planRevision,
        deliveryRevision: current.deliveryRevision,
        selectionRevision: current.selectionRevision,
        value: { ...current.value, pageFurniture: changed },
      },
      a,
    );
    assert.equal(
      JSON.parse(
        service.documents.get(pid, "bidproposal", "bid_delivery_settings")!
          .markdown,
      ).pageFurniture.pageNumberFormat,
      "page",
    );
    assert.equal(
      (
        await (
          await call(
            service,
            ["projects", child, "version-configuration"],
            "GET",
            undefined,
            a,
          )
        ).json()
      ).value.pageFurniture.pageNumberFormat,
      "page-total",
    );
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Office saves reuse product resource versions and encrypted storage ----
test("Office checkpoints survive reordering and only final save advances the formal version", async () => {
  const root = mkdtempSync(join(tmpdir(), "bid-office-save-"));
  let service = make(root);
  try {
    const original = await service.run(access(), () =>
      importResource(
        service,
        {
          name: "source.xlsx",
          category: "reference",
          base64: Buffer.from("PK-original").toString("base64"),
        },
        principal.sub,
      ),
    );
    const ticket = {
      grantId: "11111111-1111-4111-8111-111111111111",
      scope: {
        sub: principal.sub,
        orgId: principal.orgId,
        workspaceId: principal.workspaceId,
      },
      resourceId: original.id,
      version: 1,
      hash: original.versions[0]!.hash,
      editable: true,
    };
    createOfficeGrant(service, ticket);
    const downloadTicket = await openOfficeTicket(
      await sealOfficeTicket(ticket, "ab".repeat(32), "download"),
      "ab".repeat(32),
      "download",
    );
    const saveTicket = await openOfficeTicket(
      await sealOfficeTicket(ticket, "ab".repeat(32), "save"),
      "ab".repeat(32),
      "save",
    );
    assert.notEqual(
      JSON.stringify(downloadTicket),
      JSON.stringify(ticket),
      "decoder changes object key order",
    );
    const key = "ef".repeat(32);
    bindOfficeGrant(service, downloadTicket, {
      sessionId: "session-1",
      documentKey: key,
      serverOrigin: "https://office.test",
    });
    assert.equal(readOfficeGrant(service, saveTicket).sessionId, "session-1");
    assert.equal(
      (await officeFile(service, downloadTicket)).bytes.toString(),
      "PK-original",
    );
    assert.throws(() =>
      readOfficeGrant(service, { ...saveTicket, hash: "00".repeat(32) }),
    );
    assert.throws(() =>
      readOfficeGrant(service, {
        ...saveTicket,
        scope: { ...saveTicket.scope, workspaceId: "another-workspace" },
      }),
    );
    const event = (id: string, status: number, lastsave: number | null) => ({
      type: "office.document.save" as const,
      id,
      sessionId: "session-1",
      documentKey: key,
      resourceId: original.id,
      version: "1",
      status,
      saveUrl: "https://office.test/cache/" + id,
      workspace_id: principal.workspaceId,
      tenant_id: principal.orgId,
      product: "bidproposal",
      release_channel: "stable" as const,
      occurred_at: Date.now(),
      lastsave,
    });
    const first = event("save-1", 6, null),
      second = event("save-2", 6, null),
      final = event("save-3", 2, null);
    assert.equal(
      (
        await service.configurationMutation(() =>
          saveOfficeResource(
            service,
            saveTicket,
            second,
            Buffer.from("PK-second"),
          ),
        )
      ).version,
      "1",
    );
    assert.equal(
      (
        await service.configurationMutation(() =>
          saveOfficeResource(
            service,
            saveTicket,
            first,
            Buffer.from("PK-first"),
          ),
        )
      ).version,
      "1",
    );
    assert.equal(managedResource(service, original.id).versions.length, 1);
    const checkpointArea = service.storage.openLibraryStore(
      service.scope().workspaceId,
      service.scope().productId,
    );
    const checkpointRow = checkpointArea.store.getProductDocument(
      "bidproposal",
      "library_item_" + original.id,
    )!;
    const checkpoints = JSON.parse(checkpointRow.markdown).officeSaves[key]
      .checkpoints;
    assert.equal(Object.keys(checkpoints).length, 2);
    assert.equal(
      Buffer.from(
        await checkpointArea.files.read(checkpoints["save-1"].hash),
      ).toString(),
      "PK-first",
    );
    assert.equal(
      Buffer.from(
        await checkpointArea.files.read(checkpoints["save-2"].hash),
      ).toString(),
      "PK-second",
    );
    assert.equal(
      (
        await service.configurationMutation(() =>
          saveOfficeResource(
            service,
            saveTicket,
            final,
            Buffer.from("PK-final"),
          ),
        )
      ).version,
      "2",
    );
    assert.equal(managedResource(service, original.id).versions.length, 2);
    service.close();
    service = make(root);
    assert.equal(officeSaveReceipt(service, saveTicket, second)?.version, "1");
    assert.equal(
      (
        await service.configurationMutation(() =>
          saveOfficeResource(
            service,
            saveTicket,
            final,
            Buffer.from("PK-final"),
          ),
        )
      ).version,
      "2",
    );
    await assert.rejects(
      service.configurationMutation(() =>
        saveOfficeResource(
          service,
          saveTicket,
          event("late-save", 6, 1),
          Buffer.from("PK-older"),
        ),
      ),
    );
    const latest = managedResource(service, original.id);
    assert.equal(latest.versions.length, 2);
    const area = service.storage.openLibraryStore(
      service.scope().workspaceId,
      service.scope().productId,
    );
    const conflicts = area.store.listProductDocuments(
      "bidproposal",
      "office_conflict_",
    );
    assert.equal(conflicts.length, 1);
    const conflict = JSON.parse(conflicts[0]!.markdown);
    assert.equal(
      Buffer.from(await area.files.read(conflict.hash)).toString(),
      "PK-older",
    );
    assert.equal(latest.versions[0]!.hash, ticket.hash);
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});

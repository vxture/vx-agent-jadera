import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID, createHash } from "node:crypto";
import { Requirements } from "@bidproposal/workbench/models";
import {
  firstVersion,
  EMPTY_PROPOSAL,
} from "@bidproposal/shared/proposal-configuration";
import {
  syntheticRuntime,
  tenderAccess as access,
  tenderPrincipal as actor,
} from "../../test-support/tender-runtime";
import { dispatch } from "./dispatch";
import type { BidRuntime } from "./service";
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
async function call(
  s: BidRuntime,
  p: string[],
  method = "GET",
  body?: unknown,
) {
  return s.run(access, () =>
    dispatch(
      s,
      access,
      p,
      new Request("https://local.test/api/workbench/" + p.join("/"), {
        method,
        ...(body
          ? {
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      }),
    ),
  );
}
async function seed(s: BidRuntime) {
  return (
    await (
      await call(s, ["projects"], "POST", {
        requestId: randomUUID(),
        project: {
          ...EMPTY_PROPOSAL,
          name: "Source protection test",
          ownerId: actor.sub,
        },
        version: firstVersion(actor.sub),
        inputs: {
          selections: [],
          files: [file("Tender.md", "tender", "Monitoring 24 hours.")],
        },
      })
    ).json()
  ).selectedId as string;
}
const file = (name: string, role: string, text: string) => ({
  name,
  role,
  base64: Buffer.from(text).toString("base64"),
});
async function view(s: BidRuntime, pid: string) {
  return (await call(s, ["projects", pid, "sources"])).json();
}
async function command(
  s: BidRuntime,
  pid: string,
  body: Record<string, unknown>,
) {
  const v = await view(s, pid);
  return (
    await call(s, ["projects", pid, "sources"], "POST", {
      requestId: randomUUID(),
      revision: v.revision,
      adoptionRevision: v.adoptionRevision,
      ...body,
    })
  ).json();
}
async function version(s: BidRuntime, pid: string) {
  const group = await (await call(s, ["projects", pid, "compilations"])).json();
  return (
    await (
      await call(s, ["projects", pid, "compilations"], "POST", {
        requestId: randomUUID(),
        revision: group.revision,
        sourceId: pid,
        startStage: "overview",
        label: "Version two",
        requirements: firstVersion(actor.sub).requirements,
      })
    ).json()
  ).selectedId as string;
}
function confirm(s: BidRuntime, pid: string, confirmed = true) {
  const m = new Requirements({});
  m.rows = [
    {
      id: "r1",
      text: "Monitoring",
      quote: "Monitoring 24 hours.",
      location: "Tender page 1",
      category: "technical",
      origin: "manual",
      confirmed,
    },
  ];
  const old = s.documents.get(pid, "bidproposal", "bid_requirements");
  s.documents.put(
    pid,
    "bidproposal",
    "bid_requirements",
    m.encode(),
    old?.revision || 0,
  );
}
async function fixture(
  run: (s: BidRuntime, pid: string, root: string) => Promise<void>,
) {
  const root = mkdtempSync(join(tmpdir(), "f-sources-")),
    s = syntheticRuntime(root);
  try {
    await run(s, await seed(s), root);
  } finally {
    s.close();
    rmSync(root, { recursive: true, force: true });
  }
}

test("F1 project main is shared, correction preserves exact old bytes, and any confirmation locks permanently", () =>
  fixture(async (s, pid, root) => {
    const old = await view(s, pid),
      v2 = await version(s, pid);
    assert.equal((await view(s, v2)).mainSourceId, old.mainSourceId);
    const corrected = await command(s, pid, {
      action: "replace-main",
      reason: "Correct wrong original",
      file: file("Corrected.md", "tender", "Monitoring 48 hours."),
    });
    assert.notEqual(corrected.mainSourceId, old.mainSourceId);
    assert.equal((await view(s, v2)).mainSourceId, corrected.mainSourceId);
    assert.deepEqual(
      (await s.run(access, () => s.sources.view(v2))).adoption.sourceIds,
      [corrected.mainSourceId],
    );
    const bytes = Buffer.from(
      await (
        await call(s, ["projects", pid, "sources", old.mainSourceId, "file"])
      ).arrayBuffer(),
    );
    assert.equal(bytes.toString(), "Monitoring 24 hours.");
    assert.equal(digest(bytes), old.items[0].hash);
    assert.throws(() => s.sources.assertReady(v2), /interpretation/);
    confirm(s, v2);
    confirm(s, v2, false);
    assert.equal((await view(s, pid)).locked, true);
    await assert.rejects(
      command(s, pid, {
        action: "replace-main",
        reason: "Cannot unlock",
        file: file("Other.md", "tender", "different"),
      }),
      /\u9501\u5b9a/,
    );
    const reopened = syntheticRuntime(root);
    try {
      assert.equal((await view(reopened, pid)).locked, true);
    } finally {
      reopened.close();
    }
  }));

test("F1 original DELETE and version-side main replacement are rejected without changing storage", () =>
  fixture(async (s, pid) => {
    const v = await view(s, pid),
      main = v.items[0];
    const count = s.storage.openHostStore(pid)!.listFiles().length;
    await assert.rejects(
      call(s, ["projects", pid, "files", main.fileId], "DELETE"),
      /\u53ea\u8bfb/,
    );
    assert.throws(
      () =>
        s.sources.guardInputFiles(pid, [
          file("Other.md", "tender", "Wrong content"),
        ]),
      /\u540c\u4e00\u4e3b/,
    );
    await assert.rejects(
      call(s, ["projects", pid, "documents", "bid_source_adoption"], "PUT", {
        markdown: "{}",
        revision: 1,
      }),
      /owns|read.only/i,
    );
    assert.equal(s.storage.openHostStore(pid)!.listFiles().length, count);
    assert.equal((await view(s, pid)).mainSourceId, v.mainSourceId);
  }));

test("F3 upload never adopts, adoption isolates versions, duplicate retries and original downloads remain stable", () =>
  fixture(async (s, pid) => {
    const v2 = await version(s, pid),
      before = await view(s, pid),
      original = before.mainSourceId;
    const request = {
      requestId: randomUUID(),
      revision: before.revision,
      action: "upload",
      file: file("Attachment.md", "attachment", "Monthly report required."),
      source: "Tender authority",
      scope: "All lots",
    };
    const a = await (
      await call(s, ["projects", pid, "sources"], "POST", request)
    ).json();
    const same = await (
      await call(s, ["projects", pid, "sources"], "POST", request)
    ).json();
    assert.equal(a.revision, same.revision);
    assert.deepEqual(a.adoption.sourceIds, [original]);
    assert.deepEqual((await view(s, v2)).adoption.sourceIds, [original]);
    const ids = a.items.map((e: { id: string }) => e.id);
    const adopted = await command(s, v2, {
      action: "adopt",
      sourceIds: ids,
      confirm: true,
      reason: "Apply official attachment",
    });
    assert.equal(adopted.adoption.requiresReview, true);
    assert.deepEqual((await view(s, pid)).adoption.sourceIds, [original]);
    assert.equal(s.sources.basis(v2).length, 2);
    const newer = await version(s, v2);
    assert.deepEqual((await view(s, newer)).adoption.sourceIds, ids);
    await assert.rejects(
      call(s, ["projects", v2, "tasks"], "POST", { taskId: "write_chapter" }),
      /interpretation/,
    );
    assert.equal(
      (
        await call(s, ["projects", v2, "sources", original, "file"])
      ).headers.get("x-original-sha256"),
      before.items[0].hash,
    );
  }));

test("F3 frozen delivered versions can receive project uploads but cannot change adoption; next version can", () =>
  fixture(async (s, pid) => {
    s.documents.put(
      pid,
      "bidproposal",
      "bid_delivery_confirmation_saved",
      JSON.stringify({ at: new Date().toISOString() }),
      0,
    );
    const uploaded = await command(s, pid, {
      action: "upload",
      file: file("Later.md", "attachment", "Later official material"),
    });
    assert.equal(uploaded.frozen, true);
    assert.equal(uploaded.adoption.sourceIds.length, 1);
    await assert.rejects(
      command(s, pid, {
        action: "adopt",
        sourceIds: uploaded.items.map((e: { id: string }) => e.id),
        confirm: true,
        reason: "Cannot rewrite delivery",
      }),
      /\u5df2\u786e\u8ba4\u4ea4\u4ed8/,
    );
    const next = await version(s, pid);
    assert.equal((await view(s, next)).frozen, false);
  }));

test("F1 invalid metadata has no file effects, stale concurrent commands conflict, lost-response journal recovers once", () =>
  fixture(async (s, pid) => {
    const before = s.storage.openHostStore(pid)!.listFiles().length;
    await assert.rejects(
      command(s, pid, {
        action: "upload",
        file: file("Invalid.md", "clarification", "Official changed clause"),
        source: "Authority",
        scope: "Lot 1",
        relation: { kind: "replaces", targetId: "missing", note: "Clause 1" },
      }),
      /relationship/,
    );
    assert.equal(s.storage.openHostStore(pid)!.listFiles().length, before);
    const v = await view(s, pid);
    const requests = [1, 2].map((n) => ({
      requestId: randomUUID(),
      revision: v.revision,
      action: "upload",
      file: file("A" + n + ".md", "attachment", "attachment " + n),
    }));
    const outcomes = await Promise.allSettled(
      requests.map((body) =>
        call(s, ["projects", pid, "sources"], "POST", body),
      ),
    );
    assert.equal(outcomes.filter((x) => x.status === "fulfilled").length, 1);
    const group = await view(s, pid),
      request = {
        requestId: randomUUID(),
        revision: group.revision,
        adoptionRevision: group.adoptionRevision,
        action: "adopt",
        sourceIds: group.items.map((e: { id: string }) => e.id),
        confirm: true,
        reason: "Recover interrupted source adoption",
      };
    const originalPut = s.documents.put;
    let once = true;
    s.documents.put = ((version, product, key, ...args) => {
      if (key === "bid_source_adoption" && once) {
        once = false;
        throw Error("Simulated interruption");
      }
      return originalPut(version, product, key, ...args);
    }) as typeof originalPut;
    await assert.rejects(
      call(s, ["projects", pid, "sources"], "POST", request),
      /Simulated/,
    );
    s.documents.put = originalPut;
    assert.throws(() => s.sources.assertReady(pid), /complete/);
    const recovered = await (
      await call(s, ["projects", pid, "sources"], "POST", request)
    ).json();
    assert.equal(recovered.conflicts.length, 0);
    assert.equal(recovered.adoption.sourceIds.length, 2);
    const repeated = await (
      await call(s, ["projects", pid, "sources"], "POST", request)
    ).json();
    assert.equal(repeated.revision, recovered.revision);
  }));

test("F1 legacy different mains remain visible as a conflict without a registry write or byte loss", () =>
  fixture(async (s, pid) => {
    pid = (
      await (
        await call(s, ["host", "projects"], "POST", {
          name: "Legacy source project",
        })
      ).json()
    ).id;
    const first = await s.storage
      .openFileStore(pid)!
      .putBytes(Buffer.from("First historical tender"));
    s.storage.openHostStore(pid)!.addFile({
      ...first,
      id: "legacy-first",
      name: "First.md",
      mediaType: "text/markdown",
      addedAt: new Date().toISOString(),
    });
    s.documents.put(
      pid,
      "bidproposal",
      "runtime_auth_version_configuration",
      JSON.stringify({ fileRoles: { "legacy-first": "tender" } }),
      0,
    );
    const v2 = await version(s, pid);
    const area = s.storage.openFileStore(v2)!,
      host = s.storage.openHostStore(v2)!;
    const added = await area.putBytes(Buffer.from("Other historical tender"));
    host.addFile({
      ...added,
      id: "legacy-other",
      name: "Other.md",
      mediaType: "text/markdown",
      addedAt: new Date().toISOString(),
    });
    const old = s.documents.get(
      v2,
      "bidproposal",
      "runtime_auth_version_configuration",
    );
    s.documents.put(
      v2,
      "bidproposal",
      "runtime_auth_version_configuration",
      JSON.stringify({ fileRoles: { "legacy-other": "tender" } }),
      old?.revision || 0,
    );

    const before = host.listFiles();
    const result = await view(s, pid);
    assert.equal(result.mainSourceId, undefined);
    assert.equal(result.conflicts.length, 1);
    assert.equal(
      result.items.filter((e: { role: string }) => e.role === "tender").length,
      2,
    );
    assert.equal(result.revision, 0);
    assert.deepEqual(host.listFiles(), before);
    await assert.rejects(
      command(s, pid, {
        action: "replace-main",
        reason: "Cannot silently resolve",
        file: file("Choose.md", "tender", "One selected main"),
      }),
      /conflict/,
    );
  }));

test("F2 source file/preview routes check project scope, preserve markdown bytes and never create model jobs", () =>
  fixture(async (s, pid) => {
    const v = await view(s, pid),
      source = v.items[0],
      jobs = s.jobs.list(pid, "bidproposal").length;
    for (const suffix of ["file", "preview"]) {
      const response = await call(s, [
        "projects",
        pid,
        "sources",
        source.id,
        suffix,
      ]);
      assert.equal(response.status, 200);
      assert.equal(
        Buffer.from(await response.arrayBuffer()).toString(),
        "Monitoring 24 hours.",
      );
      assert.equal(response.headers.get("cache-control"), "private, no-store");
    }
    const other = {
      ...access,
      principal: { ...actor, workspaceId: "other-space" },
    };
    await assert.rejects(
      s.run(other, () => s.sources.original(pid, source.id)),
      /scope|workspace|unavailable/i,
    );
    await assert.rejects(
      call(s, ["projects", pid, "sources", "src_" + "0".repeat(32), "file"]),
      /unavailable/,
    );
    assert.equal(s.jobs.list(pid, "bidproposal").length, jobs);
  }));

test("F3 official clarification requires provenance and scope; clause replacement allowed but full tender replacement rejected", () =>
  fixture(async (s, pid) => {
    const main = (await view(s, pid)).mainSourceId;
    await assert.rejects(
      command(s, pid, {
        action: "upload",
        file: file("Unclear.md", "clarification", "Unclear"),
      }),
      /provenance/,
    );
    const detail = {
      action: "upload",
      source: "Official authority",
      scope: "Clause 2, all lots",
      relation: {
        kind: "replaces",
        targetId: main,
        note: "Only replace the monitoring duration clause",
      },
      file: file("Clarification.md", "clarification", "Monitoring 12 hours."),
    };
    const v = await command(s, pid, detail);
    assert.equal(v.items.length, 2);
    assert.equal(v.mainSourceId, main);
    await assert.rejects(
      command(s, pid, {
        ...detail,
        fullReplacement: true,
        file: file("New-tender.md", "attachment", "Full new main"),
      }),
      /new bid project/,
    );
  }));

test("F3 provenance decisions append history without editing originals or silently changing version pins", () =>
  fixture(async (s, pid) => {
    const v2 = await version(s, pid),
      v = await view(s, pid),
      main = v.items[0];
    const qualified = await command(s, pid, {
      action: "qualify",
      sourceId: main.id,
      source: "Official procurement notice",
      scope: "All lots",
      reason: "Record the published source",
    });
    assert.equal(qualified.items[0].qualifications.length, 1);
    assert.equal(qualified.items[0].source, "");
    assert.equal(
      (await view(s, v2)).adoption.qualifications[main.id].source,
      "",
    );
    const impact = await (
      await call(s, ["projects", v2, "sources", "impact"], "POST", {
        sourceIds: [main.id],
      })
    ).json();
    assert.deepEqual(impact.changed, [main.id]);
    const adopted = await command(s, v2, {
      action: "adopt",
      sourceIds: [main.id],
      confirm: true,
      reason: "Use the documented provenance",
    });
    assert.equal(adopted.items[0].source, "Official procurement notice");
    assert.equal(adopted.adoption.requiresReview, true);
    assert.equal(
      Buffer.from(
        await (
          await call(s, ["projects", pid, "sources", main.id, "file"])
        ).arrayBuffer(),
      ).toString(),
      "Monitoring 24 hours.",
    );
  }));

test("F3 incremental interpretation reuses completed originals, preserves unrelated requirement IDs and clears the downstream guard only after review", () =>
  fixture(async (s, pid) => {
    const path = ["projects", pid, "tender-execution"];
    async function start() {
      const requestId = randomUUID();
      for (let attempt = 0; attempt < 10; attempt++) {
        const state = await (await call(s, path)).json();
        try {
          await call(s, path, "POST", { requestId, revision: state.revision, action: "start" });
          return;
        } catch (error) {
          // The background tick may win after GET. Exercise the normal refresh
          // path with the same intent; stale-write rejection remains mandatory.
          if (attempt === 9 || (error as { status?: number; code?: string }).status !== 409 ||
              (error as { code?: string }).code !== "TENDER_COMMAND") throw error;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }
    }
    async function complete() {
      let state;
      for (let i = 0; i < 350; i++) {
        await s.tender.advance(pid);
        await new Promise((r) => setTimeout(r, 35));
        state = await (await call(s, path)).json();
        if (state.run.state === "completed") return state;
        assert.notEqual(state.run.state, "error", JSON.stringify(state.run));
      }
      assert.fail(JSON.stringify(state.run));
    }
    await start();
    const first = await complete(),
      readings = s.readings.list(pid, "bidproposal").length,
      requirements = first.requirements.map((r: { id: string }) => r.id);
    const uploaded = await command(s, pid, {
      action: "upload",
      file: file("Attachment.md", "attachment", "Monthly report required."),
      source: "Official authority",
      scope: "All lots",
    });
    assert.equal((await (await call(s, path)).json()).basis.files.length, 1);
    await command(s, pid, {
      action: "adopt",
      sourceIds: uploaded.items.map((e: { id: string }) => e.id),
      confirm: true,
      reason: "Adopt the report requirement",
    });
    assert.throws(() => s.sources.assertReady(pid), /interpretation/);
    await start();
    const final = await complete();
    assert.equal(s.readings.list(pid, "bidproposal").length, readings + 1);
    assert.equal(final.requirements.length, 2);
    assert.ok(
      requirements.every((id: string) =>
        final.requirements.some((r: { id: string }) => r.id === id),
      ),
    );
    assert.equal((await view(s, pid)).adoption.requiresReview, false);
    assert.doesNotThrow(() => s.sources.assertReady(pid));
    const main = (await view(s, pid)).mainSourceId;
    const draft = s.documents.put(
      pid,
      "bidproposal",
      "bid_draft",
      "# Preserved human body",
      0,
    );
    const change = await (
      await call(s, ["projects", pid, "sources", "impact"], "POST", {
        sourceIds: [main],
      })
    ).json();
    assert.equal(change.removed.length, 1);
    assert.equal(change.requirementIds.length, 1);
    await command(s, pid, {
      action: "adopt",
      sourceIds: [main],
      confirm: true,
      reason: "Remove an inapplicable attachment",
    });
    const after = Requirements.decode(
      s.documents.get(pid, "bidproposal", "bid_requirements")!.markdown,
    );
    assert.equal(after.length, 2);
    assert.equal(
      after.find((r: { id: string }) => r.id === change.requirementIds[0])!
        .confirmed,
      false,
    );
    assert.deepEqual(s.documents.get(pid, "bidproposal", "bid_draft"), draft);
  }));

test("F1 legacy originals with missing purpose remain browseable and protected without guessed ownership", () =>
  fixture(async (s, _pid) => {
    const pid = (
      await (
        await call(s, ["host", "projects"], "POST", {
          name: "Unclassified legacy",
        })
      ).json()
    ).id;
    const stored = await s.storage
      .openFileStore(pid)!
      .putBytes(Buffer.from("Historical original without role"));
    s.storage.openHostStore(pid)!.addFile({
      ...stored,
      id: "legacy-unclassified",
      name: "Historical.md",
      mediaType: "text/markdown",
      addedAt: new Date().toISOString(),
    });
    const data = await view(s, pid);
    assert.equal(data.items[0].role, "unknown");
    assert.equal(data.mainSourceId, undefined);
    assert.equal(data.revision, 0);
    assert.match(
      Buffer.from(
        await (
          await call(s, ["projects", pid, "sources", data.items[0].id, "file"])
        ).arrayBuffer(),
      ).toString(),
      /Historical original/,
    );
    await assert.rejects(
      call(s, ["projects", pid, "files", "legacy-unclassified"], "DELETE"),
      /\u53ea\u8bfb/,
    );
    assert.throws(() => s.sources.basis(pid), /ownership/);
  }));

test("F1 project mutation ordering rejects stale confirmation after main correction and rejects replacement after confirmation", () =>
  fixture(async (s, pid) => {
    confirm(s, pid, false);
    const old = s.documents.get(pid, "bidproposal", "bid_requirements")!;
    const m = new Requirements({});
    m.rows = Requirements.decode(old.markdown);
    m.rows[0].confirmed = true;
    const correction = command(s, pid, {
      action: "replace-main",
      reason: "Correct before confirmation",
      file: file("Corrected.md", "tender", "Correct source"),
    });
    await correction;
    await assert.rejects(
      call(s, ["projects", pid, "documents", "bid_requirements"], "PUT", {
        revision: old.revision,
        markdown: m.encode(),
      }),
      /changed|revision|conflict/i,
    );
    assert.equal((await view(s, pid)).locked, false);
    pid = await seed(s);
    const current = { revision: 0 };
    const first = call(
      s,
      ["projects", pid, "documents", "bid_requirements"],
      "PUT",
      { revision: current.revision, markdown: m.encode() },
    );
    const replacement = command(s, pid, {
      action: "replace-main",
      reason: "Too late",
      file: file("Another.md", "tender", "Not allowed"),
    });
    await first;
    await assert.rejects(replacement, /\u9501\u5b9a|changed/);
    assert.equal((await view(s, pid)).locked, true);
  }));

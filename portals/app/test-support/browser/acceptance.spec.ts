import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { randomUUID, createHash } from "node:crypto";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { browserApp } from "./app";
import { browserIdentity } from "./upstream";
import { EMPTY_PROPOSAL, firstVersion } from "@bidproposal/shared/proposal-configuration";
import { defaultPageFurniture } from "@bidproposal/shared/page-furniture";

let app: Awaited<ReturnType<typeof browserApp>>, context: BrowserContext, page: Page, pid: string, other: string, deliveryProject: string;
const text = "Monitor for 24 hours";
const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const path = (stage = "analysis") => app.origin + `/projects/${pid}/versions/${pid}/${stage}`;
async function stageReady() {
  await expect(page.locator(".jadera-writing-stage-content")).toBeVisible();
  await expect(page.getByText(/\u6b63\u5728\u8bfb\u53d6\u672c\u7248\u5185\u5bb9/)).toHaveCount(0);
}
async function api(resource: string, body?: unknown) {
  // Process-restart acceptance can race a closed keepalive socket. Playwright
  // retries ECONNRESET only; mutations retain zero retries to avoid replay.
  const response = await context.request.fetch(app.origin + "/api/workbench/" + resource, { method: body ? "POST" : "GET", maxRetries: body ? 0 : 2, ...(body ? { data: body, headers: { origin: app.origin } } : {}) });
  expect(response.ok(), await response.text()).toBeTruthy(); return response.json();
}
async function production() {
  const view = await api(`projects/${pid}/production-execution`);
  writeFileSync(join(app.out, "current.json"), JSON.stringify(view, null, 2));
  return view;
}
async function seed(name: string) {
  const version = firstVersion(browserIdentity.sub);
  const template = process.env.Q3_TEMPLATE_PATH ? readFileSync(process.env.Q3_TEMPLATE_PATH) : null;
  const result = await api("projects", { requestId: randomUUID(), project: { ...EMPTY_PROPOSAL, name, ownerId: browserIdentity.sub },
    version: { ...version, pageFurniture: defaultPageFurniture(!!template), title: name, documentName: "Q3 response", lot: "First lot and common clauses", scopeMode: "custom", requirements: { ...version.requirements, pages: 6 } },
    inputs: { selections: [], files: [{ name: "Tender.md", role: "tender", base64: Buffer.from(text).toString("base64") }, ...(template ? [{ name: "Q3-template.docx", role: "template", base64: template.toString("base64") }] : [])] } });
  expect(result.selectedId).toBeTruthy(); return result.selectedId as string;
}
test.describe.serial("Q3 actual application and delivery", () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000); app = await browserApp(); context = await browser.newContext({ acceptDownloads: true }); page = await context.newPage();
    await page.goto(app.origin + "/auth/login?returnTo=%2F");
    await expect.poll(() => app.fixture.metrics.pkce).toBe(1);
    const cookies = await context.cookies(); expect(cookies.find(c => c.name === "q3_rp_session")?.httpOnly).toBe(true);
    pid = await seed("Q3 \u667a\u6167\u56ed\u533a\u76d1\u6d4b\u670d\u52a1"); other = await seed("Q3 isolated second project");
    deliveryProject = pid;
  });
  test.afterAll(async () => {
    if (app) writeFileSync(join(app.out, "evidence.json"), JSON.stringify({ schema: 1, application: "Actual Next15 App Router, product authentication/API/runtime/scheduler", model: "synthetic Atlas SSE; no live inference", redis: app.redis, realWriter: app.realWriter, projectId: deliveryProject, originalSha256: sha(text), templateSha256: process.env.Q3_TEMPLATE_PATH ? sha(readFileSync(process.env.Q3_TEMPLATE_PATH)) : null, metrics: app.fixture.metrics }, null, 2));
    await context?.close(); await app?.close();
  });

  test("signed login, double click, two tabs and lost command response share one goal", async () => {
    expect(await (await context.request.get(app.origin + "/api/workbench/projects/" + pid + "/documents/bid_draft")).status()).toBe(404);
    app.fixture.hold(true); await page.goto(path());
    const start = page.getByRole("button", { name: "\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c", exact: true }).first(); await expect(start).toBeVisible();
    const second = await context.newPage(); await second.goto(path()); await expect(second.getByRole("button", { name: "\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c", exact: true }).first()).toBeVisible();
    let lost = false;
    await page.route("**/production-execution", async route => {
      if (route.request().method() === "POST" && !lost) { lost = true; await route.fetch(); await route.abort("failed"); } else await route.continue();
    });
    await start.dblclick();
    await second.getByRole("button", { name: "\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c", exact: true }).first().click();
    await expect.poll(async () => (await production()).run?.state).toBe("running");
    const run = await production(); expect(lost).toBe(true); expect(run.run.commands).toHaveLength(1);
    await page.unroute("**/production-execution"); await page.reload();
    await expect(page.locator("[data-production-progress]").first()).toContainText("\u6b63\u5728\u63a8\u8fdb");
    expect((await production()).run.id).toBe(run.run.id);
    await expect.poll(() => app.fixture.metrics.calls.length, { timeout: 40_000 }).toBeGreaterThan(0);
    await page.screenshot({ path: join(app.out, "running-desktop.png") }); await second.close();
  });

  test("failed reads retain state; pause survives process restart; navigation preserves assistant", async () => {
    const progress = page.locator("[data-production-progress]").first();
    await page.route("**/production-execution", route => route.fulfill({ status: 503, json: { code: "RUNTIME_UNAVAILABLE", message: "Isolated read outage" } }));
    await expect(progress).toContainText("\u6b63\u5728\u63a8\u8fdb");
    await expect(progress.getByRole("alert")).toContainText("\u6682\u65f6\u65e0\u6cd5\u8bfb\u53d6");
    await expect.poll(async () => (await progress.innerText()).includes("\u6682\u505c")).toBe(true);
    await page.unroute("**/production-execution"); await progress.getByRole("button", { name: "\u6682\u505c", exact: true }).click();
    await expect.poll(async () => (await production()).run.state).toBe("paused");
    // Pause acknowledges intent before the in-flight provider reaches its safe
    // cancellation point. Fingerprint only genuinely settled task records.
    await expect.poll(async () => (await api(`host/projects/${pid}/tasks`)).items.every((task: any) =>
      ["completed", "cancelled", "failed", "rejected", "waiting_human"].includes(task.state))).toBe(true);
    app.fixture.hold(false);
    const calls = app.fixture.metrics.calls.length, before = await production();
    const tasks = await api(`host/projects/${pid}/tasks`);
    await app.restart(); await page.reload();
    await expect(page.locator("[data-production-progress]").first()).toContainText("\u5df2\u6682\u505c");
    expect((await production()).run.id).toBe(before.run.id); expect(app.fixture.metrics.calls).toHaveLength(calls);
    expect(await api(`host/projects/${pid}/tasks`)).toEqual(tasks);
    const assistant = page.getByRole("complementary", { name: "AI \u52a9\u624b", exact: true });
    await expect(assistant).toBeVisible();
    for (const stage of ["requirements", "planning", "chapters", "review", "export", "analysis"]) {
      await page.goto(path(stage)); await expect(page.locator("[data-production-progress]").first()).toContainText("\u5df2\u6682\u505c"); await stageReady();
      expect((await production()).run.id).toBe(before.run.id);
      await expect(assistant).toBeVisible();
    }
    await page.getByRole("button", { name: "\u5173\u95ed AI \u9762\u677f", exact: true }).click();
    await page.goto(path("requirements")); await expect(page.locator("[data-production-progress]").first()).toContainText("\u5df2\u6682\u505c"); await stageReady();
    await expect(page.getByRole("complementary", { name: "AI \u52a9\u624b", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "AI \u52a9\u624b", exact: true }).click();
    await page.setViewportSize({ width: 614, height: 881 });
    await expect(page.getByRole("dialog", { name: "AI \u52a9\u624b", exact: true })).toBeVisible();
    await page.screenshot({ path: join(app.out, "paused-narrow.png") });
    await page.getByRole("dialog", { name: "AI \u52a9\u624b", exact: true }).getByRole("button", { name: "\u5173\u95ed AI \u9762\u677f", exact: true }).click();
    await expect(page.locator(".jadera-business-column")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: join(app.out, "workspace-narrow.png") });
    await page.setViewportSize({ width: 1655, height: 881 });
  });

  test("server advances with all pages closed, then six stages and browser downloads", async () => {
    const recovery = await production(); expect(recovery.recovery.action).toBe("retry");
    await page.locator("[data-production-progress]").first().getByRole("button", { name: "\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21" }).click();
    await expect.poll(async () => (await production()).run.state).toBe("running");
    const count = app.fixture.metrics.calls.length; await page.close();
    await expect.poll(() => app.fixture.metrics.calls.length, { timeout: 90_000 }).toBeGreaterThan(count);
    await expect.poll(async () => {
      const response = await context.request.get(app.origin + `/api/workbench/projects/${pid}/production-execution`);
      if (!response.ok()) { writeFileSync(join(app.out, "poll-outage.json"), JSON.stringify({ status: response.status(), at: new Date().toISOString() })); return "read-unavailable"; }
      const view = await response.json(); writeFileSync(join(app.out, "current.json"), JSON.stringify(view, null, 2));
      return view.run.state;
    }, { timeout: 240_000, intervals: [1000, 2000] }).toBe(app.realWriter ? "completed" : "error");
    page = await context.newPage(); await page.goto(path("export"));
    const view = await production(); expect((await api(`projects/${other}/production-execution`)).run).toBeNull();
    if (!app.realWriter) {
      expect(view.run.phase).toBe("output");
      await page.screenshot({ path: join(app.out, "windows-writer-unavailable.png") });
      return; // Linux CI owns the actual Writer and download acceptance; never fake files here.
    }
    expect(view.files).toHaveLength(2);
    expect((await context.request.get(app.origin + `/api/workbench/projects/${pid}/documents/bid_delivery_confirmation_${view.run.renderId}`)).status()).toBe(404);
    const render = (await api(`projects/${pid}/renders`)).items.find((item: any) => item.id === view.run.renderId);
    expect(render.template.hash).toBe(sha(readFileSync(process.env.Q3_TEMPLATE_PATH!)));
    const files = (await api(`projects/${pid}/files`)).items;
    const template = files.find((item: any) => item.name === "Q3-template.docx");
    const original = await context.request.get(app.origin + `/api/workbench/projects/${pid}/files/${template.id}`);
    expect(sha(await original.body())).toBe(render.template.hash);
    const source = (await api(`projects/${pid}/sources`)).items.find((item: any) => item.role === "tender");
    const tender = await context.request.get(app.origin + `/api/workbench/projects/${pid}/sources/${source.id}/file`);
    expect(sha(await tender.body())).toBe(sha(text));
    for (const format of ["DOCX", "PDF"]) {
      const download = page.waitForEvent("download"); await page.locator("[data-production-progress]").first().getByRole("button", { name: format, exact: true }).click();
      const file = await download; expect(await file.failure()).toBeNull(); expect(file.suggestedFilename().endsWith("." + format.toLowerCase())).toBe(true); await file.saveAs(join(app.out, "browser-proposal." + format.toLowerCase()));
    }
    for (const stage of ["analysis", "requirements", "planning", "chapters", "review", "export"]) {
      await page.goto(path(stage)); await expect(page.locator("[data-production-progress]").first()).toContainText("\u6210\u679c\u5df2\u751f\u6210"); await stageReady();
      if (stage === "export") await expect(page.locator('.jadera-pdf-page[data-page="1"] .jadera-pdf-text-layer')).toContainText("Q3");
      await page.screenshot({ path: join(app.out, "complete-" + stage + ".png") });
    }
    writeFileSync(join(app.out, "production.json"), JSON.stringify(view, null, 2));
  });

  test("process loss during a streamed call cannot silently spend again; explicit recovery reuses the goal", async () => {
    pid = other; app.fixture.hold(true); await page.goto(path());
    const calls = app.fixture.metrics.calls.length;
    await page.getByRole("button", { name: "\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c", exact: true }).first().click();
    await expect.poll(() => app.fixture.metrics.calls.length, { timeout: 40_000 }).toBe(calls + 1);
    const before = await production();
    await page.close(); await app.restart(); app.fixture.hold(false);
    await expect.poll(async () => (await production()).recovery?.action, { timeout: 40_000 }).toBe("retry");
    expect(app.fixture.metrics.calls).toHaveLength(calls + 1);
    expect((await production()).run.id).toBe(before.run.id);
    page = await context.newPage(); await page.goto(path());
    await page.locator("[data-production-progress]").first().getByRole("button", { name: "\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21" }).click();
    await expect.poll(() => app.fixture.metrics.calls.length, { timeout: 40_000 }).toBeGreaterThan(calls + 1);
    expect((await production()).run.id).toBe(before.run.id);
    await page.reload();
    await page.locator("[data-production-progress]").first().getByRole("button", { name: "\u6682\u505c", exact: true }).click();
    await expect.poll(async () => (await production()).run.state).toBe("paused");
  });
});

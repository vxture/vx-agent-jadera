/**
 * Product authorization owns Office admission; signed file callbacks own saving.
 * @package @bidproposal/app
 * @layer Application
 * @category OfficeRoute
 * @author AI-Generated
 * @date 2026-12-09
 */
import {
  authorizeWorkbench,
  isWorkbenchError,
} from "../../../workbench-server/identity";
import {
  boundedOfficeBody,
  createProductOffice,
  downloadProductOffice,
  saveProductOffice,
} from "../../../workbench-server/office-platform";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ operation: string }> };
async function route(request: Request, context: Context) {
  try {
    const { operation } = await context.params;
    if (operation === "download" && request.method === "GET")
      return await downloadProductOffice(request);
    if (operation === "save" && request.method === "POST")
      return Response.json(await saveProductOffice(request), {
        headers: { "cache-control": "private, no-store" },
      });
    if (operation !== "session" || request.method !== "POST")
      return Response.json(
        { code: "NOT_FOUND", message: "Document endpoint unavailable" },
        { status: 404 },
      );
    const access = await authorizeWorkbench(request.headers, request.method);
    const raw = await boundedOfficeBody(request, 16 * 1024);
    let input: unknown;
    try {
      input = JSON.parse(raw.toString("utf8"));
    } catch {
      return Response.json(
        { code: "OFFICE_REQUEST_INVALID", message: "Invalid Office request" },
        { status: 400 },
      );
    }
    return Response.json(await createProductOffice(access, input), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return Response.json(
      {
        code: isWorkbenchError(error) ? error.code : "OFFICE_UNAVAILABLE",
        message: isWorkbenchError(error)
          ? error.message
          : "Document service is unavailable",
      },
      {
        status: isWorkbenchError(error) ? error.status : 503,
        headers: { "cache-control": "private, no-store" },
      },
    );
  }
}
export { route as GET, route as POST };

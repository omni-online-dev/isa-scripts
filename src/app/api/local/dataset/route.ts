/**
 * Datos para el modo local (sin Firebase): interpreta los volcados de la Master y del
 * documento de guiones guardados en disco. No existe en producción.
 */
import { parseMaster } from "@/core/master";
import { applyScriptLinks, parseScriptDocument } from "@/core/scripts";
import { localSource } from "@/server/master/source";
import { getClinicStore } from "@/server/store";

export const dynamic = "force-dynamic";

export async function GET() {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });

  try {
    const { master, scripts } = await (await localSource()).read();
    const parsed = parseMaster(master, { scriptsDocumentId: scripts.documentId });
    const tabs = parseScriptDocument(scripts);
    const links = await getClinicStore().getScriptLinks();
    const { clinics } = applyScriptLinks(parsed.clinics, links, tabs, scripts.documentId);
    const { issues } = parsed;
    return Response.json({
      clinics,
      issues,
      scripts: tabs,
      meta: { version: 0, publishedAt: new Date().toISOString(), clinicCount: clinics.length },
    });
  } catch (error) {
    console.error("[api/local/dataset]", error);
    return Response.json({ error: "No se pudieron leer los volcados de fixtures/." }, { status: 500 });
  }
}

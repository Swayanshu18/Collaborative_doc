import { route } from "@/lib/api";
import { createDocument } from "@/lib/documents";
import { badRequest } from "@/lib/errors";
import { importFile } from "@/lib/import";
import { requireUser } from "@/lib/session";

export const POST = route(async (request: Request) => {
  const user = await requireUser();
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("Choose a file to import.");

  const { title, content, warnings } = await importFile({
    name: file.name,
    bytes: Buffer.from(await file.arrayBuffer()),
  });
  const { id } = await createDocument(user.id, { title, content });
  return { id, warnings };
});

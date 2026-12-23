import { route } from "@/lib/api";
import { createDocument, listDocuments } from "@/lib/documents";
import { requireUser } from "@/lib/session";

export const GET = route(async () => listDocuments((await requireUser()).id));

export const POST = route(async () => createDocument((await requireUser()).id));

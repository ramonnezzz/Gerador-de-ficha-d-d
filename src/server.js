import "dotenv/config";
import express from "express";
import path from "node:path";
import { assertEmailAddress, getEmailStatus, normalizeSenderName, sendSheetEmails } from "./emailService.js";
import { fillCharacterSheet, getTemplateMetadata } from "./pdfService.js";

const projectRoot = process.cwd();
const publicDir = path.join(projectRoot, "public");
const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const sendAccessCode = process.env.SEND_ACCESS_CODE?.trim() ?? "";

const app = express();

app.use(express.json({ limit: "2mb" }));
app.use(express.static(publicDir));

function buildPdfFileName(rawName) {
  const cleanName = String(rawName ?? "")
    .normalize("NFKC")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+$/, "");

  const baseName = cleanName || "ficha-dnd-preenchida";
  const withoutExtension = baseName.replace(/\.pdf$/i, "").slice(0, 100).trim() || "ficha-dnd-preenchida";

  return `${withoutExtension}.pdf`;
}

function buildContentDisposition(fileName) {
  const asciiFallback = fileName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/["\\]/g, "")
    .trim() || "ficha-dnd-preenchida.pdf";

  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function assertSendAccess(delivery) {
  if (!sendAccessCode) {
    return;
  }

  if (delivery.accessCode !== sendAccessCode) {
    const error = new Error("Código de envio inválido.");
    error.statusCode = 403;
    throw error;
  }
}

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    email: getEmailStatus().enabled,
  });
});

app.get("/api/template", async (_request, response, next) => {
  try {
    response.json(await getTemplateMetadata());
  } catch (error) {
    next(error);
  }
});

app.get("/api/email-status", (_request, response) => {
  response.json({
    ...getEmailStatus(),
    requiresAccessCode: Boolean(sendAccessCode),
  });
});

app.post("/api/fill", async (request, response, next) => {
  try {
    const { fields = {}, options = {}, fileName: bodyFileName } = request.body ?? {};
    const fileName = buildPdfFileName(options.fileName ?? bodyFileName);
    const { pdfBytes, ignoredFields } = await fillCharacterSheet(fields, options);

    response.setHeader("Content-Type", "application/pdf");
    response.setHeader("Content-Disposition", buildContentDisposition(fileName));
    response.setHeader("X-Ignored-Fields", ignoredFields.join(","));
    response.send(Buffer.from(pdfBytes));
  } catch (error) {
    next(error);
  }
});

app.post("/api/send", async (request, response, next) => {
  try {
    const { fields = {}, options = {}, delivery = {} } = request.body ?? {};
    assertSendAccess(delivery);
    const fileName = buildPdfFileName(delivery.fileName ?? options.fileName);
    const playerEmail = assertEmailAddress(delivery.playerEmail, "Email do jogador");
    const masterEmail = assertEmailAddress(delivery.masterEmail, "Email do mestre");
    const senderName = normalizeSenderName(delivery.senderName);
    const senderEmail = delivery.senderEmail
      ? assertEmailAddress(delivery.senderEmail, "Email do remetente")
      : "";
    const { pdfBytes, ignoredFields } = await fillCharacterSheet(fields, options);
    const pdfBuffer = Buffer.from(pdfBytes);

    await sendSheetEmails({
      playerEmail,
      masterEmail,
      senderName,
      senderEmail,
      fileName,
      pdfBuffer,
    });

    response.json({
      ok: true,
      fileName,
      ignoredFields,
    });
  } catch (error) {
    next(error);
  }
});

app.get(/.*/, (_request, response) => {
  response.sendFile(path.join(publicDir, "index.html"));
});

app.use((error, _request, response, _next) => {
  const statusCode = error.statusCode ?? 500;

  if (statusCode >= 500) {
    console.error(error);
  } else {
    console.warn(error instanceof Error ? error.message : String(error));
  }

  response.status(statusCode).json({
    error: "Falha ao processar a ficha.",
    details: error instanceof Error ? error.message : String(error),
  });
});

if (process.env.VERCEL !== "1") {
  app.listen(port, () => {
    console.log(`Servidor disponível em http://localhost:${port}`);
  });
}

export default app;

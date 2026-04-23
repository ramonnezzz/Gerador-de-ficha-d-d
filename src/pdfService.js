import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts } from "pdf-lib";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const templatePdfPath = path.join(projectRoot, "public", "template", "ficha-template.pdf");
const metadataPath = path.join(projectRoot, "public", "template", "metadata.json");

let metadataCache;

async function loadMetadata() {
  if (!metadataCache) {
    metadataCache = JSON.parse(await fs.readFile(metadataPath, "utf-8"));
  }

  return metadataCache;
}

function normalizeTextValue(value) {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value).replace(/\r\n/g, "\n");
}

export async function getTemplateMetadata() {
  return loadMetadata();
}

export async function fillCharacterSheet(rawValues, options = {}) {
  const metadata = await loadMetadata();
  const allowedFields = new Set(metadata.fields.map((field) => field.name));
  const pdfBytes = await fs.readFile(templatePdfPath);
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const form = pdfDoc.getForm();
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const fieldMetadata of metadata.fields) {
    const incomingValue = rawValues[fieldMetadata.name];

    if (fieldMetadata.type === "checkbox") {
      const checkbox = form.getCheckBox(fieldMetadata.name);

      if (incomingValue) {
        checkbox.check();
      } else {
        checkbox.uncheck();
      }

      continue;
    }

    const textField = form.getTextField(fieldMetadata.name);
    textField.setText(normalizeTextValue(incomingValue));
  }

  form.updateFieldAppearances(helvetica);

  if (options.flatten) {
    form.flatten();
  }

  const ignoredFields = Object.keys(rawValues).filter((fieldName) => !allowedFields.has(fieldName));

  return {
    pdfBytes: await pdfDoc.save(),
    ignoredFields,
  };
}

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const templatePdfPath = path.join(projectRoot, "public", "template", "ficha-template.pdf");
const outputDir = path.join(projectRoot, "public", "template");
const metadataPath = path.join(outputDir, "metadata.json");

function ensureFileExists(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Arquivo não encontrado: ${filePath}`);
  }
}

function decodePdfFieldName(name) {
  if (!/#[0-9a-fA-F]{2}/.test(name)) {
    return name;
  }

  const textEncoder = new TextEncoder();
  const bytes = [];

  for (let index = 0; index < name.length; index += 1) {
    const currentChar = name[index];
    const nextTwoChars = name.slice(index + 1, index + 3);

    if (currentChar === "#" && /^[0-9a-fA-F]{2}$/.test(nextTwoChars)) {
      bytes.push(Number.parseInt(nextTwoChars, 16));
      index += 2;
      continue;
    }

    bytes.push(...textEncoder.encode(currentChar));
  }

  return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
}

function parsePngDimensions(pngPath) {
  const buffer = fs.readFileSync(pngPath);

  if (buffer.toString("ascii", 1, 4) !== "PNG") {
    throw new Error(`Arquivo não é PNG válido: ${pngPath}`);
  }

  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function parseFontSize(defaultAppearance) {
  if (!defaultAppearance) {
    return 11;
  }

  const match = defaultAppearance.match(/\/[A-Za-z0-9]+ ([0-9.]+) Tf/);

  return match ? Number.parseFloat(match[1]) : 11;
}

function buildFieldMetadata(pdfJson, pageImageMap) {
  const objects = pdfJson.qpdf[1];
  const pagesByRef = new Map(
    pdfJson.pages.map((page) => [`obj:${page.object}`, page]),
  );

  return pdfJson.acroform.fields
    .map((field) => {
      if (!field.ischeckbox && !field.istext) {
        return null;
      }

      const annotationRef = `obj:${field.annotation.object}`;
      const annotation = objects[annotationRef]?.value;

      if (!annotation?.["/Rect"]) {
        return null;
      }

      const pageRef = `obj:${annotation["/P"]}`;
      const page = pagesByRef.get(pageRef);

      if (!page) {
        return null;
      }

      const pageImage = pageImageMap.get(page.pageposfrom1);
      const mediaBox = objects[`obj:${page.object}`]?.value?.["/MediaBox"];
      const [left, bottom, right, top] = annotation["/Rect"];
      const pageWidthPts = mediaBox[2] - mediaBox[0];
      const pageHeightPts = mediaBox[3] - mediaBox[1];
      const scaleX = pageImage.width / pageWidthPts;
      const scaleY = pageImage.height / pageHeightPts;
      const widthPts = right - left;
      const heightPts = top - bottom;
      const flags = field.fieldflags ?? 0;

      return {
        name: field.fullname,
        label: decodePdfFieldName(field.fullname),
        page: field.pageposfrom1,
        type: field.ischeckbox ? "checkbox" : "text",
        alignment: field.quadding === 1 ? "center" : field.quadding === 2 ? "right" : "left",
        multiline: !field.ischeckbox && Boolean(flags & 4096),
        fontSizePts: parseFontSize(annotation["/DA"] ?? objects[annotationRef]?.value?.["/DA"]),
        rectPts: {
          left,
          bottom,
          right,
          top,
          width: widthPts,
          height: heightPts,
        },
        rectPx: {
          left: Number((left * scaleX).toFixed(2)),
          top: Number(((pageHeightPts - top) * scaleY).toFixed(2)),
          width: Number((widthPts * scaleX).toFixed(2)),
          height: Number((heightPts * scaleY).toFixed(2)),
        },
      };
    })
    .filter(Boolean)
    .sort((leftField, rightField) => {
      if (leftField.page !== rightField.page) {
        return leftField.page - rightField.page;
      }

      if (leftField.rectPx.top !== rightField.rectPx.top) {
        return leftField.rectPx.top - rightField.rectPx.top;
      }

      return leftField.rectPx.left - rightField.rectPx.left;
    });
}

ensureFileExists(templatePdfPath);

fs.mkdirSync(outputDir, { recursive: true });

const qpdfJson = execFileSync("qpdf", ["--warning-exit-0", "--json", templatePdfPath], {
  cwd: projectRoot,
  encoding: "utf-8",
  maxBuffer: 50 * 1024 * 1024,
});

execFileSync("pdftoppm", ["-r", "150", "-png", templatePdfPath, path.join(outputDir, "page")], {
  cwd: projectRoot,
  stdio: "inherit",
});

const pdfJson = JSON.parse(qpdfJson);
const pageImageMap = new Map();

for (const page of pdfJson.pages) {
  const imageRelativePath = `/template/page-${page.pageposfrom1}.png`;
  const imagePath = path.join(outputDir, `page-${page.pageposfrom1}.png`);
  const dimensions = parsePngDimensions(imagePath);

  pageImageMap.set(page.pageposfrom1, {
    ...dimensions,
    imagePath: imageRelativePath,
  });
}

const pageMetadata = pdfJson.pages.map((page) => {
  const mediaBox = pdfJson.qpdf[1][`obj:${page.object}`]?.value?.["/MediaBox"];
  const pageImage = pageImageMap.get(page.pageposfrom1);

  return {
    number: page.pageposfrom1,
    widthPts: mediaBox[2] - mediaBox[0],
    heightPts: mediaBox[3] - mediaBox[1],
    widthPx: pageImage.width,
    heightPx: pageImage.height,
    imagePath: pageImage.imagePath,
  };
});

const fields = buildFieldMetadata(pdfJson, pageImageMap);

const metadata = {
  generatedAt: new Date().toISOString(),
  pdfPath: "/template/ficha-template.pdf",
  pages: pageMetadata,
  stats: {
    totalFields: fields.length,
    textFields: fields.filter((field) => field.type === "text").length,
    checkboxes: fields.filter((field) => field.type === "checkbox").length,
  },
  fields,
};

fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2));

console.log(`Metadados gerados em ${metadataPath}`);

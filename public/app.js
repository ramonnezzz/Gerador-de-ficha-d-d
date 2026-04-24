const STORAGE_KEY = "dnd-55e-sheet-values";

const elements = {
  zoomRange: document.querySelector("#zoomRange"),
  zoomValue: document.querySelector("#zoomValue"),
  flattenPdf: document.querySelector("#flattenPdf"),
  showFieldNames: document.querySelector("#showFieldNames"),
  fileNameInput: document.querySelector("#fileNameInput"),
  downloadPdfButton: document.querySelector("#downloadPdfButton"),
  downloadJsonButton: document.querySelector("#downloadJsonButton"),
  importJsonButton: document.querySelector("#importJsonButton"),
  clearButton: document.querySelector("#clearButton"),
  jsonFileInput: document.querySelector("#jsonFileInput"),
  statusMessage: document.querySelector("#statusMessage"),
  totalFields: document.querySelector("#totalFields"),
  textFields: document.querySelector("#textFields"),
  checkboxFields: document.querySelector("#checkboxFields"),
  sheetCanvas: document.querySelector("#sheetCanvas"),
  pageTemplate: document.querySelector("#pageTemplate"),
};

const state = {
  metadata: null,
  values: loadSavedValues(),
  autoZoom: 1,
  manualZoomMultiplier: Number(elements.zoomRange.value) / 100,
};

function loadSavedValues() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function saveValues() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.values));
}

function setStatus(message, tone = "default") {
  elements.statusMessage.textContent = message;
  elements.statusMessage.dataset.tone = tone;
}

function updateStats() {
  elements.totalFields.textContent = state.metadata.stats.totalFields;
  elements.textFields.textContent = state.metadata.stats.textFields;
  elements.checkboxFields.textContent = state.metadata.stats.checkboxes;
}

function getRequestedFileName() {
  const cleanName = elements.fileNameInput.value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const baseName = cleanName || "ficha-dnd-5-5e-preenchida";

  return baseName.toLowerCase().endsWith(".pdf") ? baseName : `${baseName}.pdf`;
}

function getPdfRequestPayload() {
  return {
    fields: state.values,
    options: {
      flatten: elements.flattenPdf.checked,
      fileName: elements.fileNameInput.value,
    },
  };
}

async function readErrorMessage(response) {
  try {
    const payload = await response.json();
    return payload.details || payload.error || `Falha HTTP ${response.status}`;
  } catch {
    return `Falha HTTP ${response.status}`;
  }
}

function createFieldElement(field, page) {
  const wrapper = document.createElement("div");
  const isTextarea = field.type === "text" && field.multiline;
  const element = field.type === "checkbox"
    ? document.createElement("input")
    : isTextarea
      ? document.createElement("textarea")
      : document.createElement("input");

  if (field.type === "checkbox") {
    element.type = "checkbox";
    element.checked = Boolean(state.values[field.name]);
  } else if (!isTextarea) {
    element.type = "text";
    element.value = state.values[field.name] ?? "";
  } else {
    element.value = state.values[field.name] ?? "";
  }

  wrapper.className = `field-wrapper field-wrapper--${field.type}`;
  wrapper.dataset.fieldName = field.name;
  wrapper.title = `${field.label} (${field.name})`;
  element.className = `sheet-field sheet-field--${field.type}`;
  element.title = field.label;
  element.setAttribute("aria-label", field.label);

  const { left, top, width, height } = field.rectPx;
  const fontSizePx = Math.max(field.fontSizePts * (page.widthPx / page.widthPts), field.multiline ? 13 : 11);

  wrapper.style.left = `${left}px`;
  wrapper.style.top = `${top}px`;
  wrapper.style.width = `${width}px`;
  wrapper.style.height = `${height}px`;

  if (field.type === "text") {
    element.style.fontSize = `${fontSizePx}px`;
    element.style.textAlign = field.alignment;
  }

  if (field.type === "checkbox") {
    element.addEventListener("change", () => {
      state.values[field.name] = element.checked;
      saveValues();
      setStatus(`Campo atualizado: ${field.label}.`);
    });
  } else {
    const persistValue = () => {
      state.values[field.name] = element.value;
      saveValues();
    };

    element.addEventListener("input", persistValue);
    element.addEventListener("change", persistValue);
  }

  wrapper.appendChild(element);

  return wrapper;
}

function renderPages() {
  elements.sheetCanvas.innerHTML = "";

  for (const page of state.metadata.pages) {
    const pageNode = elements.pageTemplate.content.firstElementChild.cloneNode(true);
    const pageStage = pageNode.querySelector(".page-stage");
    const pageImage = pageNode.querySelector(".page-image");
    const fieldLayer = pageNode.querySelector(".field-layer");

    pageNode.dataset.pageNumber = String(page.number);
    pageStage.style.width = `${page.widthPx}px`;
    pageStage.style.height = `${page.heightPx}px`;
    pageImage.src = page.imagePath;
    pageImage.alt = `Página ${page.number} da ficha D&D`;

    const pageFields = state.metadata.fields.filter((field) => field.page === page.number);

    for (const field of pageFields) {
      fieldLayer.appendChild(createFieldElement(field, page));
    }

    elements.sheetCanvas.appendChild(pageNode);
  }

  updateZoom();
}

function updateZoom() {
  const zoom = state.autoZoom * state.manualZoomMultiplier;
  elements.zoomValue.textContent = `${Math.round(state.manualZoomMultiplier * 100)}%`;
  elements.sheetCanvas.style.setProperty("--render-zoom", String(zoom));
}

function exportJson() {
  const blob = new Blob([JSON.stringify(state.values, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "ficha-dnd-5-5e.json";
  link.click();
  URL.revokeObjectURL(url);
}

async function exportPdf() {
  setStatus("Gerando PDF preenchido...");

  try {
    const response = await fetch("/api/fill", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(getPdfRequestPayload()),
    });

    if (!response.ok) {
      throw new Error(await readErrorMessage(response));
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = getRequestedFileName();
    link.click();
    URL.revokeObjectURL(url);
    setStatus("PDF gerado com sucesso.", "success");
  } catch (error) {
    console.error(error);
    setStatus("Não foi possível gerar o PDF.", "error");
  }
}

function importJsonFile(file) {
  const reader = new FileReader();

  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));

      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("JSON inválido.");
      }

      state.values = parsed;
      saveValues();
      renderPages();
      setStatus("JSON importado e aplicado à ficha.", "success");
    } catch (error) {
      console.error(error);
      setStatus("Falha ao importar o JSON.", "error");
    }
  };

  reader.readAsText(file, "utf-8");
}

function clearAllFields() {
  state.values = {};
  saveValues();
  renderPages();
  setStatus("Todos os campos foram limpos.");
}

function setupEvents() {
  elements.zoomRange.addEventListener("input", () => {
    state.manualZoomMultiplier = Number(elements.zoomRange.value) / 100;
    updateZoom();
  });

  elements.showFieldNames.addEventListener("change", () => {
    elements.sheetCanvas.dataset.showFieldNames = elements.showFieldNames.checked ? "true" : "false";
  });

  elements.downloadPdfButton.addEventListener("click", exportPdf);
  elements.downloadJsonButton.addEventListener("click", exportJson);
  elements.importJsonButton.addEventListener("click", () => elements.jsonFileInput.click());
  elements.clearButton.addEventListener("click", clearAllFields);

  elements.jsonFileInput.addEventListener("change", () => {
    const [file] = elements.jsonFileInput.files;

    if (file) {
      importJsonFile(file);
    }

    elements.jsonFileInput.value = "";
  });

  const resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    const firstPage = state.metadata?.pages?.[0];

    if (!entry || !firstPage) {
      return;
    }

    const availableWidth = entry.contentRect.width - 32;
    const fittedZoom = Math.min(1, availableWidth / firstPage.widthPx);
    state.autoZoom = Number.isFinite(fittedZoom) && fittedZoom > 0 ? fittedZoom : 1;
    updateZoom();
  });

  resizeObserver.observe(elements.sheetCanvas);
}

async function bootstrap() {
  try {
    const response = await fetch("/api/template");

    if (!response.ok) {
      throw new Error(`Falha HTTP ${response.status}`);
    }

    state.metadata = await response.json();
    updateStats();
    renderPages();
    setupEvents();
    setStatus("Modelo pronto para edição.", "success");
  } catch (error) {
    console.error(error);
    setStatus("Falha ao carregar o modelo da ficha.", "error");
  }
}

bootstrap();

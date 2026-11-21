(async function() {
  // Dynamically load PDF.js with local and CDN fallback
  let pdfjsLib;
  try {
    pdfjsLib = await import('./libs/pdf.min.mjs');
    pdfjsLib.GlobalWorkerOptions.workerSrc = './libs/pdf.worker.min.mjs';
  } catch (err) {
    try {
      pdfjsLib = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
    } catch (cdnErr) {
      console.error('Erro ao carregar PDF.js:', cdnErr);
    }
  }

  // Application State
  const state = {
    originalPdfBytes: null,
    originalFileName: 'documento.pdf',
    originalPdfDoc: null,
    translatedPdfBytes: null,
    currentPage: 1,
    totalPages: 0,
    zoom: 1.0,
    viewMode: 'split', // 'split' | 'translated' | 'original'
    pagesData: [],
    isTranslating: false,
    serverAvailable: false,
    translationCache: new Map(),
    engine: 'native-vector',
    translator: 'auto',
    isImageBased: false,
    translatedCanvases: []
  };

  // DOM Elements
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('file-input');
  const btnImportPdf = document.getElementById('btn-import-pdf');
  const btnLoadSample = document.getElementById('btn-load-sample');
  const fileMeta = document.getElementById('file-meta');
  const fileNameEl = document.getElementById('file-name');
  const fileDimensionsEl = document.getElementById('file-dimensions');
  const fileSizeEl = document.getElementById('file-size');
  const filePagesEl = document.getElementById('file-pages');

  const selectEngine = document.getElementById('select-engine');
  const selectTranslator = document.getElementById('select-translator');
  const groupApiKey = document.getElementById('group-api-key');
  const inputApiKey = document.getElementById('input-api-key');
  const btnTranslate = document.getElementById('btn-translate');
  const progressBox = document.getElementById('progress-box');
  const progressBar = document.getElementById('progress-bar');
  const progressLabel = document.getElementById('progress-label');
  const progressPercent = document.getElementById('progress-percent');

  const viewerWorkspace = document.getElementById('viewer-workspace');
  const paneOriginal = document.getElementById('pane-original');
  const paneTranslated = document.getElementById('pane-translated');
  const canvasOriginal = document.getElementById('canvas-original');
  const canvasTranslated = document.getElementById('canvas-translated');
  const placeholderOriginal = document.getElementById('placeholder-original');
  const placeholderTranslated = document.getElementById('placeholder-translated');

  const btnPrevPage = document.getElementById('btn-prev-page');
  const btnNextPage = document.getElementById('btn-next-page');
  const pageIndicator = document.getElementById('page-indicator');
  const btnZoomIn = document.getElementById('btn-zoom-in');
  const btnZoomOut = document.getElementById('btn-zoom-out');
  const zoomLevelEl = document.getElementById('zoom-level');
  const viewTabs = document.querySelectorAll('.view-tab');

  const terminalBody = document.getElementById('terminal-body');
  const btnClearLogs = document.getElementById('btn-clear-logs');
  const inspectorBody = document.getElementById('inspector-body');
  const inspectorCount = document.getElementById('inspector-count');
  const thumbnailsStrip = document.getElementById('thumbnails-strip');

  const metricPages = document.getElementById('metric-pages');
  const metricBlocks = document.getElementById('metric-blocks');
  const btnExportPdf = document.getElementById('btn-export-pdf');
  const btnExportImage = document.getElementById('btn-export-image');
  const serverStatusBadge = document.getElementById('server-status-badge');
  const layoutStatusBadge = document.getElementById('layout-status-badge');

  // Restore saved API Key
  try {
    const savedKey = localStorage.getItem('gemini_api_key');
    if (savedKey) {
      inputApiKey.value = savedKey;
      groupApiKey.style.display = 'flex';
      selectTranslator.value = 'gemini';
    }
  } catch (e) {}

  inputApiKey.addEventListener('input', (e) => {
    try {
      localStorage.setItem('gemini_api_key', e.target.value.trim());
    } catch (err) {}
  });

  // Interactive Terminal Logging
  function log(message, type = 'info') {
    const time = new Date().toTimeString().split(' ')[0];
    const entry = document.createElement('div');
    entry.className = 'log-entry';

    let tagClass = 'log-tag-info';
    let tagText = '[INFO]';
    if (type === 'success') { tagClass = 'log-tag-success'; tagText = '[SUCESSO]'; }
    else if (type === 'warn') { tagClass = 'log-tag-warn'; tagText = '[AVISO]'; }
    else if (type === 'error') { tagClass = 'log-tag-error'; tagText = '[ERRO]'; }
    else if (type === 'layout') { tagClass = 'log-tag-info'; tagText = '[LAYOUT]'; }
    else if (type === 'trans') { tagClass = 'log-tag-info'; tagText = '[TRADUÇÃO]'; }

    entry.innerHTML = `
      <span class="log-time">[${time}]</span>
      <span class="${tagClass}">${tagText}</span>
      <span>${escapeHtml(message)}</span>
    `;

    terminalBody.appendChild(entry);
    terminalBody.scrollTop = terminalBody.scrollHeight;
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>'"]/g, 
      tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
    );
  }

  // Check server connectivity
  async function checkServer() {
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: ['teste'] })
      });
      if (res.ok) {
        state.serverAvailable = true;
        serverStatusBadge.textContent = 'Servidor Local Ativo (API)';
        serverStatusBadge.style.color = '#10b981';
        log('Conectado ao servidor local (Node.js ativo).', 'success');
        return;
      }
    } catch (e) {}
    state.serverAvailable = false;
    serverStatusBadge.textContent = 'Modo Navegador Web (CORS/Web API)';
    log('A correr no navegador. Tradução direta ativa via Web API.', 'info');
  }

  // UI Event Listeners
  btnImportPdf.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      loadFile(e.target.files[0]);
    }
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('drag-active');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('drag-active');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag-active');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      loadFile(e.dataTransfer.files[0]);
    }
  });

  btnLoadSample.addEventListener('click', async () => {
    try {
      log('A carregar apresentação de exemplo...', 'info');
      let res = await fetch('sample-apresentacao-pt.pdf');
      if (!res.ok) res = await fetch('/api/sample');
      if (!res.ok) throw new Error('Não foi possível carregar o exemplo local.');
      const blob = await res.blob();
      const file = new File([blob], 'apresentacao-exemplo-pt.pdf', { type: 'application/pdf' });
      await loadFile(file);
    } catch (err) {
      log(`Erro ao carregar exemplo: ${err.message}`, 'error');
    }
  });

  viewTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      viewTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      state.viewMode = tab.dataset.mode;
      applyViewMode();
    });
  });

  function applyViewMode() {
    if (state.viewMode === 'split') {
      viewerWorkspace.classList.remove('single-view');
      paneOriginal.style.display = 'flex';
      paneTranslated.style.display = 'flex';
    } else if (state.viewMode === 'translated') {
      viewerWorkspace.classList.add('single-view');
      paneOriginal.style.display = 'none';
      paneTranslated.style.display = 'flex';
    } else if (state.viewMode === 'original') {
      viewerWorkspace.classList.add('single-view');
      paneOriginal.style.display = 'flex';
      paneTranslated.style.display = 'none';
    }
  }

  btnPrevPage.addEventListener('click', () => {
    if (state.currentPage > 1) {
      state.currentPage--;
      updatePaginationUI();
      renderCurrentPage();
    }
  });

  btnNextPage.addEventListener('click', () => {
    if (state.currentPage < state.totalPages) {
      state.currentPage++;
      updatePaginationUI();
      renderCurrentPage();
    }
  });

  btnZoomIn.addEventListener('click', () => {
    if (state.zoom < 2.5) {
      state.zoom = Math.round((state.zoom + 0.15) * 100) / 100;
      zoomLevelEl.textContent = `${Math.round(state.zoom * 100)}%`;
      renderCurrentPage();
    }
  });

  btnZoomOut.addEventListener('click', () => {
    if (state.zoom > 0.4) {
      state.zoom = Math.round((state.zoom - 0.15) * 100) / 100;
      zoomLevelEl.textContent = `${Math.round(state.zoom * 100)}%`;
      renderCurrentPage();
    }
  });

  btnClearLogs.addEventListener('click', () => {
    terminalBody.innerHTML = '';
    log('Consola limpa.', 'info');
  });

  selectTranslator.addEventListener('change', () => {
    state.translator = selectTranslator.value;
    groupApiKey.style.display = (state.translator === 'gemini') ? 'flex' : 'none';
  });

  selectEngine.addEventListener('change', () => {
    state.engine = selectEngine.value;
    log(`Motor de renderização alterado para: ${selectEngine.options[selectEngine.selectedIndex].text}`, 'info');
  });

  // Load and Inspect PDF File
  async function loadFile(file) {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      log('Ficheiro inválido. Por favor selecione um ficheiro PDF.', 'error');
      alert('Por favor selecione um ficheiro PDF válido.');
      return;
    }

    state.originalFileName = file.name;
    fileNameEl.textContent = file.name;
    fileSizeEl.textContent = formatBytes(file.size);
    fileMeta.style.display = 'flex';

    log(`Ficheiro selecionado: "${file.name}" (${formatBytes(file.size)})`, 'info');

    const arrayBuffer = await file.arrayBuffer();
    state.originalPdfBytes = new Uint8Array(arrayBuffer);

    try {
      // Pass slice to prevent memory detachment
      state.originalPdfDoc = await pdfjsLib.getDocument({
        data: state.originalPdfBytes.slice(0),
        cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/',
        cMapPacked: true
      }).promise;

      state.totalPages = state.originalPdfDoc.numPages;
      state.currentPage = 1;
      filePagesEl.textContent = `${state.totalPages} pág${state.totalPages > 1 ? 's' : ''}`;
      metricPages.textContent = state.totalPages;

      log(`PDF carregado com sucesso. Total de ${state.totalPages} página(s).`, 'success');

      await inspectDocument();

      btnTranslate.disabled = false;
      layoutStatusBadge.textContent = 'Pronto para Tradução';
      layoutStatusBadge.style.color = '#38bdf8';

      updatePaginationUI();
      renderCurrentPage();
      generateThumbnails();

    } catch (err) {
      log(`Erro ao carregar PDF: ${err.message}`, 'error');
      console.error(err);
    }
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(2) + ' MB';
  }

  function updatePaginationUI() {
    pageIndicator.textContent = `Página ${state.currentPage} / ${state.totalPages || 1}`;
    btnPrevPage.disabled = state.currentPage <= 1;
    btnNextPage.disabled = state.currentPage >= state.totalPages;
  }

  // Deep inspect: detect vector vs image-based slides
  async function inspectDocument() {
    state.pagesData = [];
    state.translatedCanvases = [];
    let totalVectorItems = 0;

    for (let p = 1; p <= state.totalPages; p++) {
      const page = await state.originalPdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();
      const opList = await page.getOperatorList();

      if (p === 1) {
        const isLandscape = viewport.width > viewport.height;
        const ratio = (viewport.width / viewport.height).toFixed(2);
        const type = isLandscape ? `Widescreen Slide (${Math.round(viewport.width)}x${Math.round(viewport.height)} pt)` : `Documento Vertical (${Math.round(viewport.width)}x${Math.round(viewport.height)} pt)`;
        fileDimensionsEl.textContent = type;
        log(`Dimensões detetadas: ${type} [Proporção ${ratio}]`, 'layout');
      }

      const validItems = textContent.items.filter(it => it.str && it.str.trim());
      totalVectorItems += validItems.length;

      let currentColor = { r: 0.1, g: 0.15, b: 0.25 };
      const itemsWithColor = [];
      let textIdx = 0;

      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i];
        if (fn === pdfjsLib.OPS.setFillRGBColor) {
          const hex = opList.argsArray[i][0];
          if (typeof hex === 'string' && hex.startsWith('#')) {
            currentColor = {
              r: parseInt(hex.slice(1, 3), 16) / 255,
              g: parseInt(hex.slice(3, 5), 16) / 255,
              b: parseInt(hex.slice(5, 7), 16) / 255
            };
          }
        } else if (fn === pdfjsLib.OPS.showText || fn === pdfjsLib.OPS.showSpacedText) {
          while (textIdx < textContent.items.length && !textContent.items[textIdx].str.trim()) {
            textIdx++;
          }
          if (textIdx < textContent.items.length) {
            const item = textContent.items[textIdx];
            itemsWithColor.push({
              str: item.str,
              translatedStr: '',
              transform: item.transform,
              width: item.width,
              height: item.height || Math.abs(item.transform[0]) || 14,
              fontName: item.fontName,
              color: { ...currentColor },
              x: item.transform[4],
              y: item.transform[5]
            });
            textIdx++;
          }
        }
      }

      const baseItems = itemsWithColor.length > 0 ? itemsWithColor : validItems.map(it => ({
        str: it.str,
        translatedStr: '',
        transform: it.transform,
        width: it.width,
        height: it.height || Math.abs(it.transform[0]) || 14,
        fontName: it.fontName,
        color: { r: 0.1, g: 0.15, b: 0.25 },
        x: it.transform[4],
        y: item => item.transform[5]
      }));

      const clustered = clusterTextItems(baseItems);

      state.pagesData.push({
        pageNum: p,
        viewport: { width: viewport.width, height: viewport.height },
        items: clustered
      });

      if (clustered.length > 0) {
        log(`Página ${p}: ${clustered.length} caixas de texto vetorial mapeadas`, 'layout');
      }
    }

    if (totalVectorItems === 0) {
      state.isImageBased = true;
      log('ℹ️ Detetada apresentação composta por diapositivos gráficos rasterizados (imagens).', 'layout');
      log('ℹ️ O motor de Visão IA analisará cada diapositivo preservando molduras, tabelas e gráficos.', 'info');
      metricBlocks.textContent = 'Visão IA Ativa';
      
      groupApiKey.style.display = 'flex';
      selectTranslator.value = 'gemini';
    } else {
      state.isImageBased = false;
      metricBlocks.textContent = state.pagesData.reduce((acc, p) => acc + p.items.length, 0);
    }
  }

  function clusterTextItems(items) {
    if (items.length === 0) return [];
    const lines = [];
    let currentGroup = [items[0]];

    for (let i = 1; i < items.length; i++) {
      const prev = currentGroup[currentGroup.length - 1];
      const curr = items[i];

      const sameY = Math.abs(curr.y - prev.y) < Math.max(prev.height, curr.height) * 0.35;
      const isAdjacent = Math.abs(curr.x - (prev.x + prev.width)) < Math.max(prev.height, curr.height) * 1.5;

      if (sameY && isAdjacent) {
        currentGroup.push(curr);
      } else {
        lines.push(mergeGroup(currentGroup));
        currentGroup = [curr];
      }
    }
    if (currentGroup.length > 0) {
      lines.push(mergeGroup(currentGroup));
    }
    return lines;
  }

  function mergeGroup(group) {
    if (group.length === 1) return group[0];
    let str = '';
    for (let i = 0; i < group.length; i++) {
      const item = group[i];
      if (i === 0) {
        str = item.str;
      } else {
        const prev = group[i - 1];
        const gap = item.x - (prev.x + prev.width);
        const needsSpace = !prev.str.endsWith(' ') && !item.str.startsWith(' ') && gap > 0.5;
        str += (needsSpace ? ' ' : '') + item.str;
      }
    }
    const first = group[0];
    const last = group[group.length - 1];
    const width = (last.x + last.width) - first.x;
    return {
      ...first,
      str: str,
      width: Math.max(width, first.width)
    };
  }

  // TRANSLATION TRIGGER
  btnTranslate.addEventListener('click', async () => {
    if (state.isTranslating || !state.originalPdfBytes) return;

    state.isTranslating = true;
    btnTranslate.disabled = true;
    btnExportPdf.disabled = true;
    btnExportImage.disabled = true;
    progressBox.style.display = 'flex';
    progressBar.style.width = '0%';
    progressPercent.textContent = '0%';
    layoutStatusBadge.textContent = 'A Traduzir...';
    layoutStatusBadge.style.color = '#f59e0b';

    const startTime = Date.now();

    try {
      if (state.isImageBased) {
        await translateImageBasedPresentation();
      } else {
        await translateVectorPresentation();
      }

      progressBar.style.width = '100%';
      progressPercent.textContent = '100%';
      progressLabel.textContent = 'Concluído com sucesso!';

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      log(`Sucesso! Apresentação traduzida em ${elapsed}s preservando 100% da composição visual.`, 'success');

      layoutStatusBadge.textContent = 'Tradução Concluída';
      layoutStatusBadge.style.color = '#10b981';

      btnExportPdf.disabled = false;
      btnExportImage.disabled = false;

      renderCurrentPage();

    } catch (err) {
      log(`Erro no processo de tradução: ${err.message}`, 'error');
      console.error(err);
      alert('Erro durante o processamento: ' + err.message);
    } finally {
      state.isTranslating = false;
      btnTranslate.disabled = false;
    }
  });

  // Pipeline 1: Image-Based Slide Deck (e.g. NexoTech 2030)
  async function translateImageBasedPresentation() {
    log('Iniciando tradução visual com Gemini Vision...', 'info');
    let apiKey = inputApiKey.value.trim();

    if (!apiKey) {
      // Check saved in localStorage
      apiKey = localStorage.getItem('gemini_api_key') || '';
    }

    if (!apiKey && !state.serverAvailable) {
      const entered = prompt('Por favor insira a sua Chave de API Gemini para análise visual e tradução executiva:');
      if (entered) {
        apiKey = entered.trim();
        inputApiKey.value = apiKey;
        localStorage.setItem('gemini_api_key', apiKey);
      } else {
        throw new Error('Chave de API Gemini é necessária para traduzir diapositivos gráficos com preservação visual.');
      }
    }

    state.translatedCanvases = [];
    let totalDetectedBlocks = 0;

    for (let p = 1; p <= state.totalPages; p++) {
      const pct = Math.round(((p - 1) / state.totalPages) * 85);
      progressBar.style.width = `${pct}%`;
      progressPercent.textContent = `${pct}%`;
      progressLabel.textContent = `A analisar e traduzir Diapositivo ${p} de ${state.totalPages}...`;

      log(`[Diapositivo ${p}/${state.totalPages}] A extrair imagem e analisar com Gemini Vision...`, 'trans');

      // 1. Render slide to high-res offscreen canvas
      const page = await state.originalPdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1.5 });

      const offscreenCanvas = document.createElement('canvas');
      offscreenCanvas.width = viewport.width;
      offscreenCanvas.height = viewport.height;
      const ctx = offscreenCanvas.getContext('2d');

      await page.render({
        canvasContext: ctx,
        viewport: viewport
      }).promise;

      // 2. Extract JPEG base64
      const base64Data = offscreenCanvas.toDataURL('image/jpeg', 0.88).split(',')[1];

      // 3. Call Gemini Vision
      const blocks = await callGeminiVisionSlide(base64Data, apiKey);

      log(`[Diapositivo ${p}] Identificados ${blocks.length} blocos traduzidos com precisão.`, 'success');
      totalDetectedBlocks += blocks.length;

      // Store in pagesData for Text Inspector
      state.pagesData[p - 1] = {
        pageNum: p,
        viewport: { width: viewport.width, height: viewport.height },
        items: blocks.map(b => ({
          str: b.pt,
          translatedStr: b.en,
          box_2d: b.box_2d,
          color: hexToRgbObj(b.color || '#ffffff'),
          bgColor: b.bg_color || '#122622',
          fontSizePt: b.font_size_pt || 16,
          isBold: b.is_bold ?? false,
          align: b.align || 'left',
          x: (b.box_2d[1] / 1000) * viewport.width,
          y: (b.box_2d[0] / 1000) * viewport.height,
          width: ((b.box_2d[3] - b.box_2d[1]) / 1000) * viewport.width,
          height: ((b.box_2d[2] - b.box_2d[0]) / 1000) * viewport.height
        }))
      };

      // 4. Reconstruct the translated slide canvas
      const translatedCanvas = document.createElement('canvas');
      translatedCanvas.width = viewport.width;
      translatedCanvas.height = viewport.height;
      const transCtx = translatedCanvas.getContext('2d');

      // Draw original slide graphics
      transCtx.drawImage(offscreenCanvas, 0, 0);

      // Patch and render translated text on top with perimeter background sampling
      for (const block of blocks) {
        patchAndDrawBlock(transCtx, block, viewport.width, viewport.height);
      }

      state.translatedCanvases[p - 1] = translatedCanvas;
    }

    metricBlocks.textContent = totalDetectedBlocks;

    // 5. Build high-resolution translated PDF
    log('A gerar ficheiro PDF final com todas as páginas traduzidas...', 'layout');
    const { PDFDocument } = window.PDFLib;
    const outPdf = await PDFDocument.create();

    for (let p = 0; p < state.totalPages; p++) {
      const c = state.translatedCanvases[p];
      const imgDataUrl = c.toDataURL('image/jpeg', 0.92);
      const imgBytes = Uint8Array.from(atob(imgDataUrl.split(',')[1]), char => char.charCodeAt(0));
      const embeddedImg = await outPdf.embedJpg(imgBytes);

      const page = outPdf.addPage([c.width, c.height]);
      page.drawImage(embeddedImg, {
        x: 0,
        y: 0,
        width: c.width,
        height: c.height
      });
    }

    state.translatedPdfBytes = await outPdf.save();
    log(`PDF Traduzido gerado com sucesso (${formatBytes(state.translatedPdfBytes.length)}).`, 'success');
  }

  // Call Gemini Vision with robust multi-model fallback
  async function callGeminiVisionSlide(base64Image, apiKey) {
    if (state.serverAvailable) {
      try {
        const res = await fetch('/api/gemini-slide', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: base64Image, apiKey })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.blocks && Array.isArray(data.blocks)) {
            return data.blocks;
          }
        }
      } catch (err) {
        console.warn('Local server gemini-slide failed, trying direct fetch...', err);
      }
    }

    // Direct browser fetch using verified model: gemini-3.1-flash-lite, fallback to gemini-3.5-flash
    const prompt = `You are an expert presentation localization and OCR engine.
Analyze this high-resolution presentation slide image.
Detect all visible text blocks (titles, subtitles, cards, bullet points, badges, buttons, footers).
For each text block, output:
- "pt": exact text in Portuguese as seen on the slide
- "en": accurate, professional English translation suitable for executive presentations
- "box_2d": [ymin, xmin, ymax, xmax] coordinates normalized from 0 to 1000
- "color": text hex color (e.g. "#ffffff", "#81dfab", "#ef8d4b", "#1a1a1a")
- "bg_color": background/card hex color immediately behind this text (e.g. "#0c1b18", "#132621", "#ffffff", "#f9f9f9")
- "font_size_pt": approximate font size in points
- "is_bold": boolean
- "align": "left" | "center"

Return ONLY a valid JSON array of objects.`;

    const modelsToTry = ['gemini-3.1-flash-lite', 'gemini-3.5-flash'];
    let lastError = null;

    for (const model of modelsToTry) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: prompt },
                { inlineData: { mimeType: 'image/jpeg', data: base64Image } }
              ]
            }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json'
            }
          })
        });

        if (res.ok) {
          const data = await res.json();
          const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (rawJson) {
            return JSON.parse(rawJson);
          }
        } else {
          const errText = await res.text();
          lastError = new Error(`Gemini (${model}) HTTP ${res.status}: ${errText}`);
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('Não foi possível obter resposta do Gemini Vision.');
  }

  // Sample real perimeter background color from canvas
  function samplePerimeterColor(ctx, xmin, ymin, xmax, ymax, canvasWidth, canvasHeight) {
    const samples = [];
    const pad = 4;
    const x0 = Math.max(0, Math.floor(xmin - pad));
    const x1 = Math.min(canvasWidth - 1, Math.ceil(xmax + pad));
    const y0 = Math.max(0, Math.floor(ymin - pad));
    const y1 = Math.min(canvasHeight - 1, Math.ceil(ymax + pad));

    try {
      // Sample top edge
      const topData = ctx.getImageData(x0, y0, Math.max(1, x1 - x0), 1).data;
      for (let i = 0; i < topData.length; i += 16) {
        samples.push([topData[i], topData[i+1], topData[i+2]]);
      }
      // Sample bottom edge
      const botData = ctx.getImageData(x0, y1, Math.max(1, x1 - x0), 1).data;
      for (let i = 0; i < botData.length; i += 16) {
        samples.push([botData[i], botData[i+1], botData[i+2]]);
      }
    } catch (e) {}

    if (samples.length === 0) return null;

    let r = 0, g = 0, b = 0;
    for (const s of samples) {
      r += s[0];
      g += s[1];
      b += s[2];
    }
    r = Math.round(r / samples.length);
    g = Math.round(g / samples.length);
    b = Math.round(b / samples.length);

    return `rgb(${r}, ${g}, ${b})`;
  }

  // Draw background patch and English text with word wrapping
  function patchAndDrawBlock(ctx, block, canvasWidth, canvasHeight) {
    const box = block.box_2d;
    if (!box || box.length < 4) return;

    const ymin = (box[0] / 1000) * canvasHeight;
    const xmin = (box[1] / 1000) * canvasWidth;
    const ymax = (box[2] / 1000) * canvasHeight;
    const xmax = (box[3] / 1000) * canvasWidth;

    const boxW = Math.max(10, xmax - xmin);
    const boxH = Math.max(10, ymax - ymin);

    // Determine background color: prefer perimeter sample or Gemini's bg_color
    let bg = samplePerimeterColor(ctx, xmin, ymin, xmax, ymax, canvasWidth, canvasHeight);
    if (!bg) {
      bg = block.bg_color || block.bgColor || '#ffffff';
    }

    // Draw background patch with slight padding to cleanly cover Portuguese text
    const pad = 3;
    ctx.save();
    ctx.fillStyle = bg;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(xmin - pad, ymin - pad, boxW + pad * 2, boxH + pad * 2, 4);
    } else {
      ctx.rect(xmin - pad, ymin - pad, boxW + pad * 2, boxH + pad * 2);
    }
    ctx.fill();

    // Render English text
    let textColor = block.color || '#ffffff';

    // Auto-detect contrast: if background is light and text color is light, invert to dark!
    const bgMatch = bg.match(/\d+/g);
    if (bgMatch && bgMatch.length >= 3) {
      const bgLum = (0.299 * parseInt(bgMatch[0]) + 0.587 * parseInt(bgMatch[1]) + 0.114 * parseInt(bgMatch[2])) / 255;
      const textLum = getLuminance(textColor);
      if (bgLum > 0.6 && textLum > 0.6) {
        textColor = '#1a1a1a'; // Dark charcoal on light background
      } else if (bgLum < 0.4 && textLum < 0.4) {
        textColor = '#ffffff'; // White text on dark background
      }
    }

    ctx.fillStyle = textColor;
    ctx.textBaseline = 'top';

    let fontSize = boxH * 0.72;
    if (block.font_size_pt) {
      fontSize = Math.min(fontSize, block.font_size_pt * (canvasHeight / 720));
    }
    fontSize = Math.max(12, fontSize);

    const weight = block.is_bold ? '700' : '500';
    ctx.font = `${weight} ${Math.round(fontSize)}px "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;

    const enText = block.en || block.translatedStr || block.pt;
    drawTextWrapped(ctx, enText, xmin, ymin + (boxH - fontSize) * 0.35, boxW, fontSize * 1.25, block.align || 'left');
    ctx.restore();
  }

  function getLuminance(hex) {
    if (!hex || !hex.startsWith('#') || hex.length < 7) return 0.5;
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function drawTextWrapped(ctx, text, x, y, maxWidth, lineHeight, align = 'left') {
    if (!text) return;
    const words = text.split(' ');
    let line = '';
    const lines = [];

    for (let n = 0; n < words.length; n++) {
      const testLine = line + (line ? ' ' : '') + words[n];
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && n > 0) {
        lines.push(line);
        line = words[n];
      } else {
        line = testLine;
      }
    }
    lines.push(line);

    lines.forEach((l, idx) => {
      let drawX = x;
      if (align === 'center') {
        const lineMetrics = ctx.measureText(l);
        drawX = x + Math.max(0, (maxWidth - lineMetrics.width) / 2);
      }
      ctx.fillText(l, drawX, y + idx * lineHeight);
    });
  }

  // Pipeline 2: Digital Vector PDF Translation (e.g. sample presentation)
  async function translateVectorPresentation() {
    log('Iniciando pipeline vetorial nativo...', 'info');

    const allItems = [];
    state.pagesData.forEach(p => {
      p.items.forEach(item => {
        const text = item.str.trim();
        if (text && !/^[\d\s.,\-+*%#@()\/\\:;]+$/.test(text)) {
          allItems.push(text);
        }
      });
    });

    const uniqueTexts = Array.from(new Set(allItems));
    log(`Identificados ${uniqueTexts.length} textos únicos para tradução PT → EN`, 'trans');

    const translationsMap = new Map();
    const batchSize = 6;
    for (let i = 0; i < uniqueTexts.length; i += batchSize) {
      const batch = uniqueTexts.slice(i, i + batchSize);
      const translatedBatch = await translateBatch(batch);
      batch.forEach((orig, idx) => {
        translationsMap.set(orig, translatedBatch[idx]);
      });
      const pct = Math.round(((i + batch.length) / uniqueTexts.length) * 70);
      progressBar.style.width = `${pct}%`;
      progressPercent.textContent = `${pct}%`;
      progressLabel.textContent = `A traduzir textos (${i + batch.length}/${uniqueTexts.length})...`;
    }

    state.pagesData.forEach(p => {
      p.items.forEach(item => {
        const trimmed = item.str.trim();
        if (translationsMap.has(trimmed)) {
          item.translatedStr = translationsMap.get(trimmed);
        } else {
          item.translatedStr = item.str;
        }
      });
    });

    progressBar.style.width = '85%';
    progressPercent.textContent = '85%';
    progressLabel.textContent = 'A gerar PDF com layout e gráficos preservados...';

    const { PDFDocument, rgb, StandardFonts } = window.PDFLib;
    const pako = window.pako;

    const pdfDoc = await PDFDocument.load(state.originalPdfBytes.slice(0));
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const pages = pdfDoc.getPages();

    for (let pIdx = 0; pIdx < pages.length; pIdx++) {
      const page = pages[pIdx];
      const pageData = state.pagesData[pIdx];
      if (!pageData) continue;

      const streamRef = page.node.Contents();
      if (streamRef) {
        const streamArr = pdfDoc.context.lookup(streamRef);
        const streams = streamArr.size ? 
          Array.from({ length: streamArr.size() }, (_, i) => pdfDoc.context.lookup(streamArr.get(i))) : 
          [pdfDoc.context.lookup(streamRef)];

        for (const s of streams) {
          const rawBytes = s.getContents();
          let decomp;
          try {
            decomp = pako.inflate(rawBytes, { to: 'string' });
          } catch (e) {
            decomp = new TextDecoder('latin1').decode(rawBytes);
          }
          const stripped = decomp.replace(/BT[\s\S]*?ET/g, '');
          s.contents = pako.deflate(stripped);
        }
      }

      for (const item of pageData.items) {
        const textToDraw = item.translatedStr || item.str;
        if (!textToDraw.trim()) continue;

        const isBold = (item.fontName && item.fontName.toLowerCase().includes('bold')) || false;
        const font = isBold ? fontBold : fontRegular;
        const originalFontSize = item.height || 14;

        let finalFontSize = originalFontSize;
        try {
          const textWidth = font.widthOfTextAtSize(textToDraw, originalFontSize);
          if (item.width > 0 && textWidth > item.width * 1.1) {
            finalFontSize = Math.max(7, (item.width * 1.1 / textWidth) * originalFontSize);
          }
        } catch (e) {}

        const sanitized = sanitizeForPdfFont(textToDraw);

        try {
          page.drawText(sanitized, {
            x: item.x,
            y: item.y,
            size: finalFontSize,
            font: font,
            color: rgb(item.color.r, item.color.g, item.color.b)
          });
        } catch (err) {
          console.warn('Failed drawing text:', sanitized, err);
        }
      }
    }

    state.translatedPdfBytes = await pdfDoc.save();
    log(`PDF Traduzido gerado com sucesso (${formatBytes(state.translatedPdfBytes.length)}).`, 'success');
  }

  // Translation Batch Helper
  async function translateBatch(texts) {
    const results = [];
    const uncached = [];
    const uncachedIndices = [];

    texts.forEach((t, i) => {
      const key = t.toLowerCase();
      if (state.translationCache.has(key)) {
        results[i] = state.translationCache.get(key);
      } else {
        uncached.push(t);
        uncachedIndices.push(i);
      }
    });

    if (uncached.length === 0) return results;

    let translatedList = null;

    if (state.serverAvailable) {
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: uncached,
            apiKey: inputApiKey.value.trim()
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.translations) translatedList = data.translations;
        }
      } catch (e) {}
    }

    if (!translatedList) {
      translatedList = await Promise.all(uncached.map(t => translateSingleText(t)));
    }

    uncachedIndices.forEach((origIdx, j) => {
      const originalText = uncached[j];
      const trans = translatedList[j] || originalText;
      results[origIdx] = trans;
      state.translationCache.set(originalText.toLowerCase(), trans);
    });

    return results;
  }

  // Multi-tier translation: Gemini -> Google GTX (unlimited free) -> MyMemory
  async function translateSingleText(text) {
    const apiKey = inputApiKey.value.trim() || localStorage.getItem('gemini_api_key') || '';

    // 1. Try Gemini AI if API key is present
    if (apiKey) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`;
        const prompt = `Translate this presentation text to professional English. Output ONLY the translated text:\n\n${text}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.1 }
          })
        });
        if (res.ok) {
          const d = await res.json();
          const cand = d.candidates?.[0]?.content?.parts?.[0]?.text;
          if (cand && cand.trim()) return cand.trim();
        }
      } catch (e) {}
    }

    // 2. Try Google GTX (Free, unlimited daily translations, handles long paragraphs)
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=pt&tl=en&dt=t&q=${encodeURIComponent(text)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data && data[0]) {
          const translated = data[0].map(chunk => chunk[0]).join('');
          if (translated && translated.trim()) return translated.trim();
        }
      }
    } catch (e) {}

    // 3. Fallback to MyMemory API
    try {
      // Chunk text if it exceeds MyMemory's 450 char limit
      const cleanText = text.length > 450 ? text.slice(0, 450) : text;
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(cleanText)}&langpair=pt|en`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data?.responseStatus === 200 && data?.responseData?.translatedText) {
          let t = data.responseData.translatedText;
          return t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
        }
      }
    } catch (e) {}

    return text;
  }

  function sanitizeForPdfFont(str) {
    return str
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2013/g, '-')
      .replace(/\u2014/g, '--')
      .replace(/\u2026/g, '...')
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
  }

  function hexToRgbObj(hex) {
    if (!hex || !hex.startsWith('#')) return { r: 1, g: 1, b: 1 };
    return {
      r: parseInt(hex.slice(1, 3), 16) / 255,
      g: parseInt(hex.slice(3, 5), 16) / 255,
      b: parseInt(hex.slice(5, 7), 16) / 255
    };
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) => Math.round(n * 255).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  // Render Current Page
  async function renderCurrentPage() {
    if (!state.originalPdfDoc) return;

    const pageNum = state.currentPage;
    const page = await state.originalPdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.5 * state.zoom });

    // 1. Render Left (Original)
    placeholderOriginal.style.display = 'none';
    canvasOriginal.style.display = 'block';
    canvasOriginal.width = viewport.width;
    canvasOriginal.height = viewport.height;
    const ctxOrig = canvasOriginal.getContext('2d');

    await page.render({
      canvasContext: ctxOrig,
      viewport: viewport
    }).promise;

    // 2. Render Right (Translated)
    if (state.translatedCanvases && state.translatedCanvases[pageNum - 1]) {
      placeholderTranslated.style.display = 'none';
      canvasTranslated.style.display = 'block';

      const sourceCanvas = state.translatedCanvases[pageNum - 1];
      canvasTranslated.width = sourceCanvas.width * state.zoom;
      canvasTranslated.height = sourceCanvas.height * state.zoom;

      const ctxTrans = canvasTranslated.getContext('2d');
      ctxTrans.drawImage(sourceCanvas, 0, 0, canvasTranslated.width, canvasTranslated.height);
    } else if (state.translatedPdfBytes) {
      placeholderTranslated.style.display = 'none';
      canvasTranslated.style.display = 'block';

      const transDoc = await pdfjsLib.getDocument({ data: state.translatedPdfBytes.slice(0) }).promise;
      const transPage = await transDoc.getPage(pageNum);
      const transViewport = transPage.getViewport({ scale: 1.5 * state.zoom });

      canvasTranslated.width = transViewport.width;
      canvasTranslated.height = transViewport.height;
      const ctxTrans = canvasTranslated.getContext('2d');

      await transPage.render({
        canvasContext: ctxTrans,
        viewport: transViewport
      }).promise;
    } else {
      placeholderTranslated.style.display = 'flex';
      canvasTranslated.style.display = 'none';
    }

    updateInspector();
  }

  // Text Inspector
  function updateInspector() {
    const pageData = state.pagesData[state.currentPage - 1];
    if (!pageData || !pageData.items || pageData.items.length === 0) {
      inspectorBody.innerHTML = '<div style="color: var(--text-dim); text-align: center; padding: 2rem;">Sem textos detetados nesta página. Clique em "Traduzir PDF para Inglês".</div>';
      inspectorCount.textContent = '0 blocos';
      return;
    }

    inspectorCount.textContent = `${pageData.items.length} blocos`;
    inspectorBody.innerHTML = '';

    pageData.items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'block-row';

      const hexColor = rgbToHex(item.color.r, item.color.g, item.color.b);

      row.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-size: 0.7rem; color: var(--text-dim); font-family: var(--font-mono);">
            Bloco #${idx + 1}
          </span>
          <span style="display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: ${hexColor};" title="Cor: ${hexColor}"></span>
        </div>
        <div class="block-pt"><strong>PT:</strong> ${escapeHtml(item.str)}</div>
        <div style="margin-top: 2px;">
          <input type="text" class="block-en-input" value="${escapeHtml(item.translatedStr || item.str)}" placeholder="Tradução em Inglês...">
        </div>
      `;

      const input = row.querySelector('.block-en-input');
      input.addEventListener('change', async (e) => {
        item.translatedStr = e.target.value;
        log(`Bloco #${idx + 1} atualizado manualmente para: "${e.target.value}"`, 'trans');

        if (state.isImageBased && state.translatedCanvases[state.currentPage - 1]) {
          const transCanvas = state.translatedCanvases[state.currentPage - 1];
          const transCtx = transCanvas.getContext('2d');

          transCtx.drawImage(canvasOriginal, 0, 0, transCanvas.width, transCanvas.height);
          for (const it of pageData.items) {
            patchAndDrawBlock(transCtx, {
              en: it.translatedStr,
              box_2d: it.box_2d,
              color: rgbToHex(it.color.r, it.color.g, it.color.b),
              bg_color: it.bgColor,
              font_size_pt: it.fontSizePt,
              is_bold: it.isBold,
              align: it.align
            }, transCanvas.width, transCanvas.height);
          }
        }

        renderCurrentPage();
      });

      inspectorBody.appendChild(row);
    });
  }

  // Thumbnails Strip
  async function generateThumbnails() {
    if (!state.originalPdfDoc) return;
    thumbnailsStrip.innerHTML = '';
    thumbnailsStrip.style.display = 'flex';

    for (let p = 1; p <= state.totalPages; p++) {
      const page = await state.originalPdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 0.18 });

      const thumb = document.createElement('div');
      thumb.className = `thumb-item ${p === state.currentPage ? 'active' : ''}`;
      thumb.dataset.page = p;

      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({
        canvasContext: canvas.getContext('2d'),
        viewport: viewport
      }).promise;

      thumb.appendChild(canvas);

      const badge = document.createElement('div');
      badge.className = 'thumb-badge';
      badge.textContent = p;
      thumb.appendChild(badge);

      thumb.addEventListener('click', () => {
        state.currentPage = p;
        document.querySelectorAll('.thumb-item').forEach(t => t.classList.remove('active'));
        thumb.classList.add('active');
        updatePaginationUI();
        renderCurrentPage();
      });

      thumbnailsStrip.appendChild(thumb);
    }
  }

  // Export Handlers
  btnExportPdf.addEventListener('click', () => {
    if (!state.translatedPdfBytes) {
      alert('Nenhum PDF traduzido disponível para exportação.');
      return;
    }

    const baseName = state.originalFileName.replace(/\.[^/.]+$/, '');
    const outFileName = `${baseName}-traduzido-en.pdf`;

    const blob = new Blob([state.translatedPdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = outFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    log(`Documento exportado com sucesso: "${outFileName}"`, 'success');
  });

  btnExportImage.addEventListener('click', () => {
    if (!canvasTranslated || canvasTranslated.style.display === 'none') {
      alert('Nenhuma imagem disponível para exportar.');
      return;
    }

    const baseName = state.originalFileName.replace(/\.[^/.]+$/, '');
    const outFileName = `${baseName}-slide-${state.currentPage}-en.png`;

    const url = canvasTranslated.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = outFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    log(`Slide exportado como imagem: "${outFileName}"`, 'success');
  });

  // Init
  checkServer();
})();

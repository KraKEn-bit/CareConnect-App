let scanVersion = 0;
let previewUrl;
let scannerScript;

function showReadingFields(visible) {
  byId('fields').hidden = !visible;
  byId('save').hidden = byId('save').disabled = !visible;
}

function clearScan() {
  scanVersion++;
  byId('retry').hidden = byId('fallback').hidden = true;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  byId('preview').hidden = true;
  byId('preview').removeAttribute('src');
}

function loadScanner() {
  if (!scannerScript) {
    scannerScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      script.onload = resolve;
      script.onerror = () => {
        scannerScript = null;
        reject(new Error('Scanner unavailable'));
      };
      document.head.append(script);
    });
  }
  return scannerScript;
}

async function scanPhoto() {
  clearScan();
  const version = scanVersion;
  const file = byId('photo').files[0];
  const progress = byId('progress');
  byId('problem').textContent = '';
  showReadingFields(false);
  byId('title').textContent = 'Scan oximeter';
  byId('spo2').value = byId('pulse').value = '';
  if (!file) return;
  byId('photo').value = '';
  const preview = byId('preview');
  preview.src = previewUrl = URL.createObjectURL(file);
  preview.hidden = false;
  progress.textContent = 'Reading the display… You can cancel and type instead.';
  byId('fallback').hidden = false;
  let worker;
  try {
    await preview.decode();
    await loadScanner();
    if (version !== scanVersion) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1800 / Math.max(preview.naturalWidth, preview.naturalHeight));
    canvas.width = Math.round(preview.naturalWidth * scale);
    canvas.height = Math.round(preview.naturalHeight * scale);
    const context = canvas.getContext('2d');
    context.filter = 'grayscale(1) contrast(160%)';
    context.drawImage(preview, 0, 0, canvas.width, canvas.height);
    worker = await Tesseract.createWorker('eng');
    await worker.setParameters({ tessedit_char_whitelist: '0123456789 ', tessedit_pageseg_mode: '11' });
    const { data } = await worker.recognize(canvas);
    if (version !== scanVersion) return;
    const values = (data.text.match(/\d+/g) || []).map(Number);
    const oxygen = values.findIndex((n) => n >= 70 && n <= 100);
    const pulse = values.find((n, i) => i !== oxygen && n >= 30 && n <= 200);
    if (oxygen < 0 || pulse === undefined) throw new Error('Incomplete scan');
    byId('spo2').value = values[oxygen];
    byId('pulse').value = pulse;
    showReadingFields(true);
    byId('title').textContent = 'Check your scan';
    byId('fallback').hidden = true;
    progress.textContent =
      'These are estimates. Check both numbers and their order against the photo. Correct them before saving.';
  } catch {
    if (version !== scanVersion) return;
    progress.textContent = 'Could not read both numbers. Check your connection or try a closer photo without glare.';
    byId('retry').hidden = false;
  } finally {
    if (worker) await worker.terminate();
  }
}

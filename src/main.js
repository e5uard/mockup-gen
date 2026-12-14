import './styles.css';
import { Stage } from './scene.js';
import { backdrops, clone, materials, newDoc, putAsset, readLibrary, templates, uid, writeLibrary } from './data.js';

const icons = import.meta.glob('/node_modules/lucide-static/icons/{arrow-down-to-line,arrow-left,arrow-right,arrow-up-right,box,check,chevron-down,chevron-right,clock-3,copy,expand,file,image,focus,grid-2x2,history,layers-3,minus,mouse-pointer-2,move,palette,plus,rotate-ccw,scan-line,sliders-horizontal,sparkles,square,trash-2,upload,x}.svg', { eager: true, query: '?raw', import: 'default' });
const icon = (name, size = 17) => (icons[`/node_modules/lucide-static/icons/${name}.svg`] || '').replace('<svg', '<svg aria-hidden="true"').replace('width="24"', `width="${size}"`).replace('height="24"', `height="${size}"`);
const text = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const mono = (value) => `<span class="mono">${value}</span>`;
const iconButton = (action, symbol, label, cls = '') => `<button type="button" class="icon-button ${cls}" data-action="${action}" title="${label}" aria-label="${label}">${icon(symbol)}</button>`;
const app = document.querySelector('#app');

app.innerHTML = `
  <header class="topbar">
    <div class="top-left">
      <button class="brand" data-action="studio" aria-label="Formroom Studio"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>formroom<span class="brand-dot">.</span></span></button>
      <nav class="main-nav" aria-label="Workspace">
        <button data-action="library" id="nav-library">${icon('grid-2x2', 15)} Library</button>
        <button data-action="studio" id="nav-studio" hidden>${icon('arrow-left', 15)} Back to editor</button>
      </nav>
    </div>
    <div class="top-actions">
      <span class="save-status" id="save-status" role="status" aria-live="polite"><i></i><span>Saved locally</span></span>
      <button class="button history-button" data-action="history" aria-label="Version history" title="Version history">${icon('history', 17)} <span>History</span></button>
      <button class="button primary export-button" data-action="export-menu">${icon('arrow-down-to-line', 17)} <span>Export</span></button>
    </div>
  </header>
  <main id="editor" class="workspace">
    <div class="workspace-heading">
      <div class="document-title">
        <button class="title-button" data-action="doc-menu" aria-label="Mockup options"><h1 id="doc-title">A4 Paper</h1>${icon('chevron-down', 16)}</button>
        <p class="document-meta" id="doc-meta"></p>
      </div>
      <div class="view-actions">
        <div class="segment view-mode" aria-label="Viewport mode">
          <button class="active" data-action="3d" aria-pressed="true" title="Orbit the 3D model">3D</button>
          <button data-action="2d" aria-pressed="false" title="View the flat wireframe">2D</button>
        </div>
        <button class="button inspect-button" data-action="inspect" aria-pressed="false" title="Inspect mockup">${icon('scan-line', 16)} <span>Inspect</span></button>
      </div>
    </div>
    <div class="stage-layout">
      <div id="viewport" class="viewport">
        <div class="wire-guides" hidden><span class="wire-width" id="wire-width"></span><span class="wire-height" id="wire-height"></span></div>
        <div class="view-tools">
          ${iconButton('zoom-out', 'minus', 'Zoom out')}
          <button class="zoom-value mono" data-action="reset-view" aria-label="Reset zoom and orbit" title="Reset zoom and orbit" id="zoom-level">100%</button>
          ${iconButton('zoom-in', 'plus', 'Zoom in')}
          <span class="tool-divider"></span>
          ${iconButton('reset-view', 'focus', 'Fit to view')}
        </div>
        <div id="stage-message" class="stage-message" hidden></div>
      </div>
      <aside class="inspector" id="inspector" aria-label="Mockup controls" hidden>
        <header class="drawer-header"><h2 id="drawer-title"></h2>${iconButton('close-tool', 'x', 'Close controls')}</header>
        <div id="controls" class="controls"></div>
      </aside>
      <nav class="control-nav" id="tool-dock" aria-label="Editing tools">
        <button data-action="tab-object" aria-pressed="false" aria-controls="inspector">${icon('sliders-horizontal', 17)} <span>Shape</span></button>
        <button data-action="tab-material" aria-pressed="false" aria-controls="inspector">${icon('palette', 17)} <span>Material</span></button>
        <button data-action="tab-artwork" aria-pressed="false" aria-controls="inspector">${icon('image', 17)} <span>Artwork</span></button>
        <button data-action="tab-scene" aria-pressed="false" aria-controls="inspector">${icon('layers-3', 17)} <span>Scene</span></button>
      </nav>
    </div>
    <div id="inspect-description" class="inspect-description" hidden></div>
    <footer class="statusbar"><span id="status-hint"></span><button class="version-link mono" id="status-version" data-action="history" aria-label="Version history"></button></footer>
  </main>
  <main id="library" class="library-page" hidden></main>
  <div id="popup" class="popup" hidden></div>
  <dialog id="dialog"></dialog>
  <div role="status" id="toast" class="toast" hidden></div>
  <input id="model-upload" type="file" accept=".glb,.gltf,.obj${import.meta.env.MODE === 'hosted' ? '' : ',.blend'}" hidden />
  <input id="art-upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml,.svg" hidden />
`;

const $ = (selector) => document.querySelector(selector);
const byId = (id) => document.getElementById(id);
const viewport = byId('viewport');
const controls = byId('controls');
const popup = byId('popup');
const dialog = byId('dialog');
let library = { docs: [], active: null };
let doc;
let stage;
let screen = 'studio';
let tab = null;
let mode = 'edit';
let view = '3d';
let part = 0;
let partNames = [];
let toastTimer;
let writeTimer;
let checkpointTimer;
let historyLocked = false;
let colorTarget;
let openSequence = 0;
const hosted = import.meta.env.MODE === 'hosted';
const toolLabels = { object: 'Shape', material: 'Material', artwork: 'Artwork', scene: 'Scene' };

const current = () => doc.settings;
const template = () => templates[doc.type];
const activeMaterial = () => doc.source ? current().parts[part] || { material: 'original', color: stage?.originalColor(part) || '#e5e0d8', roughness: 60, metalness: 0 } : current();
const partOptions = (selected) => partNames.map((name, index) => `<option value="${index}" ${index === selected ? 'selected' : ''}>${text(name)}</option>`).join('');
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function notify(message, error = false) {
  const toast = byId('toast');
  toast.innerHTML = `${icon(error ? 'x' : 'check', 17)} ${text(message)}`;
  toast.classList.toggle('error', error);
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, error ? 5500 : 2800);
}

function stageMessage(message) {
  const label = byId('stage-message');
  label.textContent = message;
  label.hidden = !message;
}

function saveStatus(label, state = '') {
  const element = byId('save-status');
  element.className = `save-status ${state}`;
  element.lastElementChild.textContent = label;
}

function persist() {
  clearTimeout(writeTimer);
  writeTimer = undefined;
  const snapshot = clone(library);
  return writeLibrary(snapshot).then(() => saveStatus('Saved locally')).catch(() => {
    saveStatus('Save failed', 'failed');
    notify('This browser could not save the workspace.', true);
  });
}

function queueSave() {
  saveStatus('Saving…', 'pending');
  clearTimeout(writeTimer);
  writeTimer = setTimeout(persist, 220);
}

function scheduleCheckpoint() {
  clearTimeout(checkpointTimer);
  checkpointTimer = setTimeout(() => addVersion(doc, 'Studio edit'), 1200);
}

function flushCheckpoint() {
  if (!checkpointTimer) return;
  clearTimeout(checkpointTimer);
  checkpointTimer = undefined;
  addVersion(doc, 'Studio edit', true);
}

function addVersion(target, name, quiet = false, explicit = false) {
  checkpointTimer = undefined;
  if (!target) return;
  const previous = target.versions[0];
  const same = JSON.stringify(previous?.settings) === JSON.stringify(target.settings);
  if (same && !explicit) return;
  const newVersion = { id: uid(), name, date: Date.now(), settings: clone(target.settings) };
  target.versions.unshift(newVersion);
  if (target === doc && screen === 'studio') cacheThumbnail(target);
  queueSave();
  if (target === doc) renderMetadata();
  if (!quiet && dialog.open && dialog.dataset.kind === 'history') renderHistory();
}

function change(key, value, commit = false) {
  if (['material', 'color', 'roughness', 'metalness'].includes(key) && doc.source) {
    current().parts[part] = { ...activeMaterial(), [key]: value };
  } else if (key.startsWith('art.')) {
    if (!current().artwork) return;
    current().artwork[key.slice(4)] = value;
  } else {
    current()[key] = value;
  }
  refreshStage();
  doc.modified = Date.now();
  queueSave();
  if (commit) scheduleCheckpoint();
}

function commitEdit() {
  doc.modified = Date.now();
  queueSave();
  scheduleCheckpoint();
}

function refreshStage() {
  const settings = current();
  const stageColor = settings.background;
  viewport.style.setProperty('--stage-color', stageColor);
  const hex = stageColor.match(/[0-9a-f]{2}/gi)?.map((item) => Number.parseInt(item, 16));
  viewport.classList.toggle('dark-stage', !!hex && hex[0] * .2126 + hex[1] * .7152 + hex[2] * .0722 < 105);
  if (stage?.objectParts.length && stage.doc === doc) stage.update(settings);
  renderDimensions();
  if (stage) stage.placing = mode === 'edit' && tab === 'artwork' && Boolean(settings.artwork);
  viewport.classList.toggle('placing', Boolean(stage?.placing));
}

function renderDimensions() {
  const model = template();
  if (!model) {
    const format = doc.source?.name?.split('.').pop()?.toUpperCase() || '3D';
    byId('doc-meta').textContent = `${format} model`;
    return;
  }
  const scale = current().scale / 100;
  const format = (value) => Number((value * scale).toFixed(1));
  const width = format(model.width);
  const height = format(model.height);
  const suffix = model.kind === 'box' ? ` × ${format(model.depth)}` : '';
  byId('doc-meta').textContent = `${model.kind === 'cylinder' ? 'Ø ' : ''}${width} × ${height}${suffix} mm`;
  byId('wire-width').textContent = `${width} mm`;
  byId('wire-height').textContent = `${height} mm`;
}

function renderMetadata() {
  byId('doc-title').textContent = doc.name;
  renderDimensions();
  const version = `V${String(doc.versions.length).padStart(2, '0')}`;
  byId('status-version').textContent = version;
  byId('inspect-description').innerHTML = `<dl><div><dt>Material</dt><dd>${text(materials.find((item) => item.id === activeMaterial().material)?.name || 'Original')}</dd></div><div><dt>Version</dt><dd>${version}</dd></div></dl>`;
}

function dial(key, label, value, min, max, unit) {
  const pct = (value - min) / (max - min);
  const tickMarkup = Array.from({ length: 31 }, (_, index) => `<i class="${index % 5 === 0 ? 'major' : ''}" style="--tick:${-132 + index * 8.8}deg"></i>`).join('');
  return `<div class="dial-control" data-dial="${key}" style="--turn:${pct * 264}deg;--needle:${-132 + pct * 264}deg">
    <div class="gauge"><div class="gauge-ticks" aria-hidden="true">${tickMarkup}</div><div class="gauge-arc"></div><div class="gauge-knob"></div><div class="gauge-needle"><i></i></div><span class="dial-value mono" aria-hidden="true">${value}<small>${unit}</small></span><input aria-label="${label}" data-control="${key}" type="range" min="${min}" max="${max}" value="${value}" title="${label}"></div>
    <span class="dial-label">${label}</span></div>`;
}

function slider(key, label, value, min = 0, max = 100, unit = '%', tooltip = '', step = 1) {
  return `<label class="slider-control" ${tooltip ? `title="${tooltip}"` : ''}><span class="slider-label">${label}<output class="mono" data-readout="${key}">${value}${unit}</output></span><input type="range" aria-label="${label}" data-control="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${value}" style="--fill:${(value - min) / (max - min) * 100}%"></label>`;
}

function colorRow(key, label, value) {
  return `<button type="button" class="color-row" data-action="color-${key}"><span class="mini-color" style="--swatch:${text(value)}"></span><span>${label}</span>${mono(text(value.toUpperCase()))}${icon('chevron-right', 14)}</button>`;
}

function disclosure(label, contents) {
  return `<details class="advanced"><summary>${label}${icon('chevron-down', 14)}</summary><div>${contents}</div></details>`;
}

function renderControls() {
  if (!doc) return;
  const settings = current();
  const style = activeMaterial();
  const sheet = template()?.kind === 'sheet';
  const selected = materials.find((item) => item.id === style.material);
  const expanded = [...controls.querySelectorAll('details')].filter((item) => item.open).map((item) => item.querySelector('summary').textContent);
  const scroll = controls.scrollTop;
  document.querySelectorAll('.control-nav button').forEach((button) => {
    const active = button.dataset.action === `tab-${tab}`;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active);
  });
  byId('drawer-title').textContent = toolLabels[tab] || '';
  const mesh = doc.source && partNames.length > 1 ? `<label class="select-row">Mesh<select aria-label="Mesh" data-select="part">${partOptions(part)}</select></label>` : '';
  if (tab === 'object') {
    const basic = sheet ? `<div class="dial-row">${dial('scale', 'Scale', settings.scale, 40, 160, '%')}${dial('curl', 'Curl', settings.curl, 0, 100, '%')}${dial('radius', 'Corner radius', settings.radius, 0, 30, 'mm')}</div>` : slider('scale', 'Scale', settings.scale, 40, 160);
    const motion = sheet ? disclosure('Paper behavior', slider('thickness', 'Thickness', settings.thickness ?? template().depth, 0.05, 2, ' mm', '', 0.01) + slider('stiffness', 'Stiffness', settings.stiffness, 0, 100, '%', 'How strongly the paper returns to the selected curl') + slider('damping', 'Damping', settings.damping, 0, 100, '%', 'How quickly the paper settles after a change')) : '';
    controls.innerHTML = `${basic}${motion}<button class="text-button reset-tool" data-action="reset-shape">${icon('rotate-ccw', 14)} Reset shape</button>`;
  } else if (tab === 'material') {
    controls.innerHTML = `${mesh}<div class="material-list" id="material-list"></div>${selected ? colorRow('color', 'Base color', style.color) + disclosure('Finish settings', slider('roughness', 'Roughness', style.roughness) + slider('metalness', 'Metalness', style.metalness)) : ''}${selected && doc.source ? `<button class="text-button reset-tool" data-action="original-material">${icon('rotate-ccw', 14)} Restore original finish</button>` : ''}`;
    renderMaterials();
  } else if (tab === 'artwork') {
    const art = settings.artwork;
    controls.innerHTML = `${art ? `<div class="file-row">${icon('image', 17)} <span title="${text(art.name)}">${text(art.name)}</span>${iconButton('upload-art', 'upload', 'Replace artwork')}${iconButton('remove-art', 'trash-2', 'Remove artwork')}</div>` : `<button class="drop-zone" data-action="upload-art">${icon('upload', 20)}<strong>Upload artwork</strong><span>Drop or choose an image or SVG</span></button>`}
      ${art ? `<p class="tool-hint">Drag the artwork on the mockup to position it.</p>${doc.source && partNames.length > 1 ? `<label class="select-row">Surface<select aria-label="Artwork surface" data-select="art.part">${partOptions(art.part)}</select></label>` : ''}
      ${slider('art.size', 'Size', art.size, 5, 180)}${slider('art.rotate', 'Rotation', art.rotate, -180, 180, '°')}${disclosure('Fine placement', slider('art.x', 'Position X', art.x, -100, 100) + slider('art.y', 'Position Y', art.y, -100, 100) + slider('art.opacity', 'Opacity', art.opacity))}<button class="text-button reset-tool" data-action="reset-art">${icon('rotate-ccw', 14)} Reset placement</button>` : ''}`;
  } else if (tab === 'scene') {
    controls.innerHTML = `<h3 class="field-title">Background</h3><div class="backdrop-row">${backdrops.map((preset, index) => `<button class="backdrop ${preset.color === settings.background ? 'selected' : ''}" title="${preset.name}" aria-label="${preset.name} background" aria-pressed="${preset.color === settings.background}" style="--swatch:${preset.color}" data-action="backdrop" data-index="${index}"></button>`).join('')}</div>${colorRow('background', 'Custom color', settings.background)}${disclosure('Lighting', slider('light', 'Intensity', settings.light) + `<label class="switch-row">Shadows<input type="checkbox" role="switch" data-toggle="shadows" ${settings.shadows ? 'checked' : ''}><i></i></label>`)}`;
  } else controls.replaceChildren();
  for (const element of controls.querySelectorAll('details')) element.open = expanded.includes(element.querySelector('summary').textContent);
  controls.scrollTop = scroll;
}

function renderMaterials() {
  const list = byId('material-list');
  if (!list) return;
  const selected = activeMaterial().material;
  list.innerHTML = materials.map((material) => `<button class="material-item ${selected === material.id ? 'selected' : ''}" data-action="material" data-material="${material.id}" aria-pressed="${selected === material.id}"><span class="orb-ring"><img src="${import.meta.env.BASE_URL}materials/${material.id}.png" alt="" decoding="async"></span><span>${material.name}</span></button>`).join('');
}

function refreshWorkspaceModes() {
  const inspect = mode === 'inspect';
  const drawer = byId('inspector');
  const layout = $('.stage-layout');
  byId('editor').classList.toggle('inspection-mode', inspect);
  drawer.hidden = inspect || !tab;
  layout.classList.toggle('with-drawer', !drawer.hidden);
  byId('tool-dock').hidden = inspect;
  byId('inspect-description').hidden = !inspect;
  const inspectButton = $('.inspect-button');
  inspectButton.setAttribute('aria-pressed', inspect);
  inspectButton.querySelector('span').textContent = inspect ? 'Edit' : 'Inspect';
  stage?.setInspect(inspect);
  document.querySelectorAll('.view-mode button').forEach((button) => {
    const selected = button.dataset.action === view;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', selected);
  });
  viewport.classList.toggle('is-wire', view === '2d');
  $('.wire-guides').hidden = view !== '2d' || !template();
  viewport.querySelector('canvas')?.classList.toggle('flat-view', view === '2d');
  byId('status-hint').textContent = view === '2d' ? 'Wireframe · Scroll to zoom' : 'Drag to orbit · Scroll to zoom';
  refreshStage();
}

function chooseTool(next) {
  const previous = tab;
  tab = next === tab ? null : next;
  controls.replaceChildren();
  renderControls();
  refreshWorkspaceModes();
  if (!tab && previous) document.querySelector(`[data-action="tab-${previous}"]`)?.focus();
}

function showScreen(next) {
  if (next === 'library') {
    flushCheckpoint();
    cacheThumbnail(doc);
  }
  screen = next;
  byId('editor').hidden = screen !== 'studio';
  byId('library').hidden = screen !== 'library';
  byId('nav-library').hidden = screen === 'library';
  byId('nav-studio').hidden = screen === 'studio';
  document.querySelector('.top-actions').classList.toggle('library-actions', screen === 'library');
  if (screen === 'library') renderLibrary();
  else requestAnimationFrame(() => stage?.resize());
}

function cacheThumbnail(target) {
  if (!target || stage?.doc !== target || !stage.objectParts.length || target.previewDate === target.modified) return;
  try {
    const preview = stage.thumbnail();
    if (!preview) return;
    target.preview = preview;
    target.previewDate = target.modified;
    queueSave();
  } catch { /* a model can still be managed without a thumbnail */ }
}

async function openDoc(next) {
  if (!next) return;
  flushCheckpoint();
  doc = next;
  library.active = doc.id;
  part = 0;
  partNames = [];
  mode = 'edit';
  tab = null;
  view = '3d';
  showScreen('studio');
  const sequence = ++openSequence;
  renderMetadata();
  renderControls();
  renderMaterials();
  refreshWorkspaceModes();
  if (stage) {
    stageMessage(next.source ? 'Opening model…' : '');
    try {
      const opening = stage.open(next);
      stage.setView('3d');
      await opening;
      if (sequence === openSequence) {
        stageMessage('');
        await stage.paintJob;
        requestAnimationFrame(() => { if (sequence === openSequence && screen === 'studio') cacheThumbnail(next); });
      }
    } catch (error) {
      if (sequence === openSequence) { stageMessage('Unable to display this model'); notify(error.message, true); }
    }
  } else stageMessage('This browser could not render the mockup.');
  byId('zoom-level').textContent = '100%';
  queueSave();
}

function renderLibrary() {
  byId('library').innerHTML = `<div class="library-heading"><div><h1>Mockup library</h1><p>${library.docs.length} ${library.docs.length === 1 ? 'mockup' : 'mockups'}</p></div><div class="library-buttons"><button class="button" data-action="import">${icon('upload', 17)} Import model</button><button class="button primary" data-action="generate">${icon('plus', 17)} Generate</button></div></div>
  <div class="library-grid">${[...library.docs].sort((a, b) => b.modified - a.modified).map((item) => `<button class="library-card" data-action="open-doc" data-id="${text(item.id)}"><div class="library-preview preview-${text(item.type)}" style="--library-stage:${text(item.settings.background)}">${item.preview ? `<img src="${text(item.preview)}" alt="">` : `<span class="template-art ${item.settings.artwork?.asset === 'sample' ? 'sample-print' : ''}">${item.source ? icon('box', 58) : ''}</span>`}</div><span class="library-card-info"><span><strong>${text(item.name)}</strong><small>${text(templates[item.type]?.size || 'Imported model')}</small></span>${icon('arrow-up-right', 17)}</span></button>`).join('')}
  <button class="library-card library-add" data-action="generate">${icon('plus', 25)}<span>New mockup</span></button></div>`;
}

function renderDialog(kind, title, content) {
  popup.hidden = true;
  dialog.dataset.kind = kind;
  dialog.innerHTML = `<div class="dialog-header"><h2>${title}</h2>${iconButton('close-dialog', 'x', 'Close')}</div>${content}`;
  if (!dialog.open) dialog.showModal();
}

function renderHistory() {
  const stamps = doc.versions.map((version, index) => {
    const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(version.date);
    return `<li><span class="history-node"></span><span class="version-number mono">V${String(doc.versions.length - index).padStart(2, '0')}</span><span class="version-details"><strong>${text(version.name)}</strong><small>${text(date)}</small></span>${index === 0 ? '<span class="version-current">Latest</span>' : `<button class="button" data-action="restore" data-id="${version.id}">Restore</button>`}</li>`;
  }).join('');
  renderDialog('history', 'Version history', `<form class="version-form"><input aria-label="Version name" name="name" placeholder="Name this version" maxlength="60"><button class="button primary" type="submit">${icon('plus', 16)} Save version</button></form><ol class="version-list">${stamps}</ol>`);
}

function placePopup(anchor, markup, className = '') {
  popup.innerHTML = markup;
  popup.className = `popup ${className}`;
  popup.hidden = false;
  const anchorRect = anchor.getBoundingClientRect();
  const width = popup.offsetWidth;
  const height = popup.offsetHeight;
  popup.style.left = `${Math.max(10, Math.min(window.innerWidth - width - 10, anchorRect.right - width, className === 'document-popup' ? anchorRect.left : Infinity))}px`;
  popup.style.top = `${anchorRect.bottom + 8 + height > window.innerHeight && anchorRect.top - height > 5 ? anchorRect.top - height - 8 : anchorRect.bottom + 8}px`;
}

const menuItem = (action, label, symbol, detail = '') => `<button class="menu-item" data-action="${action}">${icon(symbol, 17)}<span>${label}${detail ? `<small>${detail}</small>` : ''}</span></button>`;

function renderGenerate() {
  renderDialog('generate', 'Generate a mockup', `<div class="template-grid">${Object.entries(templates).map(([id, value]) => `<button class="template-option" data-action="create" data-id="${id}"><span class="template-thumbnail preview-${id}"><span class="template-art"></span></span><strong>${value.name}</strong>${mono(value.size)}</button>`).join('')}</div>`);
}

let tempURL;
function download(payload, extension, mime) {
  const blob = payload instanceof Blob ? payload : new Blob([payload], { type: mime });
  if (!blob.size) throw new Error('Empty export.');
  if (tempURL) URL.revokeObjectURL(tempURL);
  tempURL = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = tempURL;
  link.download = `${doc.name.toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '') || 'mockup'}.${extension}`;
  link.click();
}

async function convert(file, operation) {
  const response = await fetch(`/api/${operation}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    throw new Error(details?.error || 'Blender conversion could not be completed.');
  }
  return response.blob();
}

async function exportFile(format) {
  if (!stage || !stage.objectParts.length || historyLocked) return;
  historyLocked = true;
  const button = $('.export-button');
  button.disabled = true;
  try {
    if (format === 'png') download(await stage.exportImage(), 'png', 'image/png');
    else {
      const buffer = await stage.exportModel();
      if (format === 'blend') {
        notify('Preparing Blender file…');
        download(await convert(buffer, 'export-blend'), 'blend', 'application/x-blender');
      } else download(buffer, 'glb', 'model/gltf-binary');
    }
    notify(`${format.toUpperCase()} exported`);
  } catch (error) { notify(error.message, true); }
  finally { historyLocked = false; button.disabled = false; }
}

async function importModel(file) {
  if (!file || historyLocked) return;
  if (!stage) { notify('This browser could not start the model viewer.', true); return; }
  const extension = file.name.split('.').pop().toLowerCase();
  if (hosted && extension === 'blend') { notify('Export the model from Blender as GLB to import it here.', true); return; }
  if (!['glb', 'gltf', 'obj', 'blend'].includes(extension)) { notify('Choose a GLB, glTF, OBJ or Blender file.', true); return; }
  if (file.size > 64 * 1024 * 1024) { notify('Choose a model smaller than 64 MB.', true); return; }
  historyLocked = true;
  notify('Importing model…');
  try {
    const format = extension === 'blend' ? 'glb' : extension;
    const blob = extension === 'blend' ? await convert(file, 'import-blend') : file;
    if (format === 'gltf') {
      const gltf = JSON.parse(await blob.text());
      if ([...(gltf.buffers || []), ...(gltf.images || [])].some((item) => item.uri && !item.uri.startsWith('data:'))) {
        throw new Error('This glTF uses external files. Export it as a GLB, then import that file.');
      }
    }
    const asset = uid();
    const parsed = await stage.parseModel(blob, format);
    let meshes = 0;
    parsed.traverse((object) => { if (object.isMesh && object.geometry.attributes.position) meshes += 1; });
    if (!meshes) throw new Error('This file does not contain a mesh.');
    await putAsset(asset, blob);
    stage.modelCache.set(asset, Promise.resolve(parsed));
    const next = newDoc('import', file.name.replace(/\.[^.]+$/, ''), { asset, format, name: file.name });
    library.docs.push(next);
    await openDoc(next);
    notify('Model added to your library');
  } catch (error) { notify(error.message || 'This file could not be opened.', true); }
  finally { historyLocked = false; }
}

async function uploadArtwork(file) {
  if (!file || !doc) return;
  const destination = doc;
  const surface = part;
  if (file.size > 20 * 1024 * 1024) { notify('Choose artwork smaller than 20 MB.', true); return; }
  if (!file.type.startsWith('image/') && !/\.svg$/i.test(file.name)) { notify('Choose an image or SVG file.', true); return; }
  const blob = /\.svg$/i.test(file.name) ? new Blob([file], { type: 'image/svg+xml' }) : file;
  const url = URL.createObjectURL(blob);
  try {
    const decoded = new Image();
    decoded.src = url;
    await decoded.decode();
    const asset = uid();
    await putAsset(asset, blob);
    destination.settings.artwork = { asset, name: file.name, x: 0, y: 0, size: 78, rotate: 0, opacity: 100, part: surface };
    destination.modified = Date.now();
    if (destination === doc) {
      mode = 'edit';
      tab = 'artwork';
      commitEdit();
      renderControls();
      refreshWorkspaceModes();
    } else addVersion(destination, 'Artwork added', true);
    notify('Artwork placed on the surface');
  } catch { notify('This image could not be decoded.', true); }
  finally { URL.revokeObjectURL(url); }
}

function hsvToHex(h, s, v) {
  const hue = ((h % 360) + 360) % 360 / 60;
  const c = v * s;
  const x = c * (1 - Math.abs(hue % 2 - 1));
  const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(hue)];
  return `#${rgb.map((item) => Math.round((item + v - c) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function hexToHsv(hex) {
  const [r, g, b] = hex.match(/\w{2}/g).map((part) => parseInt(part, 16) / 255);
  const v = Math.max(r, g, b);
  const c = v - Math.min(r, g, b);
  let h = 0;
  if (c && v === r) h = 60 * ((g - b) / c);
  else if (c && v === g) h = 60 * ((b - r) / c + 2);
  else if (c) h = 60 * ((r - g) / c + 4);
  return { h: (h + 360) % 360, s: v ? c / v : 0, v };
}

function colorPicker(anchor, key) {
  const value = key === 'color' ? activeMaterial().color : current().background;
  colorTarget = { key, ...hexToHsv(value) };
  placePopup(anchor, `<div class="color-picker"><div class="section-heading"><h2>${key === 'color' ? 'Base color' : 'Backdrop color'}</h2></div><div class="color-wheel" role="group" aria-label="Hue and saturation wheel"><i></i></div><label class="picker-light">Value<input aria-label="Color value" type="range" min="0" max="100" value="${Math.round(colorTarget.v * 100)}" data-picker="value"></label><label class="hex-input">Hex<input aria-label="Hex color" maxlength="7" spellcheck="false" data-picker="hex" value="${value}"></label></div>`, 'picker-popup');
  updateColorWheel(value);
}

function updateColorWheel(hex = hsvToHex(colorTarget.h, colorTarget.s, colorTarget.v)) {
  const wheel = $('.color-wheel');
  const radians = (colorTarget.h - 90) * Math.PI / 180;
  wheel.style.setProperty('--pin-x', `${50 + Math.cos(radians) * colorTarget.s * 49}%`);
  wheel.style.setProperty('--pin-y', `${50 + Math.sin(radians) * colorTarget.s * 49}%`);
  wheel.style.setProperty('--pin-color', hex);
  wheel.style.setProperty('--darkness', 1 - colorTarget.v);
  $('[data-picker="hex"]').value = hex.toUpperCase();
}

function applyColor(commit) {
  const value = hsvToHex(colorTarget.h, colorTarget.s, colorTarget.v);
  if (colorTarget.key === 'color' && activeMaterial().material === 'original') selectMaterial('paper', false);
  change(colorTarget.key, value, commit);
  updateColorWheel(value);
  const row = $(`[data-action="color-${colorTarget.key}"]`);
  row?.querySelector('.mini-color').style.setProperty('--swatch', value);
  if (row) row.querySelector('.mono').textContent = value.toUpperCase();
  if (commit) renderControls();
}

function selectMaterial(id, render = true) {
  const value = materials.find((item) => item.id === id);
  const settings = { material: value.id, color: value.color, roughness: Math.round(value.roughness * 100), metalness: Math.round(value.metalness * 100) };
  if (doc.source) current().parts[part] = settings;
  else Object.assign(current(), settings);
  refreshStage();
  commitEdit();
  renderMaterials();
  renderMetadata();
  if (render) renderControls();
}

function rangeUpdate(input) {
  const key = input.dataset.control;
  const value = Number(input.value);
  const pct = (value - Number(input.min)) / (Number(input.max) - Number(input.min));
  input.style.setProperty('--fill', `${pct * 100}%`);
  const dial = input.closest('.dial-control');
  if (dial) {
    dial.style.setProperty('--turn', `${pct * 264}deg`);
    dial.style.setProperty('--needle', `${-132 + pct * 264}deg`);
    dial.querySelector('.dial-value').firstChild.textContent = value;
  } else {
    const output = input.closest('.slider-control').querySelector('output');
    output.textContent = `${value}${input.dataset.unit}`;
  }
  change(key, value);
}

let pointerControl;
document.addEventListener('pointerdown', (event) => {
  const wheel = event.target.closest('.color-wheel');
  const gauge = event.target.closest('.gauge');
  if (event.button !== 0 || !wheel && !gauge) return;
  event.preventDefault();
  const target = wheel || gauge;
  const rect = target.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const input = gauge?.querySelector('input');
  if (input) input.focus({ preventScroll: true });
  const centerDrag = gauge && Math.hypot(event.clientX - x, event.clientY - y) < rect.width * .28;
  pointerControl = { wheel, gauge, input, x, y, radius: rect.width / 2, centerDrag, startX: event.clientX, startY: event.clientY, value: Number(input?.value), id: event.pointerId };
  target.setPointerCapture(event.pointerId);
  movePointerControl(event);
});

function movePointerControl(event) {
  if (!pointerControl || event.pointerId !== pointerControl.id) return;
  const { wheel, x, y, radius, input, centerDrag, startX, startY, value } = pointerControl;
  const angle = Math.atan2(event.clientX - x, y - event.clientY) * 180 / Math.PI;
  if (wheel) {
    colorTarget.h = (angle + 360) % 360;
    colorTarget.s = Math.min(1, Math.hypot(event.clientX - x, event.clientY - y) / radius);
    applyColor(false);
  } else {
    const min = Number(input.min);
    const max = Number(input.max);
    const next = centerDrag ? value + ((event.clientX - startX) - (event.clientY - startY)) * (max - min) / 150 : min + (clamp(angle, -132, 132) + 132) / 264 * (max - min);
    input.value = Math.round(clamp(next, min, max));
    rangeUpdate(input);
  }
}

document.addEventListener('pointermove', movePointerControl);
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, (event) => {
  if (!pointerControl || event.pointerId !== pointerControl.id) return;
  if (pointerControl.wheel) applyColor(true);
  else commitEdit();
  pointerControl = null;
});

document.addEventListener('input', (event) => {
  const input = event.target;
  if (input.dataset.control) rangeUpdate(input);
  if (input.dataset.picker === 'value') { colorTarget.v = Number(input.value) / 100; applyColor(false); }
});

document.addEventListener('change', (event) => {
  const input = event.target;
  if (input.dataset.control) commitEdit();
  if (input.dataset.toggle) change(input.dataset.toggle, input.checked, true);
  if (input.dataset.select === 'part') {
    part = Number(input.value);
    stage?.selectPart(part);
    renderControls();
    renderMaterials();
    renderMetadata();
  }
  if (input.dataset.select === 'art.part') change('art.part', Number(input.value), true);
  if (input.dataset.picker === 'value') applyColor(true);
  if (input.dataset.picker === 'hex') {
    const value = input.value.startsWith('#') ? input.value : `#${input.value}`;
    if (/^#[0-9a-f]{6}$/i.test(value)) {
      Object.assign(colorTarget, hexToHsv(value));
      $('[data-picker="value"]').value = Math.round(colorTarget.v * 100);
      applyColor(true);
    } else updateColorWheel();
  }
});

for (const id of ['model-upload', 'art-upload']) {
  byId(id).addEventListener('change', (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (id === 'model-upload') importModel(file);
    else uploadArtwork(file);
  });
}

for (const element of [viewport, controls, byId('library')]) {
  element.addEventListener('dragover', (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    if (element === controls && !event.target.closest('.drop-zone')) return;
    event.preventDefault();
    element.classList.add('receiving-file');
  });
  element.addEventListener('dragleave', (event) => {
    if (!element.contains(event.relatedTarget)) element.classList.remove('receiving-file');
  });
  element.addEventListener('drop', (event) => {
    element.classList.remove('receiving-file');
    const [file] = event.dataTransfer.files;
    if (!file) return;
    event.preventDefault();
    if (/\.(blend|gltf|glb|obj)$/i.test(file.name)) importModel(file);
    else uploadArtwork(file);
  });
}

function copyMockup() {
  const copy = clone(doc);
  copy.id = uid();
  copy.name += ' copy';
  copy.modified = Date.now();
  copy.versions = [{ id: uid(), name: 'Duplicated mockup', date: Date.now(), settings: clone(copy.settings) }];
  library.docs.push(copy);
  openDoc(copy);
  notify('Mockup duplicated');
}

document.addEventListener('click', (event) => {
  const clicked = event.target.closest('[data-action]');
  if (!clicked) {
    if (!popup.contains(event.target)) popup.hidden = true;
    if (event.target === dialog) dialog.close();
    return;
  }
  const { action, id } = clicked.dataset;
  if (!popup.contains(clicked) && !['export-menu', 'doc-menu', 'color-color', 'color-background'].includes(action)) popup.hidden = true;
  if (action.startsWith('tab-')) {
    chooseTool(action.slice(4));
    return;
  }
  switch (action) {
    case 'library': showScreen('library'); break;
    case 'studio': showScreen('studio'); break;
    case 'inspect': mode = mode === 'inspect' ? 'edit' : 'inspect'; refreshWorkspaceModes(); break;
    case 'close-tool': chooseTool(null); break;
    case '2d': case '3d': view = action; stage?.setView(view); refreshWorkspaceModes(); break;
    case 'zoom-out': stage?.adjustZoom(0.9); break;
    case 'zoom-in': stage?.adjustZoom(1.11); break;
    case 'reset-view': stage?.reset(); break;
    case 'export-menu':
      if (!popup.hidden && popup.dataset.menu === action) { popup.hidden = true; break; }
      popup.dataset.menu = action;
      placePopup(clicked, menuItem('export-png', 'PNG image', 'image', 'Current viewport') + menuItem('export-glb', 'GLB model', 'box', 'Mesh and surface textures') + (hosted ? '' : menuItem('export-blend', 'Blender file', 'file', 'Native .blend scene')));
      break;
    case 'export-png': case 'export-glb': case 'export-blend': popup.hidden = true; exportFile(action.slice(7)); break;
    case 'doc-menu':
      if (!popup.hidden && popup.dataset.menu === action) { popup.hidden = true; break; }
      popup.dataset.menu = action;
      placePopup(clicked, menuItem('rename', 'Rename', 'file') + menuItem('duplicate', 'Duplicate', 'copy') + menuItem('delete', 'Delete', 'trash-2'), 'document-popup');
      break;
    case 'rename': renderDialog('rename', 'Rename mockup', `<form class="rename-form"><label for="rename-input">Mockup name</label><input id="rename-input" name="name" value="${text(doc.name)}" maxlength="70" required><button class="button primary" type="submit">Save name</button></form>`); byId('rename-input').select(); break;
    case 'duplicate': popup.hidden = true; copyMockup(); break;
    case 'delete': renderDialog('delete', 'Delete this mockup?', `<p class="dialog-copy">${text(doc.name)} and its saved versions will be removed from this library.</p><div class="dialog-actions"><button class="button" data-action="close-dialog">Cancel</button><button class="button primary" data-action="confirm-delete">Delete mockup</button></div>`); break;
    case 'confirm-delete': {
      dialog.close();
      clearTimeout(checkpointTimer);
      checkpointTimer = undefined;
      library.docs = library.docs.filter((item) => item !== doc);
      if (!library.docs.length) library.docs.push(newDoc('paper', 'A4 Paper', null, true));
      openDoc(library.docs[0]);
      showScreen('library');
      notify('Mockup deleted');
      break;
    }
    case 'history': flushCheckpoint(); renderHistory(); break;
    case 'restore': {
      const version = doc.versions.find((item) => item.id === id);
      if (!version) break;
      doc.settings = clone(version.settings);
      doc.modified = Date.now();
      addVersion(doc, `Restored ${version.name}`, false, true);
      renderControls(); renderMaterials(); refreshWorkspaceModes();
      notify('Version restored');
      break;
    }
    case 'close-dialog': dialog.close(); break;
    case 'import': byId('model-upload').click(); break;
    case 'generate': renderGenerate(); break;
    case 'create': {
      const next = newDoc(id);
      library.docs.push(next);
      dialog.close();
      openDoc(next);
      notify('Mockup added to your library');
      break;
    }
    case 'open-doc': openDoc(library.docs.find((item) => item.id === id)); break;
    case 'material': selectMaterial(clicked.dataset.material); break;
    case 'original-material': delete current().parts[part]; refreshStage(); commitEdit(); renderControls(); renderMaterials(); break;
    case 'color-color': case 'color-background': popup.dataset.menu = action; colorPicker(clicked, action.slice(6)); break;
    case 'backdrop': change('background', backdrops[Number(clicked.dataset.index)].color, true); renderControls(); break;
    case 'upload-art': byId('art-upload').click(); break;
    case 'remove-art': change('artwork', null, true); renderControls(); refreshWorkspaceModes(); break;
    case 'reset-art': Object.assign(current().artwork, { x: 0, y: 0, size: current().artwork.asset === 'sample' ? 100 : 78, rotate: 0, opacity: 100 }); refreshStage(); commitEdit(); renderControls(); break;
    case 'reset-shape': {
      const defaults = newDoc(doc.type).settings;
      for (const key of ['scale', 'curl', 'radius', 'stiffness', 'damping']) current()[key] = defaults[key];
      delete current().thickness;
      refreshStage(); commitEdit(); renderControls();
      break;
    }
  }
});

dialog.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = new FormData(event.target).get('name')?.trim();
  if (dialog.dataset.kind === 'rename' && name) {
    doc.name = name;
    doc.modified = Date.now();
    renderMetadata();
    queueSave();
    dialog.close();
  }
  if (dialog.dataset.kind === 'history') {
    clearTimeout(checkpointTimer);
    addVersion(doc, name || 'Saved version', false, true);
    notify('Version saved');
  }
});

window.addEventListener('resize', () => { popup.hidden = true; });
window.addEventListener('pagehide', () => {
  if (checkpointTimer) flushCheckpoint();
  if (writeTimer) persist();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !popup.hidden) popup.hidden = true;
  else if (event.key === 'Escape' && screen === 'studio' && mode === 'edit' && tab && !dialog.open) chooseTool(null);
  if (event.key === 'Enter' && event.target.dataset.picker === 'hex') event.target.blur();
});

async function start() {
  try { library = await readLibrary() || library; }
  catch { notify('Browser storage is unavailable.', true); }
  if (!library.docs.length) library.docs.push(newDoc('paper', 'A4 Paper', null, true));
  await Promise.allSettled([document.fonts.load('500 149px DM Sans'), document.fonts.load('500 16px IBM Plex Mono')]);
  try {
    stage = new Stage(viewport, {
      parts: (parts) => { partNames = parts; renderControls(); },
      zoom: (value) => { byId('zoom-level').textContent = `${value}%`; },
      error: (message) => notify(message, true),
      move: (x, y, done) => {
        if (done) { commitEdit(); renderControls(); return; }
        current().artwork.x = x;
        current().artwork.y = y;
        refreshStage();
        for (const [axis, value] of [['x', x], ['y', y]]) {
          const range = $(`[data-control="art.${axis}"]`);
          if (range) { range.value = value; range.style.setProperty('--fill', `${(value + 100) / 2}%`); }
          const readout = $(`[data-readout="art.${axis}"]`);
          if (readout) readout.textContent = `${value}%`;
        }
      },
    });
  } catch (error) { notify(error.message, true); }
  await openDoc(library.docs.find((item) => item.id === library.active) || library.docs[0]);
}

start();

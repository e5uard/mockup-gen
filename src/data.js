export const materials = [
  { id: 'paper', name: 'Paper', color: '#f0e9da', roughness: 0.88, metalness: 0, bump: 0.009 },
  { id: 'clay', name: 'Clay', color: '#af745b', roughness: 0.72, metalness: 0, bump: 0.016 },
  { id: 'aluminum', name: 'Aluminum', color: '#b8bec5', roughness: 0.28, metalness: 0.93, bump: 0.003 },
  { id: 'glass', name: 'Glass', color: '#b2cfe7', roughness: 0.12, metalness: 0, bump: 0, transmission: 0.88 },
  { id: 'amber', name: 'Amber', color: '#dc8c25', roughness: 0.19, metalness: 0, bump: 0, transmission: 0.55 },
  { id: 'concrete', name: 'Concrete', color: '#a7a397', roughness: 0.92, metalness: 0, bump: 0.038 },
  { id: 'moss', name: 'Moss', color: '#546a38', roughness: 0.98, metalness: 0, bump: 0.045 },
  { id: 'ceramic', name: 'Ceramic', color: '#d99b9e', roughness: 0.24, metalness: 0, bump: 0.002, coat: 0.72 },
];

export const templates = {
  paper: { name: 'A4 Paper', size: '210 × 297 mm', width: 210, height: 297, kind: 'sheet', depth: 0.24 },
  card: { name: 'Postcard', size: '105 × 148 mm', width: 105, height: 148, kind: 'sheet', depth: 0.65 },
  carton: { name: 'Carton', size: '78 × 110 × 40 mm', width: 78, height: 110, kind: 'box', depth: 40 },
  cylinder: { name: 'Cylinder', size: 'Ø 72 × 120 mm', width: 72, height: 120, kind: 'cylinder', depth: 72 },
};

export const backdrops = [
  { name: 'Chalk', color: '#dedad0' }, { name: 'Graphite', color: '#333337' }, { name: 'Sand', color: '#c4ae96' },
  { name: 'Fog', color: '#a4b0bf' }, { name: 'Olive', color: '#82846e' },
];

export const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const clone = (value) => structuredClone(value);

export function newDoc(type = 'paper', name = templates[type]?.name || 'Imported model', source = null, sample = false) {
  const settings = {
    scale: 100, curl: type === 'paper' ? 38 : type === 'card' ? 10 : 0,
    radius: type === 'paper' ? 2 : 0, stiffness: 65, damping: 42,
    material: source ? 'original' : 'paper', color: materials[0].color, roughness: 88, metalness: 0,
    background: backdrops[0].color, light: 76, shadows: true,
    artwork: sample ? { asset: 'sample', name: 'Forms of Matter', x: 0, y: 0, size: 100, rotate: 0, opacity: 100, part: 0 } : null,
    parts: {},
  };
  return { id: uid(), type, name, source, settings, versions: [{ id: uid(), name: 'Initial version', date: Date.now(), settings: clone(settings) }], modified: Date.now() };
}

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('formroom-studio', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('workspace');
    request.result.createObjectStore('assets');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function access(store, mode, action) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = action(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const readLibrary = () => access('workspace', 'readonly', (store) => store.get('library'));
export const writeLibrary = (state) => access('workspace', 'readwrite', (store) => store.put(state, 'library'));
export const putAsset = (id, value) => access('assets', 'readwrite', (store) => store.put(value, id));
export const getAsset = (id) => access('assets', 'readonly', (store) => store.get(id));

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const utils = require('../app-utils.js');

class Element {
  constructor(tagName = 'div', id = '') {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.value = '';
    this.files = [];
    this.children = [];
    this.attributes = {};
    this.style = {};
    this.disabled = false;
    this.className = '';
    this.listeners = {};
    this.width = 0;
    this.height = 0;
    this.classList = {
      add: name => { this.className = [this.className, name].filter(Boolean).join(' '); },
      remove: name => { this.className = this.className.split(/\s+/).filter(item => item !== name).join(' '); },
      contains: name => this.className.split(/\s+/).includes(name)
    };
    this._textContent = '';
  }

  set textContent(value) {
    this._textContent = String(value);
    this.children = [];
  }

  get textContent() {
    return this._textContent + this.children.map(child => child.textContent).join('');
  }

  append(...elements) {
    this.children.push(...elements);
  }

  replaceChildren(...elements) {
    this._textContent = '';
    this.children = elements;
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name === 'src') this.src = '';
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getContext() {
    return { drawImage: (...args) => { this.lastDraw = args; } };
  }

  toBlob(callback, mimeType, quality) {
    this.onBlob?.(mimeType, quality);
    callback({ size: 512 * 1024, type: mimeType });
  }
}

function createApp() {
  const html = fs.readFileSync('index.html', 'utf8');
  const inlineScript = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .map(([, source]) => source)
    .find(source => source.trim());
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id);
  const elements = new Map(ids.map(id => [id, new Element('div', id)]));
  const operations = [];
  const imageStats = {};
  const storageUploads = [];
  const activeRequests = [
    { id: 'public-request', buyer_id: 'seller-1', title: 'Used road bike', description: 'Medium frame', category: 'Vehicles', budget: 200, currency: 'USD', condition: 'Used', city: 'Oslo', country: 'Norway', image_url: null, status: 'active' }
  ];
  const buyerRequests = [
    { id: 'my-request', buyer_id: 'buyer-1', title: 'Desk lamp', description: '', category: 'Home', budget: null, currency: 'USD', condition: null, city: null, country: null, image_url: null, status: 'active' }
  ];
  const receivedOffers = [
    { id: 'received-1', request_id: 'my-request', sender_id: 'seller-2', buyer_id: 'buyer-1', amount: 25, message: 'Available now', status: 'pending' }
  ];
  const sentOffers = [];

  class Query {
    constructor(table) {
      this.table = table;
      this.filters = [];
      this.operation = 'select';
      this.payload = null;
    }

    select(fields) {
      if (this.operation === 'select') {
        operations.push({ table: this.table, operation: 'select', fields, filters: this.filters });
      }
      return this;
    }
    eq(field, value) { this.filters.push(['eq', field, value]); return this; }
    in(field, value) { this.filters.push(['in', field, value]); return this; }
    or(value) { this.filters.push(['or', value]); return this; }
    gt() { return this; }
    order() { return this; }
    limit() { return this; }
    maybeSingle() { return this; }
    update(payload) { this.operation = 'update'; this.payload = payload; return this; }
    insert(payload) { this.operation = 'insert'; this.payload = payload; return this; }

    result() {
      const error = client.errors.get(this.table + ':' + this.operation);
      if (error) return { data: null, error };
      if (this.operation !== 'select') {
        operations.push({ table: this.table, operation: this.operation, payload: this.payload, filters: this.filters });
        return { data: null, error: null };
      }
      if (this.table === 'buyer_requests') {
        return {
          data: this.filters.some(filter => filter[1] === 'status') ? activeRequests : buyerRequests,
          error: null
        };
      }
      if (this.table === 'request_offers') {
        return {
          data: this.filters.some(filter => filter[0] === 'in') ? receivedOffers : sentOffers,
          error: null
        };
      }
      if (this.table === 'profiles') return { data: null, error: null };
      return { data: [], error: null };
    }

    then(resolve, reject) {
      const thrownError = client.rejections.get(this.table + ':' + this.operation);
      if (thrownError) return Promise.reject(thrownError).then(resolve, reject);
      return Promise.resolve(this.result()).then(resolve, reject);
    }
  }

  const client = {
    errors: new Map(),
    rejections: new Map(),
    from: table => new Query(table),
    rpc: async () => ({ data: null, error: null }),
    functions: { invoke: async () => ({ data: { verified: true }, error: null }) },
    storage: {
      from: bucket => ({
        upload: async (path, blob, options) => {
          storageUploads.push({ bucket, path, blob, options });
          return { error: null };
        },
        getPublicUrl: path => ({ data: { publicUrl: 'https://storage.example/' + path } }),
        remove: async () => ({ error: null })
      })
    },
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signOut: async () => ({ error: null })
    }
  };
  const document = {
    getElementById: id => elements.get(id) || null,
    createElement: tagName => {
      const element = new Element(tagName);
      if (tagName === 'canvas') {
        element.onBlob = (mimeType, quality) => {
          imageStats.mimeType = mimeType;
          imageStats.quality = quality;
          imageStats.width = element.width;
          imageStats.height = element.height;
        };
      }
      return element;
    },
    querySelectorAll: selector => selector === '.tab'
      ? [...elements.values()].filter(element => element.id.startsWith('tab-'))
      : [],
    hidden: false
  };
  const context = {
    window: {
      ZENVORA_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'public-key' },
      ZENVORA_UTILS: utils,
      supabase: { createClient: () => client }
    },
    document,
    localStorage: { getItem: () => null, setItem() {} },
    URLSearchParams,
    location: { search: '', origin: 'https://example.test', pathname: '/' },
    navigator: {},
    console,
    URL: {
      createObjectURL: () => 'blob:test-image',
      revokeObjectURL() {}
    },
    Image: class {
      constructor() {
        this.width = 4000;
        this.height = 2000;
      }

      set src(value) {
        this._src = value;
        queueMicrotask(() => this.onload());
      }
    },
    crypto: require('node:crypto').webcrypto,
    setInterval: () => 1,
    clearInterval() {},
    confirm: () => true,
    prompt: () => null
  };
  vm.runInNewContext(inlineScript, context, { filename: 'index.html' });
  return {
    context,
    elements,
    operations,
    activeRequests,
    buyerRequests,
    receivedOffers,
    imageStats,
    storageUploads,
    client
  };
}

function findByText(element, text) {
  if (element.textContent === text) return element;
  for (const child of element.children) {
    const found = findByText(child, text);
    if (found) return found;
  }
  return null;
}

function findByTag(element, tagName) {
  if (element.tagName === tagName) return element;
  for (const child of element.children) {
    const found = findByTag(child, tagName);
    if (found) return found;
  }
  return null;
}

test('buyer request creation inserts the entered fields into the existing table', async () => {
  const app = createApp();
  await app.context.loadDashboard({ id: 'buyer-1', email: 'buyer@example.test', user_metadata: {} });
  app.elements.get('requestTitle').value = 'Desk lamp';
  app.elements.get('requestDescription').value = 'Warm light';
  app.elements.get('requestCategory').value = 'Home';
  app.elements.get('requestBudget').value = '35';
  app.elements.get('requestCurrency').value = 'SAR';
  app.elements.get('requestCity').value = 'Oslo';
  app.elements.get('requestCountry').value = 'Norway';

  await app.context.createBuyerRequest();

  const insert = app.operations.find(operation =>
    operation.table === 'buyer_requests' && operation.operation === 'insert'
  );
  assert.deepEqual(JSON.parse(JSON.stringify(insert.payload)), {
    buyer_id: 'buyer-1',
    title: 'Desk lamp',
    description: 'Warm light',
    category: 'Home',
    budget: 35,
    currency: 'SAR',
    condition: null,
    country: 'Norway',
    city: 'Oslo',
    image_url: null,
    status: 'active'
  });
  const requestSelects = app.operations.filter(operation =>
    operation.table === 'buyer_requests' && operation.operation === 'select'
  );
  assert.ok(requestSelects.every(operation => operation.fields.includes('image_url')));
  assert.ok(requestSelects.every(operation => !operation.fields.includes('photo_url')));
});

test('sellers can submit an offer and buyers can accept a pending request offer', async () => {
  const app = createApp();
  await app.context.loadDashboard({ id: 'buyer-1', email: 'buyer@example.test', user_metadata: {} });
  await app.context.loadRequests();

  const activeCard = app.elements.get('activeRequests').children[0];
  assert.ok(activeCard, app.elements.get('activeRequests').textContent);
  const offerAmount = findByTag(activeCard, 'INPUT');
  const offerMessage = findByTag(activeCard, 'TEXTAREA');
  const sendButton = findByText(activeCard, 'Send offer');
  offerAmount.value = '175';
  offerMessage.value = 'Can deliver this week';
  await sendButton.onclick();

  const sentOffer = app.operations.find(operation =>
    operation.table === 'request_offers' && operation.operation === 'insert'
  );
  assert.deepEqual(JSON.parse(JSON.stringify(sentOffer.payload)), {
    request_id: 'public-request',
    sender_id: 'buyer-1',
    buyer_id: 'seller-1',
    amount: 175,
    message: 'Can deliver this week',
    status: 'pending'
  });
  const offerSelects = app.operations.filter(operation =>
    operation.table === 'request_offers' && operation.operation === 'select'
  );
  assert.ok(offerSelects.every(operation =>
    operation.fields.includes('sender_id') &&
    operation.fields.includes('buyer_id') &&
    !operation.fields.includes('seller_id')
  ));
  assert.ok(offerSelects.some(operation =>
    operation.filters.some(filter => filter[1] === 'sender_id' && filter[2] === 'buyer-1')
  ));

  const acceptButton = findByText(app.elements.get('myRequests'), 'Accepted');
  assert.ok(acceptButton);
  await acceptButton.onclick();
  const update = app.operations.find(operation =>
    operation.table === 'request_offers' &&
    operation.operation === 'update' &&
    operation.payload.status === 'accepted'
  );
  assert.equal(update.filters.some(filter => filter[1] === 'id' && filter[2] === 'received-1'), true);
  assert.equal(update.filters.some(filter => filter[1] === 'buyer_id' && filter[2] === 'buyer-1'), true);
});

test('request and offer actions report Supabase errors and recover from rejected calls', async () => {
  const app = createApp();
  await app.context.loadDashboard({ id: 'buyer-1', email: 'buyer@example.test', user_metadata: {} });
  await app.context.loadRequests();
  const publicCard = app.elements.get('activeRequests').children[0];
  const sendButton = findByText(publicCard, 'Send offer');
  findByTag(publicCard, 'INPUT').value = '50';

  app.client.errors.set('request_offers:insert', { message: 'Offer insert denied' });
  await sendButton.onclick();
  assert.equal(app.elements.get('status').textContent, 'Offer insert denied');
  assert.equal(sendButton.disabled, false);

  app.client.errors.clear();
  const acceptButton = findByText(app.elements.get('myRequests'), 'Accepted');
  app.client.errors.set('request_offers:update', { message: 'Offer update denied' });
  await acceptButton.onclick();
  assert.equal(app.elements.get('status').textContent, 'Offer update denied');

  const closeButton = findByText(app.elements.get('myRequests'), 'Close request');
  app.client.errors.set('buyer_requests:update', { message: 'Request close denied' });
  await closeButton.onclick();
  assert.equal(app.elements.get('status').textContent, 'Request close denied');

  app.client.errors.clear();
  app.client.rejections.set('request_offers:insert', new Error('Supabase connection lost'));
  await sendButton.onclick();
  assert.equal(app.elements.get('status').textContent, 'Supabase connection lost');
  assert.equal(sendButton.disabled, false);

  app.client.rejections.clear();
  app.client.rejections.set('buyer_requests:select', new Error('Request query failed'));
  await app.context.loadRequests();
  assert.match(app.elements.get('activeRequests').textContent, /Request query failed/);
  assert.match(app.elements.get('myRequests').textContent, /Request query failed/);

  app.client.rejections.clear();
  app.client.errors.set('buyer_requests:insert', { message: 'Request insert denied' });
  app.elements.get('requestTitle').value = 'Desk lamp';
  app.elements.get('requestCategory').value = 'Home';
  app.elements.get('requestBudget').value = '';
  await app.context.createBuyerRequest();
  assert.equal(app.elements.get('status').textContent, 'Request insert denied');
});

test('photos are resized to WebP and uploaded to the existing market-images bucket', async () => {
  const app = createApp();
  await app.context.loadDashboard({ id: 'seller-1', email: 'seller@example.test', user_metadata: {} });

  const image = await app.context.compressImage({ type: 'image/jpeg', size: 1024 });
  assert.deepEqual(JSON.parse(JSON.stringify(app.imageStats)), {
    mimeType: 'image/webp',
    quality: 0.82,
    width: 1600,
    height: 800
  });
  const uploaded = await app.context.uploadPhoto(image);
  assert.equal(app.storageUploads[0].bucket, 'market-images');
  assert.equal(app.storageUploads[0].options.contentType, 'image/webp');
  assert.match(app.storageUploads[0].path, /^seller-1\/.+\.webp$/);
  assert.match(uploaded.url, /^https:\/\/storage\.example\//);
});

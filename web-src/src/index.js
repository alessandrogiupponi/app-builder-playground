// import Runtime, { init } from '@adobe/exc-app'
import actions from './config.json'
import actionWebInvoke from './utils.js'

let state = {}

console.log('Index script loaded (Mixed Version)');

// Application Bootstrap
async function initApp() {
  console.log('initApp called');

  // Check if running in standalone mode (not in iframe)
  const isStandalone = window.self === window.top;

  if (isStandalone) {
    console.log('Standalone mode detected (not in iframe). Skipping Adobe Experience Cloud Shell runtime.');
    // Initialize app logic directly
    initSearchForm();
    attachClickListener();
    return;
  }

  // Running in iframe, try to initialize Adobe Experience Cloud Runtime
  console.log('Iframe detected, attempting to initialize Adobe SDK...');
  try {
    // Dynamic import to avoid strict dependency
    const { default: Runtime, init } = await import('@adobe/exc-app');

    init(() => {
      console.log('initRuntime called');
      const runtime = Runtime();

      runtime.solution = {
        icon: 'AdobeExperienceCloud',
        title: 'Inventory Manager'
      };
      runtime.title = 'Inventory Manager';

      runtime.on('ready', ({ imsOrg, imsToken, imsProfile, locale }) => {
        runtime.done();
        state = { imsOrg, imsToken, imsProfile, locale };
        console.log('exc-app:ready');
        initSearchForm();
      });
    });

  } catch (e) {
    console.log('Runtime initialization failed', e);
    // Fallback to standalone mode
    initSearchForm();
  }

  // Attach listeners immediately
  attachClickListener();
}


// Robust Event Listener Attachment
function attachClickListener(attempts = 0) {
  const addBtn = document.getElementById('addBtn')
  if (addBtn) {
    console.log('addBtn found, attaching listener');
    addBtn.removeEventListener('click', addItem);
    addBtn.addEventListener('click', addItem);
    addBtn.addEventListener('click', () => console.log('DEBUG: Add button clicked'));
  } else {
    console.error('addBtn not found during init, attempt:', attempts);
    if (attempts < 5) {
      setTimeout(() => attachClickListener(attempts + 1), 500);
    }
  }
}

function initSearchForm() {
  const brandSelect = document.getElementById('searchBrand');
  const yearSelect = document.getElementById('searchYear');
  const modelSelect = document.getElementById('searchModel');
  const searchBtn = document.getElementById('searchBtn');

  if (!brandSelect || !yearSelect || !modelSelect || !searchBtn) {
    console.warn('Search elements not found');
    return;
  }

  // Populate Brands on load
  populateDropdown('searchBrand', 'brand', {});

  brandSelect.addEventListener('change', async (e) => {
    const brand = e.target.value;
    yearSelect.innerHTML = '<option value="">Select Year</option>';
    modelSelect.innerHTML = '<option value="">Select Model</option>';
    yearSelect.disabled = true;
    modelSelect.disabled = true;

    if (brand) {
      yearSelect.disabled = false;
      await populateDropdown('searchYear', 'availableYears', { brand });
    }
  });

  yearSelect.addEventListener('change', async (e) => {
    const brand = brandSelect.value;
    const year = parseInt(e.target.value);
    modelSelect.innerHTML = '<option value="">Select Model</option>';
    modelSelect.disabled = true;

    if (year) {
      modelSelect.disabled = false;
      // Note: availableYears is an array, MongoDB handles array matching nicely
      await populateDropdown('searchModel', 'model', { brand, availableYears: year });
    }
  });

  searchBtn.addEventListener('click', () => {
    const brand = brandSelect.value;
    const year = parseInt(yearSelect.value);
    const model = modelSelect.value;

    const query = {};
    if (brand) query.brand = brand;
    if (year) query.availableYears = year;
    if (model) query.model = model;

    console.log('Searching with query:', query);
    loadInventory(query);
  });
}

async function populateDropdown(elementId, field, query) {
  const select = document.getElementById(elementId);
  if (!select) return;

  try {
    const actionName = Object.keys(actions).find(k => k.includes('inventory')) || 'inventory';
    const values = await invokeAction(actionName, {
      operation: 'distinct',
      field: field,
      query: query
    });

    if (Array.isArray(values)) {
      values.sort().forEach(val => {
        const option = document.createElement('option');
        option.value = val;
        option.textContent = val;
        select.appendChild(option);
      });
    }
  } catch (e) {
    console.error(`Error populating ${field}:`, e);
  }
}



// Logic from Inventory.js
async function invokeAction(actionName, params = {}) {
  const headers = {}

  // Use user token if available (when running in Experience Cloud Shell)
  if (state.imsToken) {
    headers.authorization = `Bearer ${state.imsToken}`
    console.log('Using user IMS token');
  } else {
    console.log('No user token - backend will use service token');
  }
  if (state.imsOrg) {
    headers['x-gw-ims-org-id'] = state.imsOrg
  }

  // Fallback to locally defined actions for development/fallback
  let actionUrl = actions[actionName];

  // Try to find the action in the config, handling potential naming variations
  if (!actionUrl) {
    const actionEntry = Object.entries(actions).find(([name]) => name === actionName)
    if (actionEntry) actionUrl = actionEntry[1];
  }

  if (!actionUrl) {
    console.error(`Action ${actionName} not found in config`)
    return
  }

  return await actionWebInvoke(actionUrl, headers, params)
}


async function loadInventory(query = {}) {
  const listContainer = document.getElementById('inventoryList')
  if (!listContainer) return; // Guard

  listContainer.innerHTML = '<div class="empty-state">Loading inventory...</div>'

  try {
    const actionName = Object.keys(actions).find(k => k.includes('inventory')) || 'inventory'
    const response = await invokeAction(actionName, { operation: 'read', query })

    if (response) {
      console.log('Load response', response)
      const items = Array.isArray(response) ? response : (response.resources || [])
      renderList(items)
    }
  } catch (e) {
    console.error('Error loading inventory', e)
    listContainer.innerHTML = `<div class="status-msg error">Error: ${e.message}</div>`
  }
}

async function addItem() {
  const model = document.getElementById('model').value
  const brand = document.getElementById('brand').value
  const yearsStr = document.getElementById('availableYears').value

  if (!model || !brand || !yearsStr) {
    alert('Please fill all fields')
    return
  }

  const availableYears = yearsStr.split(',').map(y => parseInt(y.trim())).filter(n => !isNaN(n))

  const payload = { model, brand, availableYears }

  const statusDiv = document.getElementById('status')
  statusDiv.textContent = 'Adding...'
  statusDiv.className = 'status-msg'

  try {
    const actionName = Object.keys(actions).find(k => k.includes('inventory')) || 'inventory'
    const response = await invokeAction(actionName, {
      operation: 'create',
      payload: payload
    })

    console.log('Add response', response)
    statusDiv.textContent = 'Item added successfully!'
    statusDiv.className = 'status-msg success'

    document.getElementById('model').value = ''
    document.getElementById('brand').value = ''
    document.getElementById('availableYears').value = ''

    loadInventory()

    setTimeout(() => {
      statusDiv.className = 'status-msg'
      statusDiv.textContent = ''
    }, 3000)

  } catch (e) {
    console.error('Error adding item', e)
    statusDiv.textContent = `Error: ${e.message}`
    statusDiv.className = 'status-msg error'
  }
}

function renderList(items) {
  const listContainer = document.getElementById('inventoryList')
  listContainer.innerHTML = ''

  if (!items || items.length === 0) {
    listContainer.innerHTML = '<div class="empty-state">No items found. Add one above!</div>'
    return
  }

  items.forEach(item => {
    const card = document.createElement('div')
    card.className = 'item-card'
    const years = (item.availableYears || []).map(y => `<span class="year-tag">${y}</span>`).join('')

    card.innerHTML = `
            <div class="item-header">
                <h3 class="item-title">${item.model || 'Unknown Model'}</h3>
                <span class="item-brand">${item.brand || 'No Brand'}</span>
            </div>
            <div class="item-details">${years}</div>
            <div style="margin-top: auto; padding-top: 1rem; border-top: 1px solid var(--color-border); text-align: right;">
                <button class="btn btn-danger" onclick="deleteItem('${item.id}')">Delete Item</button>
            </div>
        `
    listContainer.appendChild(card)
  })
}

window.deleteItem = async (id) => {
  if (!confirm('Are you sure?')) return;
  try {
    const actionName = Object.keys(actions).find(k => k.includes('inventory')) || 'inventory'
    await invokeAction(actionName, { operation: 'delete', id: id })
    loadInventory()
  } catch (e) {
    alert('Error deleting: ' + e.message)
  }
}

// Main entry point execution
if (document.readyState === 'interactive' || document.readyState === 'complete') {
  initApp()
} else {
  document.addEventListener('DOMContentLoaded', initApp)
}

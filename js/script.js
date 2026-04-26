import { initializeApp } from "firebase/app";
import { getFirestore, collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy, setDoc } from "firebase/firestore";
import { firebaseConfig } from "./firebase-config.js";

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

document.addEventListener('DOMContentLoaded', () => {
    const navButtons = document.querySelectorAll('.nav-btn');
    const viewSections = document.querySelectorAll('.view-section');

    // --- STATE MANAGEMENT ---
    let exchangeRates = { USD: 18.50, EUR: 20.10, MXN: 1 };
    let globalCurrency = 'MXN';
    let globalCostPH = 0;
    let globalFinalPH = 0;


    let dictionaries = {
        roles: ['Diseñador Senior', 'Diseñador Jr', 'Desarrollador Web', 'Project Manager', 'Ilustrador', 'Vendedor', 'Contador Externo'],
        access: ['Operador', 'Editor', 'Administrador'],
        projectTypes: ['Branding', 'Diseño Web', 'Flyer Digital', 'Reel'],
        expenseCategories: ['Nómina y Colaboradores', 'Software y Suscripciones', 'Instalaciones', 'Equipo y Mantenimiento'],
        serviceTypes: ['Diseño', 'Investigación', 'Conceptualización'],
        deliverableTypes: ['Arte visual', 'Recurso Gráfico', 'Presentación', 'Sesión', 'Ninguno'],
        packageTypes: ['Paquete', 'Membresía', 'Plan']
    };


    // --- STATE MANAGEMENT (FIRESTORE SYNC) ---
    let workers = [];
    let clients = [];
    let brands = [];
    let currentUser = { access: 'Administrador' }; // Default to allow initial render


    let services = [];
    let packages = [];
    let expenses = { software: [], hardware: [], facilities: [], marketing: [], providers: [] };
    let invoices = [];
    let offers = [];



    // --- UTILS ---
    function convertToGlobal(amount, fromCurrency) {
        if (fromCurrency === globalCurrency) return amount;
        const inMXN = amount * (exchangeRates[fromCurrency] || 1);
        const inGlobal = inMXN / (exchangeRates[globalCurrency] || 1);
        return inGlobal;
    }

    function getCurrencySymbol(curr) {
        if (curr === 'EUR') return '€';
        return '$';
    }

    // --- NAVIGATION ---
    navButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            navButtons.forEach(b => b.classList.remove('active'));
            viewSections.forEach(v => v.classList.remove('active'));
            const targetId = btn.getAttribute('data-target');
            if (!targetId) return;
            btn.classList.add('active');
            const targetSection = document.getElementById(targetId);
            if (targetSection) targetSection.classList.add('active');
        });
    });

    // View Toggles
    const viewToggles = document.querySelectorAll('.icon-toggle');
    viewToggles.forEach(toggle => {
        toggle.addEventListener('click', () => {
            viewToggles.forEach(t => t.classList.remove('active'));
            toggle.classList.add('active');
        });
    });

    // Sub-Navigation (Finances)
    const subnavBtns = document.querySelectorAll('.subnav-btn');
    subnavBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const nav = btn.closest('.subnav');
            nav.querySelectorAll('.subnav-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            const contentArea = btn.closest('.finances-layout').querySelector('.finances-content');
            contentArea.querySelectorAll('.sub-view').forEach(v => v.classList.remove('active'));

            const targetId = btn.getAttribute('data-sub');
            const targetView = document.getElementById(targetId);
            if (targetView) targetView.classList.add('active');
        });
    });

    // Expenses Tabs Logic
    const tabBtns = document.querySelectorAll('.tab-btn');
    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const header = btn.closest('.tabs-header');
            header.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const body = header.nextElementSibling;
            body.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            const targetId = btn.getAttribute('data-tab');
            const targetContent = document.getElementById(targetId);
            if (targetContent) targetContent.classList.add('active');
        });
    });

    // --- RENDERING FUNCTIONS ---
    function renderWorkers() {
        const tableBody = document.querySelector('#workers tbody');
        if (!tableBody) return;
        tableBody.innerHTML = '';
        workers.forEach(worker => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>
                    <div class="worker-name">
                        <div class="avatar small">${worker.avatar}</div>
                        <div>
                            ${worker.name}
                            <div class="worker-rating">
                                <div class="star-rating">${getStars(worker.rating)}</div>
                                <span class="score-badge">${worker.rating.toFixed(1)}</span>
                            </div>
                        </div>
                    </div>
                </td>
                <td>${worker.role} ${worker.role === 'Vendedor' ? `(${worker.commission}%)` : ''}<br><small>${worker.contract === 'nomina' ? 'Nómina' : 'Por Proyecto'}</small></td>
                <td>${worker.email}</td>
                <td><span class="status ${worker.status === 'Activo' ? 'active' : 'inactive'}">${worker.status}</span></td>
                <td>
                    <button class="action-btn edit-worker" data-id="${worker.id}"><i class="fa-solid fa-pen"></i></button>
                    <button class="action-btn danger delete-worker" data-id="${worker.id}"><i class="fa-solid fa-trash"></i></button>
                </td>
            `;
            tableBody.appendChild(tr);
        });
        updateWorkerDropdowns();
        renderAllExpenses();
    }

    function renderAllExpenses() {
        // Honorarios
        const feesList = document.getElementById('fees-list');
        if (feesList) {
            feesList.innerHTML = '';
            workers.forEach(worker => {
                if (worker.contract === 'nomina') {
                    let monthlyInWorkerCurrency = 0;
                    const sal = parseFloat(worker.salary || 0);
                    if (worker.frequency === 'semanal') monthlyInWorkerCurrency = sal * 4;
                    else if (worker.frequency === 'quincenal') monthlyInWorkerCurrency = sal * 2;
                    else monthlyInWorkerCurrency = sal;

                    const convertedMonthly = convertToGlobal(monthlyInWorkerCurrency, worker.currency || 'MXN');
                    const li = document.createElement('li');
                    li.innerHTML = `
                        <span>${worker.role} (${worker.name}) <small>[${worker.salary} ${worker.currency || 'MXN'}]</small></span> 
                        <h4>${getCurrencySymbol(globalCurrency)}${convertedMonthly.toFixed(2)} ${globalCurrency}</h4>
                    `;
                    feesList.appendChild(li);
                }
            });
        }

        // Generic Categories
        ['software', 'hardware', 'facilities', 'marketing', 'providers'].forEach(cat => {
            const list = document.getElementById(`${cat}-list`);
            if (!list) return;
            list.innerHTML = '';
            if (expenses[cat].length === 0) {
                list.innerHTML = `<li style="justify-content: center; opacity: 0.5;">No hay registros en esta categoría</li>`;
                return;
            }
            expenses[cat].forEach(exp => {
                const converted = convertToGlobal(exp.amount, exp.currency);
                const li = document.createElement('li');
                li.innerHTML = `
                    <div style="display:flex; flex-direction:column;">
                        <strong>${exp.name}</strong>
                        <small style="opacity:0.6;">${exp.amount} ${exp.currency}</small>
                    </div>
                    <div style="display:flex; align-items:center; gap:15px;">
                        <h4>${getCurrencySymbol(globalCurrency)}${converted.toFixed(2)} ${globalCurrency}</h4>
                        <div class="item-actions">
                            <button class="action-btn edit-expense" data-cat="${cat}" data-id="${exp.id}"><i class="fa-solid fa-pen"></i></button>
                            <button class="action-btn danger delete-expense" data-cat="${cat}" data-id="${exp.id}"><i class="fa-solid fa-trash"></i></button>
                        </div>
                    </div>
                `;
                list.appendChild(li);
            });
        });
        if (typeof recalculateGlobalPricing === 'function') recalculateGlobalPricing();
    }

    function renderClients() {
        const grid = document.querySelector('.clients-grid:not(#brands-grid)');
        if (!grid) return;
        grid.innerHTML = '';
        clients.forEach(client => {
            const bHtml = client.brands.map(b => `<span class="brand-badge">${b}</span>`).join('');
            grid.innerHTML += `
                <div class="client-card glass-panel">
                    <div class="client-header">
                        <div class="client-avatar">${client.avatar}</div>
                        <div class="client-title">
                            <h3>${client.name}</h3>
                            <p>${client.email}</p>
                        </div>
                        <div class="client-actions">
                            <button class="edit-client" data-id="${client.id}"><i class="fa-solid fa-pen"></i></button>
                            <button class="danger delete-client" data-id="${client.id}"><i class="fa-solid fa-trash"></i></button>
                        </div>
                    </div>
                    <div class="client-brands">
                        <h4>Marcas Asignadas</h4>
                        <div class="brands-list">
                            ${bHtml || '<small>Sin marcas</small>'}
                        </div>
                    </div>
                </div>
            `;
        });
        updateClientDropdowns();
    }

    function renderInvoices() {
        const list = document.getElementById('main-invoices-list');
        if (!list) return;
        list.innerHTML = '';
        invoices.sort((a, b) => new Date(b.date) - new Date(a.date)).forEach(inv => {
            const client = clients.find(c => c.id == inv.clientId);
            const li = document.createElement('li');
            li.innerHTML = `
                <div style="display:flex; flex-direction:column;">
                    <strong>INV-${inv.id.toString().padStart(3, '0')}</strong>
                    <small style="opacity:0.6;">${inv.date}</small>
                </div>
                <div style="flex:1; margin: 0 20px;">
                    <p style="margin:0;">${client ? client.name : 'Cliente Desconocido'}</p>
                    <small style="font-size:10px; opacity:0.5;">${inv.concept}</small>
                </div>
                <div style="display:flex; align-items:center; gap:15px;">
                    <span class="status ${inv.status}">${inv.status === 'paid' ? 'Pagado' : 'Pendiente'}</span>
                    <h4 style="margin:0;">${getCurrencySymbol(globalCurrency)}${inv.amount.toFixed(2)}</h4>
                    <div class="item-actions">
                        <button class="action-btn edit-invoice" data-id="${inv.id}"><i class="fa-solid fa-pen"></i></button>
                    </div>
                </div>
            `;
            list.appendChild(li);
        });
    }

    function renderBrands() {
        const grid = document.getElementById('brands-grid');
        if (!grid) return;
        grid.innerHTML = '';
        brands.forEach(brand => {
            const owner = clients.find(c => c.id == brand.ownerId);
            const ownerName = owner ? owner.name : 'Sin Asignar';
            grid.innerHTML += `
                <div class="client-card glass-panel">
                    <div class="client-header">
                        <div class="client-avatar" style="background: rgba(140,255,25,0.2); color: var(--primary-green);">${brand.initials}</div>
                        <div class="client-title">
                            <h3>${brand.name}</h3>
                            <p>Propietario: ${ownerName}</p>
                        </div>
                        <div class="client-actions">
                            <button class="edit-brand" data-id="${brand.id}"><i class="fa-solid fa-pen"></i></button>
                            <button class="danger delete-brand" data-id="${brand.id}"><i class="fa-solid fa-trash"></i></button>
                        </div>
                    </div>
                </div>
            `;
        });
    }

    function renderServices() {
        const tbody = document.querySelector('#services-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const costPH = globalCostPH;
        const finalPH = globalFinalPH;

        services.forEach(serv => {
            const tr = document.createElement('tr');
            const totalCost = (serv.hours || 0) * costPH;
            const totalPrice = (serv.hours || 0) * finalPH;

            tr.innerHTML = `
                <td>
                    <strong>${serv.name}</strong><br>
                    <small style="opacity:0.6;">${serv.type} | ${serv.deliverables}</small>
                </td>
                <td>${serv.hours} hrs</td>
                <td>
                    <div style="font-size:11px; opacity:0.6;">C: ${getCurrencySymbol(globalCurrency)}${totalCost.toFixed(2)}</div>
                    <strong>P: ${getCurrencySymbol(globalCurrency)}${totalPrice.toFixed(2)}</strong>
                </td>
                <td>
                    <button class="action-btn edit-service" data-id="${serv.id}"><i class="fa-solid fa-pen"></i></button>
                    <button class="action-btn danger delete-service" data-id="${serv.id}"><i class="fa-solid fa-trash"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
        updatePackageServiceSelector();
    }

    function renderPackages() {
        const tbody = document.querySelector('#packages-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        packages.forEach(pkg => {
            const tr = document.createElement('tr');

            const finalPH = globalFinalPH;

            let pkgTotal = 0;
            pkg.items.forEach(item => {
                const s = services.find(sv => sv.id === item.serviceId);
                if (s) pkgTotal += (s.hours * finalPH * item.quantity);
            });

            tr.innerHTML = `
                <td>
                    <strong>${pkg.name}</strong><br>
                    <small style="opacity:0.6;">${pkg.desc.substring(0, 30)}...</small>
                </td>
                <td>
                    <span class="brand-badge" style="font-size:10px;">${pkg.packageType}</span><br>
                    <small>${pkg.paymentType}</small>
                </td>
                <td><strong>${getCurrencySymbol(globalCurrency)}${pkgTotal.toFixed(2)}</strong></td>
                <td>
                    <button class="action-btn edit-package" data-id="${pkg.id}"><i class="fa-solid fa-pen"></i></button>
                    <button class="action-btn danger delete-package" data-id="${pkg.id}"><i class="fa-solid fa-trash"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    function updatePackageServiceSelector() {
        const sel = document.getElementById('package-service-selector');
        if (!sel) return;
        sel.innerHTML = '<option value="">Selecciona para añadir...</option>';
        services.forEach(s => {
            sel.innerHTML += `<option value="${s.id}">${s.name}</option>`;
        });
    }

    function updateAllDictDropdowns() {
        document.querySelectorAll('.dict-populated, select.dict-populated').forEach(select => {
            const dictKey = select.dataset.dict || select.getAttribute('data-dict');
            if (dictionaries[dictKey]) {
                const current = select.value;
                select.innerHTML = dictionaries[dictKey].map(val => `<option value="${val}" ${val === current ? 'selected' : ''}>${val}</option>`).join('');
                if (dictionaries[dictKey].includes(current)) select.value = current;
            }
        });
        updateWorkerDropdowns();
        updateClientDropdowns();
        updatePackageServiceSelector();
        updateCustomSelects();
    }

    function updateWorkerDropdowns() {
        const dropdowns = document.querySelectorAll('.worker-select select');
        dropdowns.forEach(select => {
            const currentValue = select.value;
            select.innerHTML = '';
            workers.forEach(w => {
                if (w.status === 'Activo') {
                    const opt = document.createElement('option');
                    opt.value = w.name; opt.textContent = w.name;
                    if (w.name === currentValue) opt.selected = true;
                    select.appendChild(opt);
                }
            });
        });
    }

    function updateClientDropdowns() {
        const selects = document.querySelectorAll('#brand-owner-input, #invoice-client-input');
        selects.forEach(select => {
            const current = select.value;
            select.innerHTML = '<option value="">Sin Asignar</option>';
            clients.forEach(c => {
                const opt = document.createElement('option');
                opt.value = c.id; opt.textContent = c.name;
                if (c.id == current) opt.selected = true;
                select.appendChild(opt);
            });
        });
    }

    // --- DICTIONARY RENDER & MANAGEMENT ---
    let activeDict = 'roles';

    function renderDictSettings() {
        const list = document.getElementById('dict-items-list');
        const addContainer = document.querySelector('.settings-group #new-dict-item-input').parentElement;
        if (!list) return;

        // Restriction Check: Only admins see/edit
        if (currentUser.access !== 'Administrador') {
            list.innerHTML = '<li style="background: rgba(255,50,50,0.1); color: #ff4d4d; border:none;">Solo administradores pueden gestionar diccionarios.</li>';
            addContainer.style.display = 'none';
            return;
        } else {
            addContainer.style.display = 'flex';
        }

        list.innerHTML = '';
        dictionaries[activeDict].forEach((item, index) => {
            const isProtected = activeDict === 'access' && item === 'Administrador';
            const li = document.createElement('li');
            li.innerHTML = `
                <span class="dict-item-text" data-index="${index}">${item}</span> 
                <div class="item-actions">
                    ${!isProtected ? `
                        <button class="action-btn edit-dict-item-btn" data-index="${index}"><i class="fa-solid fa-pen"></i></button>
                        <button class="action-btn danger delete-dict-item" data-index="${index}"><i class="fa-solid fa-trash"></i></button>
                    ` : '<small style="color: var(--text-muted); opacity:0.6;">Protegido</small>'}
                </div>
            `;
            list.appendChild(li);
        });
        attachDictListeners();
        updateAllDictDropdowns();
    }

    function attachDictListeners() {
        // Edit Button Click
        document.querySelectorAll('.edit-dict-item-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const idx = e.currentTarget.getAttribute('data-index');
                const span = document.querySelector(`.dict-item-text[data-index="${idx}"]`);

                if (btn.classList.contains('active-edit')) {
                    // Save mode
                    const oldVal = dictionaries[activeDict][idx];
                    const newVal = span.textContent.trim();
                    if (newVal && newVal !== oldVal) {
                        propagateDictChange(activeDict, oldVal, newVal);
                        dictionaries[activeDict][idx] = newVal;
                        try {
                            await setDoc(doc(db, "settings", "dictionaries"), dictionaries);
                        } catch (error) {
                            console.error("Error updating dictionaries: ", error);
                        }
                    }
                    renderDictSettings();
                } else {
                    // Enter edit mode
                    btn.classList.add('active-edit');
                    btn.innerHTML = '<i class="fa-solid fa-check"></i>';
                    btn.style.background = 'var(--primary-green)';
                    span.contentEditable = true;
                    span.focus();
                }
            });
        });

        // Delete Button Click
        document.querySelectorAll('.delete-dict-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = e.currentTarget.getAttribute('data-index');
                openConfirm('Eliminar valor', '¿Estás seguro de eliminar este valor de los diccionarios?', async () => {
                    dictionaries[activeDict].splice(idx, 1);
                    try {
                        await setDoc(doc(db, "settings", "dictionaries"), dictionaries);
                    } catch (error) {
                        console.error("Error deleting dictionary item: ", error);
                    }
                });
            });
        });
    }

    // Assign clicks to dict tab headers in settings
    document.querySelectorAll('.dict-tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.dict-tab-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            activeDict = e.currentTarget.getAttribute('data-dict');
            renderDictSettings();
        });
    });

    const addDictBtn = document.getElementById('add-dict-item-btn');
    if (addDictBtn) {
        addDictBtn.addEventListener('click', async () => {
            const input = document.getElementById('new-dict-item-input');
            const val = input.value.trim();
            if (val) {
                dictionaries[activeDict].push(val);
                try {
                    await setDoc(doc(db, "settings", "dictionaries"), dictionaries);
                    input.value = '';
                } catch (error) {
                    console.error("Error adding dictionary item: ", error);
                }
            }
        });
    }


    function propagateDictChange(dictKey, oldVal, newVal) {
        if (dictKey === 'roles') {
            workers.forEach(w => { if (w.role === oldVal) w.role = newVal; });
            renderWorkers();
        }
        if (dictKey === 'access') {
            workers.forEach(w => { if (w.access === oldVal) w.access = newVal; });
            // Update current user if they were affected (assuming currentUser exists)
            if (typeof currentUser !== 'undefined' && currentUser.access === oldVal) currentUser.access = newVal;
            renderWorkers();
        }
        if (dictKey === 'serviceTypes') {
            services.forEach(s => { if (s.type === oldVal) s.type = newVal; });
            renderServices();
        }
        if (dictKey === 'deliverableTypes') {
            services.forEach(s => { if (s.deliverables === oldVal) s.deliverables = newVal; });
            renderServices();
        }
        if (dictKey === 'projectTypes') {
            // No current global list for projects in this simple simulation, but logic goes here
        }
        if (dictKey === 'expenseCategories') {
            // expenses is an object with categories as keys, so renaming a category key is a bit more complex
            if (expenses[oldVal]) {
                expenses[newVal] = expenses[oldVal];
                delete expenses[oldVal];
            }
            renderAllExpenses();
        }
        if (dictKey === 'packageTypes') {
            packages.forEach(p => { if (p.packageType === oldVal) p.packageType = newVal; });
            renderPackages();
        }
        updateCustomSelects();
    }

    function updateCustomSelects() {
        document.querySelectorAll('select.glass-input, select.glass-input-small').forEach(select => {
            let wrapper = select.previousElementSibling;
            if (!wrapper || !wrapper.classList.contains('custom-select-wrapper')) {
                wrapper = document.createElement('div');
                wrapper.classList.add('custom-select-wrapper');

                // Copy width from style if it was set inline
                if (select.style.width) wrapper.style.width = select.style.width;

                const customSelect = document.createElement('div');
                // Inherit original classes for styling (like glass-input or glass-input-small)
                customSelect.className = 'custom-select ' + select.className;
                customSelect.style.padding = '0';

                const trigger = document.createElement('div');
                trigger.classList.add('custom-select-trigger');
                const optionsContainer = document.createElement('div');
                optionsContainer.classList.add('custom-options');

                customSelect.appendChild(trigger);
                customSelect.appendChild(optionsContainer);
                wrapper.appendChild(customSelect);

                select.parentNode.insertBefore(wrapper, select);
                select.style.display = 'none';

                trigger.addEventListener('click', (e) => {
                    e.stopPropagation();
                    document.querySelectorAll('.custom-select-wrapper').forEach(w => {
                        if (w !== wrapper) w.classList.remove('open');
                    });
                    wrapper.classList.toggle('open');
                });
            }

            const trigger = wrapper.querySelector('.custom-select-trigger');
            const optionsContainer = wrapper.querySelector('.custom-options');

            optionsContainer.innerHTML = '';
            Array.from(select.options).forEach(option => {
                const opt = document.createElement('div');
                opt.classList.add('custom-option');
                if (option.selected) {
                    opt.classList.add('selected');
                    trigger.textContent = option.textContent;
                }
                opt.textContent = option.textContent;
                opt.dataset.value = option.value;
                opt.addEventListener('click', (e) => {
                    e.stopPropagation();
                    select.value = opt.dataset.value;
                    trigger.textContent = opt.textContent;
                    wrapper.classList.remove('open');
                    select.dispatchEvent(new Event('change'));
                    updateCustomSelects();
                });
                optionsContainer.appendChild(opt);
            });

            if (select.options.length === 0) trigger.textContent = 'Sin opciones';
            else if (!select.value && select.options.length > 0) trigger.textContent = select.options[0].textContent;
        });
    }

    window.addEventListener('click', (e) => {
        if (!e.target.closest('.custom-select-wrapper')) {
            document.querySelectorAll('.custom-select-wrapper').forEach(w => w.classList.remove('open'));
        }
    });


    // --- MODALS GLOBALS ---
    const modals = {
        task: document.getElementById('task-modal'),
        worker: document.getElementById('worker-modal'),
        client: document.getElementById('client-modal'),
        brand: document.getElementById('brand-modal'),
        service: document.getElementById('service-modal'),
        expense: document.getElementById('expense-modal'),
        invoice: document.getElementById('invoice-modal'),
        confirm: document.getElementById('confirm-modal'),
        tax: document.getElementById('tax-modal'),
        offer: document.getElementById('offer-modal'),
        package: document.getElementById('package-modal')
    };

    let editingId = { worker: null, client: null, brand: null, service: null, expense: null, invoice: null, offer: null, package: null };
    let currentExpenseCategory = null;

    const closeModal = () => { Object.values(modals).forEach(m => m && m.id !== 'confirm-modal' && m.classList.remove('active')); };

    // --- CUSTOM CONFIRM LOGIC ---
    let onConfirmCallback = null;
    function openConfirm(title, message, callback) {
        document.getElementById('confirm-title').textContent = title || '¿Estás seguro?';
        document.getElementById('confirm-message').textContent = message || 'Esta acción no se puede deshacer.';
        onConfirmCallback = callback;
        modals.confirm.classList.add('active');
    }

    document.getElementById('confirm-delete-btn').addEventListener('click', () => {
        if (onConfirmCallback) onConfirmCallback();
        modals.confirm.classList.remove('active');
    });
    document.getElementById('confirm-cancel-btn').addEventListener('click', () => modals.confirm.classList.remove('active'));

    // --- GLOBAL DELEGATED CLICK HANDLER ---
    document.addEventListener('click', (e) => {

        // ── Modal close ───────────────────────────────────────────────────────
        if (e.target.closest('.modal-close') || e.target.id.startsWith('cancel-')) {
            closeModal(); return;
        }
        if (e.target.classList.contains('modal-overlay') && e.target.id !== 'confirm-modal') {
            closeModal(); return;
        }

        // ── Invoice ───────────────────────────────────────────────────────────
        if (e.target.closest('#add-invoice-btn')) {
            editingId.invoice = null;
            document.getElementById('invoice-modal-title').textContent = 'Crear Factura';
            document.getElementById('invoice-date-input').value = new Date().toISOString().split('T')[0];
            document.getElementById('invoice-concept-input').value = '';
            document.getElementById('invoice-amount-input').value = '';
            document.getElementById('invoice-status-input').value = 'pending';
            const clientSelect = document.getElementById('invoice-client-input');
            if (clientSelect) clientSelect.innerHTML = clients.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
            modals.invoice.classList.add('active'); return;
        }
        // Edit Invoice
        const editInvBtn = e.target.closest('.edit-invoice');
        if (editInvBtn) {
            const id = editInvBtn.dataset.id;
            const inv = invoices.find(i => i.id === id);
            if (inv) {
                editingId.invoice = id;
                document.getElementById('invoice-modal-title').textContent = 'Editar Factura';
                const clientSelect = document.getElementById('invoice-client-input');
                if (clientSelect) clientSelect.innerHTML = clients.map(c => `<option value="${c.id}" ${c.id == inv.clientId ? 'selected' : ''}>${c.name}</option>`).join('');
                document.getElementById('invoice-date-input').value = inv.date;
                document.getElementById('invoice-concept-input').value = inv.concept;
                document.getElementById('invoice-amount-input').value = inv.amount;
                document.getElementById('invoice-status-input').value = inv.status;
                modals.invoice.classList.add('active');
            }
            return;
        }

        // ── Worker ────────────────────────────────────────────────────────────
        if (e.target.closest('#workers .btn-primary')) {
            editingId.worker = null;
            document.getElementById('worker-name-input').value = '';
            document.getElementById('worker-email-input').value = '';
            document.getElementById('worker-contract-input').value = 'nomina';
            modals.worker.classList.add('active'); return;
        }
        const editWorkerBtn = e.target.closest('.edit-worker');
        if (editWorkerBtn) {
            const id = editWorkerBtn.dataset.id;
            const w = workers.find(x => x.id === id);
            if (w) {
                editingId.worker = id;
                document.getElementById('worker-name-input').value = w.name;
                document.getElementById('worker-email-input').value = w.email;
                document.getElementById('worker-role-input').value = w.role;
                document.getElementById('worker-currency-input').value = w.currency || 'MXN';
                document.getElementById('worker-contract-input').value = w.contract || 'nomina';
                document.getElementById('worker-salary-input').value = w.salary || '';
                document.getElementById('worker-frequency-input').value = w.frequency || 'mensual';
                document.getElementById('worker-access-input').value = w.access || 'Editor';
                document.querySelectorAll('.currency-prefix').forEach(p => p.textContent = getCurrencySymbol(w.currency || 'MXN'));
                modals.worker.classList.add('active');
                updateCustomSelects();
            }
            return;
        }
        const delWorkerBtn = e.target.closest('.delete-worker');
        if (delWorkerBtn) {
            const id = delWorkerBtn.dataset.id;
            openConfirm('Eliminar Colaborador', '¿Estás seguro de eliminar este colaborador?', async () => {
                try {
                    await deleteDoc(doc(db, "workers", id));
                } catch (error) {
                    console.error("Error deleting worker: ", error);
                }
            });
            return;
        }

        // ── Client ────────────────────────────────────────────────────────────
        if (e.target.closest('#add-client-btn')) {
            editingId.client = null;
            document.getElementById('client-name-input').value = '';
            document.getElementById('representatives-container').innerHTML = '';
            modals.client.classList.add('active'); return;
        }
        const editClientBtn = e.target.closest('.edit-client');
        if (editClientBtn) {
            const id = editClientBtn.dataset.id;
            const c = clients.find(x => x.id === id);
            if (c) {
                editingId.client = id;
                document.getElementById('client-name-input').value = c.name;
                document.getElementById('representatives-container').innerHTML = (c.reps || []).map(r => `
                    <div class="checklist-item" style="display:flex; gap:8px;">
                        <input type="text" class="rep-name glass-input-small" value="${r.name}" style="flex:1;">
                        <input type="text" class="rep-email glass-input-small" value="${r.email}" style="flex:1;">
                    </div>
                `).join('');
                modals.client.classList.add('active');
            }
            return;
        }
        const delClientBtn = e.target.closest('.delete-client');
        if (delClientBtn) {
            const id = delClientBtn.dataset.id;
            openConfirm('Eliminar Cliente', '¿Estás seguro de eliminar este cliente?', async () => {
                try {
                    await deleteDoc(doc(db, "clients", id));
                } catch (error) {
                    console.error("Error deleting client: ", error);
                }
            });
            return;
        }

        // ── Brand ─────────────────────────────────────────────────────────────
        if (e.target.closest('#add-brand-btn')) {
            editingId.brand = null;
            document.getElementById('brand-name-input').value = '';
            document.getElementById('brand-owner-input').value = '';
            modals.brand.classList.add('active'); return;
        }
        const editBrandBtn = e.target.closest('.edit-brand');
        if (editBrandBtn) {
            const id = editBrandBtn.closest('[data-id]')?.dataset.id || editBrandBtn.dataset.id;
            const b = brands.find(x => x.id === id);
            if (b) {
                editingId.brand = id;
                document.getElementById('brand-name-input').value = b.name;
                document.getElementById('brand-owner-input').value = b.ownerId || '';
                modals.brand.classList.add('active');
                updateCustomSelects();
            }
            return;
        }
        const delBrandBtn = e.target.closest('.delete-brand');
        if (delBrandBtn) {
            const id = delBrandBtn.closest('[data-id]')?.dataset.id || delBrandBtn.dataset.id;
            openConfirm('Eliminar Marca', '¿Estás seguro de eliminar esta marca?', async () => {
                try {
                    await deleteDoc(doc(db, "brands", id));
                } catch (error) {
                    console.error("Error deleting brand: ", error);
                }
            });
            return;
        }

        // ── Service ───────────────────────────────────────────────────────────
        if (e.target.closest('#add-service-btn') || e.target.closest('#add-service-btn-header')) {
            console.log('Clicked add service btn!');
            openServiceModal(); return;
        }
        const editServBtn = e.target.closest('.edit-service');
        if (editServBtn) {
            openServiceModal(editServBtn.dataset.id); return;
        }
        const delServBtn = e.target.closest('.delete-service');
        if (delServBtn) {
            const id = delServBtn.dataset.id;
            openConfirm('Eliminar Servicio', '¿Estás seguro de eliminar este servicio? Los paquetes que lo contengan podrían verse afectados.', async () => {
                try {
                    await deleteDoc(doc(db, "services", id));
                } catch (error) {
                    console.error("Error deleting service: ", error);
                }
            });
            return;
        }

        // ── Package ───────────────────────────────────────────────────────────
        if (e.target.closest('#add-package-btn')) {
            openPackageModal(); return;
        }
        const editPkgBtn = e.target.closest('.edit-package');
        if (editPkgBtn) {
            openPackageModal(editPkgBtn.dataset.id); return;
        }
        const delPkgBtn = e.target.closest('.delete-package');
        if (delPkgBtn) {
            const id = delPkgBtn.dataset.id;
            openConfirm('Eliminar Paquete', '¿Deseas eliminar este paquete/plan permanentemente?', async () => {
                try {
                    await deleteDoc(doc(db, "packages", id));
                } catch (error) {
                    console.error("Error deleting package: ", error);
                }
            });
            return;
        }

        // ── Tax ───────────────────────────────────────────────────────────────
        if (e.target.closest('#add-tax-btn')) {
            editingIdTax = null;
            document.getElementById('tax-modal-title').textContent = 'Añadir Impuesto';
            document.getElementById('tax-name-input').value = '';
            document.getElementById('tax-rate-input').value = '';
            document.getElementById('tax-applies-input').value = 'total';
            modals.tax.classList.add('active'); return;
        }
        const editTaxBtn = e.target.closest('.edit-tax');
        if (editTaxBtn) {
            const id = editTaxBtn.dataset.id;
            const tax = pricingConfig.taxes.find(t => t.id === id);
            if (tax) {
                editingIdTax = id;
                document.getElementById('tax-modal-title').textContent = 'Editar Impuesto';
                document.getElementById('tax-name-input').value = tax.name;
                document.getElementById('tax-rate-input').value = tax.rate;
                document.getElementById('tax-applies-input').value = tax.appliesTo;
                modals.tax.classList.add('active');
            }
            return;
        }
        const delTaxBtn = e.target.closest('.delete-tax');
        if (delTaxBtn) {
            const id = delTaxBtn.dataset.id;
            openConfirm('Eliminar Impuesto', '¿Deseas eliminar este impuesto de la configuración?', async () => {
                pricingConfig.taxes = pricingConfig.taxes.filter(t => t.id !== id);
                try {
                    await updateDoc(doc(db, "settings", "pricing"), pricingConfig);
                } catch (error) {
                    console.error("Error updating pricing config: ", error);
                }
            });
            return;
        }

        // ── Offer ─────────────────────────────────────────────────────────────
        if (e.target.closest('#add-offer-btn')) {
            editingId.offer = null;
            document.getElementById('offer-modal-title').textContent = 'Nueva Oferta';
            document.getElementById('offer-name-input').value = '';
            document.getElementById('offer-discount-input').value = '';
            document.getElementById('offer-type-input').value = 'percentage';
            populateOfferServices();
            modals.offer.classList.add('active'); return;
        }
        const editOfferBtn = e.target.closest('.edit-offer');
        if (editOfferBtn) {
            const id = editOfferBtn.dataset.id;
            const offer = offers.find(o => o.id === id);
            if (offer) {
                editingId.offer = id;
                document.getElementById('offer-modal-title').textContent = 'Editar Oferta';
                document.getElementById('offer-name-input').value = offer.name;
                document.getElementById('offer-discount-input').value = offer.value;
                document.getElementById('offer-type-input').value = offer.type;
                populateOfferServices();
                document.querySelectorAll('.offer-service-check').forEach(cb => {
                    if (offer.services.includes(cb.value)) cb.checked = true;
                });
                modals.offer.classList.add('active');
            }
            return;
        }
        const delOfferBtn = e.target.closest('.delete-offer');
        if (delOfferBtn) {
            const id = delOfferBtn.dataset.id;
            openConfirm('Eliminar Oferta', '¿Deseas eliminar esta oferta permanentemente?', async () => {
                try {
                    await deleteDoc(doc(db, "offers", id));
                } catch (error) {
                    console.error("Error deleting offer: ", error);
                }
            });
            return;
        }

        // ── Expenses ──────────────────────────────────────────────────────────
        const addExpBtn = e.target.closest('.add-expense-btn');
        if (addExpBtn) {
            currentExpenseCategory = addExpBtn.dataset.category;
            editingId.expense = null;
            document.getElementById('expense-modal-title').textContent = 'Nuevo Gasto';
            document.getElementById('expense-name-input').value = '';
            document.getElementById('expense-amount-input').value = '';
            document.getElementById('expense-currency-input').value = 'MXN';
            const hwFields = document.getElementById('hardware-fields');
            const amtInput = document.getElementById('expense-amount-input');
            const amtLabel = document.getElementById('amount-label');
            if (currentExpenseCategory === 'hardware') {
                hwFields.style.display = 'block';
                amtInput.readOnly = true;
                amtLabel.textContent = 'Depreciación Mensual';
                document.getElementById('hardware-total-cost').value = '';
                document.getElementById('hardware-years').value = '3';
            } else {
                hwFields.style.display = 'none';
                amtInput.readOnly = false;
                amtLabel.textContent = 'Monto Mensual';
            }
            modals.expense.classList.add('active'); return;
        }
        const editExpBtn = e.target.closest('.edit-expense');
        if (editExpBtn) {
            const cat = editExpBtn.dataset.cat;
            const id = editExpBtn.dataset.id;
            currentExpenseCategory = cat;
            const exp = expenses[cat]?.find(x => x.id === id);
            if (exp) {
                editingId.expense = id;
                document.getElementById('expense-modal-title').textContent = 'Editar Gasto';
                document.getElementById('expense-name-input').value = exp.name;
                document.getElementById('expense-currency-input').value = exp.currency || 'MXN';
                const hwFields = document.getElementById('hardware-fields');
                const amtLabel = document.getElementById('amount-label');
                if (cat === 'hardware') {
                    hwFields.style.display = 'block';
                    document.getElementById('hardware-total-cost').value = exp.totalCost || '';
                    document.getElementById('hardware-years').value = exp.years || '3';
                    document.getElementById('expense-amount-input').value = exp.amount;
                    document.getElementById('expense-amount-input').readOnly = true;
                    amtLabel.textContent = 'Depreciación Mensual';
                } else {
                    hwFields.style.display = 'none';
                    document.getElementById('expense-amount-input').value = exp.amount;
                    document.getElementById('expense-amount-input').readOnly = false;
                    amtLabel.textContent = 'Monto Mensual';
                }
                modals.expense.classList.add('active');
                updateCustomSelects();
            }
            return;
        }
        const delExpBtn = e.target.closest('.delete-expense');
        if (delExpBtn) {
            const cat = delExpBtn.dataset.cat;
            const id = delExpBtn.dataset.id;
            openConfirm('Eliminar Gasto', '¿Deseas eliminar este gasto?', () => {
                expenses[cat] = expenses[cat].filter(x => x.id !== id);
                renderAllExpenses(); recalculateGlobalPricing();
            });
            return;
        }
    });


    const saveExpenseBtn = document.getElementById('save-expense-btn');
    if (saveExpenseBtn) {
        saveExpenseBtn.addEventListener('click', async () => {
            const name = document.getElementById('expense-name-input').value;
            const amount = parseFloat(document.getElementById('expense-amount-input').value || 0);
            const currency = document.getElementById('expense-currency-input').value;

            if (!name || isNaN(amount)) return alert('Completa los campos correctamente');

            const expenseData = {
                name,
                amount,
                currency,
                category: currentExpenseCategory
            };

            if (currentExpenseCategory === 'hardware') {
                expenseData.totalCost = parseFloat(document.getElementById('hardware-total-cost').value || 0);
                expenseData.years = parseInt(document.getElementById('hardware-years').value || 1);
            }


            try {
                if (editingId.expense) {
                    await updateDoc(doc(db, "expenses", editingId.expense), expenseData);
                } else {
                    await addDoc(collection(db, "expenses"), expenseData);
                }
                closeModal();
            } catch (error) {
                console.error("Error saving expense: ", error);
                alert("Error al guardar el gasto.");
            }
        });
    }

    // Hardware calculation logic
    function updateHardwareCalc() {
        const cost = parseFloat(document.getElementById('hardware-total-cost').value || 0);
        const years = parseFloat(document.getElementById('hardware-years').value || 1);
        if (cost && years) {
            const monthly = cost / (years * 12);
            document.getElementById('expense-amount-input').value = monthly.toFixed(2);
        }
    }

    document.getElementById('hardware-total-cost').addEventListener('input', updateHardwareCalc);
    document.getElementById('hardware-years').addEventListener('input', updateHardwareCalc);

    // --- SETTINGS LOGIC ---
    const saveSettingsBtn = document.getElementById('save-settings-btn');
    if (saveSettingsBtn) {
        saveSettingsBtn.addEventListener('click', () => {
            globalCurrency = document.getElementById('global-currency-select').value;
            exchangeRates.USD = parseFloat(document.getElementById('rate-usd').value || 1);
            exchangeRates.EUR = parseFloat(document.getElementById('rate-eur').value || 1);
            document.querySelectorAll('.local-currency-label').forEach(l => l.textContent = globalCurrency);
            renderHonorarios();
            alert('Configuración guardada.');
        });
    }

    // --- WORKER MODAL ---
    const roleInput = document.getElementById('worker-role-input');
    const commGroup = document.getElementById('worker-commission-group');
    const contractInput = document.getElementById('worker-contract-input');
    const salaryGroup = document.getElementById('worker-salary-group');
    const frequencyGroup = document.getElementById('worker-frequency-group');
    const workerCurrencyInput = document.getElementById('worker-currency-input');

    if (roleInput) roleInput.addEventListener('change', (e) => { commGroup.style.display = e.target.value === 'Vendedor' ? 'flex' : 'none'; });
    if (contractInput) contractInput.addEventListener('change', (e) => {
        const isNomina = e.target.value === 'nomina';
        salaryGroup.style.display = isNomina ? 'flex' : 'none';
        frequencyGroup.style.display = isNomina ? 'flex' : 'none';
    });
    if (workerCurrencyInput) workerCurrencyInput.addEventListener('change', (e) => {
        document.querySelectorAll('.currency-prefix').forEach(p => p.textContent = getCurrencySymbol(e.target.value));
    });


    // --- SAVE WORKER ---
    const saveWorkerBtn = document.getElementById('save-worker-btn');
    if (saveWorkerBtn) {
        saveWorkerBtn.addEventListener('click', async () => {
            const name = document.getElementById('worker-name-input').value;
            const email = document.getElementById('worker-email-input').value;
            if (!name) return alert('Ingresa el nombre del trabajador.');

            const workerData = {
                name, email,
                role: document.getElementById('worker-role-input').value,
                status: document.getElementById('worker-status-input')?.value || 'Activo',
                access: document.getElementById('worker-access-input').value,
                currency: document.getElementById('worker-currency-input').value,
                contract: document.getElementById('worker-contract-input').value,
                salary: parseFloat(document.getElementById('worker-salary-input').value || 0),
                frequency: document.getElementById('worker-frequency-input').value
            };

            try {
                if (editingId.worker) {
                    await updateDoc(doc(db, "workers", editingId.worker), workerData);
                } else {
                    await addDoc(collection(db, "workers"), {
                        ...workerData,
                        rating: 5.0,
                        avatar: name.substring(0, 2).toUpperCase()
                    });
                }
                closeModal();
            } catch (error) {
                console.error("Error saving worker: ", error);
                alert("Error al guardar el trabajador.");
            }
        });
    }

    // --- SAVE CLIENT ---
    const saveClientBtn = document.getElementById('save-client-btn');
    if (saveClientBtn) {
        saveClientBtn.addEventListener('click', async () => {
            const name = document.getElementById('client-name-input').value;
            const email = document.getElementById('client-email-input')?.value || '';
            if (!name) return alert('Ingresa el nombre del cliente.');

            const clientData = {
                name,
                email,
                date: document.getElementById('client-date-input')?.value || new Date().toISOString().split('T')[0],
                country: document.getElementById('client-country-input')?.value || '',
                currency: document.getElementById('client-currency-input')?.value || 'MXN ($)',
                avatar: name.substring(0, 2).toUpperCase(),
                brands: Array.from(document.getElementById('client-brands-input')?.selectedOptions || []).map(o => o.value),
                reps: Array.from(document.querySelectorAll('#representatives-container .checklist-item')).map(row => ({
                    name: row.querySelector('.rep-name').value,
                    email: row.querySelector('.rep-email').value
                }))
            };

            try {
                if (editingId.client) {
                    await updateDoc(doc(db, "clients", editingId.client), clientData);
                } else {
                    await addDoc(collection(db, "clients"), clientData);
                }
                closeModal();
            } catch (error) {
                console.error("Error saving client: ", error);
                alert("Error al guardar el cliente.");
            }
        });
    }

    // --- SAVE INVOICE ---
    const saveInvoiceBtn = document.getElementById('save-invoice-btn');
    if (saveInvoiceBtn) {
        saveInvoiceBtn.addEventListener('click', async () => {
            const clientId = document.getElementById('invoice-client-input').value;
            const date = document.getElementById('invoice-date-input').value;
            const concept = document.getElementById('invoice-concept-input').value;
            const amount = parseFloat(document.getElementById('invoice-amount-input').value || 0);
            const status = document.getElementById('invoice-status-input').value;

            if (!clientId || !concept || isNaN(amount)) return alert('Completa los datos de la factura.');

            const invoiceData = { clientId, date, concept, amount, status };

            try {
                if (editingId.invoice) {
                    await updateDoc(doc(db, "invoices", editingId.invoice), invoiceData);
                } else {
                    await addDoc(collection(db, "invoices"), invoiceData);
                }
                closeModal();
            } catch (error) {
                console.error("Error saving invoice: ", error);
                alert("Error al guardar la factura.");
            }
        });
    }

    // --- SAVE BRAND ---
    const saveBrandBtn = document.getElementById('save-brand-btn');
    if (saveBrandBtn) {
        saveBrandBtn.addEventListener('click', async () => {
            const name = document.getElementById('brand-name-input').value;
            const ownerId = document.getElementById('brand-owner-input').value;
            if (!name) return alert('Ingresa el nombre de la marca.');

            const brandData = {
                name,
                ownerId,
                initials: name.substring(0, 1).toUpperCase()
            };

            try {
                if (editingId.brand) {
                    await updateDoc(doc(db, "brands", editingId.brand), brandData);
                } else {
                    await addDoc(collection(db, "brands"), brandData);
                }
                closeModal();
            } catch (error) {
                console.error("Error saving brand: ", error);
                alert("Error al guardar la marca.");
            }
        });
    }

    // --- PRICING & TAXES LOGIC ---
    let editingIdTax = null;


    function renderTaxes() {
        const list = document.getElementById('taxes-list');
        if (!list) return;
        list.innerHTML = '';
        if (pricingConfig.taxes.length === 0) {
            list.innerHTML = `<li style="justify-content: center; opacity: 0.5;">No hay impuestos configurados.</li>`;
            return;
        }

        pricingConfig.taxes.forEach(tax => {
            const li = document.createElement('li');
            li.innerHTML = `
                <div style="display:flex; flex-direction:column;">
                    <strong>${tax.name} <small style="color:var(--primary-green);">(${tax.rate}%)</small></strong>
                    <small style="opacity:0.6;">Aplica a: ${tax.appliesTo === 'total' ? 'Precio Total' : 'Utilidad Neta'}</small>
                </div>
                <div class="item-actions">
                    <button class="action-btn edit-tax" data-id="${tax.id}"><i class="fa-solid fa-pen"></i></button>
                    <button class="action-btn danger delete-tax" data-id="${tax.id}"><i class="fa-solid fa-trash"></i></button>
                </div>
            `;
            list.appendChild(li);
        });
    }

    function recalculateGlobalPricing() {
        // 1. Gather configured data
        const opDays = parseInt(document.getElementById('pricing-op-days')?.value || pricingConfig.opDays);
        const opHours = parseInt(document.getElementById('pricing-op-hours')?.value || pricingConfig.opHours);
        const marginStr = document.getElementById('pricing-net-margin')?.value || pricingConfig.netMargin;
        const netMargin = parseFloat(marginStr) / 100;

        // 4 weeks per month estandarization
        const weeksPerMonth = 4;
        const monthlyHours = opDays * opHours * weeksPerMonth;

        // Update Read-Only Hours Field
        const monthlyHoursInput = document.getElementById('pricing-monthly-hours');
        if (monthlyHoursInput) monthlyHoursInput.value = monthlyHours;

        // 2. Calculate Total Monthly Costs
        let totalMonthlyCosts = 0;
        // From Workers (Salaries are translated to approx monthly)
        workers.forEach(w => {
            if (w.contract === 'nomina') {
                let monthlyInWorkerCurrency = 0;
                const sal = parseFloat(w.salary || 0);
                if (w.frequency === 'semanal') monthlyInWorkerCurrency = sal * 4;
                else if (w.frequency === 'quincenal') monthlyInWorkerCurrency = sal * 2;
                else monthlyInWorkerCurrency = sal;
                totalMonthlyCosts += convertToGlobal(monthlyInWorkerCurrency, w.currency || 'MXN');
            }
        });

        // From Expenses
        Object.keys(expenses).forEach(cat => {
            expenses[cat].forEach(exp => {
                totalMonthlyCosts += convertToGlobal(exp.amount, exp.currency);
            });
        });

        // Cost per hour
        const costPH = monthlyHours > 0 ? (totalMonthlyCosts / monthlyHours) : 0;

        const costInputs = document.querySelectorAll('#pricing-cost-ph, .glass-input[value="$244.83"]');
        costInputs.forEach(i => i && (i.value = `${getCurrencySymbol(globalCurrency)}${costPH.toFixed(2)}`));

        // 3. Tax & Margin Logic
        let taxOnProfitRate = 0;
        let taxOnTotalRate = 0;

        pricingConfig.taxes.forEach(t => {
            if (t.appliesTo === 'profit') taxOnProfitRate += (parseFloat(t.rate) / 100);
            if (t.appliesTo === 'total') taxOnTotalRate += (parseFloat(t.rate) / 100);
        });

        // The user wants Margin on Sales: Profit = FinalPrice * Margin
        // But the final price is affected by taxes on total.
        // Let's use the standard "Margin on Cost" adjusted for net.
        // Gross Profit = (CostPH / (1 - Margin)) - CostPH... 
        // Based on agreed approach: "Calcularse sobre el precio de venta (Costo / (1 - %utilidad))"
        // Base Price (without taxes) = CostPH / (1 - NetMargin)
        // Wait, if it's over sales: Sales (Base) = Cost + Profit. 
        // Profit desired net = Base * netMargin.
        // So Net Profit = Base * netMargin.
        // Gross Profit = Net Profit / (1 - taxOnProfitRate).
        // Base = Cost + Gross Profit = Cost + (Base * netMargin / (1 - taxOnProfitRate)).
        // Base - Base * (netMargin / (1 - taxOnProfitRate)) = Cost
        // Base * (1 - netMargin / (1 - taxOnProfitRate)) = Cost
        // Base = Cost / (1 - netMargin / (1 - taxOnProfitRate))

        let basePrice = 0;
        let finalPrice = 0;

        if (costPH > 0) {
            const effectiveMargin = netMargin / (1 - taxOnProfitRate);
            if (effectiveMargin >= 1) {
                // Impossible margin due to high taxes
                basePrice = costPH * 3; // Fallback
            } else {
                basePrice = costPH / (1 - effectiveMargin);
            }
            finalPrice = basePrice * (1 + taxOnTotalRate);
        }

        const finalInput = document.getElementById('pricing-final-ph');
        if (finalInput) finalInput.value = `${getCurrencySymbol(globalCurrency)}${finalPrice.toFixed(2)} ${globalCurrency}`;

        // Store globally for other render functions
        globalCostPH = costPH;
        globalFinalPH = finalPrice;

        // Propagate to lists
        renderServices();
        renderPackages();
    }

    // Attach Listeners to Config Selects
    ['pricing-op-days', 'pricing-op-hours', 'pricing-net-margin'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', async () => {
            if (id === 'pricing-op-days') pricingConfig.opDays = el.value;
            if (id === 'pricing-op-hours') pricingConfig.opHours = el.value;
            if (id === 'pricing-net-margin') pricingConfig.netMargin = el.value;

            try {
                await updateDoc(doc(db, "settings", "pricing"), pricingConfig);
            } catch (error) {
                console.error("Error updating pricing config: ", error);
            }
        });
    });


    const saveTaxBtn = document.getElementById('save-tax-btn');
    if (saveTaxBtn) {
        saveTaxBtn.addEventListener('click', async () => {
            const name = document.getElementById('tax-name-input').value;
            const rate = parseFloat(document.getElementById('tax-rate-input').value || 0);
            const appliesTo = document.getElementById('tax-applies-input').value;

            if (!name || isNaN(rate)) return alert('Completa los datos del impuesto correctamente.');

            if (editingIdTax) {
                const idx = pricingConfig.taxes.findIndex(t => t.id === editingIdTax);
                pricingConfig.taxes[idx] = { id: editingIdTax, name, rate, appliesTo };
            } else {
                pricingConfig.taxes.push({ id: Date.now(), name, rate, appliesTo });
            }

            try {
                await updateDoc(doc(db, "settings", "pricing"), pricingConfig);
                closeModal();
            } catch (error) {
                console.error("Error saving tax: ", error);
                alert("Error al guardar el impuesto.");
            }
        });
    }

    // --- OFFERS LOGIC ---
    function renderOffers() {
        const list = document.getElementById('offers-list');
        if (!list) return;
        list.innerHTML = '';
        if (offers.length === 0) {
            list.innerHTML = `<li style="justify-content: center; opacity: 0.5;">No hay ofertas configuradas.</li>`;
            return;
        }

        offers.forEach(offer => {
            const li = document.createElement('li');
            const discountText = offer.type === 'percentage' ? `${offer.value}%` : `${getCurrencySymbol(globalCurrency)}${offer.value}`;
            const applicableServices = offer.services.map(sid => {
                const s = services.find(sv => sv.id === sid);
                return s ? s.name : '';
            }).filter(n => n).join(', ');

            li.innerHTML = `
                <div style="display:flex; flex-direction:column;">
                    <strong>${offer.name} <span class="brand-badge" style="background:var(--primary-green); color:var(--dark-purple); margin-left:10px;">-${discountText}</span></strong>
                    <small style="opacity:0.6;">Aplica a: ${applicableServices || 'Todos los servicios'}</small>
                </div>
                <div class="item-actions">
                    <button class="action-btn edit-offer" data-id="${offer.id}"><i class="fa-solid fa-pen"></i></button>
                    <button class="action-btn danger delete-offer" data-id="${offer.id}"><i class="fa-solid fa-trash"></i></button>
                </div>
            `;
            list.appendChild(li);
        });
    }

    function populateOfferServices() {
        const container = document.getElementById('offer-services-container');
        if (!container) return;
        container.innerHTML = services.map(s => `
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:5px;">
                <input type="checkbox" class="offer-service-check" value="${s.id}">
                <label style="font-size:12px;">${s.name}</label>
            </div>
        `).join('');
    }


    const saveOfferBtn = document.getElementById('save-offer-btn');
    if (saveOfferBtn) {
        saveOfferBtn.addEventListener('click', async () => {
            const name = document.getElementById('offer-name-input').value;
            const value = parseFloat(document.getElementById('offer-discount-input').value || 0);
            const type = document.getElementById('offer-type-input').value;
            const selectedServices = Array.from(document.querySelectorAll('.offer-service-check:checked')).map(cb => cb.value);

            if (!name || isNaN(value)) return alert('Completa los datos de la oferta correctamente.');

            const offerData = { name, value, type, services: selectedServices };

            try {
                if (editingId.offer) {
                    await updateDoc(doc(db, "offers", editingId.offer), offerData);
                } else {
                    await addDoc(collection(db, "offers"), offerData);
                }
                closeModal();
            } catch (error) {
                console.error("Error saving offer: ", error);
                alert("Error al guardar la oferta.");
            }
        });
    }

    function getStars(rating) {
        let stars = '';
        const fullStars = Math.floor(rating);
        const hasHalf = rating % 1 !== 0;
        for (let i = 0; i < fullStars; i++) stars += '<i class="fa-solid fa-star"></i>';
        if (hasHalf) stars += '<i class="fa-solid fa-star-half-stroke"></i>';
        for (let i = fullStars + (hasHalf ? 1 : 0); i < 5; i++) stars += '<i class="fa-regular fa-star"></i>';
        return stars;
    }

    // --- SERVICE MODAL LOGIC ---
    function openServiceModal(id = null) {
        if (id) {
            const s = services.find(x => x.id === id);
            if (s) {
                editingId.service = s.id;
                document.getElementById('service-modal-title').textContent = 'Editar Servicio';
                document.getElementById('service-name-input').value = s.name;
                document.getElementById('service-desc-input').value = s.desc;
                document.getElementById('service-type-input').value = s.type;
                document.getElementById('service-deliverables-input').value = s.deliverables;
                document.getElementById('service-hours-input').value = s.hours;
            }
        } else {
            editingId.service = null;
            document.getElementById('service-modal-title').textContent = 'Nuevo Servicio';
            document.getElementById('service-name-input').value = '';
            document.getElementById('service-desc-input').value = '';
            document.getElementById('service-hours-input').value = '';
            document.getElementById('service-type-input').selectedIndex = 0;
            document.getElementById('service-deliverables-input').selectedIndex = 0;
        }
        updateServiceModalCalculations();
        modals.service.classList.add('active');
        updateCustomSelects();
    }


    function updateServiceModalCalculations() {
        const hours = parseFloat(document.getElementById('service-hours-input')?.value || 0);
        const costPHStr = document.getElementById('pricing-cost-ph')?.value || "$0.00";
        const finalPHStr = document.getElementById('pricing-final-ph')?.value || "$0.00";
        const costPH = parseFloat(costPHStr.replace(/[^0-9.-]+/g, "")) || 0;
        const finalPH = parseFloat(finalPHStr.replace(/[^0-9.-]+/g, "")) || 0;

        const costDisp = document.getElementById('service-cost-display');
        const priceDisp = document.getElementById('service-price-display');
        if (costDisp) costDisp.value = `${getCurrencySymbol(globalCurrency)}${(hours * costPH).toFixed(2)}`;
        if (priceDisp) priceDisp.value = `${getCurrencySymbol(globalCurrency)}${(hours * finalPH).toFixed(2)}`;
    }

    document.getElementById('service-hours-input')?.addEventListener('input', updateServiceModalCalculations);

    document.getElementById('save-service-btn')?.addEventListener('click', async () => {
        const name = document.getElementById('service-name-input').value;
        const hours = parseFloat(document.getElementById('service-hours-input').value || 0);
        if (!name) return alert('Por favor, ingresa el nombre del servicio.');

        const serviceData = {
            name,
            desc: document.getElementById('service-desc-input').value,
            type: document.getElementById('service-type-input').value,
            deliverables: document.getElementById('service-deliverables-input').value,
            hours
        };

        try {
            if (editingId.service) {
                await updateDoc(doc(db, "services", editingId.service), serviceData);
            } else {
                await addDoc(collection(db, "services"), serviceData);
            }
            closeModal();
        } catch (error) {
            console.error("Error saving service: ", error);
            alert("Error al guardar el servicio.");
        }
    });

    // --- PACKAGE MODAL LOGIC ---
    let packageCurrentItems = [];
    function openPackageModal(id = null) {
        if (id) {
            const pkg = packages.find(x => x.id === id);
            if (pkg) {
                editingId.package = pkg.id;
                document.getElementById('package-modal-title').textContent = 'Editar Paquete';
                document.getElementById('package-name-input').value = pkg.name;
                document.getElementById('package-desc-input').value = pkg.desc;
                document.getElementById('package-payment-input').value = pkg.paymentType;
                document.getElementById('package-type-input').value = pkg.packageType;
                packageCurrentItems = JSON.parse(JSON.stringify(pkg.items));
            }
        } else {
            editingId.package = null;
            document.getElementById('package-modal-title').textContent = 'Configurar Paquete';
            document.getElementById('package-name-input').value = '';
            document.getElementById('package-desc-input').value = '';
            document.getElementById('package-payment-input').selectedIndex = 0;
            document.getElementById('package-type-input').selectedIndex = 0;
            packageCurrentItems = [];
        }
        renderPackageItems();
        modals.package.classList.add('active');
        updateCustomSelects();
    }

    document.getElementById('package-service-selector')?.addEventListener('change', (e) => {
        const val = e.target.value;
        if (!val) return;
        const exists = packageCurrentItems.find(x => x.serviceId === val);
        if (exists) {
            exists.quantity++;
        } else {
            packageCurrentItems.push({ serviceId: val, quantity: 1 });
        }
        e.target.value = '';
        renderPackageItems();
    });

    function renderPackageItems() {
        const list = document.getElementById('package-items-list');
        if (!list) return;
        list.innerHTML = '';

        const finalPHStr = document.getElementById('pricing-final-ph')?.value || "$0.00";
        const finalPH = parseFloat(finalPHStr.replace(/[^0-9.-]+/g, "")) || 0;
        const costPHStr = document.getElementById('pricing-cost-ph')?.value || "$0.00";
        const costPH = parseFloat(costPHStr.replace(/[^0-9.-]+/g, "")) || 0;

        let total = 0;
        packageCurrentItems.forEach((item, idx) => {
            const s = services.find(sv => sv.id === item.serviceId);
            if (!s) return;
            const unitPrice = s.hours * finalPH;
            const unitCost = s.hours * costPH;
            const subtotal = unitPrice * item.quantity;
            total += subtotal;

            const tr = document.createElement('tr');
            tr.setAttribute('draggable', true);
            tr.dataset.index = idx;
            tr.innerHTML = `
                <td style="cursor: grab;"><i class="fa-solid fa-grip-vertical" style="margin-right: 8px; opacity: 0.4;"></i> ${s.name}</td>
                <td><input type="number" class="glass-input-small pkg-item-qty" data-idx="${idx}" value="${item.quantity}" style="width:50px;"></td>
                <td style="font-size:11px;">${getCurrencySymbol(globalCurrency)}${(unitCost * item.quantity).toFixed(2)}</td>
                <td><strong>${getCurrencySymbol(globalCurrency)}${subtotal.toFixed(2)}</strong></td>
                <td><button class="action-btn danger remove-pkg-item" data-idx="${idx}"><i class="fa-solid fa-times"></i></button></td>
            `;

            tr.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', idx); tr.style.opacity = '0.4'; });
            tr.addEventListener('dragend', () => tr.style.opacity = '1');
            tr.addEventListener('dragover', (e) => e.preventDefault());
            tr.addEventListener('drop', (e) => {
                e.preventDefault();
                const fromIdx = parseInt(e.dataTransfer.getData('text/plain'));
                const toIdx = parseInt(tr.dataset.index);
                if (fromIdx !== toIdx) {
                    const movedItem = packageCurrentItems.splice(fromIdx, 1)[0];
                    packageCurrentItems.splice(toIdx, 0, movedItem);
                    renderPackageItems();
                }
            });

            list.appendChild(tr);
        });

        const totalDisp = document.getElementById('package-total-display');
        if (totalDisp) totalDisp.textContent = `${getCurrencySymbol(globalCurrency)}${total.toFixed(2)}`;

        list.querySelectorAll('.pkg-item-qty').forEach(input => {
            input.addEventListener('input', (e) => {
                const idx = parseInt(e.target.dataset.idx);
                packageCurrentItems[idx].quantity = parseInt(e.target.value || 1);
                renderPackageItems();
            });
        });
        list.querySelectorAll('.remove-pkg-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(e.currentTarget.dataset.idx);
                packageCurrentItems.splice(idx, 1);
                renderPackageItems();
            });
        });
    }

    document.getElementById('save-package-btn')?.addEventListener('click', async () => {
        const name = document.getElementById('package-name-input').value;
        if (!name) return alert('Ingresa el nombre del paquete.');

        const pkgData = {
            name,
            desc: document.getElementById('package-desc-input').value,
            items: packageCurrentItems,
            paymentType: document.getElementById('package-payment-input').value,
            packageType: document.getElementById('package-type-input').value
        };

        try {
            if (editingId.package) {
                await updateDoc(doc(db, "packages", editingId.package), pkgData);
            } else {
                await addDoc(collection(db, "packages"), pkgData);
            }
            closeModal();
        } catch (error) {
            console.error("Error saving package: ", error);
            alert("Error al guardar el paquete.");
        }
    });

    // --- PRICING CONFIG INITIAL STATE ---
    let pricingConfig = { opDays: 5, opHours: 8, netMargin: 40, taxes: [] };

    // --- REAL-TIME SYNC (onSnapshot) ---
    // Moved to bottom to ensure all functions/variables are defined before callbacks fire

    onSnapshot(doc(db, "settings", "dictionaries"), async (docSnap) => {
        if (docSnap.exists()) {
            dictionaries = docSnap.data();
            updateAllDictDropdowns();
            renderDictSettings();
        } else {
            await setDoc(doc(db, "settings", "dictionaries"), dictionaries);
        }
    });

    onSnapshot(query(collection(db, "workers"), orderBy("name")), (snapshot) => {
        workers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const admin = workers.find(w => w.access === 'Administrador');
        if (admin) currentUser = admin;
        renderWorkers();
    });

    onSnapshot(query(collection(db, "clients"), orderBy("name")), (snapshot) => {
        clients = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderClients();
    });

    onSnapshot(query(collection(db, "brands"), orderBy("name")), (snapshot) => {
        brands = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderBrands();
    });

    onSnapshot(query(collection(db, "services"), orderBy("name")), (snapshot) => {
        services = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderServices();
    });

    onSnapshot(query(collection(db, "packages"), orderBy("name")), (snapshot) => {
        packages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderPackages();
    });

    onSnapshot(collection(db, "expenses"), (snapshot) => {
        expenses = { software: [], hardware: [], facilities: [], marketing: [], providers: [] };
        snapshot.docs.forEach(doc => {
            const data = doc.data();
            const cat = data.category;
            if (expenses[cat]) {
                expenses[cat].push({ id: doc.id, ...data });
            }
        });
        renderAllExpenses();
    });

    onSnapshot(query(collection(db, "invoices"), orderBy("date", "desc")), (snapshot) => {
        invoices = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderInvoices();
    });

    onSnapshot(collection(db, "offers"), (snapshot) => {
        offers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderOffers();
    });

    onSnapshot(doc(db, "settings", "pricing"), (docSnap) => {
        if (docSnap.exists()) {
            pricingConfig = docSnap.data();
            recalculateGlobalPricing();
            renderTaxes();
        }
    });

    // Initial Renders
    renderDictSettings();
    renderWorkers();
    renderClients();
    renderBrands();
    renderInvoices();
    renderServices();
    renderPackages();
    renderTaxes();
    renderOffers();
    recalculateGlobalPricing();
    // --- KANBAN DRAG AND DROP ---
    function initKanbanDragAndDrop() {
        const cards = document.querySelectorAll('.kanban-cards .card');
        const containers = document.querySelectorAll('.kanban-cards');
        let draggedCard = null;

        cards.forEach(card => {
            card.addEventListener('dragstart', () => {
                draggedCard = card;
                card.classList.add('dragging');
                setTimeout(() => card.style.display = 'none', 0);
            });

            card.addEventListener('dragend', () => {
                card.classList.remove('dragging');
                card.style.display = 'block';
                draggedCard = null;
                updateKanbanBadges();
            });
        });

        containers.forEach(container => {
            container.addEventListener('dragover', (e) => {
                e.preventDefault();
                const afterElement = getDragAfterElement(container, e.clientY);
                if (afterElement == null) {
                    container.appendChild(draggedCard);
                } else {
                    container.insertBefore(draggedCard, afterElement);
                }
            });
        });

        function getDragAfterElement(container, y) {
            const draggableElements = [...container.querySelectorAll('.card:not(.dragging)')];
            return draggableElements.reduce((closest, child) => {
                const box = child.getBoundingClientRect();
                const offset = y - box.top - box.height / 2;
                if (offset < 0 && offset > closest.offset) {
                    return { offset: offset, element: child };
                } else {
                    return closest;
                }
            }, { offset: Number.NEGATIVE_INFINITY }).element;
        }

        function updateKanbanBadges() {
            const columns = document.querySelectorAll('.kanban-column');
            columns.forEach(col => {
                const badge = col.querySelector('.badge');
                const count = col.querySelectorAll('.card').length;
                if (badge) badge.textContent = count;
            });
        }
    }

    initKanbanDragAndDrop();
    updateCustomSelects();
});

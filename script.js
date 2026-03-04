/**
 * DOD NEXUS GROUP - SISTEMA ULTRA AVANÇADO
 * Backend + Banco de Dados em Tempo Real
 * Versão: 3.0.0
 */

// ===============================================
// 1. BANCO DE DADOS EM TEMPO REAL (INDEXEDDB + LOCALSTORAGE)
// ===============================================

class DODDatabase {
    constructor() {
        this.dbName = 'DODNexusDB';
        this.dbVersion = 1;
        this.db = null;
        this.stores = {
            users: 'users',
            messages: 'messages',
            projects: 'projects',
            notifications: 'notifications',
            analytics: 'analytics'
        };
        this.init();
    }

    async init() {
        try {
            // Tenta conectar ao IndexedDB
            const request = indexedDB.open(this.dbName, this.dbVersion);

            request.onerror = (event) => {
                console.error('Erro ao abrir IndexedDB:', event.target.error);
                // Fallback para localStorage
                this.useLocalStorage = true;
            };

            request.onsuccess = (event) => {
                this.db = event.target.result;
                this.useLocalStorage = false;
                console.log('✅ IndexedDB conectado com sucesso');
                this.migrateLocalStorage();
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                
                // Criar stores
                if (!db.objectStoreNames.contains(this.stores.users)) {
                    const userStore = db.createObjectStore(this.stores.users, { keyPath: 'id', autoIncrement: true });
                    userStore.createIndex('email', 'email', { unique: true });
                    userStore.createIndex('username', 'username', { unique: true });
                }

                if (!db.objectStoreNames.contains(this.stores.messages)) {
                    const messageStore = db.createObjectStore(this.stores.messages, { keyPath: 'id', autoIncrement: true });
                    messageStore.createIndex('timestamp', 'timestamp');
                    messageStore.createIndex('sender', 'sender');
                    messageStore.createIndex('receiver', 'receiver');
                }

                if (!db.objectStoreNames.contains(this.stores.projects)) {
                    const projectStore = db.createObjectStore(this.stores.projects, { keyPath: 'id', autoIncrement: true });
                    projectStore.createIndex('division', 'division');
                    projectStore.createIndex('status', 'status');
                }

                if (!db.objectStoreNames.contains(this.stores.notifications)) {
                    const notifStore = db.createObjectStore(this.stores.notifications, { keyPath: 'id', autoIncrement: true });
                    notifStore.createIndex('userId', 'userId');
                    notifStore.createIndex('read', 'read');
                }

                if (!db.objectStoreNames.contains(this.stores.analytics)) {
                    const analyticsStore = db.createObjectStore(this.stores.analytics, { keyPath: 'id', autoIncrement: true });
                    analyticsStore.createIndex('timestamp', 'timestamp');
                }
            };

        } catch (error) {
            console.error('Erro na inicialização do banco:', error);
            this.useLocalStorage = true;
        }
    }

    // ===============================================
    // 2. MÉTODOS CRUD GENÉRICOS
    // ===============================================

    async create(storeName, data) {
        if (this.useLocalStorage) {
            return this.createLocal(storeName, data);
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction([storeName], 'readwrite');
                const store = transaction.objectStore(storeName);
                
                data.id = Date.now() + Math.random().toString(36);
                data.createdAt = new Date().toISOString();
                data.updatedAt = new Date().toISOString();

                const request = store.add(data);

                request.onsuccess = () => {
                    this.syncAcrossDevices('create', storeName, data);
                    resolve(data);
                };

                request.onerror = (event) => reject(event.target.error);
            } catch (error) {
                reject(error);
            }
        });
    }

    async read(storeName, id) {
        if (this.useLocalStorage) {
            return this.readLocal(storeName, id);
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction([storeName], 'readonly');
                const store = transaction.objectStore(storeName);
                const request = store.get(id);

                request.onsuccess = () => resolve(request.result);
                request.onerror = (event) => reject(event.target.error);
            } catch (error) {
                reject(error);
            }
        });
    }

    async readAll(storeName, query = {}) {
        if (this.useLocalStorage) {
            return this.readAllLocal(storeName, query);
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction([storeName], 'readonly');
                const store = transaction.objectStore(storeName);
                const request = store.getAll();

                request.onsuccess = () => {
                    let results = request.result;
                    
                    // Aplicar filtros se houver
                    if (Object.keys(query).length > 0) {
                        results = results.filter(item => {
                            return Object.entries(query).every(([key, value]) => item[key] === value);
                        });
                    }

                    resolve(results);
                };

                request.onerror = (event) => reject(event.target.error);
            } catch (error) {
                reject(error);
            }
        });
    }

    async update(storeName, id, data) {
        if (this.useLocalStorage) {
            return this.updateLocal(storeName, id, data);
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction([storeName], 'readwrite');
                const store = transaction.objectStore(storeName);
                
                data.updatedAt = new Date().toISOString();

                const request = store.put({ ...data, id });

                request.onsuccess = () => {
                    this.syncAcrossDevices('update', storeName, data);
                    resolve(data);
                };

                request.onerror = (event) => reject(event.target.error);
            } catch (error) {
                reject(error);
            }
        });
    }

    async delete(storeName, id) {
        if (this.useLocalStorage) {
            return this.deleteLocal(storeName, id);
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction([storeName], 'readwrite');
                const store = transaction.objectStore(storeName);
                const request = store.delete(id);

                request.onsuccess = () => {
                    this.syncAcrossDevices('delete', storeName, { id });
                    resolve(true);
                };

                request.onerror = (event) => reject(event.target.error);
            } catch (error) {
                reject(error);
            }
        });
    }

    // ===============================================
    // 3. FALLBACK PARA LOCALSTORAGE
    // ===============================================

    createLocal(storeName, data) {
        const key = `${storeName}_${Date.now()}`;
        data.id = key;
        data.createdAt = new Date().toISOString();
        data.updatedAt = new Date().toISOString();
        
        localStorage.setItem(key, JSON.stringify(data));
        
        // Manter índice
        const index = this.getLocalIndex(storeName);
        index.push(key);
        localStorage.setItem(`${storeName}_index`, JSON.stringify(index));
        
        return Promise.resolve(data);
    }

    readLocal(storeName, id) {
        const data = localStorage.getItem(id);
        return Promise.resolve(data ? JSON.parse(data) : null);
    }

    readAllLocal(storeName, query = {}) {
        const index = this.getLocalIndex(storeName);
        const results = [];
        
        for (const key of index) {
            const item = JSON.parse(localStorage.getItem(key));
            if (item) {
                let matches = true;
                for (const [k, v] of Object.entries(query)) {
                    if (item[k] !== v) {
                        matches = false;
                        break;
                    }
                }
                if (matches) results.push(item);
            }
        }
        
        return Promise.resolve(results);
    }

    updateLocal(storeName, id, data) {
        const existing = localStorage.getItem(id);
        if (existing) {
            const updated = { ...JSON.parse(existing), ...data, updatedAt: new Date().toISOString() };
            localStorage.setItem(id, JSON.stringify(updated));
            return Promise.resolve(updated);
        }
        return Promise.resolve(null);
    }

    deleteLocal(storeName, id) {
        localStorage.removeItem(id);
        
        const index = this.getLocalIndex(storeName);
        const newIndex = index.filter(key => key !== id);
        localStorage.setItem(`${storeName}_index`, JSON.stringify(newIndex));
        
        return Promise.resolve(true);
    }

    getLocalIndex(storeName) {
        const index = localStorage.getItem(`${storeName}_index`);
        return index ? JSON.parse(index) : [];
    }

    // ===============================================
    // 4. SINCRONIZAÇÃO ENTRE DISPOSITIVOS
    // ===============================================

    syncAcrossDevices(action, storeName, data) {
        // Usar BroadcastChannel para comunicação entre abas
        const channel = new BroadcastChannel('dodnexus_sync');
        channel.postMessage({
            action,
            storeName,
            data,
            timestamp: Date.now()
        });
    }

    migrateLocalStorage() {
        // Migrar dados do localStorage para IndexedDB
        const stores = Object.values(this.stores);
        
        stores.forEach(storeName => {
            const index = this.getLocalIndex(storeName);
            index.forEach(async key => {
                const data = localStorage.getItem(key);
                if (data) {
                    const parsed = JSON.parse(data);
                    await this.create(storeName, parsed);
                    localStorage.removeItem(key);
                }
            });
            localStorage.removeItem(`${storeName}_index`);
        });
    }
}

// ===============================================
// 5. SISTEMA DE AUTENTICAÇÃO
// ===============================================

class AuthSystem {
    constructor(db) {
        this.db = db;
        this.currentUser = null;
        this.sessionToken = null;
        this.init();
    }

    init() {
        // Verificar sessão existente
        const savedSession = localStorage.getItem('dodnexus_session');
        if (savedSession) {
            const session = JSON.parse(savedSession);
            if (session.expires > Date.now()) {
                this.currentUser = session.user;
                this.sessionToken = session.token;
            }
        }

        // Escutar mudanças de autenticação entre abas
        const channel = new BroadcastChannel('dodnexus_auth');
        channel.onmessage = (event) => {
            if (event.data.type === 'logout') {
                this.currentUser = null;
                this.sessionToken = null;
                this.updateUI();
            } else if (event.data.type === 'login') {
                this.currentUser = event.data.user;
                this.sessionToken = event.data.token;
                this.updateUI();
            }
        };
    }

    async register(userData) {
        try {
            // Validar dados
            if (!userData.username || !userData.email || !userData.password) {
                throw new Error('Todos os campos são obrigatórios');
            }

            if (userData.password.length < 6) {
                throw new Error('A senha deve ter pelo menos 6 caracteres');
            }

            // Verificar se usuário já existe
            const existingUsers = await this.db.readAll(this.db.stores.users);
            if (existingUsers.find(u => u.email === userData.email)) {
                throw new Error('Email já cadastrado');
            }

            if (existingUsers.find(u => u.username === userData.username)) {
                throw new Error('Nome de usuário já existe');
            }

            // Criar usuário
            const user = {
                username: userData.username,
                email: userData.email,
                password: this.hashPassword(userData.password),
                role: 'user',
                avatar: `https://ui-avatars.com/api/?name=${userData.username}&background=D4AF37&color=0A0A0A`,
                createdAt: new Date().toISOString(),
                lastLogin: null,
                preferences: {
                    theme: 'dark',
                    notifications: true
                }
            };

            const created = await this.db.create(this.db.stores.users, user);
            
            // Criar notificação de boas-vindas
            await this.db.create(this.db.stores.notifications, {
                userId: created.id,
                title: 'Bem-vindo ao DOD Nexus!',
                message: 'Sua conta foi criada com sucesso.',
                type: 'success',
                read: false
            });

            return { success: true, user: created };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    async login(email, password) {
        try {
            const users = await this.db.readAll(this.db.stores.users);
            const user = users.find(u => u.email === email);

            if (!user || !this.verifyPassword(password, user.password)) {
                throw new Error('Email ou senha inválidos');
            }

            // Atualizar último login
            user.lastLogin = new Date().toISOString();
            await this.db.update(this.db.stores.users, user.id, user);

            // Criar sessão
            this.currentUser = user;
            this.sessionToken = this.generateToken();

            localStorage.setItem('dodnexus_session', JSON.stringify({
                user,
                token: this.sessionToken,
                expires: Date.now() + 24 * 60 * 60 * 1000 // 24 horas
            }));

            // Notificar outras abas
            const channel = new BroadcastChannel('dodnexus_auth');
            channel.postMessage({
                type: 'login',
                user,
                token: this.sessionToken
            });

            return { success: true, user };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    logout() {
        this.currentUser = null;
        this.sessionToken = null;
        localStorage.removeItem('dodnexus_session');

        // Notificar outras abas
        const channel = new BroadcastChannel('dodnexus_auth');
        channel.postMessage({ type: 'logout' });

        NotificationSystem.show('Logout realizado com sucesso', 'info');
    }

    hashPassword(password) {
        // Simulação de hash (em produção usar bcrypt)
        return btoa(password + '_dodnexus_salt');
    }

    verifyPassword(password, hash) {
        // Simulação de verificação
        return this.hashPassword(password) === hash;
    }

    generateToken() {
        return 'token_' + Math.random().toString(36).substr(2) + Date.now().toString(36);
    }

    isAuthenticated() {
        return !!this.currentUser;
    }

    updateUI() {
        // Atualizar interface baseado no estado de autenticação
        const loginBtn = document.querySelector('.btn-outline');
        const registerBtn = document.querySelector('.btn-primary');
        const userMenu = document.querySelector('.user-menu');

        if (this.isAuthenticated()) {
            if (loginBtn) loginBtn.style.display = 'none';
            if (registerBtn) registerBtn.style.display = 'none';
            if (userMenu) {
                userMenu.style.display = 'flex';
                userMenu.querySelector('.username').textContent = this.currentUser.username;
            }
        } else {
            if (loginBtn) loginBtn.style.display = 'flex';
            if (registerBtn) registerBtn.style.display = 'flex';
            if (userMenu) userMenu.style.display = 'none';
        }
    }
}

// ===============================================
// 6. SISTEMA DE CHAT EM TEMPO REAL
// ===============================================

class ChatSystem {
    constructor(db, auth) {
        this.db = db;
        this.auth = auth;
        this.messages = [];
        this.listeners = [];
        this.init();
    }

    init() {
        // Escutar mensagens em tempo real
        const channel = new BroadcastChannel('dodnexus_chat');
        channel.onmessage = (event) => {
            if (event.data.type === 'new_message') {
                this.messages.push(event.data.message);
                this.notifyListeners();
            }
        };
    }

    async sendMessage(receiver, content) {
        if (!this.auth.isAuthenticated()) {
            throw new Error('Usuário não autenticado');
        }

        const message = {
            sender: this.auth.currentUser.id,
            senderName: this.auth.currentUser.username,
            receiver,
            content,
            timestamp: new Date().toISOString(),
            read: false
        };

        const saved = await this.db.create(this.db.stores.messages, message);
        this.messages.push(saved);

        // Notificar outras abas
        const channel = new BroadcastChannel('dodnexus_chat');
        channel.postMessage({
            type: 'new_message',
            message: saved
        });

        // Criar notificação para o receptor
        await this.db.create(this.db.stores.notifications, {
            userId: receiver,
            title: 'Nova mensagem',
            message: `Você recebeu uma mensagem de ${this.auth.currentUser.username}`,
            type: 'info',
            read: false
        });

        return saved;
    }

    async getMessages(userId) {
        if (!this.auth.isAuthenticated()) return [];

        const allMessages = await this.db.readAll(this.db.stores.messages);
        return allMessages.filter(m => 
            (m.sender === this.auth.currentUser.id && m.receiver === userId) ||
            (m.sender === userId && m.receiver === this.auth.currentUser.id)
        ).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    }

    async markAsRead(messageId) {
        const message = await this.db.read(this.db.stores.messages, messageId);
        if (message) {
            message.read = true;
            await this.db.update(this.db.stores.messages, messageId, message);
        }
    }

    addListener(callback) {
        this.listeners.push(callback);
    }

    notifyListeners() {
        this.listeners.forEach(callback => callback(this.messages));
    }
}

// ===============================================
// 7. SISTEMA DE NOTIFICAÇÕES
// ===============================================

class NotificationSystem {
    static container = null;

    static init() {
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.className = 'notification-container';
            document.body.appendChild(this.container);
        }
    }

    static show(message, type = 'info', duration = 5000) {
        this.init();

        const icons = {
            success: '✅',
            error: '❌',
            warning: '⚠️',
            info: 'ℹ️'
        };

        const titles = {
            success: 'Sucesso!',
            error: 'Erro!',
            warning: 'Aviso!',
            info: 'Informação'
        };

        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <div class="notification-icon">${icons[type]}</div>
            <div class="notification-content">
                <div class="notification-title">${titles[type]}</div>
                <div class="notification-message">${message}</div>
            </div>
            <button class="notification-close" onclick="this.parentElement.remove()">×</button>
        `;

        this.container.appendChild(notification);

        // Auto-remover após duration
        setTimeout(() => {
            if (notification.parentNode) {
                notification.style.animation = 'fadeOut 0.3s ease forwards';
                setTimeout(() => notification.remove(), 300);
            }
        }, duration);
    }

    static success(message) {
        this.show(message, 'success');
    }

    static error(message) {
        this.show(message, 'error');
    }

    static warning(message) {
        this.show(message, 'warning');
    }

    static info(message) {
        this.show(message, 'info');
    }
}

// ===============================================
// 8. SISTEMA DE ANALYTICS
// ===============================================

class AnalyticsSystem {
    constructor(db) {
        this.db = db;
        this.events = [];
    }

    async trackEvent(eventName, data = {}) {
        const event = {
            name: eventName,
            data,
            timestamp: new Date().toISOString(),
            userAgent: navigator.userAgent,
            language: navigator.language,
            screenSize: `${window.innerWidth}x${window.innerHeight}`
        };

        await this.db.create(this.db.stores.analytics, event);
        this.events.push(event);
    }

    async getStats() {
        const events = await this.db.readAll(this.db.stores.analytics);
        
        return {
            totalEvents: events.length,
            uniqueUsers: new Set(events.map(e => e.data.userId)).size,
            eventsByType: this.groupBy(events, 'name'),
            eventsByHour: this.groupByHour(events),
            popularPages: this.getPopularPages(events)
        };
    }

    groupBy(events, key) {
        return events.reduce((acc, event) => {
            acc[event[key]] = (acc[event[key]] || 0) + 1;
            return acc;
        }, {});
    }

    groupByHour(events) {
        const hours = {};
        events.forEach(event => {
            const hour = new Date(event.timestamp).getHours();
            hours[hour] = (hours[hour] || 0) + 1;
        });
        return hours;
    }

    getPopularPages(events) {
        const pageViews = events
            .filter(e => e.name === 'page_view')
            .reduce((acc, e) => {
                const page = e.data.page;
                acc[page] = (acc[page] || 0) + 1;
                return acc;
            }, {});

        return Object.entries(pageViews)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([page, views]) => ({ page, views }));
    }
}

// ===============================================
// 9. SISTEMA DE CARREGAMENTO
// ===============================================

class LoadingSystem {
    static overlay = null;

    static show(message = 'Carregando...') {
        if (!this.overlay) {
            this.overlay = document.createElement('div');
            this.overlay.className = 'loading-overlay';
            this.overlay.innerHTML = `
                <div class="loading-spinner"></div>
                <div class="loading-text">${message}</div>
            `;
            document.body.appendChild(this.overlay);
        }
    }

    static hide() {
        if (this.overlay) {
            this.overlay.remove();
            this.overlay = null;
        }
    }

    static async withLoading(promise, message = 'Carregando...') {
        this.show(message);
        try {
            const result = await promise;
            return result;
        } finally {
            this.hide();
        }
    }
}

// ===============================================
// 10. SISTEMA DE MODAIS
// ===============================================

class ModalSystem {
    static show(options) {
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';

        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.innerHTML = `
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
            <h2 class="modal-title">${options.title || 'Modal'}</h2>
            <div class="modal-content">${options.content || ''}</div>
            <div class="modal-actions">
                ${options.buttons ? options.buttons.map(btn => `
                    <button class="btn btn-${btn.type || 'secondary'}" onclick="${btn.onClick}">${btn.text}</button>
                `).join('') : ''}
            </div>
        `;

        overlay.appendChild(modal);
        document.body.appendChild(overlay);

        return overlay;
    }

    static alert(message, title = 'Aviso') {
        return this.show({
            title,
            content: message,
            buttons: [{
                text: 'OK',
                type: 'primary',
                onClick: 'this.closest(".modal-overlay").remove()'
            }]
        });
    }

    static confirm(message, onConfirm, onCancel, title = 'Confirmação') {
        return this.show({
            title,
            content: message,
            buttons: [
                {
                    text: 'Cancelar',
                    type: 'secondary',
                    onClick: `this.closest(".modal-overlay").remove(); ${onCancel ? onCancel + '()' : ''}`
                },
                {
                    text: 'Confirmar',
                    type: 'primary',
                    onClick: `this.closest(".modal-overlay").remove(); ${onConfirm}()`
                }
            ]
        });
    }
}
// ===============================================
// 11. SISTEMA PRINCIPAL DOD NEXUS
// ===============================================

class DODNexusSystem {
    constructor() {
        this.db = new DODDatabase();
        this.auth = new AuthSystem(this.db);
        this.chat = new ChatSystem(this.db, this.auth);
        this.analytics = new AnalyticsSystem(this.db);
        this.currentDivision = 'home';
        this.init();
    }

    async init() {
        console.log('🚀 Inicializando DOD Nexus System...');
        
        // Inicializar componentes
        this.initEventListeners();
        this.initRouter();
        this.renderDivisions();
        this.renderOrganograma();
        this.initBroadcastListeners();

        // Registrar analytics
        await this.analytics.trackEvent('system_init', { version: '3.0.0' });

        console.log('✅ Sistema inicializado com sucesso!');
        NotificationSystem.success('Bem-vindo ao DOD Nexus Group!');
    }

    // ===============================================
    // 12. ROTEAMENTO
    // ===============================================

    initRouter() {
        // Verificar hash na URL
        const hash = window.location.hash.slice(1);
        if (hash && hash !== 'home') {
            this.openDivision(hash);
        }

        // Escutar mudanças na hash
        window.addEventListener('hashchange', () => {
            const newHash = window.location.hash.slice(1);
            if (newHash) {
                this.openDivision(newHash);
            } else {
                this.showHome();
            }
        });
    }

    openDivision(divisionId) {
        // Esconder todas as seções
        document.querySelectorAll('.page-section').forEach(s => s.classList.add('hidden'));
        
        // Mostrar seção da divisão
        const section = document.getElementById(`page-${divisionId}`);
        if (section) {
            section.classList.remove('hidden');
            this.currentDivision = divisionId;
            window.location.hash = divisionId;

            // Carregar dados específicos da divisão
            this.loadDivisionData(divisionId);

            // Analytics
            this.analytics.trackEvent('division_view', { division: divisionId });
        } else {
            this.showHome();
        }
    }

    showHome() {
        document.querySelectorAll('.page-section').forEach(s => s.classList.add('hidden'));
        document.getElementById('home-section').classList.remove('hidden');
        this.currentDivision = 'home';
        window.location.hash = '';

        this.analytics.trackEvent('page_view', { page: 'home' });
    }

    goBack() {
        this.showHome();
    }

    // ===============================================
    // 13. CARREGAMENTO DE DADOS DAS DIVISÕES
    // ===============================================

    async loadDivisionData(divisionId) {
        LoadingSystem.show(`Carregando ${this.getDivisionName(divisionId)}...`);

        try {
            // Carregar projetos da divisão
            const projects = await this.db.readAll(this.db.stores.projects, { division: divisionId });
            
            // Atualizar estatísticas
            this.updateDivisionStats(divisionId, projects);

            // Renderizar grid específico
            this.renderDivisionGrid(divisionId, projects);

            NotificationSystem.success(`${this.getDivisionName(divisionId)} carregada com sucesso!`);
        } catch (error) {
            console.error('Erro ao carregar divisão:', error);
            NotificationSystem.error('Erro ao carregar dados da divisão');
        } finally {
            LoadingSystem.hide();
        }
    }

    getDivisionName(divisionId) {
        const names = {
            digital: 'DOD Digital',
            music: 'DOD Music',
            media: 'DOD Media',
            marketing: 'DOD Marketing',
            tech: 'DOD Tech',
            ventures: 'DOD Ventures'
        };
        return names[divisionId] || divisionId;
    }

    updateDivisionStats(divisionId, projects) {
        const stats = this.getDivisionStats(divisionId);
        const container = document.querySelector(`#page-${divisionId} .division-stats`);
        
        if (container) {
            container.innerHTML = stats.map(stat => `
                <div class="division-stat-card">
                    <span class="division-stat-number">${stat.value}</span>
                    <span class="division-stat-label">${stat.label}</span>
                </div>
            `).join('');
        }
    }

    getDivisionStats(divisionId) {
        const stats = {
            digital: [
                { value: '45+', label: 'Projetos' },
                { value: '120', label: 'Especialistas' },
                { value: '98%', label: 'Satisfação' }
            ],
            music: [
                { value: '28', label: 'Artistas' },
                { value: '15M', label: 'Streams' },
                { value: 'R$18M', label: 'Receita' }
            ],
            media: [
                { value: '15', label: 'Produções' },
                { value: '50M', label: 'Views' },
                { value: '12', label: 'Prêmios' }
            ],
            marketing: [
                { value: '85', label: 'Clientes' },
                { value: '230', label: 'Campanhas' },
                { value: '100M', label: 'Alcance' }
            ],
            tech: [
                { value: '12', label: 'Patentes' },
                { value: '8', label: 'Modelos IA' },
                { value: 'R$45M', label: 'P&D' }
            ],
            ventures: [
                { value: '23', label: 'Investimentos' },
                { value: '15', label: 'Startups' },
                { value: 'R$150M', label: 'Exit Value' }
            ]
        };
        return stats[divisionId] || [];
    }

    renderDivisionGrid(divisionId, projects) {
        // Implementar renderização específica para cada divisão
        const grids = {
            digital: this.renderDigitalGrid,
            music: this.renderMusicGrid,
            media: this.renderMediaGrid,
            marketing: this.renderMarketingGrid,
            tech: this.renderTechGrid,
            ventures: this.renderVenturesGrid
        };

        if (grids[divisionId]) {
            grids[divisionId].call(this, projects);
        }
    }

    renderDigitalGrid(projects) {
        const container = document.querySelector('#page-digital .services-grid');
        if (!container) return;

        const services = [
            { icon: '📱', title: 'Apps Mobile', desc: 'Apps nativos e híbridos para iOS e Android' },
            { icon: '💻', title: 'Web Development', desc: 'Sites e sistemas web de alta performance' },
            { icon: '🎨', title: 'UX/UI Design', desc: 'Experiências digitais intuitivas' },
            { icon: '☁️', title: 'Cloud Computing', desc: 'Soluções em nuvem escaláveis' }
        ];

        container.innerHTML = services.map(s => `
            <div class="service-card" onclick="system.showProjectModal('${s.title}')">
                <div class="service-icon">${s.icon}</div>
                <h3 class="service-title">${s.title}</h3>
                <p class="service-description">${s.desc}</p>
            </div>
        `).join('');
    }

    renderMusicGrid(projects) {
        const container = document.querySelector('#page-music .artists-grid');
        if (!container) return;

        const artists = [
            { name: 'Luna Star', icon: '🎤', listeners: '5.2M', album: 'Nexus (2024)' },
            { name: 'The Waves', icon: '🎸', listeners: '3.8M', album: 'Digital Love' },
            { name: 'DJ Nexus', icon: '🎹', listeners: '4.1M', album: 'Tour Mundial' }
        ];

        container.innerHTML = artists.map(a => `
            <div class="artist-card" onclick="system.showArtistModal('${a.name}')">
                <div class="artist-image">${a.icon}</div>
                <h3 class="artist-name">${a.name}</h3>
                <p class="artist-metric">${a.listeners} ouvintes</p>
                <p class="artist-album">${a.album}</p>
            </div>
        `).join('');
    }

    renderMediaGrid(projects) {
        const container = document.querySelector('#page-media .productions-grid');
        if (!container) return;

        const productions = [
            { title: 'Nexus: Origins', type: 'Série', rating: '9.5', views: '1.2M' },
            { title: 'Revolução Digital', type: 'Filme', rating: '9.0', views: '850K' },
            { title: 'Tech Visionaries', type: 'Série', rating: '9.3', views: '950K' }
        ];

        container.innerHTML = productions.map(p => `
            <div class="production-card" onclick="system.showProductionModal('${p.title}')">
                <span class="production-badge">${p.type}</span>
                <div class="production-icon">🎬</div>
                <h3 class="production-title">${p.title}</h3>
                <div class="production-meta">
                    <span>⭐ ${p.rating}</span>
                    <span>👥 ${p.views}</span>
                </div>
            </div>
        `).join('');
    }

    renderMarketingGrid(projects) {
        const container = document.querySelector('#page-marketing .cases-grid');
        if (!container) return;

        const cases = [
            { client: 'Nexus Bank', industry: 'Fintech', results: ['+245%', 'R$15M'] },
            { client: 'DOD Music', industry: 'Streaming', results: ['1.2M', '4.8★'] }
        ];

        container.innerHTML = cases.map(c => `
            <div class="case-card" onclick="system.showCaseModal('${c.client}')">
                <div class="case-icon">🏢</div>
                <h3 class="case-client">${c.client}</h3>
                <div class="case-industry">${c.industry}</div>
                <div class="case-results">
                    <div class="case-result-item">
                        <span class="case-result-value">${c.results[0]}</span>
                        <span class="case-result-label">Crescimento</span>
                    </div>
                    <div class="case-result-item">
                        <span class="case-result-value">${c.results[1]}</span>
                        <span class="case-result-label">ROI</span>
                    </div>
                </div>
            </div>
        `).join('');
    }

    renderTechGrid(projects) {
        const container = document.querySelector('#page-tech .tech-grid');
        if (!container) return;

        const techs = [
            { area: 'IA', desc: 'Machine Learning e Deep Learning', icon: '🤖' },
            { area: 'Blockchain', desc: 'Smart Contracts e Web3', icon: '🔗' },
            { area: 'IoT', desc: 'Internet das Coisas', icon: '🌐' }
        ];

        container.innerHTML = techs.map(t => `
            <div class="tech-card" onclick="system.showTechModal('${t.area}')">
                <div class="tech-icon">${t.icon}</div>
                <h3 class="tech-name">${t.area}</h3>
                <p class="tech-description">${t.desc}</p>
            </div>
        `).join('');
    }

    renderVenturesGrid(projects) {
        const container = document.querySelector('#page-ventures .investment-tiers');
        if (!container) return;

        const tiers = [
            { name: 'Seed', value: 'R$ 500k', features: ['Mentoria', 'Networking', 'Coworking'] },
            { name: 'Growth', value: 'R$ 2M', features: ['Marketing', 'Expansão', 'Tecnologia'] },
            { name: 'Scale-up', value: 'R$ 5M+', features: ['Aquisições', 'IPO', 'Parcerias'] }
        ];

        container.innerHTML = tiers.map((t, i) => `
            <div class="tier-card ${i === 1 ? 'featured' : ''}">
                <div class="tier-name">${t.name}</div>
                <div class="tier-value">${t.value}</div>
                <ul class="tier-features">
                    ${t.features.map(f => `<li>✓ ${f}</li>`).join('')}
                </ul>
                <button class="btn ${i === 1 ? 'btn-primary' : 'btn-outline'}" onclick="system.applyForInvestment('${t.name.toLowerCase()}')">
                    Aplicar
                </button>
            </div>
        `).join('');
    }
    
       // ===============================================
    // 14. MODAIS DE PROJETOS
    // ===============================================

    showProjectModal(projectName) {
        ModalSystem.show({
            title: projectName,
            content: `
                <p>Projeto em desenvolvimento pela DOD Digital.</p>
                <p>Para mais informações, entre em contato com nossa equipe.</p>
            `,
            buttons: [{
                text: 'Fechar',
                type: 'primary',
                onClick: 'this.closest(".modal-overlay").remove()'
            }]
        });
    }

    showArtistModal(artistName) {
        ModalSystem.show({
            title: artistName,
            content: `
                <p>Artista exclusivo da DOD Music.</p>
                <p>Ouça agora nas principais plataformas de streaming.</p>
            `,
            buttons: [{
                text: 'Ouvir',
                type: 'primary',
                onClick: 'window.open("https://open.spotify.com", "_blank")'
            }, {
                text: 'Fechar',
                type: 'secondary',
                onClick: 'this.closest(".modal-overlay").remove()'
            }]
        });
    }

    showProductionModal(productionTitle) {
        ModalSystem.show({
            title: productionTitle,
            content: `
                <p>Produção original da DOD Media.</p>
                <p>Disponível em nossa plataforma de streaming.</p>
            `,
            buttons: [{
                text: 'Assistir',
                type: 'primary',
                onClick: 'window.open("#", "_blank")'
            }, {
                text: 'Fechar',
                type: 'secondary',
                onClick: 'this.closest(".modal-overlay").remove()'
            }]
        });
    }

    showCaseModal(clientName) {
        ModalSystem.show({
            title: `Case ${clientName}`,
            content: `
                <p>Case de sucesso da DOD Marketing.</p>
                <p>Resultados comprovados com estratégias inovadoras.</p>
            `,
            buttons: [{
                text: 'Fechar',
                type: 'primary',
                onClick: 'this.closest(".modal-overlay").remove()'
            }]
        });
    }

    showTechModal(techArea) {
        ModalSystem.show({
            title: techArea,
            content: `
                <p>Área de pesquisa da DOD Tech.</p>
                <p>Inovação constante e desenvolvimento de novas tecnologias.</p>
            `,
            buttons: [{
                text: 'Fechar',
                type: 'primary',
                onClick: 'this.closest(".modal-overlay").remove()'
            }]
        });
    }

    // ===============================================
    // 15. INVESTIMENTOS
    // ===============================================

    applyForInvestment(tier) {
        if (!this.auth.isAuthenticated()) {
            ModalSystem.alert('Faça login para aplicar para investimento');
            return;
        }

        ModalSystem.confirm(
            `Deseja aplicar para o tier ${tier.toUpperCase()}?`,
            () => this.processInvestment(tier),
            null,
            'Confirmação de Investimento'
        );
    }

    async processInvestment(tier) {
        LoadingSystem.show('Processando sua aplicação...');

        try {
            await this.db.create(this.db.stores.projects, {
                name: `Investment Application - ${tier}`,
                division: 'ventures',
                status: 'pending',
                userId: this.auth.currentUser.id,
                tier: tier
            });

            NotificationSystem.success('Aplicação enviada com sucesso!');
        } catch (error) {
            NotificationSystem.error('Erro ao processar aplicação');
        } finally {
            LoadingSystem.hide();
        }
    }

    // ===============================================
    // 16. RENDERIZAÇÃO DA PÁGINA PRINCIPAL
    // ===============================================

    renderDivisions() {
        const container = document.getElementById('divisions-container');
        if (!container) return;

        const divisions = [
            { id: 'digital', icon: '🌐', name: 'DOD Digital', desc: 'Desenvolvimento de Web, Apps e Experiências Digitais.' },
            { id: 'music', icon: '🎵', name: 'DOD Music', desc: 'Produção Musical e Distribuição com blockchain.' },
            { id: 'media', icon: '🎬', name: 'DOD Media', desc: 'Produção Audiovisual e Conteúdo Premium.' },
            { id: 'marketing', icon: '📱', name: 'DOD Marketing', desc: 'Marketing Digital e Estratégias de Growth.' },
            { id: 'tech', icon: '💻', name: 'DOD Tech', desc: 'Pesquisa em IA, Blockchain e Tecnologias.' },
            { id: 'ventures', icon: '🚀', name: 'DOD Ventures', desc: 'Investimentos e Incubadora de Startups.' }
        ];

        container.innerHTML = divisions.map(div => {
            const stats = this.getDivisionStats(div.id);
            return `
                <div class="division-card" onclick="system.openDivision('${div.id}')">
                    <div class="division-icon">${div.icon}</div>
                    <h3 class="division-name">${div.name}</h3>
                    <p class="division-description">${div.desc}</p>
                    <div class="division-metrics">
                        <div class="division-metric">
                            <span class="metric-number">${stats[0].value}</span>
                            <span class="metric-text">${stats[0].label}</span>
                        </div>
                        <div class="division-metric">
                            <span class="metric-number">${stats[1].value}</span>
                            <span class="metric-text">${stats[1].label}</span>
                        </div>
                    </div>
                    <button class="division-button">Explorar</button>
                </div>
            `;
        }).join('');
    }

    renderOrganograma() {
        const container = document.getElementById('org-chart');
        if (!container) return;

        const executives = [
            { role: 'CEO', name: 'Duarte Osvaldo Duarte' },
            { role: 'COO', name: 'Diretor de Operações' },
            { role: 'CFO', name: 'Diretor Financeiro' },
            { role: 'CTO', name: 'Diretor de Tecnologia' },
            { role: 'CMO', name: 'Diretor de Marketing' },
            { role: 'CHRO', name: 'Diretor de RH' }
        ];

        container.innerHTML = `
            <div class="ceo-node">${executives[0].name}</div>
            <div class="executive-row">
                ${executives.slice(1, 4).map(exec => `
                    <div class="executive-card">
                        <div class="executive-role">${exec.role}</div>
                        <div class="executive-name">${exec.name}</div>
                    </div>
                `).join('')}
            </div>
            <div class="executive-row">
                ${executives.slice(4).map(exec => `
                    <div class="executive-card">
                        <div class="executive-role">${exec.role}</div>
                        <div class="executive-name">${exec.name}</div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    // ===============================================
    // 17. EVENT LISTENERS
    // ===============================================

    initEventListeners() {
        // Scroll effect
        window.addEventListener('scroll', () => {
            const header = document.querySelector('.header');
            if (header) {
                if (window.scrollY > 100) {
                    header.classList.add('scrolled');
                } else {
                    header.classList.remove('scrolled');
                }
            }
        });

        // Menu mobile
        const menuBtn = document.querySelector('.mobile-menu-btn');
        if (menuBtn) {
            menuBtn.addEventListener('click', () => this.toggleMobileMenu());
        }

        // Botões de voltar
        document.querySelectorAll('.back-button').forEach(btn => {
            btn.addEventListener('click', () => this.goBack());
        });
    }

    toggleMobileMenu() {
        const menu = document.querySelector('.nav-menu');
        const btn = document.querySelector('.mobile-menu-btn');
        
        if (menu && btn) {
            menu.classList.toggle('active');
            btn.classList.toggle('active');
        }
    }

    // ===============================================
    // 18. BROADCAST LISTENERS
    // ===============================================

    initBroadcastListeners() {
        // Escutar sincronização entre dispositivos
        const channel = new BroadcastChannel('dodnexus_sync');
        channel.onmessage = (event) => {
            const { action, storeName, data } = event.data;
            
            switch (action) {
                case 'create':
                    NotificationSystem.info(`Novo item adicionado em ${storeName}`);
                    break;
                case 'update':
                    NotificationSystem.info(`Item atualizado em ${storeName}`);
                    break;
                case 'delete':
                    NotificationSystem.info(`Item removido de ${storeName}`);
                    break;
            }
        };
    }

    // ===============================================
    // 19. FUNÇÕES PÚBLICAS
    // ===============================================

    openLogin() {
        if (this.auth.isAuthenticated()) {
            ModalSystem.alert('Você já está logado!');
            return;
        }

        ModalSystem.show({
            title: 'Login',
            content: `
                <div class="auth-container" style="margin:0;padding:0;background:transparent">
                    <div class="auth-tabs">
                        <button class="auth-tab active" onclick="system.showLoginForm()">Login</button>
                        <button class="auth-tab" onclick="system.showRegisterForm()">Registrar</button>
                    </div>
                    <div class="auth-form active" id="login-form">
                        <div class="form-group">
                            <label class="form-label">Email</label>
                            <input type="email" class="form-input" id="login-email" placeholder="seu@email.com">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Senha</label>
                            <input type="password" class="form-input" id="login-password" placeholder="••••••">
                        </div>
                        <button class="btn btn-primary btn-block" onclick="system.processLogin()">Entrar</button>
                    </div>
                    <div class="auth-form" id="register-form">
                        <div class="form-group">
                            <label class="form-label">Nome de usuário</label>
                            <input type="text" class="form-input" id="register-username" placeholder="usuario">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Email</label>
                            <input type="email" class="form-input" id="register-email" placeholder="seu@email.com">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Senha</label>
                            <input type="password" class="form-input" id="register-password" placeholder="••••••">
                        </div>
                        <button class="btn btn-primary btn-block" onclick="system.processRegister()">Registrar</button>
                    </div>
                </div>
            `,
            buttons: []
        });
    }

    showLoginForm() {
        document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
        document.querySelector('.auth-tab').classList.add('active');
        document.getElementById('login-form').classList.add('active');
    }

    showRegisterForm() {
        document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
        document.querySelectorAll('.auth-tab')[1].classList.add('active');
        document.getElementById('register-form').classList.add('active');
    }

    async processLogin() {
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;

        if (!email || !password) {
            NotificationSystem.error('Preencha todos os campos');
            return;
        }

        LoadingSystem.show('Fazendo login...');

        const result = await this.auth.login(email, password);
        
        if (result.success) {
            NotificationSystem.success('Login realizado com sucesso!');
            document.querySelector('.modal-overlay')?.remove();
        } else {
            NotificationSystem.error(result.error);
        }

        LoadingSystem.hide();
    }

    async processRegister() {
        const username = document.getElementById('register-username').value;
        const email = document.getElementById('register-email').value;
        const password = document.getElementById('register-password').value;

        if (!username || !email || !password) {
            NotificationSystem.error('Preencha todos os campos');
            return;
        }

        LoadingSystem.show('Criando conta...');

        const result = await this.auth.register({ username, email, password });
        
        if (result.success) {
            NotificationSystem.success('Conta criada com sucesso! Faça login.');
            this.showLoginForm();
        } else {
            NotificationSystem.error(result.error);
        }

        LoadingSystem.hide();
    }

    logout() {
        this.auth.logout();
    }

    openChat() {
        if (!this.auth.isAuthenticated()) {
            ModalSystem.alert('Faça login para usar o chat');
            return;
        }

        // Implementar chat modal
        ModalSystem.show({
            title: 'Chat DOD Nexus',
            content: `
                <div class="chat-container" style="margin:0;padding:0;background:transparent">
                    <div class="chat-messages" id="chat-messages">
                        <!-- Mensagens aparecerão aqui -->
                    </div>
                    <div class="chat-input-area">
                        <input type="text" class="chat-input" id="chat-input" placeholder="Digite sua mensagem...">
                        <button class="btn btn-primary" onclick="system.sendMessage()">Enviar</button>
                    </div>
                </div>
            `,
            buttons: []
        });

        this.loadChatMessages();
    }

    async loadChatMessages() {
        // Carregar últimas mensagens
        const users = await this.db.readAll(this.db.stores.users);
        const admin = users.find(u => u.role === 'admin');
        
        if (admin) {
            const messages = await this.chat.getMessages(admin.id);
            this.renderChatMessages(messages);
        }
    }

    renderChatMessages(messages) {
        const container = document.getElementById('chat-messages');
        if (!container) return;

        container.innerHTML = messages.map(m => `
            <div class="chat-message ${m.sender === this.auth.currentUser?.id ? 'sent' : 'received'}">
                <div>${m.content}</div>
                <div class="chat-message-info">
                    <span>${m.senderName}</span>
                    <span>${new Date(m.timestamp).toLocaleTimeString()}</span>
                </div>
            </div>
        `).join('');

        // Scroll para o final
        container.scrollTop = container.scrollHeight;
    }

    async sendMessage() {
        const input = document.getElementById('chat-input');
        const content = input.value.trim();

        if (!content) return;

        const users = await this.db.readAll(this.db.stores.users);
        const admin = users.find(u => u.role === 'admin');

        if (admin) {
            await this.chat.sendMessage(admin.id, content);
            input.value = '';
            this.loadChatMessages();
        }
    }

    exploreDivisions() {
        document.getElementById('divisoes')?.scrollIntoView({ behavior: 'smooth' });
    }

    watchVideo() {
        window.open('https://www.youtube.com/@DODNexus', '_blank');
    }
}

// ===============================================
// 20. INICIALIZAÇÃO GLOBAL
// ===============================================

// ===============================================
// INICIALIZAÇÃO GLOBAL - CORRIGIDA
// ===============================================

// Criar instância global imediatamente
window.system = new DODNexusSystem();

// Inicializar quando o DOM estiver pronto
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        window.system.init();
    });
} else {
    // DOM já carregado
    window.system.init();
}

// Exportar funções para onclick (FALLBACKS)
window.openDivision = (id) => window.system?.openDivision(id);
window.showHome = () => window.system?.showHome();
window.goBack = () => window.system?.goBack();
window.exploreDivisions = () => window.system?.exploreDivisions();
window.watchVideo = () => window.system?.watchVideo();
window.openLogin = () => window.system?.openLogin();
window.toggleMobileMenu = () => window.system?.toggleMobileMenu();
window.applyForInvestment = (tier) => window.system?.applyForInvestment(tier);

console.log('📦 Sistema carregado. Aguardando inicialização...');
// ==========================================
// SYNCHRONISATION SUPABASE ET TEMPS RÉEL (FORMATION IA)
// ==========================================


TrainingApp.prototype.detectRole = function() {
        const params = new URLSearchParams(window.location.search);
        const roleParam = params.get('role');
        const sessionParam = params.get('session') || params.get('code');
        
        if (roleParam === 'formateur') {
            this.role = 'formateur';
            if (sessionParam && !isNaN(parseInt(sessionParam, 10))) {
                this.sessionId = parseInt(sessionParam, 10);
            } else {
                const savedFormateurSession = localStorage.getItem('active_formateur_session_id');
                if (savedFormateurSession && !isNaN(parseInt(savedFormateurSession, 10))) {
                    this.sessionId = parseInt(savedFormateurSession, 10);
                } else {
                    // Générer un code de session à 4 chiffres (1000 à 9999)
                    this.sessionId = Math.floor(1000 + Math.random() * 9000);
                }
            }
            localStorage.setItem('active_formateur_session_id', this.sessionId);
        } else if (roleParam === 'stagiaire') {
            this.role = 'stagiaire';
            this.prenom = localStorage.getItem('stagiaire_prenom') || '';
            if (sessionParam && !isNaN(parseInt(sessionParam, 10))) {
                this.sessionId = parseInt(sessionParam, 10);
                localStorage.setItem('stagiaire_session_id', this.sessionId);
            } else {
                const savedStagiaireSession = localStorage.getItem('stagiaire_session_id');
                if (savedStagiaireSession && !isNaN(parseInt(savedStagiaireSession, 10))) {
                    this.sessionId = parseInt(savedStagiaireSession, 10);
                } else {
                    this.sessionId = null; // Un modal demandera le code au stagiaire
                }
            }
        } else {
            this.role = 'public';
            this.sessionId = null;
        }
        document.body.classList.add('role-' + this.role);
    }

TrainingApp.prototype.initSupabase = function() {
        const supabaseUrl = 'https://nkdgmxwznrrywwjwcsfk.supabase.co';
        const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5rZGdteHd6bnJyeXd3andjc2ZrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAzMTU3MDgsImV4cCI6MjA5NTg5MTcwOH0.PHEA2ngQkln67Vm55Cb8YtDc_RlbVadsGiZ4aNmMd3U';
        
        if (typeof supabase !== 'undefined') {
            this.supabase = supabase.createClient(supabaseUrl, supabaseKey);
        } else {
            console.warn("Supabase library not loaded. Running in local fallback mode.");
        }
    }

TrainingApp.prototype.initInteractivity = async function() {
        this.draftResponses = this.draftResponses || {};
        this.bindHtmlProjectorEvents();
        if (!this.supabase) return;

        // Bind panel close button
        const btnClosePanel = document.getElementById('btn-close-panel');
        if (btnClosePanel) {
            btnClosePanel.onclick = async () => {
                document.getElementById('interactivity-panel').classList.remove('open');
                if (this.role === 'formateur') {
                    if (this.activePoll) {
                        await this.stopPoll();
                    } else if (this.activeExercise) {
                        await this.stopActiveExercise();
                    }
                } else if (this.role === 'stagiaire') {
                    if (typeof this.updateStagiaireReopenButton === 'function') {
                        this.updateStagiaireReopenButton();
                    }
                }
            };
        }

        if (this.role === 'formateur') {
            const { data: { session } } = await this.supabase.auth.getSession();
            if (!session) {
                document.getElementById('admin-login-overlay').style.display = 'flex';
                this.bindAdminLoginEvents();
            } else {
                this.setupFormateurMode();
            }
        } else if (this.role === 'stagiaire') {
            if (!this.prenom) {
                document.getElementById('stagiaire-login-overlay').style.display = 'flex';
                this.bindStagiaireLoginEvents();
            } else {
                this.setupStagiaireMode();
            }
        } else {
            this.setupPublicMode();
        }
    }

TrainingApp.prototype.bindAdminLoginEvents = function() {
        const btnLogin = document.getElementById('btn-admin-login');
        const btnCancel = document.getElementById('btn-admin-cancel');
        const passwordInput = document.getElementById('admin-password-input');
        const errorDiv = document.getElementById('admin-login-error');

        const attemptLogin = async () => {
            const password = passwordInput.value;
            errorDiv.innerText = '';
            
            const { data, error } = await this.supabase.auth.signInWithPassword({
                email: 'admin@admin.fr',
                password: password
            });

            if (error) {
                errorDiv.innerText = 'Mot de passe incorrect.';
            } else {
                document.getElementById('admin-login-overlay').style.display = 'none';
                this.setupFormateurMode();
            }
        };

        btnLogin.onclick = attemptLogin;
        passwordInput.onkeydown = (e) => {
            if (e.key === 'Enter') attemptLogin();
        };

        btnCancel.onclick = () => {
            document.getElementById('admin-login-overlay').style.display = 'none';
            this.role = 'public';
            this.setupPublicMode();
            window.history.replaceState({}, document.title, window.location.pathname);
        };
    }

TrainingApp.prototype.bindStagiaireLoginEvents = function() {
        const btnLogin = document.getElementById('btn-stagiaire-login');
        const nameInput = document.getElementById('stagiaire-name-input');
        const pinInput = document.getElementById('stagiaire-pin-input');
        const errorDiv = document.getElementById('stagiaire-login-error');

        if (!this.sessionId && pinInput) {
            pinInput.style.display = 'block';
        }

        const attemptLogin = async () => {
            const name = nameInput ? nameInput.value.trim() : '';
            if (!name) {
                errorDiv.innerText = 'Le prénom ne peut pas être vide.';
                return;
            }
            if (name.length < 2) {
                errorDiv.innerText = 'Le prénom doit faire au moins 2 caractères.';
                return;
            }

            if (!this.sessionId && pinInput) {
                const pinVal = parseInt(pinInput.value.trim(), 10);
                if (isNaN(pinVal) || pinVal < 1000 || pinVal > 9999) {
                    errorDiv.innerText = 'Le code de session doit être un nombre à 4 chiffres (ex: 7492).';
                    return;
                }
                this.sessionId = pinVal;
                localStorage.setItem('stagiaire_session_id', this.sessionId);
            }
            
            localStorage.setItem('stagiaire_prenom', name);
            this.prenom = name;
            document.getElementById('stagiaire-login-overlay').style.display = 'none';
            this.setupStagiaireMode();
        };

        if (btnLogin) btnLogin.onclick = attemptLogin;
        if (nameInput) nameInput.onkeydown = (e) => {
            if (e.key === 'Enter') attemptLogin();
        };
        if (pinInput) pinInput.onkeydown = (e) => {
            if (e.key === 'Enter') attemptLogin();
        };
    }

TrainingApp.prototype.setupFormateurMode = async function() {
        console.log("Formateur connecté avec succès ! Session active :", this.sessionId);
        
        // Restaurer l'état de dépôt HTML si la session existe déjà (ex. F5 du formateur)
        if (this.supabase) {
            try {
                const { data: existingSession } = await this.supabase
                    .from('sessions')
                    .select('state')
                    .eq('id', this.sessionId)
                    .maybeSingle();
                const st = existingSession && existingSession.state;
                if (st && typeof st === 'object' && !st.closed) {
                    this.htmlDropOpen = !!st.htmlDropOpen;
                    this.htmlDropRound = Number(st.htmlDropRound) || 0;
                }
            } catch (e) {}

            // Option A : purger automatiquement les dépôts HTML, votes, présences et anciennes sessions
            if (typeof this.purgeOtherSessionsHtmlSubmissions === 'function') {
                await this.purgeOtherSessionsHtmlSubmissions();
            }
            try {
                await this.supabase.from('votes').delete().neq('session_id', this.sessionId);
                await this.supabase.from('presences').delete().neq('session_id', this.sessionId);
                await this.supabase.from('sessions').delete().neq('id', this.sessionId);
            } catch (e) {}

            await this.persistSessionState({
                themeId: 'home',
                slideIndex: 0,
                closed: false,
                showResults: false,
                revealState: 'hidden',
                poll: null,
                exerciseId: null,
                zoomPrenom: null,
                zoomOption: null,
                projectedHtml: null
            }, true);
        }

        // Afficher le QR Code et le Code PIN sur la page d'accueil
        const liveCard = document.getElementById('live-session-home-card');
        if (liveCard) {
            liveCard.style.display = 'block';
            
            let baseUrl = window.location.origin + window.location.pathname;
            if (baseUrl.startsWith('file:') || baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1')) {
                baseUrl = 'https://lecontrole.fr/';
            }
            if (!baseUrl.endsWith('/') && !baseUrl.endsWith('.html')) {
                baseUrl += '/';
            }
            const joinUrl = baseUrl + '?role=stagiaire&session=' + this.sessionId;
            
            const linkEl = document.getElementById('live-session-url');
            if (linkEl) {
                linkEl.href = joinUrl;
                linkEl.innerHTML = `<strong>${joinUrl}</strong> (Code PIN : <span style="color:var(--accent-purple); font-weight:800; font-size:1.1rem;">${this.sessionId}</span>)`;
            }
            const qrEl = document.getElementById('live-session-qr');
            if (qrEl) {
                if (typeof window.generateQrCodeDataUrl === 'function') {
                    qrEl.src = window.generateQrCodeDataUrl(joinUrl, 180);
                }
            }
        }

        // Afficher le bouton flottant de contrôle des votes
        const btnFloating = document.getElementById('btn-floating-poll');
        if (btnFloating) {
            btnFloating.style.display = 'flex';
            btnFloating.onclick = async () => {
                const panel = document.getElementById('interactivity-panel');
                const willOpen = !panel.classList.contains('open');
                if (willOpen) {
                    panel.classList.add('open');
                    
                    // Auto-start poll if we are on a theme with a quiz and nothing is active
                    if (!this.activePoll && !this.activeExercise) {
                        const theme = this.currentThemeIndex === -1 ? null : THEMES[this.currentThemeIndex];
                        const poll = theme ? INTERACTIVE_QUESTIONS.find(q => q.themeId === theme.id) : null;
                        if (poll) {
                            await this.startPoll(poll);
                        }
                    }
                    this.refreshFormateurPanel();
                } else {
                    panel.classList.remove('open');
                    // Auto-stop active poll or exercise when closing
                    if (this.activePoll) {
                        await this.stopPoll();
                    } else if (this.activeExercise) {
                        await this.stopActiveExercise();
                    }
                }
            };
        }

        // Activer le bouton et le canal de projection index.html
        this.bindHtmlProjectorEvents();
        this.initHtmlProjectorChannel();

        // Activer le dépôt de fichiers index.html des stagiaires
        if (typeof this.initHtmlDropFeature === 'function') {
            this.initHtmlDropFeature();
        }

        // Afficher le tableau de bord formateur d'accueil
        const formateurDashboard = document.getElementById('formateur-dashboard-container');
        if (formateurDashboard) {
            formateurDashboard.style.display = 'block';
        }

        // Activer le bouton de réinitialisation de session sur la page d'accueil
        const btnHomeReset = document.getElementById('btn-home-reset-session');
        if (btnHomeReset) {
            btnHomeReset.onclick = async () => {
                if (confirm("Êtes-vous sûr de vouloir tout réinitialiser ? Cela déconnectera tous les stagiaires et purgera intégralement les votes, présences, dépôts HTML et anciennes sessions.")) {
                    this.activePoll = null;
                    this.activeExercise = null;
                    this.revealState = 'hidden';
                    this.currentZoomedPrenom = null;
                    this.currentZoomedOption = null;
                    this.activeProjectedHtml = null;
                    this.projectedConsigne = null;
                    this.projectedStagiaire = null;
                    this.activeProjectionSlot = null;
                    this.localDisplayedSlot = null;
                    this.projectionHiddenLocally = false;
                    this.htmlDropOpen = false;
                    this.htmlDropRound = 0;
                    this.htmlSubmissions = [];
                    this.sessionState.show_results = false;
                    this.closeProjectedHtml();
                    if (typeof this.updateProjectionControlsUI === 'function') {
                        this.updateProjectionControlsUI();
                    }
                    if (this.supabase) {
                        // Purger intégralement votes, présences, dépôts HTML et anciennes sessions
                        await this.supabase.from('votes').delete().not('id', 'is', null);
                        await this.supabase.from('presences').delete().not('id', 'is', null);
                        await this.supabase.from('html_submissions').delete().not('id', 'is', null);
                        await this.supabase.from('sessions').delete().neq('id', this.sessionId);
                        // Réinitialiser la session courante en base de données
                        await this.persistSessionState();
                    }
                    const panel = document.getElementById('interactivity-panel');
                    if (panel) panel.classList.remove('open');
                    if (typeof this.updateHtmlDropFloatingUI === 'function') {
                        this.updateHtmlDropFloatingUI();
                    }
                    if (typeof this.renderFormateurDropModal === 'function') {
                        this.renderFormateurDropModal();
                    }
                    this.refreshFormateurPanel();
                    this.refreshPresenceList();
                }
            };
        }

        const btnHomeClose = document.getElementById('btn-home-close-session');
        if (btnHomeClose) {
            btnHomeClose.onclick = () => this.closeFormateurSession();
        }

        // Nettoyage périodique des absences (stagiaires déconnectés depuis 5 minutes pour éviter les déconnexions en arrière-plan)
        const cleanOldPresences = async () => {
            if (!this.supabase || !this.sessionId) return;
            const cutoff = new Date(Date.now() - 300 * 1000).toISOString();
            await this.supabase.from('presences').delete().eq('session_id', this.sessionId).lt('last_seen_at', cutoff);
        };
        cleanOldPresences();
        setInterval(cleanOldPresences, 15000);

        this.selectSlide = ((originalSelectSlide) => {
            return (themeIdx, slideIdx) => {
                // Clear active states and reset reveal state on slide change
                this.activePoll = null;
                this.activeExercise = null;
                this.revealState = 'hidden';
                this.currentZoomedPrenom = null;
                this.currentZoomedOption = null;
                this.sessionState.show_results = false;
                
                // Fermer le panneau sur changement de slide
                const panel = document.getElementById('interactivity-panel');
                if (panel) panel.classList.remove('open');
                
                originalSelectSlide.call(this, themeIdx, slideIdx);
                this.syncSessionState();
                this.refreshFormateurPanel();
            };
        })(this.selectSlide);

        this.syncSessionState();
        this.listenToPresenceAndVotes();
    }

TrainingApp.prototype.setupStagiaireMode = function() {
        console.log("Stagiaire connecté :", this.prenom);

        // Masquer la barre latérale pour la concentration
        const sidebar = document.getElementById('sidebar');
        if (sidebar) sidebar.style.display = 'none';

        // Masquer les boutons de navigation
        this.btnPrev.style.display = 'none';
        this.btnNext.style.display = 'none';

        // Lancer les battements de coeur de présence (toutes les 10s)
        this.updateHeartbeat();
        this.presenceInterval = setInterval(() => this.updateHeartbeat(), 10000);

        // Mettre à jour immédiatement la présence dès que l'onglet redevient actif/visible
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                this.updateHeartbeat();
                if (typeof this.updateStagiaireReopenButton === 'function') {
                    this.updateStagiaireReopenButton();
                }
            }
        });

        // S'abonner aux changements de sessions du formateur
        this.subscribeToSession();
        this.listenToPresenceAndVotes();

        // Écouter les projections index.html en direct
        this.bindHtmlProjectorEvents();
        this.initHtmlProjectorChannel();

        // Initialiser le bouton et la modale de dépôt index.html stagiaire
        if (typeof this.initHtmlDropFeature === 'function') {
            this.initHtmlDropFeature();
        }
    }

TrainingApp.prototype.setupPublicMode = function() {
        console.log("Mode public autonome actif (déconnecté de Supabase & sans pollution de session).");
        this.renderSidebar();
        this.themesGrid.innerHTML = '';
        this.renderHomeDashboard();
        // Ne PAS s'abonner aux canaux temps réel Supabase en mode public autonome
    }

TrainingApp.prototype.buildSessionStateObject = function(overrides = {}) {
        const theme = this.currentThemeIndex === -1 ? null : THEMES[this.currentThemeIndex];
        const activeThemeId = theme ? theme.id : 'home';

        let pollPayload = null;
        if (this.activePoll) {
            if (this.activePoll.type === 'test-libre') {
                pollPayload = {
                    kind: 'test-libre',
                    baseId: this.activePoll.baseId,
                    mode: this.activePoll.mode || 'text',
                    question: this.activePoll.question,
                    options: this.activePoll.options || null
                };
            } else if (this.activePoll.type === 'test-complet') {
                pollPayload = {
                    kind: 'test-complet',
                    id: this.activePoll.id,
                    maxThemeIdx: parseInt(String(this.activePoll.id).replace('test-idx-', ''), 10)
                };
            } else {
                pollPayload = {
                    kind: this.activePoll.type || 'quiz',
                    id: this.activePoll.id
                };
            }
        }

        const base = {
            themeId: activeThemeId,
            slideIndex: this.currentThemeIndex === -1 ? 0 : this.currentSlideIndex,
            closed: false,
            showResults: !!this.sessionState.show_results,
            revealState: this.revealState || 'hidden',
            poll: pollPayload,
            exerciseId: this.activeExercise ? this.activeExercise.id : null,
            zoomPrenom: this.currentZoomedPrenom || null,
            zoomOption: this.currentZoomedOption || null,
            projectedHtml: null,
            htmlDropOpen: !!this.htmlDropOpen,
            htmlDropRound: this.htmlDropRound || 0,
            projectedConsigneMeta: this.projectedConsigne
                ? { updatedAt: this.projectedConsigne.updatedAt, label: this.projectedConsigne.label || 'Consigne' }
                : null,
            projectedStagiaireMeta: this.projectedStagiaire
                ? {
                    submissionId: this.projectedStagiaire.submissionId || null,
                    prenom: this.projectedStagiaire.prenom,
                    filename: this.projectedStagiaire.filename || 'index.html',
                    updatedAt: this.projectedStagiaire.updatedAt
                }
                : null,
            activeProjectionSlot: this.activeProjectionSlot || null,
            projectionSeq: this.projectionSeq || 0
        };

        return Object.assign(base, overrides);
    };

TrainingApp.prototype.buildLegacyPollIdFromState = function(stateObj) {
        if (stateObj.closed) return 'session-closed';
        if (stateObj.projectedHtml) return 'html-projector-active';

        if (stateObj.poll) {
            if (stateObj.poll.kind === 'test-libre') {
                const legacyPayload = {
                    baseId: stateObj.poll.baseId,
                    mode: stateObj.poll.mode || 'text',
                    q: stateObj.poll.question,
                    options: stateObj.poll.options || null,
                    rev: stateObj.revealState || 'hidden',
                    zoom: stateObj.zoomPrenom || null,
                    zoomOpt: stateObj.zoomOption || null
                };
                return `test-libre-json:${encodeURIComponent(JSON.stringify(legacyPayload))}`;
            }

            const baseId = stateObj.poll.id;
            const rev = stateObj.revealState || 'hidden';
            if (stateObj.zoomOption) {
                return `${baseId}:${rev}:opt:${stateObj.zoomOption}`;
            }
            if (stateObj.zoomPrenom) {
                const suffix = rev !== 'hidden' ? `:${rev}` : '';
                return `${baseId}${suffix}:zoom:${stateObj.zoomPrenom}`;
            }
            return rev !== 'hidden' ? `${baseId}:${rev}` : baseId;
        }

        if (stateObj.exerciseId && stateObj.zoomPrenom) {
            return `exercise-zoom:${stateObj.zoomPrenom}`;
        }

        return null;
    };

TrainingApp.prototype.persistSessionState = async function(overrides = {}, upsertMode = false) {
        if (!this.supabase || this.role !== 'formateur' || !this.sessionId) return;
        const stateObj = this.buildSessionStateObject(overrides);
        const legacyPollId = this.buildLegacyPollIdFromState(stateObj);

        const rowPayload = {
            active_theme_id: stateObj.themeId,
            active_slide_index: stateObj.slideIndex,
            active_poll_id: legacyPollId,
            active_exercise_id: stateObj.exerciseId,
            show_results: !!(stateObj.poll || stateObj.exerciseId) && !!stateObj.showResults
        };

        if (this.supportsJsonState) {
            rowPayload.state = stateObj;
        }

        const runQuery = async (payload) => {
            if (upsertMode) {
                return await this.supabase.from('sessions').upsert({ id: this.sessionId, ...payload });
            }
            return await this.supabase.from('sessions').update(payload).eq('id', this.sessionId);
        };

        const { error } = await runQuery(rowPayload);
        if (error && this.supportsJsonState && (error.code === '42703' || error.code === 'PGRST204' || /state/i.test(String(error.message || '')))) {
            console.warn("Colonne sessions.state absente, bascule automatique sur le mode legacy :", error.message);
            this.supportsJsonState = false;
            delete rowPayload.state;
            await runQuery(rowPayload);
        }
    };

TrainingApp.prototype.syncSessionState = async function() {
        if (!this.supabase || this.role !== 'formateur') return;
        await this.persistSessionState();
    }

TrainingApp.prototype.updateHeartbeat = async function() {
        if (!this.supabase || this.role !== 'stagiaire' || !this.prenom) return;
        
        let presenceId = localStorage.getItem('stagiaire_presence_id');
        const now = new Date().toISOString();
        
        if (presenceId) {
            const { data, error } = await this.supabase.from('presences').update({
                last_seen_at: now
            }).eq('id', presenceId).select();
            
            if (error || !data || data.length === 0) {
                // L'utilisateur a été supprimé par le formateur
                localStorage.removeItem('stagiaire_presence_id');
                localStorage.removeItem('stagiaire_prenom');
                window.location.reload();
            }
        } else {
            const { data } = await this.supabase.from('presences').insert({
                session_id: this.sessionId,
                prenom: this.prenom,
                last_seen_at: now
            }).select();
            
            if (data && data[0]) {
                localStorage.setItem('stagiaire_presence_id', data[0].id);
            }
        }
    }

TrainingApp.prototype.subscribeToSession = function() {
        if (!this.supabase) return;
        
        // Listen to browser network changes for offline fallback
        window.addEventListener('offline', () => {
            const cached = localStorage.getItem('last_known_session_state');
            if (cached) {
                this.syncToPresenterState(JSON.parse(cached));
            }
        });
        
        this.supabase.from('sessions').select('*').eq('id', this.sessionId).single().then(({ data }) => {
            if (data) {
                localStorage.setItem('last_known_session_state', JSON.stringify(data));
                this.syncToPresenterState(data);
            }
        }).catch(() => {
            const cached = localStorage.getItem('last_known_session_state');
            if (cached) {
                this.syncToPresenterState(JSON.parse(cached));
            }
        });

        // Nettoyer tous les canaux préexistants sur l'instance Supabase pour éviter les erreurs de re-subscription
        if (this.supabase.getChannels) {
            try {
                const activeChannels = this.supabase.getChannels();
                activeChannels.forEach(ch => {
                    if (ch.topic === 'realtime:session-state-channel') {
                        this.supabase.removeChannel(ch);
                    }
                });
            } catch (e) {}
        }

        try {
            this.sessionSubscription = this.supabase.channel('session-state-channel')
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sessions', filter: 'id=eq.' + this.sessionId }, (payload) => {
                if (payload.new) {
                    localStorage.setItem('last_known_session_state', JSON.stringify(payload.new));
                    this.syncToPresenterState(payload.new);
                }
            });
            this.sessionSubscription.subscribe((status, err) => {
                if (err) console.log("Canal session en mode local/hors-ligne.");
            });
        } catch (e) {
            console.log("Canaux temps réel Supabase réduits (mode local ou hors-ligne).");
        }
    }

TrainingApp.prototype.syncToPresenterState = function(data) {
        const jsonState = (data.state && typeof data.state === 'object' && Object.keys(data.state).length > 0) ? data.state : null;

        if ((jsonState && jsonState.closed) || data.active_poll_id === 'session-closed') {
            if (this.role === 'stagiaire') {
                localStorage.removeItem('stagiaire_session_id');
                alert(`🔒 La session N° ${this.sessionId} a été clôturée par le formateur. Merci pour votre participation !`);
                window.location.href = window.location.pathname;
                return;
            }
        }

        const themeId = jsonState ? jsonState.themeId : data.active_theme_id;
        const slideIdx = jsonState ? jsonState.slideIndex : data.active_slide_index;
        this.sessionState.show_results = jsonState ? !!jsonState.showResults : data.show_results;

        // 1. Synchroniser le positionnement
        if (themeId === 'home') {
            if (this.currentThemeIndex !== -1) {
                this.currentThemeIndex = -1;
                this.currentSlideIndex = 0;
                this.showScreen('home');
            }
        } else {
            const themeIdx = THEMES.findIndex(t => t.id === themeId);
            if (themeIdx !== -1 && (this.currentThemeIndex !== themeIdx || this.currentSlideIndex !== slideIdx)) {
                this.currentThemeIndex = themeIdx;
                this.currentSlideIndex = slideIdx;
                this.showScreen('presentation');
                this.updateSidebarActiveState();
                this.renderSlide();
                this.updateProgressIndicator();
            }
        }

        // Synchronisation du dépôt HTML stagiaires & projection double-slot
        if (jsonState) {
            this.htmlDropOpen = !!jsonState.htmlDropOpen;
            this.htmlDropRound = Number(jsonState.htmlDropRound) || 0;
            if (typeof this.updateHtmlDropFloatingUI === 'function') {
                this.updateHtmlDropFloatingUI();
            }
            if (typeof this.syncProjectionSlotsFromState === 'function') {
                this.syncProjectionSlotsFromState(jsonState);
            }
        } else if (data.active_poll_id === 'html-projector-active') {
            if (this.role === 'stagiaire') {
                this.supabase.from('votes')
                    .select('reponse')
                    .eq('session_id', this.sessionId)
                    .eq('poll_id', 'projector_index_html')
                    .eq('prenom', '__HOST__')
                    .maybeSingle()
                    .then(({ data: vote }) => {
                        if (vote && vote.reponse) {
                            this.projectedConsigne = { html: vote.reponse, updatedAt: Date.now(), label: 'Consigne' };
                            this.localDisplayedSlot = 'consigne';
                            this.projectionHiddenLocally = false;
                            this.displayProjectedSlot('consigne');
                        }
                    });
            }
        } else {
            const overlay = document.getElementById('html-projector-fullscreen-overlay');
            if (overlay && overlay.style.display === 'flex' && this.role === 'stagiaire') {
                this.closeProjectedHtml();
            }
        }

        // 2. Synchroniser le sondage, quiz ou atelier libre
        this.activePoll = null;
        this.activeExercise = null;
        this.revealState = 'hidden';

        if (jsonState) {
            this.revealState = jsonState.revealState || 'hidden';
            const zoomedPrenom = jsonState.zoomPrenom || null;
            const zoomedOptionKey = jsonState.zoomOption || null;
            const p = jsonState.poll;

            if (p) {
                if (p.kind === 'test-libre') {
                    const testObj = {
                        id: p.baseId || 'test-libre-general',
                        baseId: p.baseId || 'test-libre-general',
                        type: 'test-libre',
                        mode: p.mode || 'text',
                        title: p.mode === 'choice' ? `Sondage Express 📊` : `Atelier libre / Échanges improvisés ✏️`,
                        question: p.question || "Proposez vos réponses ou remarques par écrit suite aux échanges en cours.",
                        options: p.options || null,
                        payload: {
                            baseId: p.baseId || 'test-libre-general',
                            mode: p.mode || 'text',
                            q: p.question,
                            options: p.options || null,
                            rev: this.revealState,
                            zoom: zoomedPrenom,
                            zoomOpt: zoomedOptionKey
                        }
                    };
                    this.activePoll = testObj;
                    if (this.role === 'stagiaire') {
                        this.showStagiaireFreeTestPanel(testObj, this.revealState);
                    } else if (this.role === 'formateur') {
                        this.refreshFormateurPanel();
                    } else if (this.role === 'public') {
                        this.showPublicFreeTestPanel(testObj, this.revealState);
                    }
                } else if (p.kind === 'test-complet') {
                    const maxThemeIdx = isNaN(p.maxThemeIdx) ? parseInt(String(p.id || '').replace('test-idx-', ''), 10) : p.maxThemeIdx;
                    const testQuestions = INTERACTIVE_QUESTIONS.filter(q => {
                        const tIdx = THEMES.findIndex(t => t.id === q.themeId);
                        return tIdx >= 0 && tIdx <= maxThemeIdx;
                    });
                    const testObj = {
                        id: p.id || `test-idx-${maxThemeIdx}`,
                        type: 'test-complet',
                        title: `Test Général (Thèmes 1 à ${maxThemeIdx + 1})`,
                        questions: testQuestions
                    };
                    this.activePoll = testObj;
                    if (this.role === 'stagiaire') {
                        this.showStagiaireTestPanel(testObj, this.revealState);
                    } else if (this.role === 'formateur') {
                        this.refreshFormateurPanel();
                    } else if (this.role === 'public') {
                        this.showPublicTestPanel(testObj, this.revealState);
                    }
                } else {
                    const poll = INTERACTIVE_QUESTIONS.find(q => q.id === p.id);
                    if (poll) {
                        this.activePoll = poll;
                        if (this.role === 'stagiaire') {
                            this.showStagiairePollPanel(poll, this.revealState);
                        } else if (this.role === 'formateur') {
                            this.refreshFormateurPanel();
                        } else if (this.role === 'public') {
                            this.showPublicPollPanel(poll, this.revealState);
                        }
                    }
                }
            } else if (jsonState.exerciseId) {
                const ex = EXERCISES_DATABASE.find(e => e.id === jsonState.exerciseId);
                if (ex) {
                    this.activeExercise = ex;
                    if (this.role === 'stagiaire') {
                        this.showStagiaireExercisePanel(ex, !!jsonState.showResults);
                    } else if (this.role === 'formateur') {
                        this.refreshFormateurPanel();
                    } else if (this.role === 'public') {
                        this.showPublicExercisePanel(ex, !!jsonState.showResults);
                    }
                }
            } else {
                this.closeInteractivityPanel();
            }

            if (zoomedOptionKey) {
                this.showOptionZoomOverlay(this.activePoll, zoomedOptionKey, this.revealState);
            } else if (zoomedPrenom) {
                let pollIdForQuery = null;
                if (this.activePoll && this.activePoll.type === 'test-libre') {
                    pollIdForQuery = this.activePoll.baseId;
                } else if (p && p.id) {
                    pollIdForQuery = p.id;
                } else if (jsonState.exerciseId) {
                    pollIdForQuery = `ex-${jsonState.exerciseId}`;
                }
                if (pollIdForQuery) {
                    this.supabase.from('votes')
                        .select('reponse')
                        .eq('session_id', this.sessionId)
                        .eq('poll_id', pollIdForQuery)
                        .eq('prenom', zoomedPrenom)
                        .maybeSingle()
                        .then(({ data: vote }) => {
                            if (vote) {
                                this.showZoomOverlay(zoomedPrenom, vote.reponse);
                            }
                        });
                }
            } else {
                this.hideZoomOverlay();
            }

            if (typeof this.updateStagiaireReopenButton === 'function') {
                this.updateStagiaireReopenButton();
            }
            return;
        }

        let activePollId = data.active_poll_id;
        let zoomedPrenom = null;
        let zoomedOptionKey = null;

        // 2.1 Détection prioritaire : Test Libre / Sondage JSON
        if (activePollId && activePollId.startsWith('test-libre-json:')) {
            try {
                const rawJson = decodeURIComponent(activePollId.replace('test-libre-json:', ''));
                const payload = JSON.parse(rawJson);
                this.revealState = payload.rev || 'hidden';
                zoomedPrenom = payload.zoom || null;
                zoomedOptionKey = payload.zoomOpt || null;

                const testObj = {
                    id: activePollId,
                    baseId: payload.baseId || 'test-libre-general',
                    type: 'test-libre',
                    mode: payload.mode || 'text',
                    title: payload.mode === 'choice' ? `Sondage Express 📊` : `Atelier libre / Échanges improvisés ✏️`,
                    question: payload.q || "Proposez vos réponses ou remarques par écrit suite aux échanges en cours.",
                    options: payload.options || null,
                    payload: payload
                };
                this.activePoll = testObj;

                if (this.role === 'stagiaire') {
                    this.showStagiaireFreeTestPanel(testObj, this.revealState);
                } else if (this.role === 'formateur') {
                    this.refreshFormateurPanel();
                } else if (this.role === 'public') {
                    this.showPublicFreeTestPanel(testObj, this.revealState);
                }
            } catch(e) {
                console.error("Erreur de parsing test-libre-json:", e);
            }
        } else if (activePollId && activePollId.startsWith('test-libre-')) {
            // 2.2 Rétrocompatibilité : Ancien format test-libre-
            let customQuestion = "Proposez vos réponses ou remarques par écrit suite aux échanges en cours.";
            let cleanTestId = activePollId;
            let revState = 'hidden';

            if (cleanTestId.includes(':zoom:')) {
                const zParts = cleanTestId.split(':zoom:');
                cleanTestId = zParts[0];
                zoomedPrenom = zParts[1];
            }
            if (cleanTestId.includes(':q:')) {
                const qParts = cleanTestId.split(':q:');
                cleanTestId = qParts[0];
                let rest = qParts[1];
                if (rest.includes(':')) {
                    const rParts = rest.split(':');
                    try { customQuestion = decodeURIComponent(rParts[0]); } catch(e) {}
                    revState = rParts[1];
                } else {
                    try { customQuestion = decodeURIComponent(rest); } catch(e) {}
                }
            } else if (cleanTestId.includes(':')) {
                const parts = cleanTestId.split(':');
                cleanTestId = parts[0];
                revState = parts[1];
            }

            this.revealState = revState;

            const testObj = {
                id: activePollId,
                baseId: cleanTestId,
                type: 'test-libre',
                mode: 'text',
                title: `Atelier libre / Échanges improvisés ✏️`,
                question: customQuestion,
                options: null,
                payload: { baseId: cleanTestId, mode: 'text', q: customQuestion, rev: revState, zoom: zoomedPrenom }
            };
            this.activePoll = testObj;

            if (this.role === 'stagiaire') {
                this.showStagiaireFreeTestPanel(testObj, this.revealState);
            } else if (this.role === 'formateur') {
                this.refreshFormateurPanel();
            } else if (this.role === 'public') {
                this.showPublicFreeTestPanel(testObj, this.revealState);
            }
        } else if (activePollId && activePollId.includes(':zoom:')) {
            const zoomParts = activePollId.split(':zoom:');
            const pollIdAndReveal = zoomParts[0];
            zoomedPrenom = zoomParts[1];
            
            if (pollIdAndReveal.includes(':')) {
                const parts = pollIdAndReveal.split(':');
                activePollId = parts[0];
                this.revealState = parts[1];
            } else {
                activePollId = pollIdAndReveal;
                this.revealState = 'hidden';
            }
        } else if (activePollId && activePollId.startsWith('exercise-zoom:')) {
            zoomedPrenom = activePollId.replace('exercise-zoom:', '');
            activePollId = null;
            this.revealState = 'hidden';
        } else {
            if (activePollId && activePollId.includes(':opt:')) {
                const optParts = activePollId.split(':opt:');
                activePollId = optParts[0];
                zoomedOptionKey = optParts[1];
            }
            if (activePollId && activePollId.includes(':')) {
                const parts = activePollId.split(':');
                activePollId = parts[0];
                this.revealState = parts[1];
            } else if (activePollId) {
                this.revealState = data.show_results ? 'answer' : 'hidden';
            }
        }

        // 2.3 Traitement des autres sondages / quiz prédéfinis
        if (activePollId && !activePollId.startsWith('test-libre')) {
            if (activePollId.startsWith('test-idx-')) {
                const maxThemeIdx = parseInt(activePollId.replace('test-idx-', ''), 10);
                const testQuestions = INTERACTIVE_QUESTIONS.filter(q => {
                    const tIdx = THEMES.findIndex(t => t.id === q.themeId);
                    return tIdx >= 0 && tIdx <= maxThemeIdx;
                });
                const testObj = {
                    id: activePollId,
                    type: 'test-complet',
                    title: `Test Général (Thèmes 1 à ${maxThemeIdx + 1})`,
                    questions: testQuestions
                };
                this.activePoll = testObj;
                if (this.role === 'stagiaire') {
                    this.showStagiaireTestPanel(testObj, this.revealState);
                } else if (this.role === 'formateur') {
                    this.refreshFormateurPanel();
                } else if (this.role === 'public') {
                    this.showPublicTestPanel(testObj, this.revealState);
                }
            } else {
                const poll = INTERACTIVE_QUESTIONS.find(q => q.id === activePollId);
                if (poll) {
                    this.activePoll = poll;
                    if (this.role === 'stagiaire') {
                        this.showStagiairePollPanel(poll, this.revealState);
                    } else if (this.role === 'formateur') {
                        this.refreshFormateurPanel();
                    } else if (this.role === 'public') {
                        this.showPublicPollPanel(poll, this.revealState);
                    }
                }
            }
        } else if (!activePollId && data.active_exercise_id) {
            const ex = EXERCISES_DATABASE.find(e => e.id === data.active_exercise_id);
            if (ex) {
                this.activeExercise = ex;
                if (this.role === 'stagiaire') {
                    this.showStagiaireExercisePanel(ex, data.show_results);
                } else if (this.role === 'formateur') {
                    this.refreshFormateurPanel();
                } else if (this.role === 'public') {
                    this.showPublicExercisePanel(ex, data.show_results);
                }
            }
        } else if (!activePollId && !data.active_exercise_id) {
            this.closeInteractivityPanel();
        }

        // 3. Gérer l'affichage du Zoom en temps réel (Stagiaire réponse OU Option Grand Écran)
        if (zoomedOptionKey) {
            this.showOptionZoomOverlay(this.activePoll, zoomedOptionKey, this.revealState);
        } else if (zoomedPrenom) {
            let pollIdForQuery = null;
            if (this.activePoll && this.activePoll.type === 'test-libre') {
                pollIdForQuery = this.activePoll.baseId;
            } else if (activePollId) {
                pollIdForQuery = activePollId;
            } else if (data.active_exercise_id) {
                pollIdForQuery = `ex-${data.active_exercise_id}`;
            }
            
            if (pollIdForQuery) {
                this.supabase.from('votes')
                    .select('reponse')
                    .eq('session_id', this.sessionId)
                    .eq('poll_id', pollIdForQuery)
                    .eq('prenom', zoomedPrenom)
                    .maybeSingle()
                    .then(({ data: vote }) => {
                        if (vote) {
                            this.showZoomOverlay(zoomedPrenom, vote.reponse);
                        }
                    });
            }
        } else {
            this.hideZoomOverlay();
        }
        if (typeof this.updateStagiaireReopenButton === 'function') {
            this.updateStagiaireReopenButton();
        }
    }
TrainingApp.prototype.closeFormateurSession = async function() {
    if (!this.supabase || this.role !== 'formateur') return;
    if (confirm(`Êtes-vous sûr de vouloir clôturer la session de formation N° ${this.sessionId} ? Tous les stagiaires connectés seront basculés en mode public autonome.`)) {
        try {
            this.htmlDropOpen = false;
            this.htmlDropRound = 0;
            this.projectedConsigne = null;
            this.projectedStagiaire = null;
            this.activeProjectionSlot = null;
            this.localDisplayedSlot = null;

            await this.persistSessionState({
                themeId: 'home',
                slideIndex: 0,
                closed: true,
                showResults: false,
                revealState: 'hidden',
                poll: null,
                exerciseId: null,
                zoomPrenom: null,
                zoomOption: null,
                projectedHtml: null,
                htmlDropOpen: false,
                htmlDropRound: 0,
                projectedConsigneMeta: null,
                projectedStagiaireMeta: null,
                activeProjectionSlot: null
            });

            await this.supabase.from('presences').delete().eq('session_id', this.sessionId);
            await this.supabase.from('votes').delete().eq('session_id', this.sessionId);
            await this.supabase.from('html_submissions').delete().eq('session_id', this.sessionId);
        } catch (e) {}

        localStorage.removeItem('active_formateur_session_id');
        alert(`La session N° ${this.sessionId} a été clôturée avec succès.`);
        window.location.href = window.location.pathname + '?role=formateur';
    }
};

// ==========================================
// PROJECTION INTERACTIVE DOUBLE-SLOT INDEX.HTML (CONSIGNE & RÉPONSE STAGIAIRE)
// ==========================================

TrainingApp.prototype.setProjectorInputMode = function(mode) {
    this._projectorInputMode = mode === 'paste' ? 'paste' : 'file';
    const btnFile = document.getElementById('btn-proj-mode-file');
    const btnPaste = document.getElementById('btn-proj-mode-paste');
    const filePane = document.getElementById('projector-file-pane');
    const pastePane = document.getElementById('projector-paste-pane');

    if (btnFile) btnFile.classList.toggle('active', this._projectorInputMode === 'file');
    if (btnPaste) btnPaste.classList.toggle('active', this._projectorInputMode === 'paste');
    if (filePane) filePane.style.display = this._projectorInputMode === 'file' ? 'block' : 'none';
    if (pastePane) pastePane.style.display = this._projectorInputMode === 'paste' ? 'block' : 'none';

    if (this._projectorInputMode === 'paste') {
        const input = document.getElementById('html-projector-code-input');
        if (input) setTimeout(() => input.focus(), 50);
    }
};

TrainingApp.prototype.handleProjectorFileSelected = function(file) {
    const infoEl = document.getElementById('projector-selected-file-info');
    const feedbackEl = document.getElementById('projector-modal-feedback');
    if (feedbackEl) {
        feedbackEl.innerText = '';
        feedbackEl.className = 'html-drop-feedback';
    }

    const name = String(file.name || 'index.html');
    const isHtmlExt = /\.html?$/i.test(name);
    const isHtmlMime = !file.type || file.type === 'text/html';
    if (!isHtmlExt && !isHtmlMime) {
        this._pendingConsigneFile = null;
        if (infoEl) infoEl.style.display = 'none';
        if (feedbackEl) {
            feedbackEl.innerText = '❌ Seuls les fichiers .html ou .htm sont acceptés.';
            feedbackEl.classList.add('error');
        }
        return;
    }

    const maxBytes = 2 * 1024 * 1024;
    if (file.size > maxBytes) {
        this._pendingConsigneFile = null;
        if (infoEl) infoEl.style.display = 'none';
        if (feedbackEl) {
            feedbackEl.innerText = `❌ Fichier trop volumineux (limite : 2 Mo).`;
            feedbackEl.classList.add('error');
        }
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        const content = String(reader.result || '');
        const byteLen = new TextEncoder().encode(content).length;
        if (!content.trim()) {
            this._pendingConsigneFile = null;
            if (infoEl) infoEl.style.display = 'none';
            if (feedbackEl) {
                feedbackEl.innerText = '❌ Le fichier sélectionné est vide.';
                feedbackEl.classList.add('error');
            }
            return;
        }
        if (byteLen > maxBytes) {
            this._pendingConsigneFile = null;
            if (infoEl) infoEl.style.display = 'none';
            if (feedbackEl) {
                feedbackEl.innerText = `❌ Contenu trop volumineux (limite : 2 Mo).`;
                feedbackEl.classList.add('error');
            }
            return;
        }
        this._pendingConsigneFile = { filename: name, html: content, sizeBytes: byteLen };
        const input = document.getElementById('html-projector-code-input');
        if (input) input.value = content;
        if (infoEl) {
            const sizeText = typeof this.formatBytes === 'function' ? this.formatBytes(byteLen) : `${Math.round(byteLen / 1024)} Ko`;
            infoEl.style.display = 'flex';
            infoEl.innerHTML = `<span>📄 <strong>${this.escapeHtml(name)}</strong> prêt à projeter</span><span>${sizeText}</span>`;
        }
    };
    reader.onerror = () => {
        if (feedbackEl) {
            feedbackEl.innerText = '❌ Impossible de lire ce fichier.';
            feedbackEl.classList.add('error');
        }
    };
    reader.readAsText(file, 'UTF-8');
};

TrainingApp.prototype.openHtmlProjectorModal = function() {
    const modal = document.getElementById('html-projector-modal');
    if (modal) {
        modal.style.display = 'flex';
        const feedbackEl = document.getElementById('projector-modal-feedback');
        if (feedbackEl) {
            feedbackEl.innerText = '';
            feedbackEl.className = 'html-drop-feedback';
        }
        const input = document.getElementById('html-projector-code-input');
        if (input && !input.value) {
            const saved = localStorage.getItem('saved_formateur_projected_html');
            if (saved) {
                input.value = saved;
            } else if (this.projectedConsigne && this.projectedConsigne.html) {
                input.value = this.projectedConsigne.html;
            }
        }
        this.setProjectorInputMode(this._projectorInputMode || 'file');
    }
};

TrainingApp.prototype.closeHtmlProjectorModal = function() {
    const modal = document.getElementById('html-projector-modal');
    if (modal) {
        modal.style.display = 'none';
    }
};

TrainingApp.prototype.startHtmlProjection = async function(customCode) {
    const input = document.getElementById('html-projector-code-input');
    const feedbackEl = document.getElementById('projector-modal-feedback');
    let code = '';
    let label = 'index.html';

    if (typeof customCode === 'string') {
        code = customCode.trim();
    } else if (this._projectorInputMode === 'file' && this._pendingConsigneFile && this._pendingConsigneFile.html) {
        code = this._pendingConsigneFile.html.trim();
        label = this._pendingConsigneFile.filename || 'index.html';
    } else {
        code = (input ? input.value : '').trim();
    }

    if (!code) {
        if (feedbackEl) {
            feedbackEl.innerText = '❌ Sélectionnez un fichier .html ou collez du code HTML avant de projeter.';
            feedbackEl.className = 'html-drop-feedback error';
        } else {
            alert("Veuillez sélectionner un fichier .html ou coller du code HTML avant de lancer la projection.");
        }
        return;
    }

    const now = Date.now();
    this.projectedConsigne = { html: code, updatedAt: now, label: label };
    this.activeProjectedHtml = code;
    this.projectionSeq = now;
    this.lastSeenProjectionSeq = now;
    this.activeProjectionSlot = 'consigne';
    this.localDisplayedSlot = 'consigne';
    this.projectionHiddenLocally = false;

    try {
        localStorage.setItem('saved_formateur_projected_html', code);
    } catch (e) {}
    this.closeHtmlProjectorModal();

    // 1. Afficher immédiatement sur l'écran local du formateur
    this.displayProjectedSlot('consigne');

    // 2. Persister le HTML sous votes(__HOST__) + métadonnées dans sessions.state
    if (this.supabase && this.role === 'formateur' && this.sessionId) {
        try {
            const { error: upsertErr } = await this.supabase.from('votes').upsert({
                session_id: this.sessionId,
                poll_id: 'projector_consigne_html',
                prenom: '__HOST__',
                reponse: code
            }, { onConflict: 'session_id,poll_id,prenom' });
            if (upsertErr) {
                console.warn("Erreur sauvegarde votes(projector_consigne_html):", upsertErr.message || upsertErr);
            }

            await this.persistSessionState();
        } catch (e) {
            console.warn("Erreur mise à jour Supabase pour Consigne index.html:", e);
        }
    }

    // 3. Diffuser en temps réel aux stagiaires via broadcast
    if (this.htmlProjectorChannel) {
        try {
            await this.htmlProjectorChannel.send({
                type: 'broadcast',
                event: 'project_slot',
                payload: {
                    slot: 'consigne',
                    html: code,
                    label: label,
                    updatedAt: now,
                    seq: now
                }
            });
        } catch (e) {
            console.warn("Échec d'envoi broadcast project_slot (consigne):", e);
        }
    }
};

TrainingApp.prototype.projectStagiaireHtml = async function(submission) {
    if (!submission || !submission.html_content) return;

    const now = Date.now();
    this.projectedStagiaire = {
        html: submission.html_content,
        prenom: submission.prenom || 'Stagiaire',
        filename: submission.filename || 'index.html',
        submissionId: submission.id || null,
        updatedAt: now
    };
    this.projectionSeq = now;
    this.lastSeenProjectionSeq = now;
    this.activeProjectionSlot = 'stagiaire';
    this.localDisplayedSlot = 'stagiaire';
    this.projectionHiddenLocally = false;

    if (typeof this.closeFormateurDropModal === 'function') {
        this.closeFormateurDropModal();
    }

    // 1. Afficher immédiatement sur l'écran du formateur par-dessus tout
    this.displayProjectedSlot('stagiaire');

    // 2. Persister sous votes(__HOST__) + métadonnées dans sessions.state
    if (this.supabase && this.role === 'formateur' && this.sessionId) {
        try {
            const { error: upsertErr } = await this.supabase.from('votes').upsert({
                session_id: this.sessionId,
                poll_id: 'projector_stagiaire_html',
                prenom: '__HOST__',
                reponse: submission.html_content
            }, { onConflict: 'session_id,poll_id,prenom' });
            if (upsertErr) {
                console.warn("Erreur sauvegarde votes(projector_stagiaire_html):", upsertErr.message || upsertErr);
            }

            await this.persistSessionState();
        } catch (e) {
            console.warn("Erreur mise à jour Supabase pour Réponse stagiaire index.html:", e);
        }
    }

    // 3. Diffuser en temps réel aux stagiaires
    if (this.htmlProjectorChannel) {
        try {
            await this.htmlProjectorChannel.send({
                type: 'broadcast',
                event: 'project_slot',
                payload: {
                    slot: 'stagiaire',
                    html: submission.html_content,
                    prenom: this.projectedStagiaire.prenom,
                    filename: this.projectedStagiaire.filename,
                    submissionId: this.projectedStagiaire.submissionId,
                    updatedAt: now,
                    seq: now
                }
            });
        } catch (e) {
            console.warn("Échec d'envoi broadcast project_slot (stagiaire):", e);
        }
    }
};

TrainingApp.prototype.displayProjectedSlot = function(slot) {
    const targetSlot = slot || this.localDisplayedSlot || this.activeProjectionSlot;
    const data = targetSlot === 'stagiaire' ? this.projectedStagiaire : this.projectedConsigne;
    if (!data || !data.html) return;

    this.localDisplayedSlot = targetSlot;
    this.projectionHiddenLocally = false;

    const overlay = document.getElementById('html-projector-fullscreen-overlay');
    const contentWrap = overlay ? overlay.querySelector('.html-projector-content') : null;
    if (!overlay || !contentWrap) return;

    const renderKey = `${targetSlot}:${data.updatedAt || 0}:${data.html.length}`;
    if (overlay.style.display === 'flex' && this._renderedProjectionKey === renderKey) {
        this.updateProjectionControlsUI();
        return;
    }

    overlay.style.display = 'flex';

    // Monter une iframe neuve pour éviter tout double rechargement ou état figé de srcdoc
    const newIframe = document.createElement('iframe');
    newIframe.id = 'html-projector-iframe';
    newIframe.setAttribute('sandbox', 'allow-scripts allow-modals allow-forms');
    newIframe.setAttribute('title', 'Projection index.html');
    contentWrap.innerHTML = '';
    contentWrap.appendChild(newIframe);
    newIframe.srcdoc = data.html;
    this._renderedProjectionKey = renderKey;

    this.updateProjectionControlsUI();
};

TrainingApp.prototype.displayProjectedHtml = function(code, isFormateur) {
    if (!code) return;
    this.projectedConsigne = { html: code, updatedAt: Date.now(), label: 'Consigne' };
    this.displayProjectedSlot('consigne');
};

TrainingApp.prototype.switchProjectionSlot = function(slot) {
    const target = slot === 'stagiaire' ? this.projectedStagiaire : this.projectedConsigne;
    if (!target || !target.html) return;
    this.displayProjectedSlot(slot);
};

TrainingApp.prototype.hideProjectionLocally = function() {
    this.projectionHiddenLocally = true;
    this.closeProjectedHtml();
    this.updateProjectionControlsUI();
};

TrainingApp.prototype.updateProjectionControlsUI = function() {
    const overlay = document.getElementById('html-projector-fullscreen-overlay');
    const isOpen = !!(overlay && overlay.style.display === 'flex');

    const hasConsigne = !!(this.projectedConsigne && this.projectedConsigne.html);
    const hasStagiaire = !!(this.projectedStagiaire && this.projectedStagiaire.html);

    const slotTabs = document.getElementById('projector-slot-tabs');
    const tabConsigne = document.getElementById('btn-switch-slot-consigne');
    const tabStagiaire = document.getElementById('btn-switch-slot-stagiaire');
    const activeTitle = document.getElementById('projector-active-title');

    if (slotTabs) {
        slotTabs.style.display = (hasConsigne || hasStagiaire) ? 'flex' : 'none';
    }
    if (tabConsigne) {
        tabConsigne.style.display = hasConsigne ? 'inline-flex' : 'none';
        tabConsigne.classList.toggle('active', this.localDisplayedSlot === 'consigne');
    }
    if (tabStagiaire) {
        tabStagiaire.style.display = hasStagiaire ? 'inline-flex' : 'none';
        tabStagiaire.classList.toggle('active', this.localDisplayedSlot === 'stagiaire');
        const stagName = (this.projectedStagiaire && this.projectedStagiaire.prenom) ? ` (${this.projectedStagiaire.prenom})` : '';
        tabStagiaire.innerText = `👤 Réponse${stagName}`;
    }
    if (activeTitle) {
        if (this.localDisplayedSlot === 'stagiaire' && this.projectedStagiaire) {
            activeTitle.innerHTML = `Réponse de <strong>${this.escapeHtml(this.projectedStagiaire.prenom)}</strong> • <code>${this.escapeHtml(this.projectedStagiaire.filename || 'index.html')}</code>`;
        } else {
            const cLabel = (this.projectedConsigne && this.projectedConsigne.label && this.projectedConsigne.label !== 'Consigne')
                ? this.projectedConsigne.label
                : 'index.html';
            activeTitle.innerHTML = `Consigne formateur • <code>${this.escapeHtml(cLabel)}</code>`;
        }
    }

    const isHost = (this.role === 'formateur');
    const btnMinimize = document.getElementById('btn-minimize-projection');
    const btnStopCurrent = document.getElementById('btn-stop-current-projection');
    const btnStopAll = document.getElementById('btn-stop-projection');
    const stagNotice = document.getElementById('stagiaire-projector-notice');
    const btnStagHide = document.getElementById('btn-stagiaire-hide-projection');

    if (btnMinimize) btnMinimize.style.display = isHost ? 'inline-flex' : 'none';
    if (btnStopCurrent) btnStopCurrent.style.display = (isHost && hasConsigne && hasStagiaire) ? 'inline-flex' : 'none';
    if (btnStopAll) btnStopAll.style.display = isHost ? 'inline-flex' : 'none';
    if (stagNotice) stagNotice.style.display = isHost ? 'none' : 'inline-flex';
    if (btnStagHide) btnStagHide.style.display = isHost ? 'none' : 'inline-flex';

    // Pilules de réouverture dans le dock flottant
    const btnReopenConsigne = document.getElementById('btn-reopen-consigne');
    const btnReopenStag = document.getElementById('btn-reopen-stagiaire-proj');
    const reopenStagLabel = document.getElementById('reopen-stagiaire-proj-label');

    if (btnReopenConsigne) {
        const showConsignePill = (this.role === 'stagiaire' || this.role === 'formateur') && hasConsigne && (!isOpen || this.localDisplayedSlot !== 'consigne');
        btnReopenConsigne.style.display = showConsignePill ? 'inline-flex' : 'none';
    }
    if (btnReopenStag) {
        const showStagPill = (this.role === 'stagiaire' || this.role === 'formateur') && hasStagiaire && (!isOpen || this.localDisplayedSlot !== 'stagiaire');
        btnReopenStag.style.display = showStagPill ? 'inline-flex' : 'none';
        if (reopenStagLabel && this.projectedStagiaire) {
            reopenStagLabel.innerText = `Réponse (${this.projectedStagiaire.prenom})`;
        }
    }
};

TrainingApp.prototype.stopProjectionSlot = async function(slotToStop) {
    const target = slotToStop || this.localDisplayedSlot || this.activeProjectionSlot;
    if (!target) return;

    if (target === 'consigne') {
        this.projectedConsigne = null;
        this.activeProjectedHtml = null;
    } else if (target === 'stagiaire') {
        this.projectedStagiaire = null;
    }

    if (this.projectedStagiaire && this.projectedStagiaire.html) {
        this.activeProjectionSlot = 'stagiaire';
    } else if (this.projectedConsigne && this.projectedConsigne.html) {
        this.activeProjectionSlot = 'consigne';
    } else {
        this.activeProjectionSlot = null;
    }

    if (this.localDisplayedSlot === target) {
        if (this.activeProjectionSlot) {
            this.displayProjectedSlot(this.activeProjectionSlot);
        } else {
            this.localDisplayedSlot = null;
            this.closeProjectedHtml();
        }
    }
    this.updateProjectionControlsUI();

    if (this.supabase && this.role === 'formateur' && this.sessionId) {
        try {
            const pollId = target === 'stagiaire' ? 'projector_stagiaire_html' : 'projector_consigne_html';
            await this.supabase.from('votes').delete()
                .eq('session_id', this.sessionId)
                .eq('poll_id', pollId)
                .eq('prenom', '__HOST__');
            await this.persistSessionState();
        } catch (e) {
            console.warn("Erreur arrêt slot projection:", e);
        }
    }

    if (this.htmlProjectorChannel) {
        try {
            await this.htmlProjectorChannel.send({
                type: 'broadcast',
                event: 'stop_slot',
                payload: { slot: target }
            });
        } catch (e) {}
    }
};

TrainingApp.prototype.stopHtmlProjection = async function() {
    this.closeProjectedHtml();
    this.activeProjectedHtml = null;
    this.projectedConsigne = null;
    this.projectedStagiaire = null;
    this.activeProjectionSlot = null;
    this.localDisplayedSlot = null;
    this.projectionHiddenLocally = false;
    this.updateProjectionControlsUI();

    if (this.supabase && this.role === 'formateur' && this.sessionId) {
        try {
            await this.persistSessionState();
            await this.supabase.from('votes').delete()
                .eq('session_id', this.sessionId)
                .in('poll_id', ['projector_index_html', 'projector_consigne_html', 'projector_stagiaire_html'])
                .eq('prenom', '__HOST__');
        } catch (e) {
            console.warn("Erreur réinitialisation session index.html:", e);
        }
    }

    if (this.htmlProjectorChannel) {
        try {
            await this.htmlProjectorChannel.send({
                type: 'broadcast',
                event: 'stop_all_slots'
            });
        } catch (e) {}
    }
};

TrainingApp.prototype.syncProjectionSlotsFromState = async function(jsonState) {
    if (this.role !== 'stagiaire' || !jsonState) return;

    const cMeta = jsonState.projectedConsigneMeta || null;
    const sMeta = jsonState.projectedStagiaireMeta || null;
    const activeSlot = jsonState.activeProjectionSlot || null;
    const seq = Number(jsonState.projectionSeq) || 0;

    if (!cMeta) this.projectedConsigne = null;
    if (!sMeta) this.projectedStagiaire = null;

    if (seq > this.lastSeenProjectionSeq) {
        this.lastSeenProjectionSeq = seq;
        this.projectionHiddenLocally = false;
        this.localDisplayedSlot = activeSlot;
    }

    if (!cMeta && !sMeta) {
        this.localDisplayedSlot = null;
        this.projectionHiddenLocally = false;
        this.closeProjectedHtml();
        this.updateProjectionControlsUI();
        return;
    }

    if (this.localDisplayedSlot === 'consigne' && !cMeta) {
        this.localDisplayedSlot = sMeta ? 'stagiaire' : null;
    } else if (this.localDisplayedSlot === 'stagiaire' && !sMeta) {
        this.localDisplayedSlot = cMeta ? 'consigne' : null;
    } else if (!this.localDisplayedSlot && !this.projectionHiddenLocally) {
        this.localDisplayedSlot = activeSlot || (sMeta ? 'stagiaire' : 'consigne');
    }

    const tasks = [];
    const needConsigne = !!(cMeta && (!this.projectedConsigne || this.projectedConsigne.updatedAt !== cMeta.updatedAt));
    const needStagiaire = !!(sMeta && (!this.projectedStagiaire || this.projectedStagiaire.updatedAt !== sMeta.updatedAt));

    if (needConsigne && this.supabase) {
        tasks.push(
            this.supabase.from('votes')
                .select('reponse')
                .eq('session_id', this.sessionId)
                .eq('poll_id', 'projector_consigne_html')
                .eq('prenom', '__HOST__')
                .maybeSingle()
                .then(({ data: vote }) => {
                    if (vote && vote.reponse) {
                        this.projectedConsigne = {
                            html: vote.reponse,
                            updatedAt: cMeta.updatedAt,
                            label: cMeta.label || 'Consigne'
                        };
                    }
                })
        );
    }

    if (needStagiaire && this.supabase) {
        tasks.push(
            this.supabase.from('votes')
                .select('reponse')
                .eq('session_id', this.sessionId)
                .eq('poll_id', 'projector_stagiaire_html')
                .eq('prenom', '__HOST__')
                .maybeSingle()
                .then(({ data: vote }) => {
                    if (vote && vote.reponse) {
                        this.projectedStagiaire = {
                            html: vote.reponse,
                            prenom: sMeta.prenom || 'Stagiaire',
                            filename: sMeta.filename || 'index.html',
                            submissionId: sMeta.submissionId || null,
                            updatedAt: sMeta.updatedAt
                        };
                    }
                })
        );
    }

    if (tasks.length > 0) {
        try { await Promise.all(tasks); } catch (e) {}
    }

    const slotObj = this.localDisplayedSlot === 'stagiaire' ? this.projectedStagiaire : this.projectedConsigne;
    if (!this.projectionHiddenLocally && this.localDisplayedSlot && slotObj && slotObj.html) {
        this.displayProjectedSlot(this.localDisplayedSlot);
    } else {
        this.updateProjectionControlsUI();
    }
};

TrainingApp.prototype.closeProjectedHtml = function() {
    this._renderedProjectionKey = null;
    const overlay = document.getElementById('html-projector-fullscreen-overlay');
    const iframe = document.getElementById('html-projector-iframe');
    if (overlay) overlay.style.display = 'none';
    if (iframe) iframe.removeAttribute('srcdoc');
};

TrainingApp.prototype.bindHtmlProjectorEvents = function() {
    if (this._projectorEventsBound) {
        const btnFloating = document.getElementById('btn-formateur-project-html');
        if (btnFloating && this.role === 'formateur') btnFloating.style.display = 'inline-flex';
        return;
    }
    this._projectorEventsBound = true;

    const btnCloseModal = document.getElementById('btn-close-projector-modal');
    const btnCancelModal = document.getElementById('btn-cancel-projector');
    const btnLaunch = document.getElementById('btn-launch-projector');
    const btnModeFile = document.getElementById('btn-proj-mode-file');
    const btnModePaste = document.getElementById('btn-proj-mode-paste');
    const dropZone = document.getElementById('projector-drop-zone');
    const btnBrowseFile = document.getElementById('btn-browse-projector-file');
    const fileInput = document.getElementById('projector-file-input');
    const btnStopAll = document.getElementById('btn-stop-projection');
    const btnStopCurrent = document.getElementById('btn-stop-current-projection');
    const btnMinimize = document.getElementById('btn-minimize-projection');
    const btnStagHide = document.getElementById('btn-stagiaire-hide-projection');
    const btnTabConsigne = document.getElementById('btn-switch-slot-consigne');
    const btnTabStagiaire = document.getElementById('btn-switch-slot-stagiaire');
    const btnReopenConsigne = document.getElementById('btn-reopen-consigne');
    const btnReopenStag = document.getElementById('btn-reopen-stagiaire-proj');
    const btnFloating = document.getElementById('btn-formateur-project-html');

    if (btnCloseModal) btnCloseModal.onclick = () => this.closeHtmlProjectorModal();
    if (btnCancelModal) btnCancelModal.onclick = () => this.closeHtmlProjectorModal();
    if (btnLaunch) btnLaunch.onclick = () => this.startHtmlProjection();
    if (btnModeFile) btnModeFile.onclick = () => this.setProjectorInputMode('file');
    if (btnModePaste) btnModePaste.onclick = () => this.setProjectorInputMode('paste');

    if (btnBrowseFile && fileInput) {
        btnBrowseFile.onclick = (e) => {
            e.stopPropagation();
            fileInput.click();
        };
    }
    if (dropZone && fileInput) {
        dropZone.onclick = () => fileInput.click();
        dropZone.ondragover = (e) => {
            e.preventDefault();
            dropZone.classList.add('dragover');
        };
        dropZone.ondragleave = () => {
            dropZone.classList.remove('dragover');
        };
        dropZone.ondrop = (e) => {
            e.preventDefault();
            dropZone.classList.remove('dragover');
            const files = e.dataTransfer && e.dataTransfer.files;
            if (files && files.length > 0) {
                this.handleProjectorFileSelected(files[0]);
            }
        };
    }
    if (fileInput) {
        fileInput.onchange = (e) => {
            const files = e.target && e.target.files;
            if (files && files.length > 0) {
                this.handleProjectorFileSelected(files[0]);
            }
        };
    }

    if (btnStopAll) btnStopAll.onclick = () => this.stopHtmlProjection();
    if (btnStopCurrent) btnStopCurrent.onclick = () => this.stopProjectionSlot();
    if (btnMinimize) btnMinimize.onclick = () => this.hideProjectionLocally();
    if (btnStagHide) btnStagHide.onclick = () => this.hideProjectionLocally();
    if (btnTabConsigne) btnTabConsigne.onclick = () => this.switchProjectionSlot('consigne');
    if (btnTabStagiaire) btnTabStagiaire.onclick = () => this.switchProjectionSlot('stagiaire');
    if (btnReopenConsigne) btnReopenConsigne.onclick = () => this.switchProjectionSlot('consigne');
    if (btnReopenStag) btnReopenStag.onclick = () => this.switchProjectionSlot('stagiaire');

    if (btnFloating) {
        btnFloating.onclick = () => this.openHtmlProjectorModal();
        if (this.role === 'formateur') {
            btnFloating.style.display = 'inline-flex';
        }
    }
};

TrainingApp.prototype.initHtmlProjectorChannel = function() {
    if (!this.supabase || !this.sessionId) return;

    if (this.htmlProjectorChannel) {
        try { this.supabase.removeChannel(this.htmlProjectorChannel); } catch (e) {}
    }

    try {
        this.htmlProjectorChannel = this.supabase.channel('html-projector-' + this.sessionId)
            .on('broadcast', { event: 'project_slot' }, (msg) => {
                const p = msg && msg.payload;
                if (!p || !p.html || this.role === 'formateur') return;

                if (p.slot === 'stagiaire') {
                    this.projectedStagiaire = {
                        html: p.html,
                        prenom: p.prenom || 'Stagiaire',
                        filename: p.filename || 'index.html',
                        submissionId: p.submissionId || null,
                        updatedAt: p.updatedAt || Date.now()
                    };
                } else {
                    this.projectedConsigne = {
                        html: p.html,
                        label: p.label || 'Consigne',
                        updatedAt: p.updatedAt || Date.now()
                    };
                }

                const seq = Number(p.seq) || Date.now();
                if (seq >= this.lastSeenProjectionSeq) {
                    this.lastSeenProjectionSeq = seq;
                    this.projectionHiddenLocally = false;
                    this.displayProjectedSlot(p.slot === 'stagiaire' ? 'stagiaire' : 'consigne');
                } else {
                    this.updateProjectionControlsUI();
                }
            })
            .on('broadcast', { event: 'stop_slot' }, (msg) => {
                if (this.role === 'formateur') return;
                const slot = msg && msg.payload && msg.payload.slot;
                if (slot === 'consigne') this.projectedConsigne = null;
                if (slot === 'stagiaire') this.projectedStagiaire = null;

                if (this.localDisplayedSlot === slot) {
                    const fallback = this.projectedStagiaire ? 'stagiaire' : (this.projectedConsigne ? 'consigne' : null);
                    if (fallback && !this.projectionHiddenLocally) {
                        this.displayProjectedSlot(fallback);
                    } else {
                        this.localDisplayedSlot = fallback;
                        this.closeProjectedHtml();
                    }
                }
                this.updateProjectionControlsUI();
            })
            .on('broadcast', { event: 'stop_all_slots' }, () => {
                if (this.role === 'formateur') return;
                this.projectedConsigne = null;
                this.projectedStagiaire = null;
                this.localDisplayedSlot = null;
                this.projectionHiddenLocally = false;
                this.closeProjectedHtml();
                this.updateProjectionControlsUI();
            })
            .on('broadcast', { event: 'project_html' }, (payload) => {
                if (payload && payload.payload && payload.payload.html && this.role !== 'formateur') {
                    this.projectedConsigne = { html: payload.payload.html, updatedAt: Date.now(), label: 'Consigne' };
                    this.projectionHiddenLocally = false;
                    this.displayProjectedSlot('consigne');
                }
            })
            .on('broadcast', { event: 'stop_project_html' }, () => {
                if (this.role !== 'formateur') {
                    this.projectedConsigne = null;
                    this.projectedStagiaire = null;
                    this.closeProjectedHtml();
                    this.updateProjectionControlsUI();
                }
            });

        this.htmlProjectorChannel.subscribe((status, err) => {
            if (err) console.log("Canal broadcast projector hors-ligne");
        });
    } catch (e) {
        console.warn("Erreur souscription html-projector channel:", e);
    }
};

// ==========================================
// DÉPÔT PRIVÉ & GESTION DES FICHIERS INDEX.HTML (STAGIAIRES <-> FORMATEUR)
// ==========================================

const HTML_DROP_MAX_BYTES = 2 * 1024 * 1024; // 2 Mo

TrainingApp.prototype.initHtmlDropFeature = function() {
    if (this._htmlDropEventsBound) {
        this.updateHtmlDropFloatingUI();
        if (this.role === 'formateur') {
            this.fetchHtmlSubmissions();
            this.subscribeToHtmlSubmissions();
        }
        return;
    }
    this._htmlDropEventsBound = true;
    this._stagiaireDropMode = 'file';
    this._pendingDropFile = null;

    const btnHtmlDrop = document.getElementById('btn-html-drop');
    if (btnHtmlDrop) {
        btnHtmlDrop.onclick = () => {
            if (this.role === 'formateur') {
                this.openFormateurDropModal();
            } else if (this.role === 'stagiaire') {
                this.openStagiaireDropModal();
            }
        };
    }

    // --- Modale Stagiaire ---
    const btnCloseStag = document.getElementById('btn-close-stagiaire-drop');
    const btnCancelStag = document.getElementById('btn-cancel-stagiaire-drop');
    const btnSubmitStag = document.getElementById('btn-submit-stagiaire-html');
    const btnModeFile = document.getElementById('btn-drop-mode-file');
    const btnModePaste = document.getElementById('btn-drop-mode-paste');
    const dropZone = document.getElementById('stagiaire-drop-zone');
    const fileInput = document.getElementById('stagiaire-file-input');
    const btnBrowse = document.getElementById('btn-browse-html-file');
    const pasteInput = document.getElementById('stagiaire-html-paste-input');

    if (btnCloseStag) btnCloseStag.onclick = () => this.closeStagiaireDropModal();
    if (btnCancelStag) btnCancelStag.onclick = () => this.closeStagiaireDropModal();
    if (btnSubmitStag) btnSubmitStag.onclick = () => this.submitStagiaireHtml();

    if (btnModeFile) btnModeFile.onclick = () => this.setStagiaireDropMode('file');
    if (btnModePaste) btnModePaste.onclick = () => this.setStagiaireDropMode('paste');

    if (btnBrowse && fileInput) {
        btnBrowse.onclick = (e) => {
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
                this.handleStagiaireFileSelected(files[0]);
            }
        };
    }
    if (fileInput) {
        fileInput.onchange = (e) => {
            const files = e.target && e.target.files;
            if (files && files.length > 0) {
                this.handleStagiaireFileSelected(files[0]);
            }
        };
    }
    if (pasteInput) {
        pasteInput.oninput = () => {
            const sizeEl = document.getElementById('stagiaire-paste-size');
            if (!sizeEl) return;
            const bytes = new TextEncoder().encode(pasteInput.value || '').length;
            sizeEl.innerText = `${this.formatBytes(bytes)} / 2 Mo`;
            sizeEl.style.color = bytes > HTML_DROP_MAX_BYTES ? '#f87171' : '#94a3b8';
        };
    }

    // --- Modale Formateur ---
    const btnCloseForm = document.getElementById('btn-close-formateur-drop');
    const btnToggleDrop = document.getElementById('btn-toggle-html-drop');
    const btnRefresh = document.getElementById('btn-refresh-html-drops');
    const btnDownloadAll = document.getElementById('btn-download-all-html');

    if (btnCloseForm) btnCloseForm.onclick = () => this.closeFormateurDropModal();
    if (btnToggleDrop) btnToggleDrop.onclick = () => this.toggleHtmlDropOpen();
    if (btnRefresh) btnRefresh.onclick = () => this.fetchHtmlSubmissions();
    if (btnDownloadAll) btnDownloadAll.onclick = () => this.downloadAllHtmlSubmissions();

    this.updateHtmlDropFloatingUI();

    if (this.role === 'formateur') {
        this.fetchHtmlSubmissions();
        this.subscribeToHtmlSubmissions();
    }
};

TrainingApp.prototype.setStagiaireDropMode = function(mode) {
    this._stagiaireDropMode = mode === 'paste' ? 'paste' : 'file';
    const btnFile = document.getElementById('btn-drop-mode-file');
    const btnPaste = document.getElementById('btn-drop-mode-paste');
    const filePane = document.getElementById('stagiaire-file-pane');
    const pastePane = document.getElementById('stagiaire-paste-wrapper');

    if (btnFile) btnFile.classList.toggle('active', this._stagiaireDropMode === 'file');
    if (btnPaste) btnPaste.classList.toggle('active', this._stagiaireDropMode === 'paste');
    if (filePane) filePane.style.display = this._stagiaireDropMode === 'file' ? 'block' : 'none';
    if (pastePane) pastePane.style.display = this._stagiaireDropMode === 'paste' ? 'block' : 'none';
};

TrainingApp.prototype.handleStagiaireFileSelected = function(file) {
    const infoEl = document.getElementById('stagiaire-selected-file-info');
    const feedbackEl = document.getElementById('stagiaire-drop-feedback');
    if (feedbackEl) {
        feedbackEl.innerText = '';
        feedbackEl.className = 'html-drop-feedback';
    }

    const name = String(file.name || 'index.html');
    const isHtmlExt = /\.html?$/i.test(name);
    const isHtmlMime = !file.type || file.type === 'text/html';
    if (!isHtmlExt && !isHtmlMime) {
        this._pendingDropFile = null;
        if (infoEl) infoEl.style.display = 'none';
        if (feedbackEl) {
            feedbackEl.innerText = '❌ Seuls les fichiers .html ou .htm sont acceptés.';
            feedbackEl.classList.add('error');
        }
        return;
    }

    if (file.size > HTML_DROP_MAX_BYTES) {
        this._pendingDropFile = null;
        if (infoEl) infoEl.style.display = 'none';
        if (feedbackEl) {
            feedbackEl.innerText = `❌ Fichier trop volumineux (${this.formatBytes(file.size)}). Limite : 2 Mo.`;
            feedbackEl.classList.add('error');
        }
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        const content = String(reader.result || '');
        const byteLen = new TextEncoder().encode(content).length;
        if (!content.trim()) {
            this._pendingDropFile = null;
            if (infoEl) infoEl.style.display = 'none';
            if (feedbackEl) {
                feedbackEl.innerText = '❌ Le fichier sélectionné est vide.';
                feedbackEl.classList.add('error');
            }
            return;
        }
        if (byteLen > HTML_DROP_MAX_BYTES) {
            this._pendingDropFile = null;
            if (infoEl) infoEl.style.display = 'none';
            if (feedbackEl) {
                feedbackEl.innerText = `❌ Contenu trop volumineux (${this.formatBytes(byteLen)}). Limite : 2 Mo.`;
                feedbackEl.classList.add('error');
            }
            return;
        }
        this._pendingDropFile = {
            filename: name,
            html: content,
            sizeBytes: byteLen
        };
        if (infoEl) {
            infoEl.style.display = 'flex';
            infoEl.innerHTML = `<span>📄 <strong>${this.escapeHtml(name)}</strong></span><span>${this.formatBytes(byteLen)}</span>`;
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

TrainingApp.prototype.openStagiaireDropModal = function() {
    if (this.role !== 'stagiaire') return;
    if (!this.htmlDropOpen || !this.htmlDropRound) {
        alert("Le dépôt de fichiers index.html n'est pas ouvert pour le moment.");
        return;
    }
    const modal = document.getElementById('html-drop-stagiaire-modal');
    if (!modal) return;

    const prenomEl = document.getElementById('stagiaire-drop-prenom');
    if (prenomEl) prenomEl.innerText = this.prenom || 'Stagiaire';

    const feedbackEl = document.getElementById('stagiaire-drop-feedback');
    if (feedbackEl) {
        feedbackEl.innerText = '';
        feedbackEl.className = 'html-drop-feedback';
    }

    this.refreshStagiaireDropStatusBanner();
    this.setStagiaireDropMode(this._stagiaireDropMode || 'file');
    modal.style.display = 'flex';
};

TrainingApp.prototype.closeStagiaireDropModal = function() {
    const modal = document.getElementById('html-drop-stagiaire-modal');
    if (modal) modal.style.display = 'none';
};

TrainingApp.prototype.getStagiaireDropStorageKey = function() {
    return `stagiaire_html_drop_${this.sessionId}_${this.htmlDropRound}`;
};

TrainingApp.prototype.refreshStagiaireDropStatusBanner = function() {
    const statusEl = document.getElementById('stagiaire-drop-status');
    const submitBtn = document.getElementById('btn-submit-stagiaire-html');
    if (!statusEl) return;

    let saved = null;
    try {
        const raw = localStorage.getItem(this.getStagiaireDropStorageKey());
        if (raw) saved = JSON.parse(raw);
    } catch (e) {}

    if (saved && saved.submitted_at) {
        statusEl.style.display = 'block';
        statusEl.innerHTML = `✅ Fichier déjà déposé pour ce dépôt (<strong>${this.escapeHtml(saved.filename || 'index.html')}</strong> • ${this.formatBytes(saved.size_bytes || 0)} • ${this.formatSubmissionDateTime(saved.submitted_at)}). Un nouvel envoi remplacera le précédent.`;
        if (submitBtn) submitBtn.innerHTML = '🔄 Remplacer mon fichier';
    } else {
        statusEl.style.display = 'none';
        if (submitBtn) submitBtn.innerHTML = '🚀 Envoyer mon fichier';
    }
};

TrainingApp.prototype.submitStagiaireHtml = async function() {
    if (!this.supabase || this.role !== 'stagiaire' || !this.sessionId) return;

    const feedbackEl = document.getElementById('stagiaire-drop-feedback');
    const submitBtn = document.getElementById('btn-submit-stagiaire-html');

    const showErr = (msg) => {
        if (feedbackEl) {
            feedbackEl.innerText = msg;
            feedbackEl.className = 'html-drop-feedback error';
        }
    };

    if (!this.htmlDropOpen || !this.htmlDropRound) {
        showErr('❌ Le dépôt est actuellement fermé par le formateur.');
        return;
    }

    let filename = 'index.html';
    let htmlContent = '';

    if (this._stagiaireDropMode === 'paste') {
        const pasteInput = document.getElementById('stagiaire-html-paste-input');
        htmlContent = pasteInput ? String(pasteInput.value || '') : '';
        filename = 'index.html';
    } else {
        if (!this._pendingDropFile || !this._pendingDropFile.html) {
            showErr('❌ Veuillez sélectionner ou glisser un fichier .html avant d\'envoyer.');
            return;
        }
        filename = this._pendingDropFile.filename || 'index.html';
        htmlContent = this._pendingDropFile.html;
    }

    if (!htmlContent.trim()) {
        showErr('❌ Le code HTML est vide.');
        return;
    }

    const byteLen = new TextEncoder().encode(htmlContent).length;
    if (byteLen > HTML_DROP_MAX_BYTES) {
        showErr(`❌ Le fichier dépasse 2 Mo (${this.formatBytes(byteLen)}).`);
        return;
    }

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = '⏳ Envoi en cours...';
    }
    if (feedbackEl) {
        feedbackEl.innerText = '';
        feedbackEl.className = 'html-drop-feedback';
    }

    try {
        const { data, error } = await this.supabase.rpc('submit_html_file', {
            p_session_id: this.sessionId,
            p_round_id: this.htmlDropRound,
            p_prenom: this.prenom,
            p_filename: filename,
            p_html_content: htmlContent
        });

        if (error) {
            showErr(`❌ ${error.message || 'Erreur lors du dépôt.'}`);
            return;
        }

        const record = {
            filename: (data && data.filename) || filename,
            size_bytes: (data && data.size_bytes) || byteLen,
            submitted_at: (data && data.submitted_at) || new Date().toISOString()
        };
        try {
            localStorage.setItem(this.getStagiaireDropStorageKey(), JSON.stringify(record));
        } catch (e) {}

        this.refreshStagiaireDropStatusBanner();
        this.updateHtmlDropFloatingUI();

        if (feedbackEl) {
            feedbackEl.innerText = '✅ Votre fichier index.html a bien été transmis au formateur !';
            feedbackEl.className = 'html-drop-feedback success';
        }
    } catch (e) {
        showErr('❌ Erreur réseau lors de l\'envoi du fichier.');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            this.refreshStagiaireDropStatusBanner();
        }
    }
};

// ==========================================
// FORMATEUR : GESTION, PURGE & TÉLÉCHARGEMENT
// ==========================================

TrainingApp.prototype.purgeOtherSessionsHtmlSubmissions = async function() {
    if (!this.supabase || this.role !== 'formateur' || !this.sessionId) return;
    try {
        await this.supabase
            .from('html_submissions')
            .delete()
            .neq('session_id', this.sessionId);
    } catch (e) {
        console.warn('Purge des dépôts HTML précédents ignorée :', e);
    }
};

TrainingApp.prototype.openFormateurDropModal = function() {
    if (this.role !== 'formateur') return;
    const modal = document.getElementById('html-drop-formateur-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    this.renderFormateurDropModal();
    this.fetchHtmlSubmissions();
};

TrainingApp.prototype.closeFormateurDropModal = function() {
    const modal = document.getElementById('html-drop-formateur-modal');
    if (modal) modal.style.display = 'none';
};

TrainingApp.prototype.toggleHtmlDropOpen = async function() {
    if (!this.supabase || this.role !== 'formateur' || !this.sessionId) return;

    if (!this.htmlDropOpen) {
        if (this.htmlSubmissions && this.htmlSubmissions.length > 0) {
            const ok = confirm(
                `Ouvrir un nouveau dépôt va purger les ${this.htmlSubmissions.length} fichier(s) du dépôt précédent afin que chaque stagiaire puisse déposer un nouveau fichier. Continuer ?`
            );
            if (!ok) return;
        }
        const nextRound = (this.htmlDropRound || 0) + 1;
        await this.supabase
            .from('html_submissions')
            .delete()
            .eq('session_id', this.sessionId)
            .lt('round_id', nextRound);

        this.htmlDropRound = nextRound;
        this.htmlDropOpen = true;
        this.htmlSubmissions = [];
        await this.persistSessionState();
        this.subscribeToHtmlSubmissions();
    } else {
        this.htmlDropOpen = false;
        await this.persistSessionState();
    }

    this.updateHtmlDropFloatingUI();
    this.renderFormateurDropModal();
};

TrainingApp.prototype.fetchHtmlSubmissions = async function() {
    if (!this.supabase || this.role !== 'formateur' || !this.sessionId) return;

    if (!this.htmlDropRound || this.htmlDropRound <= 0) {
        this.htmlSubmissions = [];
        this.updateHtmlDropFloatingUI();
        this.renderFormateurDropModal();
        return;
    }

    try {
        const { data, error } = await this.supabase
            .from('html_submissions')
            .select('id, session_id, round_id, prenom, filename, html_content, size_bytes, submitted_at')
            .eq('session_id', this.sessionId)
            .eq('round_id', this.htmlDropRound)
            .order('submitted_at', { ascending: false });

        if (!error) {
            this.htmlSubmissions = data || [];
            this.updateHtmlDropFloatingUI();
            this.renderFormateurDropModal();
        }
    } catch (e) {
        console.warn('Erreur chargement dépôts HTML :', e);
    }
};

TrainingApp.prototype.subscribeToHtmlSubmissions = function() {
    if (!this.supabase || this.role !== 'formateur' || !this.sessionId) return;

    if (this.htmlSubmissionsSubscription) {
        try { this.supabase.removeChannel(this.htmlSubmissionsSubscription); } catch (e) {}
        this.htmlSubmissionsSubscription = null;
    }

    try {
        this.htmlSubmissionsSubscription = this.supabase
            .channel(`html-submissions-channel-${this.sessionId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'html_submissions',
                    filter: `session_id=eq.${this.sessionId}`
                },
                () => {
                    this.fetchHtmlSubmissions();
                }
            )
            .subscribe();
    } catch (e) {
        console.warn('Canal Realtime html_submissions indisponible :', e);
    }
};

TrainingApp.prototype.updateHtmlDropFloatingUI = function() {
    const btn = document.getElementById('btn-html-drop');
    const label = document.getElementById('html-drop-label');
    const badge = document.getElementById('html-drop-count-badge');
    const dot = document.getElementById('html-drop-status-dot');
    const icon = document.getElementById('html-drop-icon');
    if (!btn) return;

    if (this.role === 'formateur') {
        btn.style.display = 'inline-flex';
        const count = (this.htmlSubmissions || []).length;
        if (icon) icon.innerText = '📥';
        if (label) label.innerText = 'Dépôts HTML';
        if (badge) {
            badge.innerText = String(count);
            badge.style.display = (count > 0 || this.htmlDropOpen) ? 'inline-flex' : 'none';
        }
        if (dot) {
            dot.style.display = 'inline-block';
            dot.classList.toggle('active', !!this.htmlDropOpen);
        }
        btn.classList.toggle('is-drop-open', !!this.htmlDropOpen);
        btn.classList.remove('is-submitted');
        btn.title = this.htmlDropOpen
            ? `Dépôt OUVERT (${count} fichier${count > 1 ? 's' : ''}) — Cliquer pour gérer`
            : `Dépôt fermé (${count} fichier${count > 1 ? 's' : ''}) — Cliquer pour ouvrir ou consulter`;
    } else if (this.role === 'stagiaire') {
        const canDrop = !!(this.htmlDropOpen && this.htmlDropRound > 0);
        if (!canDrop) {
            btn.style.display = 'none';
            this.closeStagiaireDropModal();
            return;
        }
        btn.style.display = 'inline-flex';
        if (badge) badge.style.display = 'none';
        if (dot) {
            dot.style.display = 'inline-block';
            dot.classList.add('active');
        }
        let alreadySent = false;
        try {
            alreadySent = !!localStorage.getItem(this.getStagiaireDropStorageKey());
        } catch (e) {}

        if (icon) icon.innerText = alreadySent ? '✅' : '📤';
        if (label) label.innerText = alreadySent ? 'index.html envoyé' : 'Déposer index.html';
        btn.classList.toggle('is-submitted', alreadySent);
        btn.classList.toggle('is-drop-open', !alreadySent);
        btn.title = alreadySent
            ? 'Fichier déjà déposé — Cliquer pour modifier/remplacer'
            : 'Cliquer pour déposer votre fichier index.html';
    } else {
        btn.style.display = 'none';
    }
};

TrainingApp.prototype.renderFormateurDropModal = function() {
    if (this.role !== 'formateur') return;

    const stateBadge = document.getElementById('formateur-drop-state-badge');
    const roundLabel = document.getElementById('formateur-drop-round-label');
    const btnToggle = document.getElementById('btn-toggle-html-drop');
    const listCount = document.getElementById('formateur-drop-list-count');
    const btnDownloadAll = document.getElementById('btn-download-all-html');
    const listEl = document.getElementById('formateur-html-submissions-list');

    if (stateBadge) {
        stateBadge.innerText = this.htmlDropOpen ? '🟢 Dépôt OUVERT aux stagiaires' : '🔒 Dépôt FERMÉ';
        stateBadge.className = `html-drop-state-badge ${this.htmlDropOpen ? 'open' : 'closed'}`;
    }
    if (roundLabel) {
        roundLabel.innerText = this.htmlDropRound > 0
            ? `Session #${this.sessionId} • Dépôt n°${this.htmlDropRound}`
            : `Session #${this.sessionId} • Aucun dépôt encore activé`;
    }
    if (btnToggle) {
        btnToggle.innerText = this.htmlDropOpen ? '🔒 Fermer le dépôt' : '🟢 Autoriser le dépôt';
        btnToggle.className = `btn ${this.htmlDropOpen ? 'btn-danger' : 'btn-primary'}`;
    }

    const subs = this.htmlSubmissions || [];
    if (listCount) {
        listCount.innerText = `${subs.length} fichier${subs.length > 1 ? 's' : ''} reçu${subs.length > 1 ? 's' : ''}`;
    }
    if (btnDownloadAll) {
        btnDownloadAll.disabled = subs.length === 0;
    }
    if (!listEl) return;

    if (subs.length === 0) {
        listEl.innerHTML = `
            <div class="html-submissions-empty">
                ${this.htmlDropOpen
                    ? '⏳ En attente des fichiers <code>index.html</code> des stagiaires...'
                    : 'Aucun fichier déposé pour ce cycle. Cliquez sur <strong>« Autoriser le dépôt »</strong> pour ouvrir la boîte de réception aux stagiaires.'}
            </div>
        `;
        return;
    }

    listEl.innerHTML = subs.map(sub => {
        const dt = this.formatSubmissionDateTime(sub.submitted_at);
        const sizeLabel = this.formatBytes(sub.size_bytes || 0);
        return `
            <div class="html-submission-row" data-sub-id="${sub.id}">
                <div class="html-submission-info">
                    <div class="html-submission-author">
                        <span class="sub-avatar">👤</span>
                        <strong>${this.escapeHtml(sub.prenom)}</strong>
                        <span class="sub-filename">${this.escapeHtml(sub.filename || 'index.html')}</span>
                    </div>
                    <div class="html-submission-meta">
                        <span>🕒 ${dt}</span>
                        <span>•</span>
                        <span>📦 ${sizeLabel}</span>
                    </div>
                </div>
                <div class="html-submission-actions">
                    <button type="button" class="btn btn-sm btn-primary btn-sub-project" data-sub-id="${sub.id}" title="Projeter en plein écran pour toute la classe">📺 Projeter</button>
                    <button type="button" class="btn btn-sm btn-secondary btn-sub-download" data-sub-id="${sub.id}" title="Télécharger ce fichier HTML">⬇️</button>
                    <button type="button" class="btn btn-sm btn-danger btn-sub-delete" data-sub-id="${sub.id}" title="Supprimer ce dépôt">🗑️</button>
                </div>
            </div>
        `;
    }).join('');

    listEl.querySelectorAll('.btn-sub-project').forEach(btn => {
        btn.onclick = () => {
            const sub = subs.find(s => s.id === btn.dataset.subId);
            if (sub && typeof this.projectStagiaireHtml === 'function') {
                this.projectStagiaireHtml(sub);
            }
        };
    });

    listEl.querySelectorAll('.btn-sub-download').forEach(btn => {
        btn.onclick = () => {
            const sub = subs.find(s => s.id === btn.dataset.subId);
            if (sub) this.downloadSingleHtmlSubmission(sub);
        };
    });

    listEl.querySelectorAll('.btn-sub-delete').forEach(btn => {
        btn.onclick = () => this.deleteHtmlSubmission(btn.dataset.subId);
    });
};

TrainingApp.prototype.deleteHtmlSubmission = async function(subId) {
    if (!this.supabase || this.role !== 'formateur' || !subId) return;
    const sub = (this.htmlSubmissions || []).find(s => s.id === subId);
    const label = sub ? `${sub.prenom} (${sub.filename || 'index.html'})` : 'ce fichier';
    if (!confirm(`Supprimer le dépôt de ${label} ?`)) return;

    await this.supabase.from('html_submissions').delete().eq('id', subId);
    await this.fetchHtmlSubmissions();
};

TrainingApp.prototype.sanitizeFilenamePart = function(str) {
    return String(str || 'stagiaire')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'stagiaire';
};

TrainingApp.prototype.formatSubmissionDateTime = function(isoStr) {
    const d = isoStr ? new Date(isoStr) : new Date();
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

TrainingApp.prototype.formatSubmissionFileName = function(sub) {
    const prenomPart = this.sanitizeFilenamePart(sub && sub.prenom);
    const d = sub && sub.submitted_at ? new Date(sub.submitted_at) : new Date();
    const pad = n => String(n).padStart(2, '0');
    const datePart = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    const timePart = `${pad(d.getHours())}h${pad(d.getMinutes())}`;
    return `${prenomPart}_${datePart}_${timePart}.html`;
};

TrainingApp.prototype.formatBytes = function(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} o`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} Ko`;
    return `${(b / (1024 * 1024)).toFixed(2)} Mo`;
};

TrainingApp.prototype.triggerBlobDownload = function(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

TrainingApp.prototype.downloadSingleHtmlSubmission = function(sub) {
    if (!sub || !sub.html_content) return;
    const fileName = this.formatSubmissionFileName(sub);
    const blob = new Blob([sub.html_content], { type: 'text/html;charset=utf-8' });
    this.triggerBlobDownload(blob, fileName);
};

TrainingApp.prototype.downloadAllHtmlSubmissions = function() {
    const subs = this.htmlSubmissions || [];
    if (subs.length === 0) return;

    const usedNames = new Map();
    const entries = subs.map(sub => {
        let baseName = this.formatSubmissionFileName(sub);
        const count = (usedNames.get(baseName) || 0) + 1;
        usedNames.set(baseName, count);
        if (count > 1) {
            baseName = baseName.replace(/\.html$/i, `_${count}.html`);
        }
        return {
            name: baseName,
            content: sub.html_content || '',
            date: sub.submitted_at ? new Date(sub.submitted_at) : new Date()
        };
    });

    const zipBlob = this.buildStoredZipBlob(entries);
    const zipName = `depots_session_${this.sessionId}_cycle_${this.htmlDropRound || 1}.zip`;
    this.triggerBlobDownload(zipBlob, zipName);
};

// Générateur ZIP STORE (méthode 0) 100% autonome en JavaScript pur
TrainingApp.prototype.buildStoredZipBlob = function(entries) {
    const encoder = new TextEncoder();

    const crcTable = TrainingApp._zipCrcTable || (() => {
        const t = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
            let c = i;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            t[i] = c >>> 0;
        }
        TrainingApp._zipCrcTable = t;
        return t;
    })();

    const crc32 = (bytes) => {
        let c = 0xffffffff;
        for (let i = 0; i < bytes.length; i++) {
            c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
        }
        return (c ^ 0xffffffff) >>> 0;
    };

    const toDosDateTime = (d) => {
        const dt = (d instanceof Date && !isNaN(d.getTime())) ? d : new Date();
        const year = Math.max(1980, dt.getFullYear());
        const dosTime = ((dt.getHours() & 0x1f) << 11) | ((dt.getMinutes() & 0x3f) << 5) | ((dt.getSeconds() >> 1) & 0x1f);
        const dosDate = (((year - 1980) & 0x7f) << 9) | (((dt.getMonth() + 1) & 0x0f) << 5) | (dt.getDate() & 0x1f);
        return { dosTime, dosDate };
    };

    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    for (const entry of entries) {
        const nameBytes = encoder.encode(entry.name);
        const dataBytes = entry.content instanceof Uint8Array ? entry.content : encoder.encode(String(entry.content || ''));
        const crc = crc32(dataBytes);
        const { dosTime, dosDate } = toDosDateTime(entry.date);

        // Local file header (30 bytes + filename)
        const localHeader = new ArrayBuffer(30);
        const lv = new DataView(localHeader);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true); // UTF-8 flag
        lv.setUint16(8, 0, true); // compression: STORE
        lv.setUint16(10, dosTime, true);
        lv.setUint16(12, dosDate, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, dataBytes.length, true);
        lv.setUint32(22, dataBytes.length, true);
        lv.setUint16(26, nameBytes.length, true);
        lv.setUint16(28, 0, true);

        localChunks.push(new Uint8Array(localHeader), nameBytes, dataBytes);

        // Central directory header (46 bytes + filename)
        const centralHeader = new ArrayBuffer(46);
        const cv = new DataView(centralHeader);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, dataBytes.length, true);
        cv.setUint32(24, dataBytes.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, offset, true);

        centralChunks.push(new Uint8Array(centralHeader), nameBytes);

        offset += 30 + nameBytes.length + dataBytes.length;
    }

    const centralSize = centralChunks.reduce((acc, c) => acc + c.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localChunks, ...centralChunks, new Uint8Array(eocd)], { type: 'application/zip' });
};

(function () {
    let portfolio = null;
    let activeTab = 'profile';
    let isDirty = false;
    let adminPassword = sessionStorage.getItem('portfolioAdminPassword') || '';
    let toastTimer = null;

    const statusEl = document.getElementById('connectionStatus');
    const lastSavedEl = document.getElementById('lastSavedText');
    const contentEl = document.getElementById('editorContent');
    const tabsEl = document.getElementById('editorTabs');
    const saveBtn = document.getElementById('saveBtn');
    const reloadBtn = document.getElementById('reloadBtn');
    const toastEl = document.getElementById('toast');
    const authOverlay = document.getElementById('authOverlay');
    const authForm = document.getElementById('authForm');
    const authPasswordInput = document.getElementById('authPasswordInput');
    const authCancelBtn = document.getElementById('authCancelBtn');

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function showToast(message, type = 'ok') {
        toastEl.textContent = message;
        toastEl.className = `toast show ${type}`;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastEl.classList.remove('show');
        }, 2800);
    }

    function setStatus(text, state = '') {
        statusEl.textContent = text;
        statusEl.className = `status-pill ${state}`.trim();
    }

    function markDirty() {
        isDirty = true;
        setStatus('Unsaved Changes', 'dirty');
    }

    function formatTimestamp(iso) {
        if (!iso) return '—';
        try {
            return new Date(iso).toLocaleString();
        } catch {
            return iso;
        }
    }

    function setByPath(obj, path, value) {
        const parts = path.split('.');
        let cur = obj;
        for (let i = 0; i < parts.length - 1; i++) {
            const key = /^\d+$/.test(parts[i]) ? Number(parts[i]) : parts[i];
            cur = cur[key];
        }
        const lastKey = /^\d+$/.test(parts[parts.length - 1]) ? Number(parts[parts.length - 1]) : parts[parts.length - 1];
        cur[lastKey] = value;
    }

    function getHeaders(extra = {}) {
        const headers = { ...extra };
        if (adminPassword) {
            headers['X-Admin-Password'] = adminPassword;
        }
        return headers;
    }

    function promptPassword() {
        return new Promise((resolve) => {
            authOverlay.hidden = false;
            authPasswordInput.value = '';
            authPasswordInput.focus();

            const cleanup = () => {
                authOverlay.hidden = true;
                authForm.removeEventListener('submit', onSubmit);
                authCancelBtn.removeEventListener('click', onCancel);
            };
            const onSubmit = (e) => {
                e.preventDefault();
                const val = authPasswordInput.value;
                cleanup();
                resolve(val);
            };
            const onCancel = () => {
                cleanup();
                resolve(null);
            };

            authForm.addEventListener('submit', onSubmit);
            authCancelBtn.addEventListener('click', onCancel);
        });
    }

    async function loadFromBackend() {
        setStatus('Loading…');
        try {
            const [healthRes, dataRes] = await Promise.all([
                fetch('/api/health', { cache: 'no-store' }),
                fetch('/api/portfolio', { cache: 'no-store' })
            ]);
            if (!dataRes.ok) throw new Error(`HTTP ${dataRes.status}`);

            portfolio = await dataRes.json();
            isDirty = false;

            let storageLabel = 'Backend';
            if (healthRes.ok) {
                const health = await healthRes.json();
                storageLabel = health.storage === 'supabase' ? 'Supabase DB' : 'Local JSON';
                lastSavedEl.textContent = formatTimestamp(health.updatedAt);
            }
            setStatus(`Connected (${storageLabel})`, 'ok');
            renderActiveTab();
        } catch (err) {
            setStatus('Backend Offline', 'error');
            contentEl.innerHTML = `
                <div class="card">
                    <h2 class="card-title">Cannot connect to backend</h2>
                    <p class="panel-subtitle">Make sure you opened this page via the Node server, not directly as a file:</p>
                    <pre style="background: var(--bg-sand-warm); padding: 0.85rem; border-radius: 8px; font-family: var(--font-mono); font-size: 0.85rem;">node server.js\n# then open http://127.0.0.1:3000/admin.html</pre>
                    <p class="field-hint">Error: ${escapeHtml(err.message)}</p>
                </div>
            `;
        }
    }

    async function saveToBackend(retried = false) {
        if (!portfolio) return;
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';

        try {
            const res = await fetch('/api/portfolio', {
                method: 'PUT',
                headers: getHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(portfolio)
            });

            if (res.status === 401 && !retried) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Save Changes';
                const pw = await promptPassword();
                if (!pw) return;
                adminPassword = pw;
                sessionStorage.setItem('portfolioAdminPassword', pw);
                return saveToBackend(true);
            }

            const result = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(result.error || `HTTP ${res.status}`);

            isDirty = false;
            const savedWhere = result.storage === 'supabase' ? 'Supabase DB' : 'Backend';
            setStatus(`Saved (${savedWhere})`, 'ok');
            lastSavedEl.textContent = formatTimestamp(result.updatedAt);
            showToast(result.message || 'Changes saved successfully', 'ok');
        } catch (err) {
            setStatus('Save Failed', 'error');
            showToast(`Save failed: ${err.message}`, 'error');
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save Changes';
        }
    }

    async function uploadImageFile(file, targetPath, retried = false) {
        const reader = new FileReader();
        const dataUrl = await new Promise((resolve, reject) => {
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });

        const res = await fetch('/api/upload', {
            method: 'POST',
            headers: getHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ filename: file.name, contentBase64: dataUrl })
        });

        if (res.status === 401 && !retried) {
            const pw = await promptPassword();
            if (!pw) return;
            adminPassword = pw;
            sessionStorage.setItem('portfolioAdminPassword', pw);
            return uploadImageFile(file, targetPath, true);
        }

        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result.error || `HTTP ${res.status}`);

        setByPath(portfolio, targetPath, result.path);
        markDirty();
        renderActiveTab();
        showToast('Image uploaded. Click "Save Changes" to publish.', 'ok');
    }

    function fieldInput(label, path, value, type = 'text', hint = '') {
        return `
            <div class="field">
                <label>${escapeHtml(label)}</label>
                <input class="input" type="${type}" data-path="${escapeHtml(path)}" value="${escapeHtml(value)}">
                ${hint ? `<span class="field-hint">${escapeHtml(hint)}</span>` : ''}
            </div>
        `;
    }

    function fieldTextarea(label, path, value, hint = '', rows = 3) {
        return `
            <div class="field">
                <label>${escapeHtml(label)}</label>
                <textarea class="textarea" rows="${rows}" data-path="${escapeHtml(path)}">${escapeHtml(value)}</textarea>
                ${hint ? `<span class="field-hint">${escapeHtml(hint)}</span>` : ''}
            </div>
        `;
    }

    // -------------------------------------------------------------------------
    // Tab Renderers
    // -------------------------------------------------------------------------
    function renderProfileTab() {
        const p = portfolio.profile;
        const m = portfolio.meta;
        return `
            <div class="panel-header">
                <div>
                    <h1 class="panel-title">Profile & Hero</h1>
                    <p class="panel-subtitle">Edit your name, bio, photo, social links, and browser title.</p>
                </div>
            </div>

            <div class="card">
                <div class="card-header"><h2 class="card-title">Avatar & Identity</h2></div>
                <div class="image-row">
                    <img src="${escapeHtml(p.avatar)}" alt="Profile Preview" class="image-preview">
                    <div style="flex: 1; min-width: 220px;">
                        ${fieldInput('Profile Photo Path', 'profile.avatar', p.avatar)}
                        <div class="upload-row" style="margin-top: 0.5rem;">
                            <label class="btn btn-secondary btn-sm" style="cursor: pointer;">
                                Upload New Photo
                                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-upload-path="profile.avatar" hidden>
                            </label>
                        </div>
                    </div>
                </div>
                <div class="grid-2">
                    ${fieldInput('Full Name', 'profile.name', p.name)}
                    ${fieldInput('Hero Greeting', 'profile.greeting', p.greeting)}
                    ${fieldInput('Subtitle Tag', 'profile.subtitleTag', p.subtitleTag)}
                    ${fieldInput('Availability Badge', 'profile.availabilityBadge', p.availabilityBadge)}
                </div>
            </div>

            <div class="card">
                <div class="card-header"><h2 class="card-title">Hero Headline & Intro</h2></div>
                <div class="grid-3">
                    ${fieldInput('Headline Before', 'profile.headline.before', p.headline.before)}
                    ${fieldInput('Highlighted Accent', 'profile.headline.accent', p.headline.accent)}
                    ${fieldInput('Headline After', 'profile.headline.after', p.headline.after)}
                </div>
                ${fieldTextarea('Hero Subtext', 'profile.subtext', p.subtext, '', 3)}
            </div>

            <div class="card">
                <div class="card-header"><h2 class="card-title">Contact & Social Links</h2></div>
                <div class="grid-2">
                    ${fieldInput('Email Address', 'profile.email', p.email, 'email')}
                    ${fieldInput('Phone (for tel: link)', 'profile.phone', p.phone)}
                    ${fieldInput('Phone Display Text', 'profile.phoneDisplay', p.phoneDisplay)}
                    ${fieldInput('GitHub URL', 'profile.github', p.github, 'url')}
                    ${fieldInput('LinkedIn URL', 'profile.linkedin', p.linkedin, 'url')}
                </div>
            </div>

            <div class="card">
                <div class="card-header"><h2 class="card-title">Page Metadata & Brand</h2></div>
                <div class="grid-2">
                    ${fieldInput('Logo Text', 'brand.logo', portfolio.brand.logo)}
                    ${fieldInput('Logo Badge', 'brand.badge', portfolio.brand.badge)}
                </div>
                ${fieldInput('Browser Tab Title', 'meta.title', m.title)}
                ${fieldTextarea('Meta Description (SEO)', 'meta.description', m.description, '', 2)}
            </div>
        `;
    }

    function renderAboutTab() {
        const a = portfolio.about;
        const eduCards = a.education.map((edu, i) => `
            <div class="card">
                <div class="card-header">
                    <h2 class="card-title">Education #${i + 1}: ${escapeHtml(edu.title || 'New')}</h2>
                    <button type="button" class="btn btn-danger" data-action="remove-edu" data-index="${i}">Remove</button>
                </div>
                <div class="grid-2">
                    ${fieldInput('Date / Status', `about.education.${i}.date`, edu.date)}
                    ${fieldInput('Degree / Title', `about.education.${i}.title`, edu.title)}
                    ${fieldInput('Institution', `about.education.${i}.subtitle`, edu.subtitle)}
                    ${fieldInput('Highlight (optional)', `about.education.${i}.highlight`, edu.highlight || '')}
                </div>
                <div class="field">
                    <label>Bullet Points (one per line)</label>
                    <textarea class="textarea" rows="3" data-lines-path="about.education.${i}.bullets">${escapeHtml((edu.bullets || []).join('\n'))}</textarea>
                </div>
            </div>
        `).join('');

        return `
            <div class="panel-header">
                <div>
                    <h1 class="panel-title">About & Education</h1>
                    <p class="panel-subtitle">Update your academic timeline and profile summary.</p>
                </div>
                <button type="button" class="btn btn-secondary" data-action="add-edu">+ Add Education</button>
            </div>

            <div class="card">
                <div class="card-header"><h2 class="card-title">Section Header & Profile</h2></div>
                <div class="grid-2">
                    ${fieldInput('Section Tag', 'about.tag', a.tag)}
                    ${fieldInput('Section Title', 'about.title', a.title)}
                </div>
                ${fieldInput('Section Subtitle', 'about.subtitle', a.subtitle)}
                <div class="field">
                    <label>Profile Paragraphs (separate paragraphs with a blank line; basic &lt;strong&gt; allowed)</label>
                    <textarea class="textarea" rows="5" data-paragraphs-path="about.profileParagraphs">${escapeHtml(a.profileParagraphs.join('\n\n'))}</textarea>
                </div>
            </div>

            ${eduCards}
        `;
    }

    function renderExperienceTab() {
        const exp = portfolio.experience;
        const cards = exp.items.map((item, i) => `
            <div class="card">
                <div class="card-header">
                    <h2 class="card-title">${escapeHtml(item.company || 'New Experience')}</h2>
                    <button type="button" class="btn btn-danger" data-action="remove-exp" data-index="${i}">Remove</button>
                </div>
                <div class="grid-3">
                    ${fieldInput('Company', `experience.items.${i}.company`, item.company)}
                    ${fieldInput('Role', `experience.items.${i}.role`, item.role)}
                    ${fieldInput('Date Range', `experience.items.${i}.date`, item.date)}
                </div>
                <div class="field">
                    <label>Highlights (one bullet per line; &lt;strong&gt; allowed)</label>
                    <textarea class="textarea" rows="5" data-lines-path="experience.items.${i}.bullets">${escapeHtml((item.bullets || []).join('\n'))}</textarea>
                </div>
                <div class="grid-2">
                    ${fieldInput('Certificate Button Label', `experience.items.${i}.certificateLink.label`, item.certificateLink?.label || '')}
                    ${fieldInput('Certificate URL', `experience.items.${i}.certificateLink.url`, item.certificateLink?.url || '', 'url')}
                </div>
            </div>
        `).join('');

        return `
            <div class="panel-header">
                <div>
                    <h1 class="panel-title">Work Experience</h1>
                    <p class="panel-subtitle">Add or edit internships and work history.</p>
                </div>
                <button type="button" class="btn btn-secondary" data-action="add-exp">+ Add Experience</button>
            </div>
            <div class="card">
                <div class="grid-2">
                    ${fieldInput('Section Tag', 'experience.tag', exp.tag)}
                    ${fieldInput('Section Title', 'experience.title', exp.title)}
                </div>
            </div>
            ${cards}
        `;
    }

    function renderProjectsTab() {
        const pr = portfolio.projects;
        const catOptions = pr.categories.filter(c => c.id !== 'all');

        const cards = pr.items.map((proj, i) => `
            <div class="card">
                <div class="card-header">
                    <h2 class="card-title">${escapeHtml(proj.num)} — ${escapeHtml(proj.title || 'New Project')}</h2>
                    <div class="card-actions">
                        <button type="button" class="btn btn-ghost btn-sm" data-action="move-project-up" data-index="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-action="move-project-down" data-index="${i}" ${i === pr.items.length - 1 ? 'disabled' : ''}>↓</button>
                        <button type="button" class="btn btn-danger" data-action="remove-project" data-index="${i}">Remove</button>
                    </div>
                </div>
                <div class="grid-3">
                    ${fieldInput('Number / Label', `projects.items.${i}.num`, proj.num)}
                    ${fieldInput('Project Title', `projects.items.${i}.title`, proj.title)}
                    <div class="field">
                        <label>Category</label>
                        <select class="select" data-path="projects.items.${i}.category">
                            ${catOptions.map(c => `<option value="${escapeHtml(c.id)}"${proj.category === c.id ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}
                        </select>
                    </div>
                </div>
                <div class="grid-2">
                    <label class="checkbox-row">
                        <input type="checkbox" data-checkbox-path="projects.items.${i}.featured" ${proj.featured ? 'checked' : ''}>
                        Featured full-width card
                    </label>
                    ${fieldInput('Featured Badge (optional)', `projects.items.${i}.featuredBadge`, proj.featuredBadge || '')}
                </div>
                ${fieldTextarea('Description (HTML like <strong> or <code> allowed)', `projects.items.${i}.description`, proj.description, '', 3)}
                <div class="field">
                    <label>Tech Tags (comma separated)</label>
                    <input class="input" type="text" data-csv-path="projects.items.${i}.tags" value="${escapeHtml((proj.tags || []).join(', '))}">
                </div>
                <div class="nested-list">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <strong style="font-size:0.82rem;">Buttons / Links</strong>
                        <button type="button" class="btn btn-secondary btn-sm" data-action="add-project-link" data-index="${i}">+ Add Link</button>
                    </div>
                    ${(proj.links || []).map((lnk, li) => `
                        <div class="link-edit-row">
                            <input class="input" type="text" placeholder="Label" data-path="projects.items.${i}.links.${li}.label" value="${escapeHtml(lnk.label)}">
                            <input class="input" type="url" placeholder="https://..." data-path="projects.items.${i}.links.${li}.url" value="${escapeHtml(lnk.url)}">
                            <select class="select" data-path="projects.items.${i}.links.${li}.style">
                                <option value="primary"${lnk.style === 'primary' ? ' selected' : ''}>Primary</option>
                                <option value="secondary"${lnk.style !== 'primary' ? ' selected' : ''}>Secondary</option>
                            </select>
                            <button type="button" class="btn btn-danger" data-action="remove-project-link" data-index="${i}" data-subindex="${li}">×</button>
                        </div>
                    `).join('')}
                </div>
            </div>
        `).join('');

        return `
            <div class="panel-header">
                <div>
                    <h1 class="panel-title">Projects (${pr.items.length})</h1>
                    <p class="panel-subtitle">Changes here automatically update the project count stat on your site.</p>
                </div>
                <button type="button" class="btn btn-secondary" data-action="add-project">+ Add Project</button>
            </div>
            <div class="card">
                <div class="grid-2">
                    ${fieldInput('Section Tag', 'projects.tag', pr.tag)}
                    ${fieldInput('Section Title', 'projects.title', pr.title)}
                </div>
                ${fieldInput('Section Subtitle', 'projects.subtitle', pr.subtitle)}
            </div>
            ${cards}
        `;
    }

    function renderCertificatesTab() {
        const ce = portfolio.certificates;
        const cards = ce.items.map((cert, i) => `
            <div class="card">
                <div class="card-header">
                    <h2 class="card-title">#${i + 1}: ${escapeHtml(cert.title || 'New Certificate')}</h2>
                    <div class="card-actions">
                        <button type="button" class="btn btn-ghost btn-sm" data-action="move-cert-up" data-index="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-action="move-cert-down" data-index="${i}" ${i === ce.items.length - 1 ? 'disabled' : ''}>↓</button>
                        <button type="button" class="btn btn-danger" data-action="remove-cert" data-index="${i}">Remove</button>
                    </div>
                </div>
                <div class="image-row">
                    <img src="${escapeHtml(cert.image)}" alt="Certificate Preview" class="image-preview wide">
                    <div style="flex:1; min-width:220px;">
                        ${fieldInput('Certificate Image Path', `certificates.items.${i}.image`, cert.image)}
                        <div class="upload-row" style="margin-top:0.5rem;">
                            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                                Upload Image
                                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-upload-path="certificates.items.${i}.image" hidden>
                            </label>
                        </div>
                    </div>
                </div>
                <div class="grid-2">
                    ${fieldInput('Badge Text', `certificates.items.${i}.badge`, cert.badge)}
                    ${fieldInput('Certificate Title', `certificates.items.${i}.title`, cert.title)}
                    ${fieldInput('Issuer', `certificates.items.${i}.issuer`, cert.issuer)}
                    ${fieldInput('Date / ID Line', `certificates.items.${i}.date`, cert.date)}
                    ${fieldInput('Modal Caption', `certificates.items.${i}.modalCaption`, cert.modalCaption || '')}
                    ${fieldInput('Image Alt Text', `certificates.items.${i}.alt`, cert.alt || '')}
                </div>
                ${fieldTextarea('Description (<strong> allowed)', `certificates.items.${i}.description`, cert.description, '', 3)}
                <div class="grid-2">
                    ${fieldInput('External Button Label (optional)', `certificates.items.${i}.link.label`, cert.link?.label || '')}
                    ${fieldInput('External Link URL (optional)', `certificates.items.${i}.link.url`, cert.link?.url || '', 'url')}
                </div>
            </div>
        `).join('');

        return `
            <div class="panel-header">
                <div>
                    <h1 class="panel-title">Certificates (${ce.items.length})</h1>
                    <p class="panel-subtitle">Changes here automatically update the certifications stat on your site.</p>
                </div>
                <button type="button" class="btn btn-secondary" data-action="add-cert">+ Add Certificate</button>
            </div>
            <div class="card">
                <div class="grid-2">
                    ${fieldInput('Section Tag', 'certificates.tag', ce.tag)}
                    ${fieldInput('Section Title', 'certificates.title', ce.title)}
                </div>
                ${fieldInput('Section Subtitle', 'certificates.subtitle', ce.subtitle)}
            </div>
            ${cards}
        `;
    }

    function renderSkillsTab() {
        const sk = portfolio.skills;
        const groups = sk.groups.map((grp, gi) => `
            <div class="card">
                <div class="card-header">
                    <h2 class="card-title">${escapeHtml(grp.title || 'Skill Group')}</h2>
                    <button type="button" class="btn btn-danger" data-action="remove-skill-group" data-index="${gi}">Remove Group</button>
                </div>
                ${fieldInput('Group Title', `skills.groups.${gi}.title`, grp.title)}
                <div class="nested-list">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <strong style="font-size:0.82rem;">Skills</strong>
                        <button type="button" class="btn btn-secondary btn-sm" data-action="add-skill" data-index="${gi}">+ Add Skill</button>
                    </div>
                    ${grp.items.map((item, si) => `
                        <div class="skill-edit-row">
                            <input class="input" type="text" data-path="skills.groups.${gi}.items.${si}.name" value="${escapeHtml(item.name)}" placeholder="Skill name">
                            <input type="range" min="0" max="100" data-number-path="skills.groups.${gi}.items.${si}.level" value="${Number(item.level)}">
                            <span class="font-mono" style="font-family:var(--font-mono); font-size:0.82rem; font-weight:600;" data-level-display="${gi}-${si}">${Number(item.level)}%</span>
                            <button type="button" class="btn btn-danger" data-action="remove-skill" data-index="${gi}" data-subindex="${si}">×</button>
                        </div>
                    `).join('')}
                </div>
            </div>
        `).join('');

        return `
            <div class="panel-header">
                <div>
                    <h1 class="panel-title">Skills & Toolstack</h1>
                    <p class="panel-subtitle">Adjust proficiency sliders or add/remove skills and groups.</p>
                </div>
                <button type="button" class="btn btn-secondary" data-action="add-skill-group">+ Add Group</button>
            </div>
            <div class="card">
                <div class="grid-2">
                    ${fieldInput('Section Tag', 'skills.tag', sk.tag)}
                    ${fieldInput('Section Title', 'skills.title', sk.title)}
                </div>
            </div>
            ${groups}
        `;
    }

    function renderAiDevTab() {
        const a = portfolio.aiDev;
        return `
            <div class="panel-header">
                <div>
                    <h1 class="panel-title">AI Dev Banner</h1>
                    <p class="panel-subtitle">Edit the dark feature banner highlighting your AI workflow.</p>
                </div>
            </div>
            <div class="card">
                ${fieldInput('Banner Title', 'aiDev.title', a.title)}
                ${fieldTextarea('Banner Text', 'aiDev.text', a.text, '', 3)}
                <div class="field">
                    <label>Tags (comma separated)</label>
                    <input class="input" type="text" data-csv-path="aiDev.tags" value="${escapeHtml((a.tags || []).join(', '))}">
                </div>
            </div>
            <div class="card">
                <div class="card-header">
                    <h2 class="card-title">Feature Cards</h2>
                    <button type="button" class="btn btn-secondary btn-sm" data-action="add-ai-feature">+ Add Card</button>
                </div>
                <div class="grid-2">
                    ${a.features.map((f, i) => `
                        <div class="nested-list">
                            <div style="display:flex; justify-content:space-between; align-items:center;">
                                <strong style="font-size:0.82rem;">Card #${i + 1}</strong>
                                <button type="button" class="btn btn-danger" data-action="remove-ai-feature" data-index="${i}">×</button>
                            </div>
                            ${fieldInput('Title', `aiDev.features.${i}.title`, f.title)}
                            ${fieldTextarea('Description', `aiDev.features.${i}.description`, f.description, '', 2)}
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    function renderAssistantTab() {
        const ag = portfolio.agent;
        return `
            <div class="panel-header">
                <div>
                    <h1 class="panel-title">Assistant, Contact & Footer</h1>
                    <p class="panel-subtitle">Customize your hero chat agent, contact heading, and footer text.</p>
                </div>
            </div>
            <div class="card">
                <div class="card-header"><h2 class="card-title">RSD Assistant Widget</h2></div>
                <div class="grid-3">
                    ${fieldInput('Avatar Letter', 'agent.avatarLetter', ag.avatarLetter)}
                    ${fieldInput('Title', 'agent.title', ag.title)}
                    ${fieldInput('Subtitle', 'agent.subtitle', ag.subtitle)}
                </div>
                ${fieldTextarea('Welcome Message', 'agent.welcome', ag.welcome, '', 2)}
                ${fieldTextarea('Reply: Hackathon', 'agent.knowledge.hackathon', ag.knowledge.hackathon, '', 2)}
                ${fieldTextarea('Reply: SEBI & NISM', 'agent.knowledge.sebi', ag.knowledge.sebi, '', 2)}
                ${fieldTextarea('Reply: Skills', 'agent.knowledge.skills', ag.knowledge.skills, '', 2)}
                ${fieldTextarea('Reply: Default Fallback', 'agent.knowledge.default', ag.knowledge.default, '', 2)}
            </div>

            <div class="card">
                <div class="card-header"><h2 class="card-title">Contact Section</h2></div>
                <div class="grid-2">
                    ${fieldInput('Section Tag', 'contact.tag', portfolio.contact.tag)}
                    ${fieldInput('Heading', 'contact.title', portfolio.contact.title)}
                </div>
                ${fieldTextarea('Subtitle', 'contact.subtitle', portfolio.contact.subtitle, '', 2)}
            </div>

            <div class="card">
                <div class="card-header"><h2 class="card-title">Footer</h2></div>
                <div class="grid-2">
                    ${fieldInput('Owner Name', 'footer.owner', portfolio.footer.owner)}
                    ${fieldInput('Tagline', 'footer.tagline', portfolio.footer.tagline)}
                </div>
            </div>
        `;
    }

    function renderActiveTab() {
        if (!portfolio) return;
        const map = {
            profile: renderProfileTab,
            about: renderAboutTab,
            experience: renderExperienceTab,
            projects: renderProjectsTab,
            certificates: renderCertificatesTab,
            skills: renderSkillsTab,
            aidev: renderAiDevTab,
            assistant: renderAssistantTab
        };
        contentEl.innerHTML = (map[activeTab] || renderProfileTab)();
    }

    // -------------------------------------------------------------------------
    // Event Wiring
    // -------------------------------------------------------------------------
    tabsEl.addEventListener('click', (e) => {
        const tab = e.target.closest('.admin-tab');
        if (!tab) return;
        activeTab = tab.dataset.tab;
        tabsEl.querySelectorAll('.admin-tab').forEach(b => b.classList.remove('active'));
        tab.classList.add('active');
        renderActiveTab();
    });

    contentEl.addEventListener('input', (e) => {
        const t = e.target;
        if (!portfolio) return;

        if (t.dataset.path) {
            setByPath(portfolio, t.dataset.path, t.value);
            // Keep null link objects clean for optional links
            if (t.dataset.path.endsWith('.certificateLink.label') || t.dataset.path.endsWith('.certificateLink.url')) {
                const match = t.dataset.path.match(/^experience\.items\.(\d+)\.certificateLink\./);
                if (match) {
                    const item = portfolio.experience.items[Number(match[1])];
                    if (item.certificateLink && !item.certificateLink.label && !item.certificateLink.url) {
                        item.certificateLink = null;
                    }
                }
            }
            markDirty();
            return;
        }
        if (t.dataset.numberPath) {
            const val = Number(t.value);
            setByPath(portfolio, t.dataset.numberPath, val);
            const match = t.dataset.numberPath.match(/^skills\.groups\.(\d+)\.items\.(\d+)\.level$/);
            if (match) {
                const label = contentEl.querySelector(`[data-level-display="${match[1]}-${match[2]}"]`);
                if (label) label.textContent = `${val}%`;
            }
            markDirty();
            return;
        }
        if (t.dataset.csvPath) {
            const arr = t.value.split(',').map(s => s.trim()).filter(Boolean);
            setByPath(portfolio, t.dataset.csvPath, arr);
            markDirty();
            return;
        }
        if (t.dataset.linesPath) {
            const arr = t.value.split('\n').map(s => s.trim()).filter(Boolean);
            setByPath(portfolio, t.dataset.linesPath, arr);
            markDirty();
            return;
        }
        if (t.dataset.paragraphsPath) {
            const arr = t.value.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
            setByPath(portfolio, t.dataset.paragraphsPath, arr);
            markDirty();
        }
    });

    // Ensure optional link objects exist before typing into them
    contentEl.addEventListener('focusin', (e) => {
        const p = e.target.dataset?.path;
        if (!p || !portfolio) return;
        const expMatch = p.match(/^experience\.items\.(\d+)\.certificateLink\./);
        if (expMatch) {
            const idx = Number(expMatch[1]);
            if (!portfolio.experience.items[idx].certificateLink) {
                portfolio.experience.items[idx].certificateLink = { label: '', url: '' };
            }
        }
        const certMatch = p.match(/^certificates\.items\.(\d+)\.link\./);
        if (certMatch) {
            const idx = Number(certMatch[1]);
            if (!portfolio.certificates.items[idx].link) {
                portfolio.certificates.items[idx].link = { label: '', url: '' };
            }
        }
    });

    contentEl.addEventListener('change', async (e) => {
        const t = e.target;
        if (!portfolio) return;

        if (t.dataset.checkboxPath) {
            setByPath(portfolio, t.dataset.checkboxPath, t.checked);
            markDirty();
            return;
        }

        if (t.dataset.uploadPath && t.files && t.files[0]) {
            try {
                await uploadImageFile(t.files[0], t.dataset.uploadPath);
            } catch (err) {
                showToast(`Upload failed: ${err.message}`, 'error');
            }
            t.value = '';
        }
    });

    function moveItem(arr, index, delta) {
        const target = index + delta;
        if (target < 0 || target >= arr.length) return;
        [arr[index], arr[target]] = [arr[target], arr[index]];
    }

    contentEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn || !portfolio) return;

        const action = btn.dataset.action;
        const i = Number(btn.dataset.index);
        const si = Number(btn.dataset.subindex);

        switch (action) {
            case 'add-edu':
                portfolio.about.education.push({ date: '', title: 'New Degree', subtitle: '', highlight: '', bullets: [] });
                break;
            case 'remove-edu':
                portfolio.about.education.splice(i, 1);
                break;
            case 'add-exp':
                portfolio.experience.items.push({ company: 'New Company', role: 'Role', date: '', bullets: [], certificateLink: null });
                break;
            case 'remove-exp':
                portfolio.experience.items.splice(i, 1);
                break;
            case 'add-project':
                portfolio.projects.items.push({
                    num: String(portfolio.projects.items.length + 1).padStart(2, '0'),
                    title: 'New Project',
                    category: 'ai',
                    featured: false,
                    featuredBadge: '',
                    description: '',
                    tags: [],
                    links: []
                });
                break;
            case 'remove-project':
                portfolio.projects.items.splice(i, 1);
                break;
            case 'move-project-up':
                moveItem(portfolio.projects.items, i, -1);
                break;
            case 'move-project-down':
                moveItem(portfolio.projects.items, i, 1);
                break;
            case 'add-project-link':
                portfolio.projects.items[i].links.push({ label: 'GitHub', url: '', style: 'secondary' });
                break;
            case 'remove-project-link':
                portfolio.projects.items[i].links.splice(si, 1);
                break;
            case 'add-cert':
                portfolio.certificates.items.push({
                    image: '',
                    alt: '',
                    modalCaption: '',
                    inspectCaption: '',
                    badge: '📜 Certification',
                    title: 'New Certificate',
                    issuer: '',
                    date: '',
                    description: '',
                    link: null
                });
                break;
            case 'remove-cert':
                portfolio.certificates.items.splice(i, 1);
                break;
            case 'move-cert-up':
                moveItem(portfolio.certificates.items, i, -1);
                break;
            case 'move-cert-down':
                moveItem(portfolio.certificates.items, i, 1);
                break;
            case 'add-skill-group':
                portfolio.skills.groups.push({ title: 'New Group', items: [{ name: 'New Skill', level: 80 }] });
                break;
            case 'remove-skill-group':
                portfolio.skills.groups.splice(i, 1);
                break;
            case 'add-skill':
                portfolio.skills.groups[i].items.push({ name: 'New Skill', level: 75 });
                break;
            case 'remove-skill':
                portfolio.skills.groups[i].items.splice(si, 1);
                break;
            case 'add-ai-feature':
                portfolio.aiDev.features.push({ title: 'New Feature', description: '' });
                break;
            case 'remove-ai-feature':
                portfolio.aiDev.features.splice(i, 1);
                break;
            default:
                return;
        }

        markDirty();
        renderActiveTab();
    });

    // Sanitize empty certificate links on save
    saveBtn.addEventListener('click', () => {
        if (portfolio) {
            portfolio.certificates.items.forEach(c => {
                if (c.link && !c.link.label && !c.link.url) c.link = null;
            });
            portfolio.experience.items.forEach(ex => {
                if (ex.certificateLink && !ex.certificateLink.label && !ex.certificateLink.url) ex.certificateLink = null;
            });
        }
        saveToBackend();
    });

    reloadBtn.addEventListener('click', () => {
        if (isDirty && !confirm('Discard unsaved changes and reload from backend?')) return;
        loadFromBackend();
    });

    window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            saveBtn.click();
        }
    });

    window.addEventListener('beforeunload', (e) => {
        if (isDirty) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    loadFromBackend();
})();

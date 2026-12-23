(function () {
    let data = window.PORTFOLIO_DATA || null;

    async function loadPortfolioData() {
        if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
            try {
                const res = await fetch('/api/portfolio', { cache: 'no-store' });
                if (res.ok) {
                    const liveData = await res.json();
                    if (liveData && typeof liveData === 'object') {
                        data = liveData;
                        window.PORTFOLIO_DATA = liveData;
                        return data;
                    }
                }
            } catch {
                // Backend not available (e.g. static hosting) — fall back to data.js
            }
        }
        return data;
    }

    const ICONS = {
        github: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.68 9.68 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.68 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z"/></svg>',
        linkedin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.32 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.79M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg>',
        email: '<svg viewBox="0 0 24 24"><path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>',
        phone: '<svg viewBox="0 0 24 24"><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>',
        linkedinContact: '<svg viewBox="0 0 24 24"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.32 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.79M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg>'
    };

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // State
    let activeProjectCategory = 'all';
    let currentCertIndex = 0;
    let ambientUpdateFn = null;

    // -------------------------------------------------------------------------
    // Dynamic Section Rendering
    // -------------------------------------------------------------------------
    function renderMeta() {
        document.title = data.meta.title;
        const metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc) metaDesc.setAttribute('content', data.meta.description);
    }

    function renderNav() {
        const logoEl = document.getElementById('navLogo');
        if (logoEl) {
            logoEl.innerHTML = `${escapeHtml(data.brand.logo)} <span class="logo-badge">${escapeHtml(data.brand.badge)}</span>`;
        }

        const navLinksEl = document.getElementById('navLinks');
        if (navLinksEl) {
            navLinksEl.innerHTML = data.nav
                .map((item, idx) => `<li><a href="#${escapeHtml(item.id)}"${idx === 0 ? ' class="active"' : ''}>${escapeHtml(item.label)}</a></li>`)
                .join('');
        }

        const mobileOverlay = document.getElementById('mobileNavOverlay');
        if (mobileOverlay) {
            mobileOverlay.innerHTML = data.nav
                .map(item => `<a href="#${escapeHtml(item.id)}" class="mobile-link">${escapeHtml(item.mobileLabel || item.label)}</a>`)
                .join('') + `<a href="#contact" class="mobile-link text-clay">Get in Touch →</a>`;
        }
    }

    function renderHero() {
        const container = document.getElementById('heroContent');
        if (!container) return;

        const p = data.profile;
        const a = data.agent;

        container.innerHTML = `
            <div>
                <div class="hero-profile-row">
                    <div class="hero-avatar-wrapper">
                        <img src="${escapeHtml(p.avatar)}" alt="${escapeHtml(p.name)}" class="hero-avatar-img">
                    </div>
                    <div>
                        <span class="hero-greeting font-serif">${escapeHtml(p.greeting)}</span>
                        <span class="hero-subtitle-tag font-mono">${escapeHtml(p.subtitleTag)}</span>
                    </div>
                </div>

                <div class="hero-badge">
                    <span class="status-dot"></span> ${escapeHtml(p.availabilityBadge)}
                </div>

                <h2 class="hero-headline font-serif">
                    ${escapeHtml(p.headline.before)}<span class="italic text-clay">${escapeHtml(p.headline.accent)}</span>${escapeHtml(p.headline.after)}
                </h2>

                <p class="hero-subtext">${escapeHtml(p.subtext)}</p>

                <div class="hero-actions">
                    <a href="mailto:${escapeHtml(p.email)}" class="btn-primary">Get In Touch</a>
                    <a href="${escapeHtml(p.github)}" target="_blank" rel="noopener noreferrer" class="btn-secondary">
                        ${ICONS.github}
                        GitHub
                    </a>
                    <a href="${escapeHtml(p.linkedin)}" target="_blank" rel="noopener noreferrer" class="btn-secondary">
                        ${ICONS.linkedin}
                        LinkedIn
                    </a>
                </div>
            </div>

            <div class="hero-agent-card">
                <div class="agent-header">
                    <div class="agent-info">
                        <div class="agent-avatar">${escapeHtml(a.avatarLetter)}</div>
                        <div>
                            <div class="agent-title">${escapeHtml(a.title)}</div>
                            <div class="agent-subtitle">${escapeHtml(a.subtitle)}</div>
                        </div>
                    </div>
                    <div class="agent-live-badge">
                        <span class="status-dot"></span> ${escapeHtml(a.status)}
                    </div>
                </div>

                <div class="agent-body" id="agentChatBody">
                    <div class="msg-bubble msg-bot">${escapeHtml(a.welcome)}</div>
                    <div class="quick-chips">
                        ${a.quickChips.map(chip => `
                            <button type="button" class="chip-btn" data-question="${escapeHtml(chip.question)}">
                                ${escapeHtml(chip.label)}
                            </button>
                        `).join('')}
                    </div>
                </div>

                <form class="agent-footer" id="agentForm">
                    <input type="text" id="agentInput" class="agent-input" placeholder="Type a question..." autocomplete="off">
                    <button type="submit" class="agent-send-btn" aria-label="Send Message">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                    </button>
                </form>
            </div>
        `;
    }

    function resolveStatValue(stat) {
        if (stat.dynamic === 'projectsCount') {
            return { countTo: data.projects.items.length, suffix: stat.suffix || '', display: `${data.projects.items.length}${stat.suffix || ''}` };
        }
        if (stat.dynamic === 'certificatesCount') {
            return { countTo: data.certificates.items.length, suffix: stat.suffix || '', display: `${data.certificates.items.length}${stat.suffix || ''}` };
        }
        if (typeof stat.countTo === 'number') {
            return { countTo: stat.countTo, suffix: stat.suffix || '', display: stat.value };
        }
        return { countTo: null, suffix: '', display: stat.value };
    }

    function renderStats() {
        const grid = document.getElementById('statsGrid');
        if (!grid) return;

        grid.innerHTML = data.stats.map(stat => {
            const resolved = resolveStatValue(stat);
            const attrs = resolved.countTo !== null
                ? `data-count-to="${resolved.countTo}" data-suffix="${escapeHtml(resolved.suffix)}"`
                : '';
            return `
                <div class="stat-item">
                    <div class="stat-num" ${attrs}>${escapeHtml(resolved.display)}</div>
                    <div class="stat-label">${escapeHtml(stat.label)}</div>
                </div>
            `;
        }).join('');
    }

    function renderAbout() {
        const container = document.getElementById('aboutContent');
        if (!container) return;

        const eduHtml = data.about.education.map(edu => `
            <div class="timeline-item">
                <div class="timeline-date">${escapeHtml(edu.date)}</div>
                <div class="timeline-title">${escapeHtml(edu.title)}</div>
                <div class="timeline-subtitle">${escapeHtml(edu.subtitle)}</div>
                ${edu.highlight ? `<div style="font-weight: 600; color: var(--text-forest); margin-bottom: 0.4rem;">${escapeHtml(edu.highlight)}</div>` : ''}
                ${edu.bullets ? `<ul class="timeline-bullets">${edu.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
            </div>
        `).join('');

        const profileHtml = data.about.profileParagraphs
            .map((text, idx, arr) => `<p style="color: var(--text-mist); font-size: 1.02rem; line-height: 1.75;${idx < arr.length - 1 ? ' margin-bottom: 1.5rem;' : ''}">${text}</p>`)
            .join('');

        container.innerHTML = `
            <div class="section-header">
                <span class="section-tag">${escapeHtml(data.about.tag)}</span>
                <h2 class="section-title">${escapeHtml(data.about.title)}</h2>
                <p class="section-subtitle">${escapeHtml(data.about.subtitle)}</p>
            </div>

            <div class="about-grid">
                <div class="card reveal">
                    <h3 class="font-serif text-clay" style="font-size: 1.4rem; margin-bottom: 1rem;">Education</h3>
                    <div class="timeline">${eduHtml}</div>
                </div>

                <div class="card reveal">
                    <h3 class="font-serif text-clay" style="font-size: 1.4rem; margin-bottom: 1rem;">Professional Profile</h3>
                    ${profileHtml}
                </div>
            </div>
        `;
    }

    function renderExperience() {
        const container = document.getElementById('experienceContent');
        if (!container) return;

        const cardsHtml = data.experience.items.map(item => `
            <div class="experience-card reveal">
                <div class="exp-header">
                    <div>
                        <div class="exp-company">${escapeHtml(item.company)}</div>
                        <div class="exp-role">${escapeHtml(item.role)}</div>
                    </div>
                    <div class="exp-date">${escapeHtml(item.date)}</div>
                </div>

                <ul class="timeline-bullets" style="font-size: 0.98rem; gap: 0.6rem; margin-bottom: 1.5rem;">
                    ${item.bullets.map(b => `<li>${b}</li>`).join('')}
                </ul>

                ${item.certificateLink ? `
                    <a href="${escapeHtml(item.certificateLink.url)}" target="_blank" rel="noopener noreferrer" class="btn-secondary" style="font-size: 0.85rem;">
                        ${escapeHtml(item.certificateLink.label)}
                    </a>
                ` : ''}
            </div>
        `).join('');

        container.innerHTML = `
            <div class="section-header">
                <span class="section-tag">${escapeHtml(data.experience.tag)}</span>
                <h2 class="section-title">${escapeHtml(data.experience.title)}</h2>
            </div>
            ${cardsHtml}
        `;
    }

    function renderProjectCards(category) {
        const grid = document.getElementById('projectsGrid');
        if (!grid) return;

        const filtered = category === 'all'
            ? data.projects.items
            : data.projects.items.filter(item => item.category === category);

        grid.innerHTML = filtered.map(proj => `
            <div class="project-card${proj.featured ? ' featured' : ''} is-entering" data-category="${escapeHtml(proj.category)}">
                ${proj.featured && proj.featuredBadge ? `<span class="featured-badge">${escapeHtml(proj.featuredBadge)}</span>` : ''}
                <div class="project-num">${escapeHtml(proj.num)}</div>
                <h3 class="project-title">${escapeHtml(proj.title)}</h3>
                <p class="project-desc">${proj.description}</p>
                <div class="tech-tags">
                    ${proj.tags.map(tag => `<span class="tech-tag">${escapeHtml(tag)}</span>`).join('')}
                </div>
                <div class="project-links">
                    ${proj.links.map(link => `
                        <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" class="btn-${link.style === 'primary' ? 'primary' : 'secondary'}" style="font-size: 0.85rem;">
                            ${escapeHtml(link.label)}
                        </a>
                    `).join('')}
                </div>
            </div>
        `).join('');
    }

    function renderProjects() {
        const container = document.getElementById('projectsContent');
        if (!container) return;

        const tabsHtml = data.projects.categories.map(cat => `
            <button type="button" class="tab-btn${cat.id === activeProjectCategory ? ' active' : ''}" data-filter="${escapeHtml(cat.id)}">
                ${escapeHtml(cat.label)}
            </button>
        `).join('');

        container.innerHTML = `
            <div class="section-header">
                <span class="section-tag">${escapeHtml(data.projects.tag)}</span>
                <h2 class="section-title">${escapeHtml(data.projects.title)}</h2>
                <p class="section-subtitle">${escapeHtml(data.projects.subtitle)}</p>
            </div>
            <div class="project-tabs" id="projectTabs">${tabsHtml}</div>
            <div class="projects-grid" id="projectsGrid"></div>
        `;

        renderProjectCards(activeProjectCategory);

        const tabsContainer = document.getElementById('projectTabs');
        tabsContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('.tab-btn');
            if (!btn) return;
            activeProjectCategory = btn.dataset.filter;
            tabsContainer.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderProjectCards(activeProjectCategory);
        });
    }

    function renderCertificates() {
        const container = document.getElementById('certificatesContent');
        if (!container) return;

        const cardsHtml = data.certificates.items.map((cert, idx) => `
            <div class="cert-card reveal">
                <div class="cert-img-wrapper" data-cert-index="${idx}" role="button" tabindex="0" aria-label="View ${escapeHtml(cert.title)}">
                    <img src="${escapeHtml(cert.image)}" alt="${escapeHtml(cert.alt)}" loading="lazy">
                    <div class="cert-zoom-overlay">🔍 Click to view full image</div>
                </div>
                <div class="cert-body">
                    <div class="cert-badge">${escapeHtml(cert.badge)}</div>
                    <h3 class="cert-title">${escapeHtml(cert.title)}</h3>
                    <div class="cert-issuer">${escapeHtml(cert.issuer)}</div>
                    <div class="cert-date">${escapeHtml(cert.date)}</div>
                    <p class="cert-desc">${cert.description}</p>
                    <div class="cert-actions">
                        <button type="button" data-cert-index="${idx}" class="btn-primary inspect-cert-btn" style="font-size: 0.82rem; padding: 0.4rem 0.9rem;">Inspect Image</button>
                        ${cert.link ? `
                            <a href="${escapeHtml(cert.link.url)}" target="_blank" rel="noopener noreferrer" class="btn-secondary" style="font-size: 0.82rem; padding: 0.4rem 0.9rem;">
                                ${escapeHtml(cert.link.label)}
                            </a>
                        ` : ''}
                    </div>
                </div>
            </div>
        `).join('');

        container.innerHTML = `
            <div class="section-header">
                <span class="section-tag">${escapeHtml(data.certificates.tag)}</span>
                <h2 class="section-title">${escapeHtml(data.certificates.title)}</h2>
                <p class="section-subtitle">${escapeHtml(data.certificates.subtitle)}</p>
            </div>
            <div class="certificates-grid">${cardsHtml}</div>
        `;

        container.addEventListener('click', (e) => {
            const trigger = e.target.closest('[data-cert-index]');
            if (!trigger) return;
            openModal(Number(trigger.dataset.certIndex));
        });

        container.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const trigger = e.target.closest('.cert-img-wrapper[data-cert-index]');
            if (!trigger) return;
            e.preventDefault();
            openModal(Number(trigger.dataset.certIndex));
        });
    }

    function renderAiDev() {
        const container = document.getElementById('aiDevContent');
        if (!container) return;

        const a = data.aiDev;
        container.innerHTML = `
            <div class="ai-feature-banner reveal">
                <div class="ai-banner-grid">
                    <div>
                        <h2 class="ai-banner-title font-serif">${escapeHtml(a.title)}</h2>
                        <p class="ai-banner-text">${escapeHtml(a.text)}</p>
                        <div class="tech-tags">
                            ${a.tags.map(tag => `<span class="tech-tag ai-tag">${escapeHtml(tag)}</span>`).join('')}
                        </div>
                    </div>
                    <div class="ai-features-list">
                        ${a.features.map(f => `
                            <div class="ai-feature-item">
                                <h4>${escapeHtml(f.title)}</h4>
                                <p>${escapeHtml(f.description)}</p>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    function renderSkills() {
        const container = document.getElementById('skillsContent');
        if (!container) return;

        const groupsHtml = data.skills.groups.map(group => `
            <div class="card reveal">
                <h3 class="skill-group-title">${escapeHtml(group.title)}</h3>
                ${group.items.map(skill => `
                    <div class="skill-item">
                        <div class="skill-label">
                            <span>${escapeHtml(skill.name)}</span>
                            <span class="text-clay">${Number(skill.level)}%</span>
                        </div>
                        <div class="skill-track">
                            <div class="skill-fill" data-progress="${Number(skill.level)}"></div>
                        </div>
                    </div>
                `).join('')}
            </div>
        `).join('');

        container.innerHTML = `
            <div class="section-header">
                <span class="section-tag">${escapeHtml(data.skills.tag)}</span>
                <h2 class="section-title">${escapeHtml(data.skills.title)}</h2>
            </div>
            <div class="skills-grid">${groupsHtml}</div>
        `;
    }

    function renderContact() {
        const container = document.getElementById('contactContent');
        if (!container) return;

        const p = data.profile;
        container.innerHTML = `
            <div class="contact-box reveal">
                <span class="section-tag">${escapeHtml(data.contact.tag)}</span>
                <h2 class="section-title font-serif">${escapeHtml(data.contact.title)}</h2>
                <p class="section-subtitle" style="margin: 0.8rem auto 0;">
                    ${escapeHtml(data.contact.subtitle)}
                </p>

                <div class="contact-methods">
                    <a href="mailto:${escapeHtml(p.email)}" class="contact-card">
                        ${ICONS.email}
                        ${escapeHtml(p.email)}
                    </a>
                    <a href="tel:${escapeHtml(p.phone)}" class="contact-card">
                        ${ICONS.phone}
                        ${escapeHtml(p.phoneDisplay)}
                    </a>
                    <a href="${escapeHtml(p.linkedin)}" target="_blank" rel="noopener noreferrer" class="contact-card">
                        ${ICONS.linkedinContact}
                        LinkedIn Profile
                    </a>
                </div>
            </div>
        `;
    }

    function renderFooter() {
        const footerText = document.getElementById('footerText');
        if (footerText) {
            const year = new Date().getFullYear();
            footerText.textContent = `© ${year} ${data.footer.owner}. ${data.footer.tagline}`;
        }
    }

    // -------------------------------------------------------------------------
    // Dynamic Certificate Lightbox Modal (with Prev/Next + Keyboard Support)
    // -------------------------------------------------------------------------
    function updateModalContent() {
        const certs = data.certificates.items;
        const cert = certs[currentCertIndex];
        if (!cert) return;

        const modalImg = document.getElementById('modalImg');
        const modalCaption = document.getElementById('modalCaption');
        const modalCounter = document.getElementById('modalCounter');

        modalImg.src = cert.image;
        modalImg.alt = cert.alt;
        modalCaption.textContent = cert.modalCaption || cert.title;
        if (modalCounter) {
            modalCounter.textContent = `${currentCertIndex + 1} / ${certs.length}`;
        }
    }

    function openModal(index) {
        currentCertIndex = index;
        updateModalContent();
        document.getElementById('certModal').classList.add('active');
    }

    function closeModal() {
        document.getElementById('certModal').classList.remove('active');
    }

    function stepModal(delta) {
        const total = data.certificates.items.length;
        currentCertIndex = (currentCertIndex + delta + total) % total;
        updateModalContent();
    }

    function bindModal() {
        const modal = document.getElementById('certModal');
        const closeBtn = document.getElementById('modalCloseBtn');
        const prevBtn = document.getElementById('modalPrevBtn');
        const nextBtn = document.getElementById('modalNextBtn');

        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
        closeBtn.addEventListener('click', closeModal);
        prevBtn.addEventListener('click', () => stepModal(-1));
        nextBtn.addEventListener('click', () => stepModal(1));

        document.addEventListener('keydown', (e) => {
            if (!modal.classList.contains('active')) return;
            if (e.key === 'Escape') closeModal();
            if (e.key === 'ArrowLeft') stepModal(-1);
            if (e.key === 'ArrowRight') stepModal(1);
        });
    }

    // -------------------------------------------------------------------------
    // Dynamic RSD Assistant (answers pulled directly from PORTFOLIO_DATA)
    // -------------------------------------------------------------------------
    function stripTags(html) {
        const div = document.createElement('div');
        div.innerHTML = html;
        return div.textContent || div.innerText || '';
    }

    function getAgentReply(question) {
        const q = question.toLowerCase();
        const k = data.agent.knowledge;

        if (q.includes('hackathon') || q.includes('nitrostack') || q.includes('curio') || q.includes('win')) {
            return k.hackathon;
        }
        if (q.includes('sebi') || q.includes('nism')) {
            return k.sebi;
        }
        if (q.includes('skill') || q.includes('python') || q.includes('tech') || q.includes('stack') || q.includes('tool')) {
            return k.skills;
        }
        if (q.includes('intern') || q.includes('experience') || q.includes('sysslan') || q.includes('work') || q.includes('job') || q.includes('railway')) {
            const exp = data.experience.items[0];
            return `💼 ${data.profile.name} worked as a ${exp.role} at ${exp.company} (${exp.date}). Key work: ${stripTags(exp.bullets[0])} ${stripTags(exp.bullets[1])}`;
        }
        if (q.includes('education') || q.includes('degree') || q.includes('college') || q.includes('amrita') || q.includes('study') || q.includes('msc')) {
            const edu = data.about.education[0];
            return `🎓 ${data.profile.name} is pursuing ${edu.title} (${edu.date}) at ${edu.subtitle}, with a ${edu.highlight}.`;
        }
        if (q.includes('project') || q.includes('build') || q.includes('nifty') || q.includes('dairy') || q.includes('stock')) {
            const names = data.projects.items.map(p => p.title).join('; ');
            return `🚀 ${data.profile.name} has ${data.projects.items.length} featured projects: ${names}. Use the category tabs in the Projects section to filter them!`;
        }
        if (q.includes('cert') || q.includes('deloitte') || q.includes('cit') || q.includes('srm') || q.includes('yuva') || q.includes('claude') || q.includes('anthropic')) {
            const names = data.certificates.items.map(c => c.title).join(', ');
            return `📜 ${data.profile.name} holds ${data.certificates.items.length} verified certifications: ${names}. Click any card in the Certificates section to inspect the full image!`;
        }
        if (q.includes('contact') || q.includes('email') || q.includes('phone') || q.includes('reach') || q.includes('linkedin') || q.includes('github') || q.includes('hire')) {
            return `📬 You can reach ${data.profile.name} at ${data.profile.email} or ${data.profile.phoneDisplay}, or connect via LinkedIn and GitHub in the Contact section below.`;
        }
        return k.default;
    }

    function bindAgent() {
        const chatBody = document.getElementById('agentChatBody');
        const form = document.getElementById('agentForm');
        const input = document.getElementById('agentInput');
        if (!chatBody || !form || !input) return;

        function askAgent(question) {
            const userMsg = document.createElement('div');
            userMsg.className = 'msg-bubble msg-user';
            userMsg.textContent = question;
            chatBody.appendChild(userMsg);

            const answer = getAgentReply(question);
            setTimeout(() => {
                const botMsg = document.createElement('div');
                botMsg.className = 'msg-bubble msg-bot';
                botMsg.textContent = answer;
                chatBody.appendChild(botMsg);
                chatBody.scrollTop = chatBody.scrollHeight;
            }, 350);

            chatBody.scrollTop = chatBody.scrollHeight;
        }

        chatBody.addEventListener('click', (e) => {
            const chip = e.target.closest('.chip-btn');
            if (chip && chip.dataset.question) {
                askAgent(chip.dataset.question);
            }
        });

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const val = input.value.trim();
            if (val) {
                askAgent(val);
                input.value = '';
            }
        });
    }

    // -------------------------------------------------------------------------
    // Theme Toggle, Mobile Menu, Scroll Progress, Scrollspy
    // -------------------------------------------------------------------------
    function bindThemeToggle() {
        const themeToggle = document.getElementById('themeToggle');
        const sunIcon = document.getElementById('sunIcon');
        const moonIcon = document.getElementById('moonIcon');

        function applyTheme(isDark) {
            document.body.classList.toggle('dark-mode', isDark);
            sunIcon.style.display = isDark ? 'block' : 'none';
            moonIcon.style.display = isDark ? 'none' : 'block';
            if (ambientUpdateFn) ambientUpdateFn();
        }

        const savedTheme = localStorage.getItem('portfolioTheme');
        if (savedTheme === 'dark') applyTheme(true);

        themeToggle.addEventListener('click', () => {
            const nextDark = !document.body.classList.contains('dark-mode');
            localStorage.setItem('portfolioTheme', nextDark ? 'dark' : 'light');
            applyTheme(nextDark);
        });
    }

    function bindMobileMenu() {
        const mobileMenuBtn = document.getElementById('mobileMenuBtn');
        const mobileNavOverlay = document.getElementById('mobileNavOverlay');

        mobileMenuBtn.addEventListener('click', () => {
            mobileNavOverlay.classList.toggle('active');
        });

        mobileNavOverlay.addEventListener('click', (e) => {
            if (e.target.closest('.mobile-link')) {
                mobileNavOverlay.classList.remove('active');
            }
        });
    }

    function bindScrollEffects() {
        const scrollProgress = document.getElementById('scrollProgress');
        const navLinks = () => document.querySelectorAll('#navLinks a');
        const sections = Array.from(document.querySelectorAll('section[id]'));

        function onScroll() {
            const totalHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
            const progress = totalHeight > 0 ? (window.scrollY / totalHeight) * 100 : 0;
            scrollProgress.style.width = progress + '%';

            // Active nav link scrollspy
            const scrollPos = window.scrollY + 140;
            let activeId = sections[0] ? sections[0].id : 'home';
            for (const sec of sections) {
                if (sec.offsetTop <= scrollPos) {
                    activeId = sec.id;
                }
            }
            navLinks().forEach(link => {
                const href = link.getAttribute('href');
                link.classList.toggle('active', href === `#${activeId}`);
            });
        }

        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
    }

    // -------------------------------------------------------------------------
    // Observers: Scroll Reveal, Skills Progress Bars, Stat Count-Up
    // -------------------------------------------------------------------------
    function initObservers() {
        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // Skills progress bars
        const skillsObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.querySelectorAll('.skill-fill').forEach(fill => {
                        fill.style.width = fill.getAttribute('data-progress') + '%';
                    });
                    skillsObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.2 });

        document.querySelectorAll('.skills-grid').forEach(grid => skillsObserver.observe(grid));

        // Scroll reveal
        const revealObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    revealObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });

        document.querySelectorAll('.reveal').forEach(el => {
            if (prefersReducedMotion) {
                el.classList.add('is-visible');
            } else {
                revealObserver.observe(el);
            }
        });

        // Stat count-up animation
        if (!prefersReducedMotion) {
            const statsBand = document.querySelector('.stats-band');
            if (statsBand) {
                const statsObserver = new IntersectionObserver((entries) => {
                    if (!entries[0].isIntersecting) return;
                    statsObserver.unobserve(statsBand);

                    statsBand.querySelectorAll('[data-count-to]').forEach(el => {
                        const target = Number(el.dataset.countTo);
                        const suffix = el.dataset.suffix || '';
                        const duration = 900;
                        const start = performance.now();

                        function tick(now) {
                            const t = Math.min(1, (now - start) / duration);
                            const eased = 1 - Math.pow(1 - t, 3);
                            el.textContent = `${Math.round(eased * target)}${suffix}`;
                            if (t < 1) requestAnimationFrame(tick);
                        }
                        requestAnimationFrame(tick);
                    });
                }, { threshold: 0.35 });

                statsObserver.observe(statsBand);
            }
        }
    }

    // -------------------------------------------------------------------------
    // Self-Contained WebGL SiteAmbient Engine
    // -------------------------------------------------------------------------
    function initSiteAmbient() {
        const canvas = document.getElementById('ambientCanvas');
        if (!canvas) return;

        const gl = canvas.getContext('webgl', { alpha: true, antialias: true }) || canvas.getContext('experimental-webgl');
        if (!gl) return;

        const vertShaderSource = `
          attribute vec3 position;
          attribute vec4 lineData;
          attribute float endSide;

          uniform mat4 uProjectionMatrix;
          uniform mat4 uModelViewMatrix;
          uniform float uTime;
          uniform vec2 uMouse;
          uniform float uCenterMaskStrength;

          uniform vec4 uSections[12];
          uniform vec3 uSectionColors[12];
          uniform int uSectionCount;
          uniform vec3 uFallbackColor;

          varying float vDepth;
          varying float vMask;
          varying vec3 vColor;
          varying float vIsDark;
          varying float vFade;

          void main() {
            vec3 pos = position;

            float depth = lineData.z;
            float angle = lineData.x;
            float lineLen = lineData.y;
            float phase = lineData.w;

            pos.x += uMouse.x * (0.4 + depth * 1.6);
            pos.y += uMouse.y * (0.3 + depth * 1.2);

            float drawProgress = fract((uTime / 3.0) + phase);

            vFade = smoothstep(0.0, 0.04, drawProgress) *
                    (1.0 - smoothstep(0.88, 1.0, drawProgress));

            vec2 dir = vec2(cos(angle), sin(angle));
            float effectiveEnd = -0.5 + drawProgress * step(0.0, endSide);
            pos.xy += dir * lineLen * effectiveEnd;

            vec4 clip = uProjectionMatrix * uModelViewMatrix * vec4(pos, 1.0);
            gl_Position = clip;

            float ndcY = clip.y / clip.w;
            float screenYNorm = 1.0 - (ndcY * 0.5 + 0.5);

            vec3 color = uFallbackColor;
            float isDark = 0.0;
            for (int i = 0; i < 12; i++) {
              if (i >= uSectionCount) break;
              vec4 s = uSections[i];
              if (screenYNorm >= s.x && screenYNorm < s.y) {
                color = uSectionColors[i];
                isDark = s.z;
                break;
              }
            }
            vColor = color;
            vIsDark = isDark;

            float screenX = abs(clip.x / clip.w);
            float fade = smoothstep(0.12, 0.58, screenX);
            vMask = mix(1.0, fade, uCenterMaskStrength);

            vDepth = depth;
          }
        `;

        const fragShaderSource = `
          precision mediump float;

          varying float vDepth;
          varying float vMask;
          varying vec3 vColor;
          varying float vIsDark;
          varying float vFade;

          void main() {
            float baseAlpha = mix(0.75, 1.00, vIsDark);
            float a = baseAlpha * (0.35 + vDepth * 1.10) * vMask * vFade;
            gl_FragColor = vec4(vColor, a);
          }
        `;

        function createShader(type, source) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                console.error('Shader compile error:', gl.getShaderInfoLog(shader));
                gl.deleteShader(shader);
                return null;
            }
            return shader;
        }

        const vertShader = createShader(gl.VERTEX_SHADER, vertShaderSource);
        const fragShader = createShader(gl.FRAGMENT_SHADER, fragShaderSource);
        if (!vertShader || !fragShader) return;

        const program = gl.createProgram();
        gl.attachShader(program, vertShader);
        gl.attachShader(program, fragShader);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

        gl.useProgram(program);

        const posLoc = gl.getAttribLocation(program, 'position');
        const lineDataLoc = gl.getAttribLocation(program, 'lineData');
        const endSideLoc = gl.getAttribLocation(program, 'endSide');

        const uProjLoc = gl.getUniformLocation(program, 'uProjectionMatrix');
        const uMVLoc = gl.getUniformLocation(program, 'uModelViewMatrix');
        const uTimeLoc = gl.getUniformLocation(program, 'uTime');
        const uMouseLoc = gl.getUniformLocation(program, 'uMouse');
        const uCenterMaskLoc = gl.getUniformLocation(program, 'uCenterMaskStrength');
        const uSectionsLoc = gl.getUniformLocation(program, 'uSections');
        const uSecColorsLoc = gl.getUniformLocation(program, 'uSectionColors');
        const uSecCountLoc = gl.getUniformLocation(program, 'uSectionCount');
        const uFallbackLoc = gl.getUniformLocation(program, 'uFallbackColor');

        const lines = [];
        const cols = 28;
        const rows = 18;

        for (let i = 0; i <= cols; i++) {
            for (let j = 0; j <= rows; j++) {
                const x = -16 + 1.15 * i;
                const y = -10 + 1.15 * j;
                const distFromCenter = Math.min(1, Math.abs(x) / 16);
                const prob = 0.72 + 0.28 * distFromCenter;
                if (Math.random() > prob) continue;

                const depth = Math.random();
                const addLine = (angle, scale) => {
                    const len = 1.35 * scale;
                    const half = len / 2;
                    lines.push({
                        ax: x + Math.cos(angle) * half,
                        ay: y + Math.sin(angle) * half,
                        angle,
                        length: len,
                        depth,
                        phase: Math.random()
                    });
                };

                const rand = Math.random();
                const angle = rand < 0.25 ? 0 : rand < 0.5 ? Math.PI : rand < 0.75 ? Math.PI / 2 : -Math.PI / 2;
                const isHorizontal = (angle === 0 || angle === Math.PI);
                addLine(angle, Math.random() < 0.72 ? 1 : 2);

                if (Math.random() < 0.1) {
                    const branchAngle = isHorizontal
                        ? (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2)
                        : (Math.random() < 0.5 ? 0 : Math.PI);
                    addLine(branchAngle, Math.random() < 0.72 ? 1 : 2);
                }
            }
        }

        const lineCount = lines.length;
        const vertCount = 2 * lineCount;

        const positions = new Float32Array(3 * vertCount);
        const lineData = new Float32Array(4 * vertCount);
        const endSides = new Float32Array(vertCount);

        for (let e = 0; e < lineCount; e++) {
            const { ax, ay, angle, length, depth, phase } = lines[e];
            for (let o = 0; o < 2; o++) {
                const idx = 2 * e + o;
                positions[3 * idx + 0] = ax;
                positions[3 * idx + 1] = ay;
                positions[3 * idx + 2] = 0;

                lineData[4 * idx + 0] = angle;
                lineData[4 * idx + 1] = length;
                lineData[4 * idx + 2] = depth;
                lineData[4 * idx + 3] = phase;

                endSides[idx] = (o === 0) ? -0.5 : 0.5;
            }
        }

        const posBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

        const lineDataBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, lineDataBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, lineData, gl.STATIC_DRAW);

        const endSideBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, endSideBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, endSides, gl.STATIC_DRAW);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.DEPTH_TEST);

        function getPerspective(fov, aspect, near, far) {
            const f = 1.0 / Math.tan((fov * Math.PI / 180) / 2);
            const rangeInv = 1.0 / (near - far);
            return new Float32Array([
                f / aspect, 0, 0, 0,
                0, f, 0, 0,
                0, 0, (near + far) * rangeInv, -1,
                0, 0, near * far * rangeInv * 2, 0
            ]);
        }

        function getTranslation(x, y, z) {
            return new Float32Array([
                1, 0, 0, 0,
                0, 1, 0, 0,
                0, 0, 1, 0,
                x, y, z, 1
            ]);
        }

        const mouseTarget = [0, 0];
        const mouseSmooth = [0, 0];

        window.addEventListener('mousemove', (e) => {
            mouseTarget[0] = (e.clientX / window.innerWidth - 0.5) * 2;
            mouseTarget[1] = -(2 * (e.clientY / window.innerHeight - 0.5));
        }, { passive: true });

        function resize() {
            const w = window.innerWidth;
            const h = window.innerHeight;
            canvas.width = w * Math.min(window.devicePixelRatio, 2);
            canvas.height = h * Math.min(window.devicePixelRatio, 2);
            canvas.style.width = w + 'px';
            canvas.style.height = h + 'px';
            gl.viewport(0, 0, canvas.width, canvas.height);

            gl.uniformMatrix4fv(uProjLoc, false, getPerspective(45, w / h, 0.1, 100.0));
            gl.uniformMatrix4fv(uMVLoc, false, getTranslation(0, 0, -15));
            gl.uniform1f(uCenterMaskLoc, Math.max(0, Math.min(1, (w - 768) / 256)));
        }

        resize();
        window.addEventListener('resize', resize);

        const uSections = new Float32Array(48);
        const uSectionColors = new Float32Array(36);

        function parseRGB(cssVar, fallback) {
            const val = getComputedStyle(document.body).getPropertyValue(cssVar).trim();
            if (val && val.startsWith('#')) {
                let hex = val.slice(1);
                if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
                const num = parseInt(hex, 16);
                return [(num >> 16 & 255) / 255, (num >> 8 & 255) / 255, (num & 255) / 255];
            }
            return fallback;
        }

        function updateSections() {
            const elements = document.querySelectorAll('[data-ambient]');
            const vh = window.innerHeight || 1;
            const isDark = document.body.classList.contains('dark-mode');
            let count = 0;

            const clayColor = parseRGB('--accent-clay', [0.78, 0.35, 0.20]);
            const forestColor = parseRGB('--text-forest', [0.11, 0.22, 0.17]);

            elements.forEach(el => {
                if (count >= 12) return;
                const rect = el.getBoundingClientRect();
                if (rect.bottom < -1 || rect.top > vh + 1) return;

                const mode = el.dataset.ambient;
                const targetDark = isDark ? (mode === 'light') : (mode === 'dark');

                uSections[4 * count + 0] = rect.top / vh;
                uSections[4 * count + 1] = rect.bottom / vh;
                uSections[4 * count + 2] = targetDark ? 1 : 0;
                uSections[4 * count + 3] = 0;

                const col = targetDark ? clayColor : forestColor;
                uSectionColors[3 * count + 0] = col[0];
                uSectionColors[3 * count + 1] = col[1];
                uSectionColors[3 * count + 2] = col[2];

                count++;
            });

            gl.uniform4fv(uSectionsLoc, uSections);
            gl.uniform3fv(uSecColorsLoc, uSectionColors);
            gl.uniform1i(uSecCountLoc, count);
            gl.uniform3fv(uFallbackLoc, clayColor);
        }

        ambientUpdateFn = updateSections;
        updateSections();
        window.addEventListener('scroll', updateSections, { passive: true });

        const startTime = performance.now();
        function animate(now) {
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform1f(uTimeLoc, (now - startTime) / 1000);

            mouseSmooth[0] += (mouseTarget[0] - mouseSmooth[0]) * 0.04;
            mouseSmooth[1] += (mouseTarget[1] - mouseSmooth[1]) * 0.04;
            gl.uniform2fv(uMouseLoc, mouseSmooth);

            gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, 0, 0);

            gl.bindBuffer(gl.ARRAY_BUFFER, lineDataBuffer);
            gl.enableVertexAttribArray(lineDataLoc);
            gl.vertexAttribPointer(lineDataLoc, 4, gl.FLOAT, false, 0, 0);

            gl.bindBuffer(gl.ARRAY_BUFFER, endSideBuffer);
            gl.enableVertexAttribArray(endSideLoc);
            gl.vertexAttribPointer(endSideLoc, 1, gl.FLOAT, false, 0, 0);

            gl.drawArrays(gl.LINES, 0, vertCount);
            requestAnimationFrame(animate);
        }

        requestAnimationFrame(animate);
    }

    // -------------------------------------------------------------------------
    // Initialize Portfolio
    // -------------------------------------------------------------------------
    async function init() {
        await loadPortfolioData();
        if (!data) {
            console.error('PORTFOLIO_DATA not found. Start server.js or make sure data.js is loaded before app.js.');
            return;
        }

        renderMeta();
        renderNav();
        renderHero();
        renderStats();
        renderAbout();
        renderExperience();
        renderProjects();
        renderCertificates();
        renderAiDev();
        renderSkills();
        renderContact();
        renderFooter();

        bindAgent();
        bindModal();
        bindThemeToggle();
        bindMobileMenu();
        bindScrollEffects();
        initSiteAmbient();
        initObservers();
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

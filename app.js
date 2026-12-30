/**
 * Psychology Notes — Private-First Interactive Reader
 *
 * This GitHub Pages site contains ZERO personal notes in its repository.
 * All notes live strictly inside your private GitHub repositories:
 *   - darsh7807/youtube-summaries  (YouTube summaries pushed from DeepTube)
 *   - darsh7807/psychology         (Classic psychology notes)
 *
 * Access modes:
 *   1. On your Mac: auto-connects to your local DeepTube server (`127.0.0.1:48921`)
 *      with zero tokens or login needed.
 *   2. On phone / another device: unlocks using a fine-grained read-only GitHub token
 *      stored only in your own browser's localStorage.
 */

const CONFIG = {
  DEFAULT_REPO: 'darsh7807/youtube-summaries',
  LOCAL_SERVER_URLS: ['http://127.0.0.1:48921', 'http://127.0.0.1:48922'],
  STORAGE_THEME: 'psych_notes_theme',
  STORAGE_FONT_SIZE: 'psych_notes_font_size',
  STORAGE_GH_TOKEN: 'psych_notes_private_gh_token',
};

const state = {
  activeRepo: CONFIG.DEFAULT_REPO,
  accessMode: '', // 'local_server' | 'token' | ''
  localServerUrl: '',
  notes: [],
  filteredNotes: [],
  selectedPath: '',
  selectedRawMarkdown: '',
  searchQuery: '',
  activeCategory: 'All',
  sortBy: 'newest',
  fontSize: Number(localStorage.getItem(CONFIG.STORAGE_FONT_SIZE) || 16),
  contentCache: new Map(),
};

const el = {
  sidebar: document.getElementById('sidebar'),
  backdrop: document.getElementById('sidebar-backdrop'),
  noteCountLabel: document.getElementById('note-count-label'),
  sourceTabs: Array.from(document.querySelectorAll('.source-tab')),
  privateUnlock: document.getElementById('private-unlock'),
  unlockStatusText: document.getElementById('unlock-status-text'),
  tokenInput: document.getElementById('github-token-input'),
  saveTokenBtn: document.getElementById('btn-save-token'),
  retryLocalBtn: document.getElementById('btn-retry-local'),
  clearTokenBtn: document.getElementById('btn-clear-token'),
  searchInput: document.getElementById('search-input'),
  sortSelect: document.getElementById('sort-select'),
  filterChips: document.getElementById('filter-chips'),
  notesList: document.getElementById('notes-list'),
  connectionBadge: document.getElementById('connection-badge'),
  repoFooterLink: document.getElementById('repo-footer-link'),
  topbarCrumb: document.getElementById('topbar-crumb'),
  readerScroll: document.getElementById('reader-scroll'),
  articleContainer: document.getElementById('article-container'),
  readingProgress: document.getElementById('reading-progress'),
  refreshBtn: document.getElementById('btn-refresh'),
  openSidebarBtn: document.getElementById('btn-open-sidebar'),
  closeSidebarBtn: document.getElementById('btn-close-sidebar'),
  copyBtn: document.getElementById('btn-copy-md'),
  fontDecBtn: document.getElementById('btn-font-dec'),
  fontIncBtn: document.getElementById('btn-font-inc'),
  themePills: Array.from(document.querySelectorAll('.theme-pill')),
};

function applyTheme(theme) {
  const valid = ['light', 'sepia', 'dark'].includes(theme) ? theme : 'light';
  document.documentElement.setAttribute('data-theme', valid);
  localStorage.setItem(CONFIG.STORAGE_THEME, valid);
  for (const p of el.themePills) {
    p.classList.toggle('active', p.dataset.theme === valid);
  }
}

function applyFontSize(size) {
  state.fontSize = Math.max(13, Math.min(22, size));
  document.documentElement.style.setProperty('--reader-font-size', `${state.fontSize}px`);
  localStorage.setItem(CONFIG.STORAGE_FONT_SIZE, String(state.fontSize));
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(url) {
  const trimmed = String(url || '').trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '#';
}

function parseFrontmatter(raw) {
  const text = String(raw || '');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: text };

  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    let val = kv[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    meta[kv[1]] = val;
  }
  return { meta, body: match[2] };
}

function renderInlineMarkdown(text) {
  let out = escapeHtml(text);
  const codeSlots = [];
  out = out.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeSlots.length;
    codeSlots.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const safe = sanitizeUrl(url);
    return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeSlots[Number(idx)] || '');
  return out;
}

function renderMarkdown(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (/^```/.test(line.trim())) {
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(escapeHtml(lines[i]));
        i++;
      }
      i++;
      html.push(`<pre><code>${codeLines.join('\n')}</code></pre>`);
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^(\*{3,}|-{3,}|_{3,})$/.test(line.trim())) {
      html.push('<hr>');
      i++;
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level}>${renderInlineMarkdown(heading[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      html.push(`<blockquote>${renderMarkdown(quoteLines.join('\n'))}</blockquote>`);
      continue;
    }

    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (row) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInlineMarkdown(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInlineMarkdown(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      html.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${renderInlineMarkdown(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInlineMarkdown(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i++;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s|```|\s*[-*+]\s|\s*\d+\.\s|\s*>\s?|(\*{3,}|-{3,}|_{3,})$)/.test(lines[i])
    ) {
      para.push(lines[i].trim());
      i++;
    }
    html.push(`<p>${renderInlineMarkdown(para.join(' '))}</p>`);
  }

  return html.join('\n');
}

function estimateReadMinutes(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 210));
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 10);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function extractVideoId(url) {
  if (!url) return '';
  const m = String(url).match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : '';
}

function decodeBase64Utf8(b64) {
  const bin = atob(String(b64 || '').replace(/\n/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

// --- Private Repo Loaders (Local DeepTube Server OR Browser Token) ---

async function discoverLocalServer() {
  for (const base of CONFIG.LOCAL_SERVER_URLS) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1400);
      const res = await fetch(`${base}/health`, { signal: controller.signal });
      clearTimeout(t);
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && data?.github?.available) {
          return base;
        }
      }
    } catch {
      // continue
    }
  }
  return '';
}

async function fetchRepoNotesIndex(repo) {
  // 1. Prefer local DeepTube server on Mac (uses local gh Keychain — zero tokens in browser!)
  const localUrl = state.localServerUrl || (await discoverLocalServer());
  if (localUrl) {
    try {
      const res = await fetch(`${localUrl}/github/notes?repo=${encodeURIComponent(repo)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && Array.isArray(data.notes)) {
          state.localServerUrl = localUrl;
          state.accessMode = 'local_server';
          return data.notes;
        }
      }
    } catch {
      state.localServerUrl = '';
    }
  }

  // 2. Fallback: read-only fine-grained GitHub token saved in localStorage (for mobile / remote)
  const token = localStorage.getItem(CONFIG.STORAGE_GH_TOKEN) || '';
  if (!token) {
    state.accessMode = '';
    return null;
  }

  state.accessMode = 'token';
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
  };

  // Try structured summaries.json first
  const idxRes = await fetch(`https://api.github.com/repos/${repo}/contents/summaries.json`, {
    headers,
    cache: 'no-store',
  });
  if (idxRes.ok) {
    const payload = await idxRes.json();
    const parsed = JSON.parse(decodeBase64Utf8(payload.content));
    return Array.isArray(parsed?.notes) ? parsed.notes : [];
  }

  // Otherwise list markdown files in `summaries/` and repo root
  const notes = [];
  for (const dir of ['summaries', '']) {
    const apiPath = dir ? `contents/${dir}` : 'contents';
    const r = await fetch(`https://api.github.com/repos/${repo}/${apiPath}`, {
      headers,
      cache: 'no-store',
    });
    if (r.status === 401 || r.status === 403) {
      throw new Error('GitHub rejected the saved token. Make sure it has Contents: Read access.');
    }
    if (!r.ok) continue;
    const files = await r.json();
    if (!Array.isArray(files)) continue;
    for (const f of files) {
      if (f.type === 'file' && f.name.endsWith('.md') && f.name.toLowerCase() !== 'readme.md') {
        notes.push({
          title: f.name
            .replace(/\.md$/i, '')
            .replace(/-[a-zA-Z0-9_-]{11}$/, '')
            .replace(/[_-]+/g, ' '),
          filePath: f.path,
          category: repo.includes('psychology') ? 'Psychology' : 'Summary',
          savedAt: '',
        });
      }
    }
  }
  return notes;
}

async function fetchRepoNoteMarkdown(repo, filePath) {
  const cacheKey = `${repo}:${filePath}`;
  if (state.contentCache.has(cacheKey)) return state.contentCache.get(cacheKey);

  if (state.accessMode === 'local_server' && state.localServerUrl) {
    const res = await fetch(
      `${state.localServerUrl}/github/note?repo=${encodeURIComponent(repo)}&path=${encodeURIComponent(filePath)}`,
      { cache: 'no-store' }
    );
    if (!res.ok) throw new Error('Failed to fetch private note from local server.');
    const data = await res.json();
    const md = data.content || '';
    state.contentCache.set(cacheKey, md);
    return md;
  }

  const token = localStorage.getItem(CONFIG.STORAGE_GH_TOKEN) || '';
  const res = await fetch(`https://api.github.com/repos/${repo}/contents/${filePath}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
    },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status} for ${filePath}`);
  const data = await res.json();
  const md = decodeBase64Utf8(data.content);
  state.contentCache.set(cacheKey, md);
  return md;
}

// --- UI Rendering ---

function renderFilterChips() {
  const categories = new Set(['All']);
  for (const n of state.notes) {
    categories.add(n.category || 'Psychology');
  }
  if (!categories.has(state.activeCategory)) {
    state.activeCategory = 'All';
  }

  el.filterChips.innerHTML = Array.from(categories)
    .map(
      (cat) =>
        `<button class="chip ${cat === state.activeCategory ? 'active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    )
    .join('');

  for (const btn of el.filterChips.querySelectorAll('.chip')) {
    btn.onclick = () => {
      state.activeCategory = btn.dataset.cat;
      renderFilterChips();
      applyFiltersAndRenderList();
    };
  }
}

function applyFiltersAndRenderList() {
  const q = state.searchQuery.trim().toLowerCase();
  let list = state.notes.filter((n) => {
    const cat = n.category || 'Psychology';
    if (state.activeCategory !== 'All' && cat !== state.activeCategory) return false;
    if (!q) return true;
    const hay = `${n.title || ''} ${n.channel || ''} ${n.category || ''} ${n.excerpt || ''}`.toLowerCase();
    return hay.includes(q);
  });

  if (state.sortBy === 'oldest') {
    list = [...list].sort((a, b) => String(a.savedAt || '').localeCompare(String(b.savedAt || '')));
  } else if (state.sortBy === 'title') {
    list = [...list].sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
  } else {
    list = [...list].sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
  }

  state.filteredNotes = list;
  const repoShort = state.activeRepo.split('/')[1] || state.activeRepo;
  el.noteCountLabel.textContent = `${list.length} ${list.length === 1 ? 'note' : 'notes'} · ${repoShort}`;

  if (list.length === 0) {
    el.notesList.innerHTML = `<div class="list-empty">No matching notes.<br>Push a YouTube summary from DeepTube and click ↻ Refresh.</div>`;
    return;
  }

  el.notesList.innerHTML = list
    .map((note) => {
      const vid = note.videoId || extractVideoId(note.videoUrl);
      const thumbHtml = vid
        ? `<img class="note-thumb" src="https://i.ytimg.com/vi/${escapeHtml(vid)}/mqdefault.jpg" alt="" loading="lazy">`
        : `<div class="note-thumb-fallback" aria-hidden="true">🧠</div>`;
      const isSelected = note.filePath === state.selectedPath;
      const dateStr = formatDate(note.savedAt);
      const cat = note.category || 'Psychology';

      return `
        <button class="note-item ${isSelected ? 'active' : ''}" data-path="${escapeHtml(note.filePath)}" role="option" aria-selected="${isSelected}">
          ${thumbHtml}
          <div class="note-item-body">
            <div class="note-item-title">${escapeHtml(note.title || note.filePath)}</div>
            <div class="note-item-meta">
              <span class="note-item-tag">${escapeHtml(cat)}</span>
              ${note.channel ? `<span>${escapeHtml(note.channel)}</span>` : ''}
              ${dateStr ? `<span>· ${escapeHtml(dateStr)}</span>` : ''}
            </div>
          </div>
        </button>
      `;
    })
    .join('');

  for (const item of el.notesList.querySelectorAll('.note-item')) {
    item.onclick = () => {
      selectNote(item.dataset.path);
      closeMobileSidebar();
    };
  }
}

async function selectNote(filePath, { updateHash = true } = {}) {
  const note = state.notes.find((n) => n.filePath === filePath);
  if (!note) return;

  state.selectedPath = filePath;
  applyFiltersAndRenderList();
  el.topbarCrumb.textContent = note.title || 'Psychology Notes';

  if (updateHash) {
    const params = new URLSearchParams();
    params.set('repo', state.activeRepo);
    params.set('note', filePath);
    history.replaceState(null, '', `#${params.toString()}`);
  }

  el.articleContainer.innerHTML = `<div class="empty-state"><p>Loading note…</p></div>`;
  el.readerScroll.scrollTop = 0;
  el.readingProgress.style.width = '0%';

  try {
    const rawMd = await fetchRepoNoteMarkdown(state.activeRepo, filePath);
    state.selectedRawMarkdown = rawMd;
    const { meta, body } = parseFrontmatter(rawMd);

    let cleanBody = body.trim();
    const firstH1 = cleanBody.match(/^#\s+(.+)\n*/);
    const title = meta.title || (firstH1 ? firstH1[1].trim() : note.title) || 'Untitled Note';
    if (firstH1) {
      cleanBody = cleanBody.slice(firstH1[0].length).trim();
    }
    const sourceLine = cleanBody.match(/^>\s*\*\*Source:\*\*.*\n*/i);
    if (sourceLine) {
      cleanBody = cleanBody.slice(sourceLine[0].length).trim();
    }

    const videoUrl = meta.url || note.videoUrl || '';
    const videoId = meta.video_id || note.videoId || extractVideoId(videoUrl);
    const channel = meta.channel || note.channel || '';
    const category = meta.category || note.category || 'Psychology';
    const savedAt = formatDate(meta.saved_at || note.savedAt || '');
    const readMins = estimateReadMinutes(cleanBody);
    const ghUrl = `https://github.com/${state.activeRepo}/blob/main/${filePath}`;

    const idx = state.filteredNotes.findIndex((n) => n.filePath === filePath);
    const prevNote = idx > 0 ? state.filteredNotes[idx - 1] : null;
    const nextNote = idx >= 0 && idx < state.filteredNotes.length - 1 ? state.filteredNotes[idx + 1] : null;

    el.articleContainer.innerHTML = `
      <header class="article-header">
        <div class="article-badges">
          <span class="badge-pill">${escapeHtml(category)}</span>
          ${channel ? `<span class="badge-muted">${escapeHtml(channel)}</span>` : ''}
          ${savedAt ? `<span class="badge-muted">· ${escapeHtml(savedAt)}</span>` : ''}
          <span class="badge-muted">· ${readMins} min read</span>
        </div>
        <h1 class="article-title">${escapeHtml(title)}</h1>
        <div class="article-actions">
          ${
            videoUrl
              ? `<a class="action-link youtube-link" href="${escapeHtml(sanitizeUrl(videoUrl))}" target="_blank" rel="noopener noreferrer">▶ Watch on YouTube</a>`
              : ''
          }
          <a class="action-link" href="${escapeHtml(ghUrl)}" target="_blank" rel="noopener noreferrer">🐙 Open in Private Repo</a>
        </div>
        ${
          videoId
            ? `<a class="video-banner" href="${escapeHtml(sanitizeUrl(videoUrl))}" target="_blank" rel="noopener noreferrer">
                 <img src="https://i.ytimg.com/vi/${escapeHtml(videoId)}/hqdefault.jpg" alt="${escapeHtml(title)}">
                 <span class="video-play-chip">▶ Open Video</span>
               </a>`
            : ''
        }
      </header>
      <div class="markdown-content">
        ${renderMarkdown(cleanBody)}
      </div>
      ${
        prevNote || nextNote
          ? `<nav class="article-nav" aria-label="Note navigation">
               ${
                 prevNote
                   ? `<button class="nav-card prev" data-nav="${escapeHtml(prevNote.filePath)}">
                        <span class="nav-dir">← Previous</span>
                        <span class="nav-title">${escapeHtml(prevNote.title)}</span>
                      </button>`
                   : '<div></div>'
               }
               ${
                 nextNote
                   ? `<button class="nav-card next" data-nav="${escapeHtml(nextNote.filePath)}">
                        <span class="nav-dir">Next →</span>
                        <span class="nav-title">${escapeHtml(nextNote.title)}</span>
                      </button>`
                   : '<div></div>'
               }
             </nav>`
          : ''
      }
    `;

    for (const navBtn of el.articleContainer.querySelectorAll('.nav-card')) {
      navBtn.onclick = () => selectNote(navBtn.dataset.nav);
    }
  } catch (err) {
    el.articleContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⚠️</div>
        <h2>Could not load note</h2>
        <p>${escapeHtml(err.message)}</p>
      </div>
    `;
  }
}

async function loadRepo(repo, { clearCache = false, initialNotePath = '' } = {}) {
  state.activeRepo = repo;
  if (clearCache) state.contentCache.clear();

  for (const tab of el.sourceTabs) {
    const active = tab.dataset.repo === repo;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  }

  el.repoFooterLink.href = `https://github.com/${repo}`;
  el.noteCountLabel.textContent = 'Loading private notes…';
  el.privateUnlock.classList.add('hidden');

  try {
    const notes = await fetchRepoNotesIndex(repo);
    if (notes === null) {
      state.notes = [];
      el.privateUnlock.classList.remove('hidden');
      el.clearTokenBtn.classList.toggle('hidden', !localStorage.getItem(CONFIG.STORAGE_GH_TOKEN));
      el.connectionBadge.textContent = '🔒 Locked';
      el.noteCountLabel.textContent = 'Private Vault Locked';
      el.filterChips.innerHTML = '';
      el.notesList.innerHTML = `<div class="list-empty">Connect on your Mac (with DeepTube local server running) or paste a read-only GitHub token above.</div>`;
      el.articleContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🔒</div>
          <h2>Private Psychology Notes</h2>
          <p>All summaries stay strictly in your private GitHub repository (<code>${escapeHtml(repo)}</code>).<br>Open this page on your Mac to connect automatically, or unlock with a read-only token in the sidebar.</p>
        </div>
      `;
      return;
    }

    el.connectionBadge.textContent =
      state.accessMode === 'local_server' ? '🟢 Local Mac Bridge' : '🔑 Private Token';
    if (state.accessMode === 'token') {
      el.clearTokenBtn.classList.remove('hidden');
    }

    state.notes = notes;
    renderFilterChips();
    applyFiltersAndRenderList();

    const targetPath =
      (initialNotePath && state.notes.some((n) => n.filePath === initialNotePath) && initialNotePath) ||
      (state.selectedPath && state.notes.some((n) => n.filePath === state.selectedPath) && state.selectedPath) ||
      state.filteredNotes[0]?.filePath ||
      '';

    if (targetPath) {
      await selectNote(targetPath, { updateHash: false });
    } else {
      el.articleContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🧠</div>
          <h2>No notes yet in this vault</h2>
          <p>Click <strong>🐙 Push to GitHub</strong> on any YouTube summary in DeepTube, then hit ↻ Refresh.</p>
        </div>
      `;
    }
  } catch (err) {
    state.notes = [];
    el.noteCountLabel.textContent = 'Connection error';
    el.privateUnlock.classList.remove('hidden');
    el.unlockStatusText.textContent = err.message;
    el.notesList.innerHTML = `<div class="list-empty">${escapeHtml(err.message)}</div>`;
  }
}

function openMobileSidebar() {
  el.sidebar.classList.add('open');
  el.backdrop.classList.add('open');
}

function closeMobileSidebar() {
  el.sidebar.classList.remove('open');
  el.backdrop.classList.remove('open');
}

function init() {
  const savedTheme =
    localStorage.getItem(CONFIG.STORAGE_THEME) ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(savedTheme);
  applyFontSize(state.fontSize);

  for (const pill of el.themePills) {
    pill.onclick = () => applyTheme(pill.dataset.theme);
  }

  el.fontDecBtn.onclick = () => applyFontSize(state.fontSize - 1);
  el.fontIncBtn.onclick = () => applyFontSize(state.fontSize + 1);

  el.copyBtn.onclick = () => {
    if (!state.selectedRawMarkdown) return;
    navigator.clipboard.writeText(state.selectedRawMarkdown).then(() => {
      el.copyBtn.title = 'Copied!';
      setTimeout(() => (el.copyBtn.title = 'Copy Markdown'), 1800);
    });
  };

  for (const tab of el.sourceTabs) {
    tab.onclick = () => loadRepo(tab.dataset.repo);
  }

  el.refreshBtn.onclick = () => loadRepo(state.activeRepo, { clearCache: true });

  el.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    applyFiltersAndRenderList();
  });

  el.sortSelect.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    applyFiltersAndRenderList();
  });

  el.saveTokenBtn.onclick = () => {
    const token = el.tokenInput.value.trim();
    if (!token) return;
    localStorage.setItem(CONFIG.STORAGE_GH_TOKEN, token);
    el.tokenInput.value = '';
    loadRepo(state.activeRepo, { clearCache: true });
  };

  el.retryLocalBtn.onclick = () => {
    state.localServerUrl = '';
    loadRepo(state.activeRepo, { clearCache: true });
  };

  el.clearTokenBtn.onclick = () => {
    localStorage.removeItem(CONFIG.STORAGE_GH_TOKEN);
    loadRepo(state.activeRepo, { clearCache: true });
  };

  el.openSidebarBtn.onclick = openMobileSidebar;
  el.closeSidebarBtn.onclick = closeMobileSidebar;
  el.backdrop.onclick = closeMobileSidebar;

  el.readerScroll.addEventListener('scroll', () => {
    const { scrollTop, scrollHeight, clientHeight } = el.readerScroll;
    const max = scrollHeight - clientHeight;
    const pct = max > 0 ? Math.min(100, (scrollTop / max) * 100) : 0;
    el.readingProgress.style.width = `${pct}%`;
  });

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const startRepo = hashParams.get('repo') || CONFIG.DEFAULT_REPO;
  const startNote = hashParams.get('note') || '';

  loadRepo(startRepo, { initialNotePath: startNote });
}

document.addEventListener('DOMContentLoaded', init);

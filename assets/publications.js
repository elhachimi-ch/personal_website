(function() {
  const containerId = 'publicationsContainer';
  let rendered = false;

  function parseBibTeX(text) {
    const entries = [];
    const blocks = text.split(/\n?@/).filter(b => b.trim().length);
    for (const block of blocks) {
      const raw = '@' + block.trim();
      const typeMatch = raw.match(/^@(\w+)\s*\{/);
      const keyMatch = raw.match(/^@\w+\s*\{\s*([^,]+)\s*,/);
      if (!typeMatch || !keyMatch) continue;
      const type = typeMatch[1].toLowerCase();
      const key = keyMatch[1].trim();
      const fields = {};
      // Simple field parser (handles {value} or "value")
      const fieldRegex = /(\w+)\s*=\s*(\{([^}]*)\}|"([^"]*)")\s*,?/g;
      let m;
      while ((m = fieldRegex.exec(raw)) !== null) {
        const name = m[1].toLowerCase();
        const value = (m[3] || m[4] || '').trim();
        fields[name] = value;
      }
      if (!fields.month) {
        const monthMatch = raw.match(/^\s*month\s*=\s*([a-z]+|\d+)\s*(?:,|$)/im);
        if (monthMatch) fields.month = monthMatch[1];
      }
      entries.push({ type, key, fields, raw });
    }
    return entries;
  }

  function formatAuthors(auth) {
    if (!auth) return 'Unknown';
    const parts = auth.split(/\s+and\s+/i).map(s => s.trim());
    if (parts.length <= 3) return parts.join(', ');
    return parts.slice(0, 2).join(', ') + ', et al.';
  }

  function venue(fields) {
    return fields.journal || fields.booktitle || fields.publisher || '';
  }

  function publicationMonth(value) {
    const month = (value || '').trim().toLowerCase();
    const number = Number(month);
    if (Number.isInteger(number) && number >= 1 && number <= 12) return number;
    const names = ['january', 'february', 'march', 'april', 'may', 'june',
      'july', 'august', 'september', 'october', 'november', 'december'];
    const index = names.findIndex(name => month === name || month === name.slice(0, 3));
    return index + 1;
  }

  function makeLink(href, label) {
    if (!href) return '';
    return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="action-btn">${label}</a>`;
  }

  function doiToUrl(doi) {
    if (!doi) return '';
    if (/^10\./.test(doi)) return `https://doi.org/${doi}`;
    return doi; // already a URL
  }

  function formatCitation(entry) {
    const f = entry.fields;
    const parts = [];
    if (f.author) parts.push(f.author.split(/\s+and\s+/i).map(author => author.trim()).join(', ') + '.');
    if (f.year) parts.push(`(${f.year}).`);
    parts.push(`${f.title || entry.key}.`);
    if (venue(f)) parts.push(`${venue(f)}.`);
    if (f.doi) parts.push(doiToUrl(f.doi));
    else if (f.url) parts.push(f.url);
    return parts.join(' ');
  }

  function downloadBibTeX(text, filename) {
    const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'application/x-bibtex;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportBibTeX(entries) {
    const reserved = new Set(entries.map(entry => entry.key.toLowerCase()));
    const used = new Set();
    return entries.map(entry => {
      let key = entry.key;
      if (used.has(key.toLowerCase())) {
        let suffix = 2;
        do {
          key = `${entry.key}_${suffix++}`;
        } while (reserved.has(key.toLowerCase()) || used.has(key.toLowerCase()));
      }
      used.add(key.toLowerCase());
      return key === entry.key ? entry.raw : entry.raw.replace(/^(@\w+\s*\{\s*)[^,]+(\s*,)/, (_, start, end) => start + key + end);
    }).join('\n\n');
  }

  function setupExport(entries) {
    const open = document.getElementById('publicationsExportOpen');
    const dialog = document.getElementById('publicationsExportDialog');
    const list = document.getElementById('publicationsExportList');
    const selectAll = document.getElementById('publicationsSelectAll');
    const count = document.getElementById('publicationsSelectionCount');
    const download = document.getElementById('publicationsExportBib');
    const copy = document.getElementById('publicationsCopyCitations');
    const status = document.getElementById('publicationsExportStatus');
    let copying = false;
    const checkboxes = entries.map(entry => {
      const label = document.createElement('label');
      label.className = 'publications-export-item';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = true;
      const title = document.createElement('span');
      title.textContent = entry.fields.title || entry.key;
      label.append(checkbox, title);
      list.appendChild(label);
      return checkbox;
    });

    function selectedEntries() {
      return entries.filter((entry, index) => checkboxes[index].checked);
    }

    function updateSelection() {
      const selected = selectedEntries().length;
      selectAll.checked = selected === entries.length;
      selectAll.indeterminate = selected > 0 && selected < entries.length;
      count.textContent = `${selected} of ${entries.length} selected`;
      download.disabled = selected === 0;
      copy.disabled = selected === 0 || copying;
      status.textContent = '';
    }

    updateSelection();
    open.disabled = entries.length === 0;
    open.addEventListener('click', () => {
      status.textContent = '';
      dialog.showModal();
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog.close();
      }
    });
    selectAll.addEventListener('change', () => {
      checkboxes.forEach(checkbox => { checkbox.checked = selectAll.checked; });
      updateSelection();
    });
    list.addEventListener('change', updateSelection);
    download.addEventListener('click', () => {
      downloadBibTeX(exportBibTeX(selectedEntries()), 'publications.bib');
    });
    copy.addEventListener('click', async () => {
      copying = true;
      copy.disabled = true;
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
          throw new Error('Clipboard access is unavailable.');
        }
        await navigator.clipboard.writeText(selectedEntries().map(formatCitation).join('\n\n'));
        status.textContent = 'Citations copied.';
      } catch (error) {
        console.error('Failed to copy citations:', error);
        status.textContent = 'Could not copy citations. Check clipboard permissions and try again.';
      } finally {
        copying = false;
        copy.disabled = selectedEntries().length === 0;
        if (dialog.open && document.activeElement === document.body && !copy.disabled) copy.focus();
      }
    });
  }

  function render(entries) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const cards = entries.map((e, index) => {
      const f = e.fields;
      const title = f.title || e.key;
      const authors = formatAuthors(f.author);
      const year = f.year || '';
      const v = venue(f);
      const metaParts = [];
      if (authors) metaParts.push(`Authors: ${authors}`);
      if (year) metaParts.push(year);
      if (v) metaParts.push(v);
      const meta = metaParts.join(' | ');
      const pdfLink = makeLink(f.pdf, '📄 PDF');
      const doiLink = makeLink(doiToUrl(f.doi), '🔗 DOI');
      const urlLink = makeLink(f.url, '📰 Publisher');
      return `
        <div class="card">
          <div class="card-title"><span class="card-title-text">${title}</span></div>
          <div class="card-meta">${meta}</div>
          <div class="card-actions">${[pdfLink, doiLink, urlLink].filter(Boolean).join('')}<button type="button" class="action-btn" data-cite-index="${index}"><span aria-hidden="true">📝</span> Cite</button></div>
        </div>`;
    }).join('\n');
    container.innerHTML = cards || '<p>No publications found.</p>';

    const dialog = document.getElementById('citationDialog');
    const citation = document.getElementById('citationText');
    const bibtex = document.getElementById('citationBibtex');
    const download = document.getElementById('citationDownload');
    let selectedEntry;
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog.close();
      }
    });
    container.addEventListener('click', event => {
      const button = event.target.closest('[data-cite-index]');
      if (!button || !container.contains(button)) return;
      selectedEntry = entries[Number(button.dataset.citeIndex)];
      citation.textContent = formatCitation(selectedEntry);
      bibtex.textContent = selectedEntry.raw;
      dialog.showModal();
    });
    download.addEventListener('click', () => {
      if (!selectedEntry) return;
      downloadBibTeX(selectedEntry.raw, (selectedEntry.key.replace(/[^a-z0-9_-]/gi, '_') || 'citation') + '.bib');
    });
    setupExport(entries);
  }

  async function loadAndRender() {
    if (rendered) return;
    try {
      const res = await fetch('assets/data/publications.bib');
      if (!res.ok) throw new Error('Failed to load publications.bib');
      const text = await res.text();
      const entries = parseBibTeX(text);
      // Unknown years and months sort after known dates.
      entries.sort((a, b) => {
        const ya = parseInt(a.fields.year, 10) || 0;
        const yb = parseInt(b.fields.year, 10) || 0;
        return yb - ya || publicationMonth(b.fields.month) - publicationMonth(a.fields.month);
      });
      try {
        const count = entries.length;
        window.dispatchEvent(new CustomEvent('publications:loaded', { detail: { count } }));
      } catch (_) { /* no-op */ }
      render(entries);
      rendered = true;
    } catch (err) {
      const container = document.getElementById(containerId);
      if (container) container.innerHTML = `<p style="color: var(--text-light);">Failed to load publications.</p>`;
      console.error(err);
    }
  }

  // Render once DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadAndRender);
  } else {
    loadAndRender();
  }
})();

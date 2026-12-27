(function() {
  const container = document.getElementById('awardsContainer');
  if (!container) return;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Either year may be missing: a lifetime ranking has no start year
  function formatWindow(period) {
    const { start, end } = period || {};
    if (start && end) return start === end ? String(start) : `${start} – ${end}`;
    if (end) return `Through ${end}`;
    if (start) return `Since ${start}`;
    return '';
  }

  function renderAward(award) {
    const card = element('article', 'card award-card');

    const label = [award.type, award.issuer].filter(Boolean).join(' · ');
    if (label) card.appendChild(element('p', 'teaching-card-label', label));
    card.appendChild(element('h2', 'award-title', award.title));

    const facts = [
      ['Topic', award.topic],
      ['Window', formatWindow(award.window)],
      ['Issued', award.issued]
    ].filter(([, value]) => value);
    if (facts.length) {
      const list = element('dl', 'award-facts');
      facts.forEach(([name, value]) => {
        list.appendChild(element('dt', '', name));
        list.appendChild(element('dd', '', value));
      });
      card.appendChild(list);
    }

    if (award.description) {
      card.appendChild(element('p', 'award-description', award.description));
    }

    const buttons = (award.buttons || []).filter(button => button.label && button.url);
    if (buttons.length) {
      const actions = element('div', 'teaching-card-actions');
      buttons.forEach((button, index) => {
        const style = index === 0 ? 'teaching-action-primary' : 'teaching-action-link';
        const link = element('a', `teaching-action ${style}`, button.label);
        link.href = button.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label',
          `${button.label}: ${award.title}${award.topic ? `, ${award.topic}` : ''} (opens in a new tab)`);
        actions.appendChild(link);
      });
      card.appendChild(actions);
    }
    return card;
  }

  async function loadAwards() {
    try {
      const response = await fetch('assets/data/acheavements_awards.json');
      if (!response.ok) throw new Error(`Failed to load acheavements_awards.json: ${response.status}`);
      const awards = await response.json();
      if (!awards.length) {
        container.replaceChildren(element('p', 'teaching-empty', 'No awards available yet.'));
        return;
      }
      container.replaceChildren(...awards.map(renderAward));
    } catch (error) {
      container.replaceChildren(element('p', 'teaching-empty', 'Failed to load awards.'));
      console.error(error);
    }
  }

  loadAwards();
})();

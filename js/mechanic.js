function node(tag, cls, text) {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  if (text != null) element.textContent = text;
  return element;
}

function chapterLink(video, [label, seconds]) {
  const pad = n => String(n).padStart(2, '0');
  const time = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
  const link = node('a', '', label + ' ');
  const url = new URL(video);
  url.searchParams.set('t', seconds + 's');
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = '영상에서 ' + label + ' 보기 · ' + time;
  link.append(node('b', '', time));
  return link;
}

function comparison(values) {
  const chart = node('div', 'mech-chart');
  const max = Math.max(...values);
  values.forEach((v, i) => {
    const label = node('div', '', i ? '리마스터 후 · 테섭' : '리마스터 전 · 본섭');
    label.append(node('strong', '', Math.floor(v / 10000) + '조 ' + (v % 10000).toLocaleString('ko-KR') + '억'));
    const track = node('div', 'mech-track');
    const bar = node('div');
    bar.style.width = v / max * 100 + '%';
    track.append(bar);
    chart.append(label, track);
  });
  return chart;
}

export function renderMechanic(data, icon) {
  const $ = selector => document.querySelector(selector);
  const key = name => data.aliases[name] ?? name;
  function skill(name) {
    const item = node('span', 'mech-skill');
    const full = key(name);
    item.title = full;
    item.append(icon(full), node('span', '', name));
    if (full !== name) item.append(node('small', 'mech-full', full));
    return item;
  }

  function skills(names, chain = false, start = '') {
    const list = node('div', chain ? 'mech-chain' : 'mech-list');
    if (start) list.append(node('strong', '', start));
    list.append(...names.map(skill));
    return list;
  }

  function card(entry) {
    const box = node('article', 'mech-card');
    if (entry.wide) box.classList.add('mech-wide');
    const title = node('h3', '', entry.title);
    box.append(title);
    if (entry.steps) {
      title.append(node('span', '', entry.steps.length + '단계'));
      const sequence = node('ol', 'mech-steps');
      for (const [index, name] of entry.steps.entries()) {
        const step = node('li');
        step.append(node('b', '', index + 1), skill(name));
        sequence.append(step);
      }
      box.append(sequence);
    }
    if (entry.rows) {
      for (const [name, description, image = name] of entry.rows) {
        const row = node('div', 'mech-row');
        if (image) row.append(icon(key(image)));
        const copy = node('div');
        copy.append(node('strong', '', name), node('p', '', description));
        row.append(copy);
        box.append(row);
      }
    }
    if (entry.skills) box.append(skills(entry.skills));
    if (entry.chain) box.append(skills(entry.chain, true, entry.start));
    if (entry.groups) {
      for (const [label, names, description] of entry.groups) {
        const group = node('div', 'mech-group');
        const line = node('div');
        line.append(skills(names, entry.pairs));
        if (description) line.append(node('p', '', description));
        group.append(node('strong', '', label), line);
        box.append(group);
      }
    }
    if (entry.maps) {
      const list = node('ul', 'mech-maps');
      for (const [region, name, count] of entry.maps) {
        const row = node('li');
        row.append(icon(region), node('strong', '', region), node('span', '', name), node('b', '', count + '마리'));
        list.append(row);
      }
      box.append(list);
    }
    if (entry.ranking) {
      const list = node('div', 'mech-rank');
      for (const job of entry.ranking) {
        list.append(node(job === '메카닉' ? 'strong' : 'span', '', job));
      }
      box.append(list);
    }
    if (entry.values) box.append(comparison(entry.values));
    if (entry.note) box.append(node('p', 'mech-note', entry.note));
    return box;
  }

  $('#mech-title').textContent = data.title;
  $('#mech-basis').textContent = data.basis;
  $('#mech-video').href = data.video;
  $('#mech-video').textContent = data.creator + ' · 원본 영상 ↗';
  $('#mech-print').onclick = async () => {
    const images = [...document.querySelectorAll('.mech-section:not([hidden]) img.pending')];
    for (const img of images) img.loading = 'eager';
    if (images.length) {
      await Promise.race([
        Promise.allSettled(images.map(img => img.decode())),
        new Promise(resolve => setTimeout(resolve, 2500))
      ]);
    }
    if (!$('#mechanic-view').hidden) window.print();
  };
  $('.mech-banner .wrap').append(icon('메카닉 일러스트'));

  const filters = $('#mech-filters');
  const container = $('#mech-sections');
  for (const [index, group] of data.sections.entries()) {
    const section = node('section', 'mech-section');
    const header = node('div', 'mech-heading');
    const h2 = node('h2');
    h2.append(node('span', '', String(index + 1).padStart(2, '0')), group.title);
    const clips = node('div', 'mech-clips');
    clips.append(...group.clips.map(clip => chapterLink(data.video, clip)));
    header.append(h2, clips);
    const grid = node('div', 'mech-grid');
    grid.append(...group.cards.map(card));
    section.append(header, grid);
    container.append(section);
  }
  const labels = ['전체 보기', ...data.sections.map(s => s.label)];
  for (const [index, label] of labels.entries()) {
    const button = node('button', '', label);
    button.setAttribute('aria-pressed', String(index === 0));
    button.onclick = () => {
      const pinned = filters.getBoundingClientRect().top <= 10;
      for (const other of filters.children) other.setAttribute('aria-pressed', String(button === other));
      for (const [i, section] of [...container.children].entries()) section.hidden = index !== 0 && i !== index - 1;
      if (pinned) {
        // The sticky bar has no stable offset when the result becomes shorter.
        window.scrollTo(0, window.scrollY + filters.parentElement.getBoundingClientRect().top - 8);
      }
    };
    filters.append(button);
  }
}

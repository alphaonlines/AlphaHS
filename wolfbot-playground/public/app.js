const STORAGE_KEY = 'wolf-ai-learning-lab-v1';

const valueCards = [
  { icon: '🧠', title: 'Understand AI', text: 'Learn what AI, machine learning, neural networks, and LLMs actually mean.' },
  { icon: '✍️', title: 'Prompt Better', text: 'Practice clear prompts with goals, context, constraints, and output formats.' },
  { icon: '🛠️', title: 'Build Projects', text: 'Move from examples to useful assistants, automations, and AI workflows.' },
  { icon: '🔎', title: 'Think Critically', text: 'Spot hallucinations, verify claims, and protect private information.' },
  { icon: '🏆', title: 'Compete and Improve', text: 'Complete challenges, earn XP, and unlock badges as you learn.' },
];

const timelineEvents = [
  { year: '1843', era: 'foundations', title: 'Ada Lovelace imagines machine-created work', text: 'Lovelace writes about Charles Babbage’s Analytical Engine and hints that machines could manipulate symbols beyond arithmetic.' },
  { year: '1936', era: 'foundations', title: 'Alan Turing defines computable machines', text: 'Turing’s work gives computer science a formal foundation and later shapes questions about machine intelligence.' },
  { year: '1950', era: 'foundations', title: 'The Turing Test', text: 'Turing asks whether a machine can imitate human conversation well enough to be judged intelligent.' },
  { year: '1956', era: 'symbolic', title: 'The term Artificial Intelligence is born', text: 'The Dartmouth workshop launches AI as a formal research field.' },
  { year: '1966', era: 'symbolic', title: 'ELIZA shows early conversation', text: 'Joseph Weizenbaum’s chatbot demonstrates pattern-based dialogue and the human tendency to read meaning into machine replies.' },
  { year: '1980s', era: 'symbolic', title: 'Expert systems enter business', text: 'Rule-based systems capture expert knowledge for diagnosis, planning, and decision support.' },
  { year: '1997', era: 'deep', title: 'Deep Blue beats Garry Kasparov', text: 'IBM’s chess system shows the power of search, evaluation, and specialized computing.' },
  { year: '2012', era: 'deep', title: 'AlexNet accelerates deep learning', text: 'GPU-trained neural networks dramatically improve image recognition and spark the modern deep learning wave.' },
  { year: '2017', era: 'modern', title: 'Transformers change language AI', text: 'The “Attention Is All You Need” paper introduces the architecture behind most modern LLMs.' },
  { year: '2020', era: 'modern', title: 'Large language models scale up', text: 'Bigger models trained on broad text data become surprisingly capable at writing, coding, summarizing, and reasoning-like tasks.' },
  { year: '2022', era: 'modern', title: 'ChatGPT brings AI mainstream', text: 'Conversational AI reaches a mass audience and changes expectations for search, work, education, and software.' },
  { year: '2024–2026', era: 'modern', title: 'Agents and local AI become practical', text: 'AI tools begin using files, browsers, code, memory, and local models to help people complete multi-step work.' },
];

const courses = [
  { id: 'ai-101', icon: '🌱', level: 'Beginner', title: 'AI 101', time: '25 min', badge: 'AI 101', xp: 80, text: 'What AI is, what it is not, and how today’s tools fit together.', activity: 'Explain AI in your own words and list three safe use cases.' },
  { id: 'prompt-lab', icon: '✍️', level: 'Beginner', title: 'Prompt Lab', time: '35 min', badge: 'Prompt Builder', xp: 100, text: 'Turn vague asks into structured prompts that get clearer results.', activity: 'Rewrite a weak prompt with role, goal, context, constraints, and format.' },
  { id: 'verify', icon: '🧪', level: 'Beginner', title: 'Truth & Verification', time: '30 min', badge: 'Fact Checker', xp: 90, text: 'Learn how hallucinations happen and how to verify important output.', activity: 'Ask AI for claims, then mark what must be independently checked.' },
  { id: 'llm-basics', icon: '🔤', level: 'Intermediate', title: 'How LLMs Work', time: '45 min', badge: 'LLM Explorer', xp: 130, text: 'Tokens, context windows, embeddings, training, and why wording matters.', activity: 'Compare two prompts and explain why the model answered differently.' },
  { id: 'rag', icon: '📚', level: 'Intermediate', title: 'RAG & Knowledge Assistants', time: '50 min', badge: 'RAG Rookie', xp: 150, text: 'Use documents and retrieval to ground AI answers in real information.', activity: 'Design a knowledge assistant for a store policy or product catalog.' },
  { id: 'agents', icon: '🤖', level: 'Builder', title: 'AI Agents', time: '60 min', badge: 'Agent Builder', xp: 180, text: 'Plan AI workflows that use tools, memory, files, browsers, and review loops.', activity: 'Map an agent workflow with goal, tools, guardrails, and verification.' },
  { id: 'local-ai', icon: '🖥️', level: 'Builder', title: 'Local AI & Ollama', time: '45 min', badge: 'Local Runner', xp: 160, text: 'Understand why local models matter and how small models can be useful.', activity: 'Pick a local model use case that protects private data.' },
  { id: 'mini-project', icon: '🚀', level: 'Builder', title: 'First AI Mini Project', time: '75 min', badge: 'AI Maker', xp: 220, text: 'Turn a real problem into a tiny AI-powered tool with clear success checks.', activity: 'Write a one-page project plan and test prompt for your first build.' },
];

const activities = [
  { id: 'explain', title: 'Explain simply', skill: 'Clarity', sample: 'Explain neural networks like I am a high school student. Use one furniture-store analogy and end with three key takeaways.', challenge: 'Ask for a simple explanation, then rewrite it for a different audience.' },
  { id: 'prompt', title: 'Prompt upgrade', skill: 'Prompting', sample: 'Turn this vague prompt into a strong prompt: “Help me learn AI.” Show the improved prompt and explain each part.', challenge: 'Improve one weak prompt using role, context, constraints, and format.' },
  { id: 'compare', title: 'Compare answers', skill: 'Evaluation', sample: 'Give two different answers to: “Should a small business use AI?” Then compare strengths, weaknesses, and missing facts.', challenge: 'Compare two AI answers and identify what still needs verification.' },
  { id: 'build', title: 'Build plan', skill: 'Projects', sample: 'Create a small AI assistant project plan for a furniture showroom. Include users, data, workflow, risks, and success metrics.', challenge: 'Create a mini-project plan with safety checks and a clear first version.' },
];

const glossary = [
  ['Artificial Intelligence', 'Software that performs tasks that usually require human-like judgment, pattern recognition, language, planning, or decision support.'],
  ['Machine Learning', 'A way to build systems that learn patterns from examples instead of only following hand-written rules.'],
  ['Neural Network', 'A model inspired loosely by connected neurons; it learns numerical patterns through layers of calculations.'],
  ['Large Language Model / LLM', 'A neural network trained on large amounts of text to predict and generate language, code, summaries, and structured answers.'],
  ['Prompt', 'The instruction or input you give an AI model. Better prompts usually include goal, context, constraints, and output format.'],
  ['Token', 'A chunk of text a model reads or writes. Tokens can be words, word pieces, punctuation, or spaces.'],
  ['Context Window', 'The amount of text a model can consider at one time, including your prompt, files, history, and its answer.'],
  ['Hallucination', 'When an AI gives an answer that sounds confident but is false, unsupported, or fabricated.'],
  ['RAG', 'Retrieval-Augmented Generation: searching trusted documents first, then using those results to ground an AI answer.'],
  ['Agent', 'An AI workflow that can use tools, take steps, inspect results, and continue toward a goal with guardrails.'],
  ['Fine-tuning', 'Additional training that adapts a model toward a task, style, or domain using examples.'],
  ['Embedding', 'A numerical representation of text, images, or data that helps computers compare meaning and similarity.'],
];

const badgeCatalog = ['AI 101', 'Prompt Builder', 'Fact Checker', 'LLM Explorer', 'RAG Rookie', 'Agent Builder', 'Local Runner', 'AI Maker', 'Playground Pilot', 'Critical Thinker'];
const baseLeaders = [
  { name: 'Maya', xp: 680 },
  { name: 'Jordan', xp: 540 },
  { name: 'Chris', xp: 410 },
  { name: 'Taylor', xp: 260 },
];

let state = loadState();
let currentActivity = activities[0].id;

function loadState() {
  try {
    return { xp: 0, badges: [], completed: [], name: 'You', ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return { xp: 0, badges: [], completed: [], name: 'You' };
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  updateProgress();
  renderCourses();
  renderBadges();
  renderLeaderboard();
}

function escapeHTML(value) {
  return String(value).replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
}

function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2200);
}

function addXP(amount, badge) {
  state.xp = Math.max(0, Number(state.xp || 0) + amount);
  if (badge && !state.badges.includes(badge)) state.badges.push(badge);
  saveState();
  toast(`+${amount} XP${badge ? ` • Badge: ${badge}` : ''}`);
}

function levelName(xp = state.xp) {
  if (xp >= 900) return 'AI Builder';
  if (xp >= 500) return 'Prompt Pro';
  if (xp >= 220) return 'AI Explorer';
  return 'AI Novice';
}

function updateProgress() {
  document.getElementById('hero-xp').textContent = state.xp || 0;
  document.getElementById('hero-level').textContent = levelName();
  document.getElementById('hero-badges').textContent = state.badges.length;
}

function setRoute(route) {
  const normalized = route || 'overview';
  document.querySelectorAll('.page').forEach(page => page.classList.toggle('is-active', page.dataset.page === normalized));
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('is-active', tab.dataset.route === normalized));
  if (location.hash.slice(1) !== normalized) history.replaceState(null, '', `#${normalized}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function initRouting() {
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => setRoute(tab.dataset.route)));
  window.addEventListener('hashchange', () => setRoute(location.hash.slice(1) || 'overview'));
  setRoute(location.hash.slice(1) || 'overview');
}

function renderValueCards() {
  document.getElementById('value-cards').innerHTML = valueCards.map(card => `
    <article class="card">
      <div class="icon">${card.icon}</div>
      <h3>${escapeHTML(card.title)}</h3>
      <p>${escapeHTML(card.text)}</p>
    </article>
  `).join('');
}

function renderTimeline(filter = 'all') {
  const list = timelineEvents.filter(item => filter === 'all' || item.era === filter);
  document.getElementById('timeline-list').innerHTML = list.map(item => `
    <article class="timeline-item">
      <div class="timeline-meta"><span class="year">${escapeHTML(item.year)}</span><span class="era">${escapeHTML(item.era.replace('-', ' '))}</span></div>
      <h3>${escapeHTML(item.title)}</h3>
      <p>${escapeHTML(item.text)}</p>
    </article>
  `).join('');
}

function initTimelineFilters() {
  document.querySelectorAll('[data-era]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-era]').forEach(b => b.classList.remove('is-active'));
    button.classList.add('is-active');
    renderTimeline(button.dataset.era);
  }));
}

function renderCourses(filter = document.querySelector('[data-level].is-active')?.dataset.level || 'all') {
  const list = courses.filter(course => filter === 'all' || course.level === filter);
  document.getElementById('course-grid').innerHTML = list.map(course => {
    const done = state.completed.includes(course.id);
    return `
      <article class="course-card">
        <div class="course-top">
          <div><div class="course-icon">${course.icon}</div><span class="level">${escapeHTML(course.level)} • ${escapeHTML(course.time)}</span></div>
          <strong class="xp">+${course.xp} XP</strong>
        </div>
        <h3>${escapeHTML(course.title)}</h3>
        <p>${escapeHTML(course.text)}</p>
        <p><strong>Practice:</strong> ${escapeHTML(course.activity)}</p>
        <div class="course-actions">
          <button class="mini-button ${done ? 'done' : ''}" data-complete-course="${course.id}" type="button">${done ? 'Completed' : 'Mark complete'}</button>
          <a class="mini-button" href="#playground" data-course-play="${course.id}">Try in playground</a>
        </div>
      </article>
    `;
  }).join('');
}

function initCourseFilters() {
  document.querySelectorAll('[data-level]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-level]').forEach(b => b.classList.remove('is-active'));
    button.classList.add('is-active');
    renderCourses(button.dataset.level);
  }));

  document.getElementById('course-grid').addEventListener('click', event => {
    const complete = event.target.closest('[data-complete-course]');
    if (complete) {
      const course = courses.find(c => c.id === complete.dataset.completeCourse);
      if (!course || state.completed.includes(course.id)) return;
      state.completed.push(course.id);
      addXP(course.xp, course.badge);
    }
    const play = event.target.closest('[data-course-play]');
    if (play) {
      const course = courses.find(c => c.id === play.dataset.coursePlay);
      if (course) {
        document.getElementById('prompt-input').value = `${course.activity}\n\nGive me coaching, an example, and a simple checklist.`;
      }
    }
  });
}

function renderActivities() {
  const strip = document.getElementById('activity-strip');
  const select = document.getElementById('activity-select');
  strip.innerHTML = activities.map(activity => `
    <button class="activity-card ${activity.id === currentActivity ? 'is-active' : ''}" data-activity="${activity.id}" type="button">
      <strong>${escapeHTML(activity.title)}</strong>
      <small>${escapeHTML(activity.skill)}</small>
    </button>
  `).join('');
  select.innerHTML = activities.map(activity => `<option value="${activity.id}">${escapeHTML(activity.title)} — ${escapeHTML(activity.skill)}</option>`).join('');
  select.value = currentActivity;
  updateChallengeCopy();
}

function setActivity(id) {
  currentActivity = id;
  renderActivities();
}

function currentActivityData() {
  return activities.find(activity => activity.id === currentActivity) || activities[0];
}

function updateChallengeCopy() {
  const activity = currentActivityData();
  document.getElementById('challenge-copy').textContent = activity.challenge;
}

function initPlayground() {
  renderActivities();
  document.getElementById('activity-strip').addEventListener('click', event => {
    const button = event.target.closest('[data-activity]');
    if (button) setActivity(button.dataset.activity);
  });
  document.getElementById('activity-select').addEventListener('change', event => setActivity(event.target.value));
  document.getElementById('sample-prompt').addEventListener('click', () => {
    document.getElementById('prompt-input').value = currentActivityData().sample;
  });
  document.getElementById('improve-prompt').addEventListener('click', improvePrompt);
  document.getElementById('playground-form').addEventListener('submit', runLocalAI);
  document.getElementById('copy-output').addEventListener('click', async () => {
    const text = document.getElementById('ai-output').textContent;
    await navigator.clipboard.writeText(text);
    toast('Copied output');
  });
  document.getElementById('complete-challenge').addEventListener('click', () => {
    const id = `activity:${currentActivity}`;
    if (!state.completed.includes(id)) state.completed.push(id);
    addXP(70, currentActivity === 'compare' ? 'Critical Thinker' : 'Playground Pilot');
  });
}

function improvePrompt() {
  const input = document.getElementById('prompt-input');
  const raw = input.value.trim() || currentActivityData().sample;
  input.value = `Act as a friendly AI teacher.\n\nGoal: ${raw}\n\nContext: I am learning AI and want a practical answer for beginners.\n\nConstraints:\n- Use plain English.\n- Include one real-world example.\n- Point out anything I should verify.\n- Keep it concise but useful.\n\nOutput format:\n1. Short explanation\n2. Example\n3. Checklist\n4. What to verify`;
  toast('Prompt upgraded');
}

async function runLocalAI(event) {
  event.preventDefault();
  const prompt = document.getElementById('prompt-input').value.trim();
  if (!prompt) {
    toast('Write a prompt first');
    return;
  }
  const output = document.getElementById('ai-output');
  const dot = document.getElementById('model-dot');
  const status = document.getElementById('model-status');
  const button = document.getElementById('run-ai');
  dot.className = 'status-dot loading';
  status.textContent = 'Running qwen2.5-coder:7b on the WOLF local AI node...';
  button.disabled = true;
  output.textContent = 'Thinking...';

  try {
    const res = await fetch('/ai/api/node/msi/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'qwen2.5-coder:7b',
        stream: false,
        messages: [
          { role: 'system', content: 'You are a friendly AI teacher for beginners. Be practical, accurate, and concise. If facts matter, remind the learner to verify.' },
          { role: 'user', content: prompt }
        ],
        options: { num_predict: 256, temperature: 0.35 }
      })
    });
    if (!res.ok) throw new Error(`Local AI returned HTTP ${res.status}`);
    const data = await res.json();
    const content = data?.message?.content || data?.response || data?.message?.thinking || data?.error || '';
    if (!content.trim()) throw new Error('The model returned an empty response. Try a shorter prompt.');
    output.textContent = content.trim();
    dot.className = 'status-dot';
    status.textContent = 'Local AI response received.';
    addXP(25);
  } catch (err) {
    dot.className = 'status-dot error';
    status.textContent = 'Local model is offline or busy.';
    output.textContent = `Could not reach the local AI model.\n\nWhat to try:\n- Wait a moment and run it again.\n- Use a shorter prompt.\n- Continue the lesson manually and mark the challenge complete.\n\nDetails: ${err.message}`;
  } finally {
    button.disabled = false;
  }
}

function renderBadges() {
  document.getElementById('badge-list').innerHTML = badgeCatalog.map(badge => `<span class="badge ${state.badges.includes(badge) ? 'earned' : ''}">${state.badges.includes(badge) ? '✓ ' : ''}${escapeHTML(badge)}</span>`).join('');
}

function renderLeaderboard() {
  const nameInput = document.getElementById('display-name');
  if (nameInput && document.activeElement !== nameInput) nameInput.value = state.name || 'You';
  const list = [...baseLeaders, { name: state.name || 'You', xp: state.xp || 0, me: true }].sort((a,b) => b.xp - a.xp);
  document.getElementById('leaderboard-list').innerHTML = list.map((row, idx) => `
    <div class="leader-row ${row.me ? 'me' : ''}">
      <span class="rank">${idx + 1}</span>
      <span><strong>${escapeHTML(row.name)}</strong><br><small class="muted">${row.me ? levelName(row.xp) : 'Learner'}</small></span>
      <span class="xp">${row.xp} XP</span>
    </div>
  `).join('');
}

function initLeaderboard() {
  document.getElementById('save-name').addEventListener('click', () => {
    const value = document.getElementById('display-name').value.trim().slice(0, 30);
    state.name = value || 'You';
    saveState();
    toast('Display name saved');
  });
}

function renderGlossary() {
  document.getElementById('glossary-grid').innerHTML = glossary.map(([term, definition]) => `
    <article class="glossary-card">
      <h3>${escapeHTML(term)}</h3>
      <p>${escapeHTML(definition)}</p>
    </article>
  `).join('');
}

function init() {
  renderValueCards();
  renderTimeline();
  initTimelineFilters();
  renderCourses();
  initCourseFilters();
  initPlayground();
  renderBadges();
  renderLeaderboard();
  initLeaderboard();
  renderGlossary();
  updateProgress();
  initRouting();
}

document.addEventListener('DOMContentLoaded', init);

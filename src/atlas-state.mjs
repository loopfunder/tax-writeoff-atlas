// URL query-string state helpers for Open Freelancer & Schedule C Write-Off Guide.
const VALID_VIEWS = new Set(['explorer', 'rule', 'categorizer', 'open']);
const VALID_OCCUPATIONS = new Set(['all', 'freelancer', 'developer', 'creator', 'consultant', 'rideshare']);
const RULE_ID_RE = /^r\d{3}$/;

export function parseAtlasState(search = '') {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawView = params.get('view') || 'explorer';
  const view = VALID_VIEWS.has(rawView) ? rawView : 'explorer';
  const rawId = params.get('id') || params.get('rule') || '';
  const id = RULE_ID_RE.test(rawId) ? rawId : null;
  const rawOcc = (params.get('occupation') || 'all').toLowerCase();
  const occupation = VALID_OCCUPATIONS.has(rawOcc) ? rawOcc : 'all';
  const category = params.get('category') || 'all';
  const line = params.get('line') || 'all';
  const q = params.get('q') || '';
  const demo = params.get('demo') === '1';

  return {
    view: view === 'rule' && !id ? 'explorer' : view,
    id,
    occupation,
    category,
    line,
    q,
    demo,
  };
}

export function buildAtlasQuery(state = {}) {
  const params = new URLSearchParams();
  if (state.view && state.view !== 'explorer') params.set('view', state.view);
  if (state.id && RULE_ID_RE.test(state.id)) params.set('id', state.id);
  if (state.occupation && state.occupation !== 'all') params.set('occupation', state.occupation);
  if (state.category && state.category !== 'all') params.set('category', state.category);
  if (state.line && state.line !== 'all') params.set('line', state.line);
  if (state.q && state.q.trim()) params.set('q', state.q.trim());
  if (state.demo) params.set('demo', '1');
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

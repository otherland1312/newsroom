/* The background gives codes and numbers. Here they become words. A view may use its own words instead. */
/* @relation(R-CORE-3, scope=file) */
/* The names come from the server. A kind without a name shows its own. */
const names = {};
export const nameKinds = kinds => { for (const [k, v] of Object.entries(kinds)) names[k] = v.name };
export const KIND = new Proxy(names, {get: (o, k) => o[k] ?? (typeof k === 'string' ? k[0].toUpperCase() + k.slice(1) : undefined)});
export const n = (c, w) => c.toLocaleString('en-GB') + ' ' + w + (c === 1 ? '' : 's');
export const day = d => { if (!d) return ''; const old = d.slice(0, 4) !== String(new Date().getFullYear()); return old && d.slice(5, 10) === '01-01' ? d.slice(0, 4) : new Date(d.slice(0, 10) + 'T12:00').toLocaleDateString('en-GB', old ? {month: 'short', year: 'numeric'} : {day: 'numeric', month: 'short'}) };
export const longDay = d => d && new Date(d + 'T12:00').toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'}).replace(',', '');
export const when = t => { const d = new Date(t), x = d.toTimeString().slice(0, 5); return d.toDateString() === new Date().toDateString() ? x : d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short'}) + ' ' + x };
export const length = i => i.words > 20000 ? 'long read' : i.words ? Math.max(1, Math.round(i.words / 230)) + ' min read' : '';
export const meta = i => [i.sources.join(' and '), day(i.published), length(i), ...(i.room?.facts || [])].filter(Boolean).join(' · ');
export const discussion = i => `Discussion (${i.discussion.comments})`;
const by = (i, c) => i.reasons.find(r => r.code === c);
export function why(i) {
  if (i.room) return i.room.why;
  const out = [], t = by(i, 'topics'), s = by(i, 'source'), r = by(i, 'readers'), m = by(i, 'trending_rank');
  if (m && i.model) return `Number ${m.rank} of Hugging Face’s trending models, ${i.model.votes.toLocaleString('en-GB')} likes.`;
  const o = by(i, 'outlets'); if (by(i, 'release')?.points) out.push('A new release.');
  if (o && o.outlets > 1) out.push(`${o.outlets} outlets report it.`);
  if (t && t.title.length) out.push(`Title matches ${t.title.join(' + ')}.`);
  else if (t && t.text.length) out.push(`Text covers ${t.text.join(' + ')}.`);
  if (s.tier === 1) out.push('One of your top sources.');
  else if (!s.open) out.push('A source you follow.');
  if (r && r.hn) out.push(`${r.hn} points on Hacker News.`);
  if (r && r.hf !== null) out.push(`${r.trending ? 'Trending' : 'Listed'} on Hugging Face, ${n(r.hf, 'upvote')}.`);
  return out.join(' ');
}
export const reason = r => ({
  source: () => `Source: ${r.name}` + (r.tier === 1 ? ', top source' : ''),
  model_kind: () => r.language ? 'Language or multimodal model' : 'Other kind of model',
  trending_rank: () => `Number ${r.rank} on the trending list`,
  likes: () => n(r.likes, 'like') + ' (500 or more count)',
  topics: () => r.title.length ? 'Topics in the title: ' + r.title.join(', ') : r.text.length ? 'Topics in the text: ' + r.text.join(', ') : 'No topic match',
  readers: () => [r.hn && `${n(r.hn, 'point')} on Hacker News`, r.hf !== null && `${n(r.hf, 'upvote')} on Hugging Face`].filter(Boolean).join(' and '),
  outlets: () => `${n(r.outlets, 'outlet')} ${r.outlets === 1 ? 'reports' : 'report'} it`,
  release: () => r.points ? 'A new model or product' : 'No new model or product',
  age: () => r.days <= 4 ? 'Four days old or newer' : r.days <= 7 ? 'Up to a week old' : 'Older than a week',
  applied_field: r => r.word ? `Left out because of the word “${r.word}”` : 'Left out',
  clickbait: () => 'Title looks like clickbait',
  your_choices: () => 'What you said: more like this, or not for me',
}[r.code] || (() => r.code))();
export const facts = i => i.model && [i.model.task && 'Task: ' + i.model.task.replaceAll('-', ' '), i.model.licence && 'licence: ' + i.model.licence, n(i.model.votes, 'like'), i.model.downloads && n(i.model.downloads, 'download') + ' in 30 days'].filter(Boolean).join(', ') + '.';
export const textLabel = i => ({paper: 'Abstract, by the authors', hf: 'Abstract, by the authors', arxiv: 'Abstract, by the authors', model: 'From the model card, by its makers', video: 'From the video description', newsletter: 'From the mail', hn: 'Text'})[i.kind] || (i.room ? 'From the page, in the source’s words' : 'From the feed, in the source’s words');

// throwaway harness for the Revision engine (delete after verification)
const fs = require('fs');
const path = require('path');
const tmp = process.env.TEMP || '.';
const src = fs.readFileSync(path.join(tmp, 'math-srs-engine.js'), 'utf8');
const sandbox = { window: {}, localStorage: { getItem: () => null, setItem: () => {} } };
const fn = new Function('window', 'localStorage', src + '\nreturn window.MathSRS;');
const M = fn(sandbox.window, sandbox.localStorage);

let fails = 0;
function check(name, cond, extra) {
  if (cond) { console.log('PASS  ' + name); }
  else { fails++; console.log('FAIL  ' + name + (extra ? ' -> ' + extra : '')); }
}

// 1. fresh day: 50 new cards, no reviews
let st = M.createState();
let d = M.computeDaily(st, Date.now());
check('fresh queue = 50 new', d.queue.length === 50 && d.mix.news === 50 && d.mix.reviews === 0,
  JSON.stringify(d.mix));
check('fresh pick is new', M.pickCard(d).type === 'new');

// 2. one revision due today + new cards still allowed
const todayKey = M.dateKey(new Date());
st = M.createState();
st.questions['1'].track = 'revise';
st.questions['1'].step = 0;
st.questions['1'].due = todayKey;
d = M.computeDaily(st, Date.now());
check('due review is in queue', d.queue.some((x) => x.type === 'review' && x.id === 1), JSON.stringify(d.queue.slice(0, 3)));
check('review comes first', d.queue[0].type === 'review' && d.queue[0].id === 1);
check('new cards still mixed in', d.mix.news > 0 && d.mix.reviews === 1, JSON.stringify(d.mix));
check('queue capped at 50', d.queue.length <= 50, String(d.queue.length));
check('new + old alternates', d.queue[1] && d.queue[1].type === 'new', JSON.stringify(d.queue.slice(0, 4)));
check('pickCard returns review', M.pickCard(d).type === 'review');

// 3. startQuestion no longer blocked by due reviews
const startRes = M.startQuestion(st, 2, 'revise', Date.now());
check('start allowed while reviews due', startRes.ok === true, startRes.message);

// 4. upcoming buckets
const u = M.upcoming(st, 7, Date.now());
check('7 buckets', u.buckets.length === 7);
check('labels', u.buckets[0].label === 'Today' && u.buckets[1].label === 'Tomorrow', u.buckets.map((b) => b.label).join('|'));
check('today bucket has the due question', u.buckets[0].count >= 1 && u.buckets[0].ids.includes(1));
check('tomorrow bucket has the new start (+1d)', u.buckets[1].ids.includes(2), JSON.stringify(u.buckets.map((b) => b.count)));

// 5. buildQueue is pure + capped
const b1 = M.buildQueue([1, 2, 3], [7, 8], 4);
check('buildQueue cap', b1.queue.length === 4, JSON.stringify(b1.queue));
check('buildQueue order', JSON.stringify(b1.queue.map((x) => x.type)) === JSON.stringify(['review', 'new', 'review', 'new']));
check('buildQueue empty', M.buildQueue([], [], 10).queue.length === 0);

console.log(fails === 0 ? '\nALL ENGINE CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
process.exit(fails === 0 ? 0 : 1);

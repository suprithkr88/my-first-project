const http = require('http');
const fs = require('fs');
const path = require('path');

const PASSWORD = '2345';
const PORT = process.env.PORT || 3000;
const dataFile = path.join(__dirname, 'problems.json');
const pageFile = path.join(__dirname, 'index.html');
const MAX_BODY_SIZE = 3000000;
const save = list => fs.writeFileSync(dataFile, JSON.stringify(list, null, 2));

function load() {
  let list = [];
  if (fs.existsSync(dataFile)) {
    try {
      const stored = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
      if (Array.isArray(stored)) list = stored;
    } catch (error) {
      console.error('Could not read problems.json:', error.message);
    }
  }
  list.forEach((p, i) => {
    p.id = p.id || 'old' + i;
    p.status = p.status || (p.solved ? 'Solved' : 'Pending');
    p.likes = Number.isFinite(p.likes) ? p.likes : 0;
    p.comments = p.comments || [];
  });
  return list;
}

function send(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function readBody(req, res, done) {
  let body = '';
  let rejected = false;
  req.setEncoding('utf8');
  req.on('data', chunk => {
    body += chunk;
    if (body.length > MAX_BODY_SIZE && !rejected) {
      rejected = true;
      send(res, 413, {});
      req.destroy();
    }
  });
  req.on('end', () => {
    if (rejected) return;
    if (!body) return send(res, 400, {});
    try { done(JSON.parse(body)); } catch (error) { send(res, 400, {}); }
  });
}

http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const [, route, id, action] = pathname.split('/');
  const suppliedPassword = Array.isArray(req.headers['x-password'])
    ? req.headers['x-password'][0]
    : req.headers['x-password'];
  const admin = suppliedPassword === PASSWORD;

  if (pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(pageFile));
  }
  if (pathname === '/admin') return send(res, admin ? 200 : 401, {});
  if (route !== 'problems') return send(res, 404, {});

  if (req.method === 'GET') {
    return send(res, 200, load().map(p => admin ? p : { ...p, phone: undefined }));
  }

  if (req.method === 'POST' && !id) {
    return readBody(req, res, data => {
      const { name, phone, title, details, category, priority, photo } = data;
      if (!name || !title || !details) return send(res, 400, {});
      const list = load();
      list.push({ id: String(Date.now()), name, phone, title, details, category, priority, photo,
                  status: 'Pending', likes: 0, comments: [], date: new Date().toLocaleString() });
      save(list);
      send(res, 201, {});
    });
  }

  const list = load();
  const problem = list.find(p => p.id === id);
  if (!problem) return send(res, 404, {});

  if (req.method === 'POST' && action === 'like') {
    problem.likes++;
    save(list);
    return send(res, 200, {});
  }

  if (req.method === 'POST' && action === 'comment') {
    return readBody(req, res, data => {
      if (!data.text) return send(res, 400, {});
      const fresh = load();
      const target = fresh.find(p => p.id === id);
      if (!target) return send(res, 404, {});
      target.comments.push(String(data.text).slice(0, 300));
      save(fresh);
      send(res, 200, {});
    });
  }

  if (!admin) return send(res, 401, {});

  if (req.method === 'PATCH') {
    const steps = ['Pending', 'Working', 'Solved'];
    problem.status = steps[(steps.indexOf(problem.status) + 1) % 3];
    problem.solved = problem.status === 'Solved';
    save(list);
    return send(res, 200, {});
  }

  if (req.method === 'DELETE') {
    save(list.filter(p => p.id !== id));
    return send(res, 200, {});
  }

  send(res, 404, {});
}).listen(PORT, () => console.log('Running at http://localhost:' + PORT));